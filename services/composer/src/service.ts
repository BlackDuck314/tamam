/**
 * Composer service (S1-12; FR-EM-1..5, INV-1, INV-2). Mirrors the S1-03 mail path for `calendar.create_event`:
 *
 *   picker ids → policy decide → approval request (sealed hash over the exact content) → owner presses the FIXED
 *   control → seal → approval-service envelope → Actor → Verifier read-back → evidence.
 *
 * Recipients/attendees are brain person ids only. There is no input that accepts a typed address: an id that is not
 * a person in the picker is refused before policy, and anything policy classes as external is refused by rule
 * (R-MAIL-002 / R-CAL-002). Addresses are re-resolved from confirmed brain facts here, never taken from the client.
 */
import { readEvents, type AuditEnv } from "@tamam/audit";
import type { SigningKey } from "@tamam/canonical/seal";
import type { Actor } from "@tamam/core-actor";
import { issueOpEnvelope, requestApproval, signoff, type EventCanonical, type MailCanonical } from "@tamam/core-approval";
import { decide } from "@tamam/core-policy";
import { verifyOp } from "@tamam/core-verifier";
import { withTenant } from "@tamam/db";
import type { LoadedRules } from "@tamam/policy-rules";
import type { TotulRead } from "@tamam/totul-port/read";
import type pg from "pg";
import { DraftNeedsHuman } from "./drafter.js";
import type { AttachmentSource, Candidate, Drafter, RecipientDirectory } from "./ports.js";
import { findSlots, slotLabel, type Slot } from "./slots.js";

export interface ComposerDeps {
  client: pg.ClientBase;
  tenantId: string;
  owner: { id: string; name: string };
  read: Pick<TotulRead, "mail" | "calendar">;
  actor: Actor;
  approvalKey: SigningKey;
  rules: LoadedRules;
  directory: RecipientDirectory;
  drafter: Drafter;
  env: AuditEnv;
  sim: boolean;
  now: () => Date;
  /** Tenant working hours (A-7 default: 09–17 Asia/Dubai). */
  utcOffsetMin?: number;
  workingHours?: [number, number];
  domain?: string;
  /** E8-S2: deck exports that can be attached (optional; without it a mail cannot carry an attachment). */
  attachments?: AttachmentSource;
  /** Shared lock when several composers (one per signed-in owner) use one pg client. */
  serial?: <T>(fn: () => Promise<T>) => Promise<T>;
}

/** What the fixed approval frame renders: all of it comes from the server-side approval record. */
export interface ApprovalView {
  id: string;
  verb: "Send" | "Send invite";
  effect: string;
  recipients: string[];
  contentExcerpt: string;
  contentSha256: string;
  policy: { ruleId: string; preconditions: string[] };
  approvers: { name: string; status: "pending" | "approved" }[];
  facts: { label: string; value: string }[];
  /** E8-S2: the sealed attachment (its sha256 is inside `contentSha256`). */
  attachment?: { name: string; mime: string; sha256: string; size: number };
}
export interface Refusal { refused: true; ruleId: string; reason: string; decisionId: string | null; domainOwner: string | null }
export interface ApproveResult { status: string; op?: string; opId?: string; externalRef?: string; verify?: "ok" | "failed"; evidenceSeq?: number; detail?: string }

export class ComposerError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ComposerError";
  }
}

const isIdList = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 20 && v.every((x) => typeof x === "string" && /^[a-z][a-z0-9_]{1,63}$/.test(x));
const text = (v: unknown, max: number, name: string): string => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new ComposerError(400, `${name} must be 1..${max} chars`);
  return v;
};

/** One pg client: serialise every call on it. */
export function serialiser(): <T>(fn: () => Promise<T>) => Promise<T> {
  let chain: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn);
    chain = next.catch(() => undefined);
    return next;
  };
}

export function createComposer(d: ComposerDeps) {
  const c = d.client;
  const off = d.utcOffsetMin ?? 240;
  const hours = d.workingHours ?? [9, 17];
  const domain = d.domain ?? "training";
  const ctx = { env: d.env, sim: d.sim, now: d.now };
  // One pg client: serialise every call (the sandbox API is single-user).
  const serial = d.serial ?? serialiser();

  async function pick(ids: unknown, field: string): Promise<Candidate[]> {
    if (!isIdList(ids)) throw new ComposerError(400, `${field} must be a list of brain person ids (pick from the directory; addresses are not accepted)`);
    const out: Candidate[] = [];
    for (const id of new Set(ids)) {
      const p = await d.directory.get(id);
      if (!p) throw new ComposerError(422, `${id} is not a person in the directory`);
      out.push(p);
    }
    return out;
  }

  async function confirmedEmails(ids: string[]): Promise<Map<string, string>> {
    const { rows } = await withTenant(c, d.tenantId, () => c.query<{ subject_id: string; email: string }>(
      "SELECT DISTINCT subject_id, object_value #>> '{}' AS email FROM brain.v_confirmed_facts WHERE predicate = 'email' AND subject_id = ANY($1)", [ids]), "tamam_app");
    return new Map(rows.map((r) => [r.subject_id, r.email]));
  }

  async function policy(actionType: string, ids: string[]): Promise<{ ok: true; decisionId: string; ruleId: string; approvers: string[] } | Refusal> {
    const dec = await decide(c, d.rules, { tenantId: d.tenantId, correlationId: `thr_composer`, actionType, requesterId: d.owner.id, domain, recipients: ids, env: d.env, sim: d.sim });
    if (dec.outcome === "refuse") return { refused: true, ruleId: dec.ruleId, reason: dec.reason, decisionId: dec.id, domainOwner: dec.domainOwner };
    return { ok: true, decisionId: dec.id, ruleId: dec.ruleId, approvers: dec.requiredApprovers };
  }

  const nameOf = async (id: string) => (await d.directory.get(id))?.name ?? id;
  const approverView = async (ids: string[]) => Promise.all(ids.map(async (id) => ({ name: id === d.owner.id ? `${d.owner.name} (you)` : await nameOf(id), status: "pending" as const })));

  return {
    search: (q: unknown) => d.directory.search(typeof q === "string" ? q.slice(0, 64) : ""),

    draft: (input: { to?: unknown; topic?: unknown }) => serial(async () => {
      const to = await pick(input.to, "to");
      const topic = text(input.topic ?? "New-joiner AI course", 120, "topic");
      try {
        return await d.drafter.draft({ ownerName: d.owner.name, to, topic });
      } catch (e) {
        if (e instanceof DraftNeedsHuman) throw new ComposerError(502, e.message);
        throw e;
      }
    }),

    /** Free/busy for the owner + people, today and tomorrow, and 3 conflict-free 30-minute slots. */
    slots: (withIds: unknown) => serial(async () => {
      const people = [d.owner.id, ...(await pick(withIds, "with")).map((p) => p.id)];
      const now = d.now();
      const local = new Date(now.getTime() + off * 60_000);
      const dayStartUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - off * 60_000;
      const window = { start: new Date(dayStartUtc), end: new Date(dayStartUtc + 2 * 86_400_000) };
      const fb = await d.read.calendar.freeBusy(people, window);
      const busy = fb.flatMap((f) => f.busy.map((b) => ({ personId: f.personId, start: b.start, end: b.end })));
      const slots: Slot[] = findSlots(busy, { people, from: now, until: window.end, durationMin: 30, workingHours: hours, utcOffsetMin: off });
      return {
        window: { start: window.start.toISOString(), end: window.end.toISOString(), utcOffsetMin: off, workingHours: hours },
        people: await Promise.all(fb.map(async (f) => ({ id: f.personId, name: await nameOf(f.personId), busy: f.busy.map((b) => ({ start: b.start.toISOString(), end: b.end.toISOString() })) }))),
        slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString(), label: s.label })),
      };
    }),

    /**
     * Seal-ready mail approval (pending): exact content, hash, effect, recipients, rule, approver. An attachment is a deck
     * export chosen by id (E8-S2): its {name, mime, sha256} go INTO the sealed content hash; a stale export is refused.
     */
    prepareMail: (input: { to?: unknown; subject?: unknown; body?: unknown; attachment?: unknown }) => serial(async (): Promise<ApprovalView | Refusal> => {
      const people = await pick(input.to, "to");
      const subject = text(input.subject, 200, "subject");
      const body = text(input.body, 20_000, "body");
      let att: { name: string; mime: string; sha256: string; size: number } | null = null;
      if (input.attachment !== undefined && input.attachment !== null) {
        const exportId = (input.attachment as { exportId?: unknown }).exportId;
        if (typeof exportId !== "string" || !/^dex_[a-f0-9]{16}$/.test(exportId)) throw new ComposerError(422, "an attachment is a deck export (exportId); files cannot be attached by name or hash");
        const a = d.attachments ? await d.attachments.attachment(d.owner.id, exportId) : null;
        if (!a) throw new ComposerError(404, "attachment not found");
        if (!a.current) throw new ComposerError(409, "the deck was edited after this export: export the PDF again, then attach the new file");
        att = { name: a.name, mime: a.mime, sha256: a.sha256, size: a.size };
      }
      const ids = people.map((p) => p.id);
      const pol = await policy("mail.send", ids);
      if ("refused" in pol) return pol;
      const emails = await confirmedEmails([d.owner.id, ...ids]);
      const canonical: MailCanonical = { from: emails.get(d.owner.id)!, to: ids.map((id) => emails.get(id)!), cc: [], subject, body, ...(att ? { attachments: [{ name: att.name, mime: att.mime, sha256: att.sha256 }] } : {}) };
      const a = await requestApproval(c, { tenantId: d.tenantId, decisionId: pol.decisionId, op: "mail.send", canonical }, ctx);
      return {
        id: a.id, verb: "Send", effect: `Send 1 email to ${ids.length} internal recipient${ids.length > 1 ? "s" : ""}${att ? " with 1 attachment" : ""}`,
        recipients: canonical.to, contentExcerpt: `Subject: ${subject} · “${body.slice(0, 90)}${body.length > 90 ? "…" : ""}”`, contentSha256: a.contentSha256,
        policy: { ruleId: pol.ruleId, preconditions: ["internal recipients", "owner approves", ...(att ? ["attachment = current deck export"] : [])] }, approvers: await approverView(a.requiredApprovers),
        facts: att ? [{ label: "Attachment", value: `${att.name} · ${Math.max(1, Math.round(att.size / 1024))} KB · sha256:${att.sha256}` }] : [],
        ...(att ? { attachment: att } : {}),
      };
    }),

    /** Seal-ready event approval (pending): attendees, time, location sealed by `eventContentHash`. */
    prepareEvent: (input: { attendees?: unknown; start?: unknown; end?: unknown; title?: unknown; roomId?: unknown }) => serial(async (): Promise<ApprovalView | Refusal> => {
      const people = await pick(input.attendees, "attendees");
      const title = text(input.title, 200, "title");
      const [start, end] = [new Date(String(input.start)), new Date(String(input.end))];
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start || end.getTime() - start.getTime() > 8 * 3600_000) throw new ComposerError(400, "start/end invalid");
      const roomId = input.roomId === null || input.roomId === undefined ? null : text(input.roomId, 64, "roomId");
      const ids = people.map((p) => p.id).filter((id) => id !== d.owner.id);
      const pol = await policy("calendar.create_event", ids);
      if ("refused" in pol) return pol;
      const canonical: EventCanonical = { organizer: d.owner.id, attendees: ids, title, start: start.toISOString(), end: end.toISOString(), roomId };
      const a = await requestApproval(c, { tenantId: d.tenantId, decisionId: pol.decisionId, op: "calendar.create_event", canonical }, ctx);
      const names = [d.owner.name.split(" ")[0]!, ...people.filter((p) => p.id !== d.owner.id).map((p) => p.name.split(" ")[0]!)];
      return {
        id: a.id, verb: "Send invite", effect: `Create 1 event, invite ${ids.length} ${ids.length > 1 ? "people" : "person"}`,
        recipients: names, contentExcerpt: title, contentSha256: a.contentSha256,
        policy: { ruleId: pol.ruleId, preconditions: ["internal attendees", "owner approves"] }, approvers: await approverView(a.requiredApprovers),
        facts: [
          { label: "When", value: `${slotLabel(start, off)}–${slotLabel(end, off).slice(-5)}` },
          { label: "Where", value: roomId ?? "Video call (tenant default)" },
        ],
      };
    }),

    /** The owner pressed the fixed control: sign off → seal → envelope → Actor → Verifier. */
    approve: (approvalId: unknown, session: { sessionId?: string } = {}) => serial(async (): Promise<ApproveResult> => {
      if (typeof approvalId !== "string" || !/^apv_[a-z0-9]+$/.test(approvalId)) throw new ComposerError(400, "approval id");
      // E8-S2: an attachment must still be the deck's current export when the owner presses Send (an edit after export
      // invalidates it, even if the approval was prepared before the edit).
      const pre = await withTenant(c, d.tenantId, () => c.query<{ canonical: MailCanonical | EventCanonical; op: string; state: string }>("SELECT canonical, op, state FROM ops.approvals WHERE id = $1", [approvalId]), "tamam_app");
      const atts = pre.rows[0]?.op === "mail.send" ? ((pre.rows[0].canonical as MailCanonical).attachments ?? []) : [];
      for (const x of atts) {
        if (!d.attachments || !(await d.attachments.isCurrent(x.sha256))) throw new ComposerError(409, "the deck was edited after this export: export the PDF again and review the send again");
      }
      const sealed = await signoff(c, { tenantId: d.tenantId, approvalId, approverId: d.owner.id, decided: "approve", channel: "in_app_control", sessionId: session.sessionId ?? "ses_local_owner" }, ctx);
      if (sealed.state !== "sealed") return { status: sealed.state, detail: "waiting for other approvers" };
      const envelope = await issueOpEnvelope(c, d.approvalKey, { tenantId: d.tenantId, approvalId, idempotencyKey: `idem_${approvalId}` }, ctx);
      const { rows } = await withTenant(c, d.tenantId, () => c.query<{ canonical: MailCanonical | EventCanonical; op: string }>("SELECT canonical, op FROM ops.approvals WHERE id = $1", [approvalId]), "tamam_app");
      const r = await d.actor.submit(envelope, rows[0]!.canonical);
      if (r.status !== "done") return { status: r.status, detail: r.status === "refused" ? r.reason : r.status === "failed" ? r.error : "" };
      const v = await verifyOp({ client: c, mail: d.read.mail, calendar: d.read.calendar, env: d.env, sim: d.sim }, d.tenantId, r.opId);
      const ev = (await readEvents(c, d.tenantId)).filter((e) => e.eventType === `verify.${v.outcome}` && e.correlation["op"] === r.opId).at(-1);
      return { status: "done", op: rows[0]!.op, opId: r.opId, externalRef: r.externalRef, verify: v.outcome, ...(ev ? { evidenceSeq: ev.seq } : {}) };
    }),
  };
}

export type Composer = ReturnType<typeof createComposer>;
