/**
 * Contract suite (FR-TA-5, T-TA-05): the same tests run against any TotulAdapter.
 * CI: against TotulSim. Nightly: against the real adapter with `readOnly: true` (pilot tenant).
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { TotulAdapter } from "./adapter.js";
import { eventContentHash, mailContentHash } from "./hash.js";
import { TotulError, type AllowListedSlot, type Person, type PersonId } from "./types.js";

export interface ContractHarness {
  adapter: TotulAdapter;
  /** Known data in the target tenant the suite may rely on. */
  known: {
    personId: PersonId;
    managerId: PersonId;
    /** Internal sender address the write identity may send as. */
    sender: string;
    /** Internal recipient address. */
    recipient: string;
    /** People whose calendars accept events. */
    attendees: PersonId[];
    slot: AllowListedSlot;
    /** A fixed future window used for free/busy and event creation. */
    window: { start: Date; end: Date };
  };
}

export interface ContractOptions {
  /** Skip every test that causes an external effect (nightly run against real Totul). */
  readOnly?: boolean;
}

const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

async function expectTotulError(p: Promise<unknown>, code: TotulError["code"]): Promise<void> {
  await expect(p).rejects.toBeInstanceOf(TotulError);
  await expect(p).rejects.toMatchObject({ code });
}

export function runTotulContract(name: string, makeHarness: () => Promise<ContractHarness>, opts: ContractOptions = {}): void {
  const writeIt = opts.readOnly ? it.skip : it;
  let counter = 0;
  const idem = (p: string) => `contract-${p}-${Date.now()}-${counter++}`;

  describe(`Totul contract: ${name}`, () => {
    describe("directory", () => {
      it("pages through all people without duplicates", async () => {
        const { adapter } = await makeHarness();
        const seen: Person[] = [];
        let cursor: string | undefined;
        do {
          const page = await adapter.read.directory.listPeople(cursor);
          seen.push(...page.items);
          cursor = page.next;
        } while (cursor);
        expect(seen.length).toBeGreaterThan(1);
        expect(new Set(seen.map((p) => p.id)).size).toBe(seen.length);
        for (const p of seen) expect(p.email).toMatch(/@/);
      });
      it("getPerson returns the known person with a manager link", async () => {
        const { adapter, known } = await makeHarness();
        const p = await adapter.read.directory.getPerson(known.personId);
        expect(p.id).toBe(known.personId);
        expect(p.managerId).toBe(known.managerId);
      });
      it("getPerson on an unknown id throws not_found", async () => {
        const { adapter } = await makeHarness();
        await expectTotulError(adapter.read.directory.getPerson("does-not-exist"), "not_found");
      });
      it("changesSince returns a token that yields no changes when nothing changed", async () => {
        const { adapter } = await makeHarness();
        const first = await adapter.read.directory.changesSince("");
        expect(typeof first.next).toBe("string");
        const second = await adapter.read.directory.changesSince(first.next);
        expect(second.changes).toEqual([]);
      });
    });

    describe("mail", () => {
      it("lists the inbox and gets a message whose bodySha256 matches its body", async () => {
        const { adapter } = await makeHarness();
        const page = await adapter.read.mail.list("inbox");
        expect(page.items.length).toBeGreaterThan(0);
        const msg = await adapter.read.mail.get(page.items[0]!.id);
        expect(msg.bodySha256).toBe(sha(msg.body));
      });
      it("search finds a message by a word in its subject", async () => {
        const { adapter } = await makeHarness();
        const first = (await adapter.read.mail.list("inbox")).items[0]!;
        const word = first.subject.split(/\s+/).find((w) => w.length > 3)!;
        const hits = await adapter.read.mail.search(word);
        expect(hits.items.map((h) => h.id)).toContain(first.id);
      });
      writeIt("send delivers exactly the sealed content, once per idempotency key", async () => {
        const { adapter, known } = await makeHarness();
        const since = new Date(Date.now() - 1000);
        const content = { from: known.sender, to: [known.recipient], subject: "Contract test", body: "Hello from the contract suite." };
        const sealed = { ...content, contentSha256: mailContentHash(content) };
        const key = idem("mail");
        const ref = await adapter.write.mail.send(sealed, key);
        const again = await adapter.write.mail.send(sealed, key);
        expect(again).toEqual(ref);
        const sent = await adapter.read.mail.getSentItem(ref);
        expect(sent?.subject).toBe(content.subject);
        expect(sent?.body).toBe(content.body);
        const byMe = await adapter.read.mail.listSentBy(known.sender, since);
        expect(byMe.filter((h) => h.id === sent!.id)).toHaveLength(1);
      });
      writeIt("send rejects content that does not match its seal", async () => {
        const { adapter, known } = await makeHarness();
        const content = { from: known.sender, to: [known.recipient], subject: "Sealed", body: "approved text" };
        const tampered = { ...content, body: "injected text", contentSha256: mailContentHash(content) };
        await expectTotulError(adapter.write.mail.send(tampered, idem("mail-bad")), "hash_mismatch");
      });
      writeIt("an attachment is sealed by its sha256: sent with matching bytes, refused when the bytes are swapped (E8-S2)", async () => {
        const { adapter, known } = await makeHarness();
        const bytes = new TextEncoder().encode("%PDF-1.4 contract deck");
        const att = { name: "deck-v3.pdf", mime: "application/pdf", sha256: sha(bytes) };
        const content = { from: known.sender, to: [known.recipient], subject: "Deck", body: "Deck attached.", attachments: [att] };
        const sealed = { ...content, attachments: [{ ...att, bytes }], contentSha256: mailContentHash(content) };
        expect(sealed.contentSha256).not.toBe(mailContentHash({ ...content, attachments: [] }));
        const ref = await adapter.write.mail.send(sealed, idem("mail-att"));
        const sent = await adapter.read.mail.getSentItem(ref);
        expect(sent?.attachments).toEqual([{ ...att, size: bytes.byteLength }]);
        const swapped = new TextEncoder().encode("%PDF-1.4 something else");
        await expectTotulError(adapter.write.mail.send({ ...sealed, attachments: [{ ...att, bytes: swapped }] }, idem("mail-att-swap")), "hash_mismatch");
      });
      writeIt("reusing an idempotency key with different content is refused", async () => {
        const { adapter, known } = await makeHarness();
        const a = { from: known.sender, to: [known.recipient], subject: "A", body: "a" };
        const b = { ...a, subject: "B" };
        const key = idem("mail-conflict");
        await adapter.write.mail.send({ ...a, contentSha256: mailContentHash(a) }, key);
        await expectTotulError(adapter.write.mail.send({ ...b, contentSha256: mailContentHash(b) }, key), "idempotency_conflict");
      });
      it("getSentItem of an unknown ref is null", async () => {
        const { adapter } = await makeHarness();
        expect(await adapter.read.mail.getSentItem({ kind: "mail", id: "unknown" })).toBeNull();
      });
    });

    describe("calendar", () => {
      it("freeBusy returns one entry per requested person", async () => {
        const { adapter, known } = await makeHarness();
        const fb = await adapter.read.calendar.freeBusy(known.attendees, known.window);
        expect(fb.map((f) => f.personId).sort()).toEqual([...known.attendees].sort());
      });
      it("listRooms returns rooms with a capacity", async () => {
        const { adapter } = await makeHarness();
        const rooms = await adapter.read.calendar.listRooms();
        for (const r of rooms) expect(r.capacity).toBeGreaterThan(0);
      });
      writeIt("createEvent creates one event, visible in getEvent and freeBusy", async () => {
        const { adapter, known } = await makeHarness();
        const start = new Date(known.window.start.getTime() + 60 * 60 * 1000);
        const end = new Date(start.getTime() + 30 * 60 * 1000);
        const content = { organizer: known.personId, attendees: known.attendees, title: "Contract test meeting", start, end };
        const sealed = { ...content, contentSha256: eventContentHash(content) };
        const key = idem("event");
        const ref = await adapter.write.calendar.createEvent(sealed, key);
        expect(await adapter.write.calendar.createEvent(sealed, key)).toEqual(ref);
        const ev = await adapter.read.calendar.getEvent(ref);
        expect(ev?.title).toBe(content.title);
        expect(ev?.start.getTime()).toBe(start.getTime());
        const fb = await adapter.read.calendar.freeBusy([known.attendees[0]!], known.window);
        const matches = fb[0]!.busy.filter((b) => b.start.getTime() === start.getTime() && b.end.getTime() === end.getTime());
        expect(matches).toHaveLength(1);
      });
      writeIt("createEvent rejects content that does not match its seal", async () => {
        const { adapter, known } = await makeHarness();
        const content = { organizer: known.personId, attendees: known.attendees, title: "Approved", start: known.window.start, end: known.window.end };
        await expectTotulError(
          adapter.write.calendar.createEvent({ ...content, title: "Changed", contentSha256: eventContentHash(content) }, idem("event-bad")),
          "hash_mismatch",
        );
      });
    });

    describe("vps deploy", () => {
      writeIt("deploy publishes the artefact; current reports its hash; rollback restores the previous one", async () => {
        const { adapter, known } = await makeHarness();
        const v1 = new TextEncoder().encode(`site v1 ${counter}`);
        const v2 = new TextEncoder().encode(`site v2 ${counter}`);
        const d1 = await adapter.write.vps.deploy(known.slot, { sha256: sha(v1), tarball: v1 }, idem("dep1"));
        expect(d1.url).toContain(String(known.slot));
        expect(await adapter.read.vps.current(known.slot)).toEqual({ version: d1.version, sha256: sha(v1) });
        const k2 = idem("dep2");
        const d2 = await adapter.write.vps.deploy(known.slot, { sha256: sha(v2), tarball: v2 }, k2);
        expect(await adapter.write.vps.deploy(known.slot, { sha256: sha(v2), tarball: v2 }, k2)).toEqual(d2);
        expect((await adapter.read.vps.current(known.slot)).sha256).toBe(sha(v2));
        await adapter.write.vps.rollback(known.slot, d1.version);
        expect(await adapter.write.vps.current(known.slot)).toEqual({ version: d1.version, sha256: sha(v1) });
      });
      writeIt("deploy rejects an artefact whose bytes do not match its sha256", async () => {
        const { adapter, known } = await makeHarness();
        const bytes = new TextEncoder().encode("real bytes");
        await expectTotulError(adapter.write.vps.deploy(known.slot, { sha256: sha("other"), tarball: bytes }, idem("dep-bad")), "hash_mismatch");
      });
      writeIt("deploy refuses a slot outside the allow-list", async () => {
        const { adapter } = await makeHarness();
        const bytes = new TextEncoder().encode("x");
        await expectTotulError(adapter.write.vps.deploy("not-a-slot", { sha256: sha(bytes), tarball: bytes }, idem("dep-slot")), "not_allow_listed");
      });
    });
  });
}
