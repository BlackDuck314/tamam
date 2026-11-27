/**
 * TotulSim [SIM] — an in-process Totul simulator implementing the full TotulAdapter.
 * Every call is recorded with `sim: true` and handed to an optional recorder (e.g. audit.append).
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { TotulAdapter } from "@tamam/totul-port/adapter";
import type { SimSeed } from "./seed.js";
import {
  TotulError, eventContentHash, mailContentHash,
  type AllowListedSlot, type CalEvent, type DirChange, type EvidenceEvent, type ExternalRef, type FileMeta,
  type Interval, type MailHeader, type MailMessage, type Person, type Rejected,
  type SealedEvent, type SealedMail, type VerifiedEvent, type WebhookHeaders,
} from "@tamam/totul-port";

export interface SimCall {
  at: Date;
  session: string;
  identity: "read" | "write" | "webhook" | "sim-control";
  capability: string;
  method: string;
  ok: boolean;
  error?: string;
  /** Always true: lets audit, metrics and the UI label simulated effects (FR-JS-2). */
  sim: true;
}
export type SimRecorder = (call: SimCall) => void | Promise<void>;


export interface SimOptions {
  seed: SimSeed;
  /** Session tenant (sandbox per-session isolation). */
  session: string;
  /** Root directory standing in for the `sim-sites` volume. */
  sitesDir: string;
  /** HMAC key for simulated webhooks. */
  webhookKey: Uint8Array;
  recorder?: SimRecorder;
  now?: () => Date;
  pageSize?: number;
  /** Allow-listed file paths (prefixes) for files.put. */
  filePrefixes?: string[];
}

interface StoredMail extends MailMessage { idem?: string; contentSha256?: string; attachmentBytes?: Uint8Array[] }
interface Deploy { version: string; sha256: string }

const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");
const WEBHOOK_WINDOW_S = 300;

export type TotulSim = TotulAdapter & {
  label: "SIM";
  readonly calls: readonly SimCall[];
  control: {
    /** Side-panel "Add a new joiner": adds a person and returns a signed `person.joined` webhook. */
    addJoiner(p: Person): Promise<{ raw: Uint8Array; headers: WebhookHeaders }>;
    signWebhook(type: string, payload: unknown): { raw: Uint8Array; headers: WebhookHeaders };
  };
};

export function createTotulSim(opts: SimOptions): TotulSim {
  const now = opts.now ?? (() => new Date());
  const pageSize = opts.pageSize ?? 10;
  const calls: SimCall[] = [];
  const people = new Map(opts.seed.people.map((p) => [p.id, structuredClone(p)]));
  const changeLog: DirChange[] = [];
  const mails = new Map<string, StoredMail>();
  const mailIdem = new Map<string, { hash: string; ref: ExternalRef }>();
  const events = new Map<string, CalEvent>();
  const eventIdem = new Map<string, { hash: string; ref: ExternalRef }>();
  const busy = opts.seed.busy.map((b) => ({ ...b }));
  const files = new Map<string, { bytes: Uint8Array; meta: FileMeta }>();
  const fileIdem = new Map<string, { hash: string; ref: ExternalRef }>();
  const slots = new Set(opts.seed.slots);
  const deploys = new Map<string, Deploy[]>();
  const current = new Map<string, Deploy>();
  const deployIdem = new Map<string, { hash: string; result: { version: string; url: string } }>();
  const evidence: EvidenceEvent[] = [];
  const seenDeliveries = new Set<string>();
  const notes = opts.seed.notes ?? [];
  for (const f of opts.seed.files ?? []) {
    const bytes = new TextEncoder().encode(f.text);
    files.set(f.path, { bytes, meta: { path: f.path, size: bytes.byteLength, sha256: sha(bytes), modifiedAt: f.modifiedAt } });
  }

  const byEmail = (addr: string) => [...people.values()].find((p) => p.email.toLowerCase() === addr.toLowerCase());
  for (const m of opts.seed.inbox) {
    const id = `msg_${randomUUID()}`;
    mails.set(id, { id, folder: `inbox:${m.to.toLowerCase()}`, from: m.from, to: [m.to], subject: m.subject, receivedAt: m.receivedAt, body: m.body, bodySha256: sha(m.body) });
  }

  async function record<T>(identity: SimCall["identity"], capability: string, method: string, fn: () => Promise<T> | T): Promise<T> {
    const base = { at: now(), session: opts.session, identity, capability, method, sim: true as const };
    try {
      const out = await fn();
      const call = { ...base, ok: true };
      calls.push(call);
      await opts.recorder?.(call);
      return out;
    } catch (e) {
      const call = { ...base, ok: false, error: e instanceof TotulError ? e.code : String(e) };
      calls.push(call);
      await opts.recorder?.(call);
      throw e;
    }
  }

  function idempotent<R>(store: Map<string, { hash: string } & R>, key: string, hash: string): R | undefined {
    const prior = store.get(key);
    if (!prior) return undefined;
    if (prior.hash !== hash) throw new TotulError("idempotency_conflict", `idempotency key reused with different content: ${key}`);
    return prior;
  }

  const header = (m: StoredMail): MailHeader => ({ id: m.id, folder: m.folder.split(":")[0]!, from: m.from, to: m.to, subject: m.subject, receivedAt: m.receivedAt });
  const page = <T>(all: T[], cursor?: string) => {
    const start = cursor ? Number(cursor) : 0;
    const items = all.slice(start, start + pageSize);
    return start + pageSize < all.length ? { items, next: String(start + pageSize) } : { items };
  };
  const checkSlot = (slot: string) => {
    if (!slots.has(slot)) throw new TotulError("not_allow_listed", `slot not allow-listed: ${slot}`);
  };
  const siteUrl = (slot: string) => `/sim-site/${opts.session}/${slot}/`;

  function signWebhook(type: string, payload: unknown) {
    const raw = new TextEncoder().encode(JSON.stringify({ id: `dlv_${randomUUID()}`, type, payload }));
    const ts = String(Math.floor(now().getTime() / 1000));
    const sig = createHmac("sha256", opts.webhookKey).update(`${ts}.`).update(raw).digest("hex");
    return { raw, headers: { "x-sim-timestamp": ts, "x-sim-signature": sig } };
  }

  // Inbox listing is per mailbox owner in a real tenant; the Sim exposes one shared view.
  const inbox = () => [...mails.values()].filter((m) => m.folder.startsWith("inbox:")).sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());

  const sim: TotulSim = {
    label: "SIM",
    get calls() { return calls; },
    read: {
      directory: {
        listPeople: (cursor) => record("read", "directory", "listPeople", () => page([...people.values()].map((p) => structuredClone(p)), cursor)),
        getPerson: (id) => record("read", "directory", "getPerson", () => {
          const p = people.get(id);
          if (!p) throw new TotulError("not_found", `person ${id}`);
          return structuredClone(p);
        }),
        changesSince: (token) => record("read", "directory", "changesSince", () => {
          if (token === "") return { changes: [...people.values()].map((person): DirChange => ({ kind: "added", person: structuredClone(person) })), next: `v${changeLog.length}` };
          const m = /^v(\d+)$/.exec(token);
          if (!m) throw new TotulError("invalid", `bad sync token ${token}`);
          return { changes: changeLog.slice(Number(m[1])), next: `v${changeLog.length}` };
        }),
      },
      mail: {
        list: (folder, q) => record("read", "mail", "list", () => {
          const all = folder === "inbox" ? inbox() : [...mails.values()].filter((m) => m.folder.split(":")[0] === folder);
          const filtered = all.filter((m) => (!q?.from || m.from === q.from) && (!q?.since || m.receivedAt >= q.since));
          return page(filtered.map(header));
        }),
        get: (id) => record("read", "mail", "get", () => {
          const m = mails.get(id);
          if (!m) throw new TotulError("not_found", `mail ${id}`);
          return { ...header(m), body: m.body, bodySha256: m.bodySha256 };
        }),
        search: (q) => record("read", "mail", "search", () => {
          const needle = q.toLowerCase();
          return page(inbox().filter((m) => m.subject.toLowerCase().includes(needle) || m.body.toLowerCase().includes(needle)).map(header));
        }),
        getSentItem: (ref) => record("read", "mail", "getSentItem", () => {
          const m = mails.get(ref.id);
          return m && m.folder === "sent" ? { ...header(m), body: m.body, bodySha256: m.bodySha256, ...(m.attachments?.length ? { attachments: m.attachments.map((a) => ({ ...a })) } : {}) } : null;
        }),
        listSentBy: (sender, since) => record("read", "mail", "listSentBy", () =>
          [...mails.values()].filter((m) => m.folder === "sent" && m.from === sender && m.receivedAt >= since).map(header)),
      },
      calendar: {
        freeBusy: (ids, window) => record("read", "calendar", "freeBusy", () =>
          ids.map((personId) => ({
            personId,
            busy: busy.filter((b) => b.personId === personId && b.start < window.end && b.end > window.start).map((b): Interval => ({ start: b.start, end: b.end })),
          }))),
        getEvent: (ref) => record("read", "calendar", "getEvent", () => {
          const e = events.get(ref.id);
          return e ? structuredClone(e) : null;
        }),
        listRooms: () => record("read", "calendar", "listRooms", () => opts.seed.rooms.map((r) => ({ ...r }))),
      },
      files: {
        stat: (path) => record("read", "files", "stat", () => files.get(path)?.meta ?? null),
        get: (path) => record("read", "files", "get", () => {
          const f = files.get(path);
          if (!f) throw new TotulError("not_found", `file ${path}`);
          return f.bytes.slice();
        }),
      },
      notes: { list: (owner) => record("read", "notes", "list", () => notes.filter((n) => n.owner === owner)) },
      vps: { current: (slot) => record("read", "vps", "current", () => currentOf(slot)) },
    },
    write: {
      mail: {
        send: (m: SealedMail, idem) => record("write", "mail", "send", () => {
          const hash = mailContentHash(m);
          if (hash !== m.contentSha256) throw new TotulError("hash_mismatch", "mail content does not match seal");
          // E8-S2: each attachment's bytes must hash to the sealed sha256 (a swapped file is refused).
          for (const a of m.attachments ?? []) {
            if (!(a.bytes instanceof Uint8Array) || sha(a.bytes) !== a.sha256) throw new TotulError("hash_mismatch", `attachment ${a.name} bytes do not match the sealed sha256`);
          }
          const prior = idempotent(mailIdem, idem, hash);
          if (prior) return prior.ref;
          const id = `msg_${randomUUID()}`;
          const at = now();
          const attachments = (m.attachments ?? []).map((a) => ({ name: a.name, mime: a.mime, sha256: a.sha256, size: a.bytes.byteLength }));
          const stored: StoredMail = {
            id, folder: "sent", from: m.from, to: [...m.to, ...(m.cc ?? [])], subject: m.subject, receivedAt: at, body: m.body, bodySha256: sha(m.body), idem, contentSha256: hash,
            ...(attachments.length ? { attachments, attachmentBytes: (m.attachments ?? []).map((a) => a.bytes.slice()) } : {}),
          };
          mails.set(id, stored);
          for (const rcpt of stored.to) {
            if (byEmail(rcpt)) {
              const did = `msg_${randomUUID()}`;
              mails.set(did, { ...stored, id: did, folder: `inbox:${rcpt.toLowerCase()}` });
            }
          }
          const ref: ExternalRef = { kind: "mail", id };
          mailIdem.set(idem, { hash, ref });
          return ref;
        }),
      },
      calendar: {
        createEvent: (e: SealedEvent, idem) => record("write", "calendar", "createEvent", () => {
          const hash = eventContentHash(e);
          if (hash !== e.contentSha256) throw new TotulError("hash_mismatch", "event content does not match seal");
          const prior = idempotent(eventIdem, idem, hash);
          if (prior) return prior.ref;
          for (const pid of [e.organizer, ...e.attendees]) if (!people.has(pid)) throw new TotulError("not_found", `person ${pid}`);
          const ref: ExternalRef = { kind: "event", id: `evt_${randomUUID()}` };
          const { contentSha256: _ignored, ...content } = e;
          events.set(ref.id, { ...structuredClone(content), ref });
          for (const pid of new Set([e.organizer, ...e.attendees])) busy.push({ personId: pid, start: e.start, end: e.end });
          eventIdem.set(idem, { hash, ref });
          return ref;
        }),
      },
      files: {
        put: (path, bytes, sha256, idem) => record("write", "files", "put", () => {
          if (!(opts.filePrefixes ?? []).some((p) => path.startsWith(p))) throw new TotulError("not_allow_listed", `path ${path}`);
          if (sha(bytes) !== sha256) throw new TotulError("hash_mismatch", "file bytes do not match sha256");
          const prior = idempotent(fileIdem, idem, `${path}:${sha256}`);
          if (prior) return prior.ref;
          files.set(path, { bytes: bytes.slice(), meta: { path, size: bytes.byteLength, sha256, modifiedAt: now() } });
          const ref: ExternalRef = { kind: "file", id: path };
          fileIdem.set(idem, { hash: `${path}:${sha256}`, ref });
          return ref;
        }),
      },
      vps: {
        deploy: (slot, artefact, idem) => record("write", "vps", "deploy", async () => {
          checkSlot(slot);
          if (sha(artefact.tarball) !== artefact.sha256) throw new TotulError("hash_mismatch", "artefact bytes do not match sha256");
          const prior = idempotent(deployIdem, idem, `${slot}:${artefact.sha256}`);
          if (prior) return prior.result;
          const history = deploys.get(slot) ?? [];
          const d: Deploy = { version: `v${history.length + 1}-${artefact.sha256.slice(0, 12)}`, sha256: artefact.sha256 };
          const dir = join(opts.sitesDir, opts.session, slot, d.version);
          await mkdir(dir, { recursive: true });
          await writeFile(join(dir, "artefact.tar"), artefact.tarball);
          await writeFile(join(opts.sitesDir, opts.session, slot, "CURRENT"), d.version);
          history.push(d);
          deploys.set(slot, history);
          current.set(slot, d);
          const result = { version: d.version, url: siteUrl(slot) };
          deployIdem.set(idem, { hash: `${slot}:${artefact.sha256}`, result });
          return result;
        }),
        rollback: (slot, toVersion) => record("write", "vps", "rollback", async () => {
          checkSlot(slot);
          const d = deploys.get(slot)?.find((x) => x.version === toVersion);
          if (!d) throw new TotulError("not_found", `version ${toVersion}`);
          const bytes = await readFile(join(opts.sitesDir, opts.session, slot, d.version, "artefact.tar"));
          if (sha(bytes) !== d.sha256) throw new TotulError("hash_mismatch", "stored artefact corrupted");
          await writeFile(join(opts.sitesDir, opts.session, slot, "CURRENT"), d.version);
          current.set(slot, d);
        }),
        current: (slot) => record("write", "vps", "current", () => currentOf(slot)),
      },
      evidence: { forward: (batch) => record("write", "evidence", "forward", () => { evidence.push(...batch); }) },
    },
    webhooks: {
      verify(raw: Uint8Array, headers: WebhookHeaders): VerifiedEvent | Rejected {
        const result = verifyWebhook(raw, headers);
        const call: SimCall = { at: now(), session: opts.session, identity: "webhook", capability: "webhooks", method: "verify", ok: result.ok, sim: true, ...(result.ok ? {} : { error: result.reason }) };
        calls.push(call);
        void opts.recorder?.(call);
        return result;
      },
    },
    control: {
      addJoiner: (p) => record("sim-control", "directory", "addJoiner", () => {
        people.set(p.id, structuredClone(p));
        changeLog.push({ kind: "added", person: structuredClone(p) });
        return signWebhook("person.joined", { personId: p.id, startDate: p.startDate ?? null });
      }),
      signWebhook,
    },
  };

  function currentOf(slot: AllowListedSlot): { version: string; sha256: string } {
    checkSlot(slot);
    const d = current.get(slot);
    if (!d) throw new TotulError("not_found", `nothing deployed to ${slot}`);
    return { ...d };
  }

  function verifyWebhook(raw: Uint8Array, headers: WebhookHeaders): VerifiedEvent | Rejected {
    const ts = headers["x-sim-timestamp"];
    const sig = headers["x-sim-signature"];
    if (!ts || !sig || !/^\d+$/.test(ts) || !/^[0-9a-f]{64}$/.test(sig)) return { ok: false, reason: "malformed" };
    const expected = createHmac("sha256", opts.webhookKey).update(`${ts}.`).update(raw).digest();
    if (!timingSafeEqual(expected, Buffer.from(sig, "hex"))) return { ok: false, reason: "bad_signature" };
    if (Math.abs(now().getTime() / 1000 - Number(ts)) > WEBHOOK_WINDOW_S) return { ok: false, reason: "stale_timestamp" };
    let body: { id?: unknown; type?: unknown; payload?: unknown };
    try { body = JSON.parse(new TextDecoder().decode(raw)) as typeof body; } catch { return { ok: false, reason: "malformed" }; }
    if (typeof body.id !== "string" || typeof body.type !== "string") return { ok: false, reason: "malformed" };
    if (seenDeliveries.has(body.id)) return { ok: false, reason: "replay" };
    seenDeliveries.add(body.id);
    return { ok: true, id: body.id, type: body.type, payload: body.payload, receivedAt: now() };
  }

  return sim;
}
export { seedFromFixture, type FixtureLike, type SimSeed } from "./seed.js";
