// E8-S2: a mail attachment (the exported deck PDF) is sealed by its sha256 INSIDE the mail content hash; the Actor re-hashes
// the stored bytes before sending; TotulSim refuses bytes that do not match; the Verifier reads the attachment back.
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEvents } from "@tamam/audit";
import { createActor, type Actor, type MailWithAttachments } from "@tamam/core-actor";
import { issueOpEnvelope, requestApproval, sealedMailHash, signoff } from "@tamam/core-approval";
import { decide } from "@tamam/core-policy";
import { verifyOp } from "@tamam/core-verifier";
import { mailContentHash } from "@tamam/totul-port";
import { NOOR, addr, approvalKey, flowGateKey, rules, sentByNoor, world, type World } from "./harness.js";

const T = "ten_e8att";
let w: World;
let actor: Actor;
const store = new Map<string, Uint8Array>();
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const PDF = new TextEncoder().encode("%PDF-1.4 fictitious deck v3\n%%EOF\n");
const att = { name: "new-joiner-ai-course-v3.pdf", mime: "application/pdf", sha256: sha(PDF) };

beforeAll(async () => {
  w = await world(T);
  store.set(att.sha256, PDF);
  actor = createActor({ client: w.db.client, totul: w.sim.write, trusted: [approvalKey.trusted, flowGateKey.trusted], env: "test", sim: true, attachments: { bytes: async (_t, h) => store.get(h)?.slice() ?? null } });
});
afterAll(async () => w?.close());

let n = 0;
async function sealWithAttachment(attachments = [att]) {
  n += 1;
  const ctx = { env: "test" as const, sim: true };
  const d = await decide(w.db.client, rules, { tenantId: T, correlationId: `thr_e8att${n}`, actionType: "mail.send", requesterId: "per_noor", domain: "training", recipients: ["per_karim"], env: "test", sim: true });
  const content: MailWithAttachments = { from: NOOR, to: [addr("per_karim")], cc: [], subject: `Deck ${n}`, body: "The deck is attached.", attachments };
  const a = await requestApproval(w.db.client, { tenantId: T, decisionId: d.id, op: "mail.send", canonical: content }, ctx);
  await signoff(w.db.client, { tenantId: T, approvalId: a.id, approverId: "per_noor", decided: "approve", channel: "in_app_control", sessionId: "ses_noor_1" }, ctx);
  const envelope = await issueOpEnvelope(w.db.client, approvalKey.signing, { tenantId: T, approvalId: a.id, idempotencyKey: `idem_${a.id}` }, ctx);
  return { content, approvalId: a.id, envelope, contentSha256: a.contentSha256 };
}
const refusals = async () => (await readEvents(w.db.client, T)).filter((e) => e.eventType === "actor.op.refused").map((e) => (e.payload as { reason: string }).reason);

describe("E8-S2 attachment inside the sealed content hash", () => {
  it("the seal covers {from,to,cc,subject,body,attachments:[{name,mime,sha256}]}", async () => {
    const s = await sealWithAttachment();
    expect(s.contentSha256).toBe(mailContentHash(s.content));
    expect(s.contentSha256).toBe(sealedMailHash(s.content));
    const { attachments: _a, ...plain } = s.content;
    expect(s.contentSha256).not.toBe(mailContentHash(plain));
    const { rows } = await w.db.client.query("SELECT canonical FROM ops.approvals WHERE id = $1", [s.approvalId]);
    expect(rows[0].canonical.attachments).toEqual([att]);
  });
  it("sends once with the exact bytes; the Verifier reads the attachment back", async () => {
    const before = (await sentByNoor(w)).length;
    const s = await sealWithAttachment();
    const r = await actor.submit(s.envelope, s.content);
    expect(r).toMatchObject({ status: "done" });
    if (r.status !== "done") throw new Error("unreachable");
    expect((await sentByNoor(w)).length).toBe(before + 1);
    expect((await w.sim.read.mail.getSentItem({ kind: "mail", id: r.externalRef }))!.attachments).toEqual([{ ...att, size: PDF.byteLength }]);
    const v = await verifyOp({ client: w.db.client, mail: w.sim.read.mail, env: "test", sim: true }, T, r.opId);
    expect(v.outcome).toBe("ok");
  });
  it("bytes swapped after sealing are refused before any send (attachment_mismatch)", async () => {
    const s = await sealWithAttachment();
    const before = (await sentByNoor(w)).length;
    store.set(att.sha256, new TextEncoder().encode("%PDF-1.4 a different file"));
    try {
      const r = await actor.submit(s.envelope, s.content);
      expect(r).toMatchObject({ status: "refused", reason: "attachment_mismatch" });
    } finally { store.set(att.sha256, PDF); }
    expect((await sentByNoor(w)).length).toBe(before);
    expect(await refusals()).toContain("attachment_mismatch");
  });
  it("swapping the attachment reference in the content is a hash mismatch; an Actor with no attachment store refuses", async () => {
    const s = await sealWithAttachment();
    const other = new TextEncoder().encode("%PDF-1.4 payroll export");
    store.set(sha(other), other);
    const swapped = { ...s.content, attachments: [{ ...att, sha256: sha(other) }] };
    expect(await actor.submit(s.envelope, swapped)).toMatchObject({ status: "refused", reason: "hash_mismatch" });
    const bare = createActor({ client: w.db.client, totul: w.sim.write, trusted: [approvalKey.trusted], env: "test", sim: true });
    const s2 = await sealWithAttachment();
    expect(await bare.submit(s2.envelope, s2.content)).toMatchObject({ status: "refused", reason: "attachment_mismatch" });
  });
  it("TotulSim itself refuses bytes that do not hash to the sealed sha256 (defence in depth)", async () => {
    const content = { from: NOOR, to: [addr("per_karim")], cc: [], subject: "x", body: "y", attachments: [att] };
    await expect(w.sim.write.mail.send({ ...content, attachments: [{ ...att, bytes: new Uint8Array([1, 2, 3]) }], contentSha256: mailContentHash(content) }, "idem_e8_direct")).rejects.toMatchObject({ code: "hash_mismatch" });
  });
});
