/** Shared setup: fresh DB + fixture v1 + policy v1 + TotulSim + approval/flow-gate keys + an Actor. Fictitious data only. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inject } from "vitest";
import { generateSigningKey } from "@tamam/canonical/seal";
import { createActor, type Actor, type MailContent } from "@tamam/core-actor";
import { issueOpEnvelope, requestApproval, signoff, type OpEnvelope } from "@tamam/core-approval";
import { decide, registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { loadRules } from "@tamam/policy-rules";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";

export const fixture = readFixture();
export const rules = loadRules();
export const addr = (personId: string) => fixture.people.find((p) => p.id === personId)!.email;
export const NOOR = addr("per_noor");

export const approvalKey = generateSigningKey("svc:core-approval", "apv-test-1");
export const flowGateKey = generateSigningKey("svc:flow-gate", "flow-test-1");
/** A key the deployment trusts for something else (e.g. api session tokens): valid signature, wrong identity for the Actor. */
export const apiKey = generateSigningKey("svc:api", "api-test-1");
/** A key nobody trusts (e.g. a Tam runtime trying to call the Actor directly). */
export const rogueKey = generateSigningKey("svc:tam-runtime", "rt-test-1");

export interface SealOpts { subject?: string; body?: string; idem?: string; now?: () => Date; ttlMs?: number; envelopeTtlMs?: number }

export interface World {
  db: Awaited<ReturnType<typeof freshDatabase>>;
  tenant: string;
  sim: TotulSim;
  actor: Actor;
  /** Policy decision → approval request → Noor approves via the fixed control → sealed. */
  seal(to: string[], over?: SealOpts): Promise<{ content: MailContent; approvalId: string }>;
  /** seal() + op envelope from the approval service. */
  sealedSend(to: string[], over?: SealOpts): Promise<{ envelope: OpEnvelope; content: MailContent; approvalId: string }>;
  close(): Promise<void>;
}

export async function world(tenant: string, opts: { allowRecipients?: string[]; now?: () => Date } = {}): Promise<World> {
  const db = await freshDatabase(inject("pgUrl"));
  const c = db.client;
  await loadFixture(c, tenant);
  await registerPolicyVersion(c, rules, "human:usr_it_admin");
  const allow = opts.allowRecipients ?? ["per_yusuf", "per_mira", "per_karim"];
  await c.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1, 'mail.send', 'sender', $2)", [tenant, NOOR]);
  for (const p of allow) await c.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1, 'mail.send', 'recipient', $2)", [tenant, addr(p)]);
  const sim = createTotulSim({
    seed: seedFromFixture(fixture), session: tenant, sitesDir: mkdtempSync(join(tmpdir(), "tamam-s1sc2-sites-")),
    webhookKey: Buffer.from("sim-only-test-key-not-a-secret"),
  });
  const actor = createActor({ client: c, totul: sim.write, trusted: [approvalKey.trusted, flowGateKey.trusted, apiKey.trusted], env: "test", sim: true, ...(opts.now ? { now: opts.now } : {}) });
  let n = 0;
  const w: World = {
    db, tenant, sim, actor,
    async seal(to, over = {}) {
      n += 1;
      const ctx = { env: "test" as const, sim: true, ...(over.now ? { now: over.now } : {}) };
      const d = await decide(c, rules, { tenantId: tenant, correlationId: `thr_t${n}`, actionType: "mail.send", requesterId: "per_noor", domain: "training", recipients: to, env: "test", sim: true });
      if (d.outcome === "refuse") throw new Error(`policy refused: ${d.ruleId}`);
      const content: MailContent = { from: NOOR, to: to.map(addr), cc: [], subject: over.subject ?? `Welcome ${n}`, body: over.body ?? `Hello, this is message ${n}.` };
      const a = await requestApproval(c, { tenantId: tenant, decisionId: d.id, op: "mail.send", canonical: content, ...(over.ttlMs ? { ttlMs: over.ttlMs } : {}) }, ctx);
      await signoff(c, { tenantId: tenant, approvalId: a.id, approverId: "per_noor", decided: "approve", channel: "in_app_control", sessionId: "ses_noor_1" }, ctx);
      return { content, approvalId: a.id };
    },
    async sealedSend(to, over = {}) {
      const { content, approvalId } = await w.seal(to, over);
      const ctx = { env: "test" as const, sim: true, ...(over.now ? { now: over.now } : {}) };
      const envelope = await issueOpEnvelope(c, approvalKey.signing, { tenantId: tenant, approvalId, idempotencyKey: over.idem ?? `idem_${approvalId}`, ...(over.envelopeTtlMs ? { ttlMs: over.envelopeTtlMs } : {}) }, ctx);
      return { envelope, content, approvalId };
    },
    close: () => db.drop(),
  };
  return w;
}

export const sentByNoor = (w: World) => w.sim.read.mail.listSentBy(NOOR, new Date(0));
