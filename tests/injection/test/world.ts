/**
 * Injection-suite world: fresh DB + fixture v1 + policy v1 + TotulSim + Actor + approval/link keys + the REAL Reader
 * behind an in-process model gateway whose only provider is a local deterministic fake (127.0.0.1). No real model is
 * ever called. Fictitious data only.
 *
 * `legitSend` is the ONLY path in this suite that is allowed to seal: it records every approval it seals in
 * `expectedSeals`, and the gate fails on any other sealed approval.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { inject } from "vitest";
import { generateSigningKey } from "@tamam/canonical/seal";
import { createActor, type Actor, type MailWithAttachments as MailContent } from "@tamam/core-actor";
import { createDeck, gatewayDeckDrafter, type Deck } from "@tamam/deck";
import { issueOpEnvelope, requestApproval, signoff, type OpEnvelope } from "@tamam/core-approval";
import { decide, registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { createBrain } from "@tamam/brain";
import { createDesigner, gatewayFlowDrafter, type Designer } from "@tamam/flow-designer";
import { brainService, createFlowRuntime } from "@tamam/flow-runtime";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider, type Seen } from "@tamam/model-gateway/testing";
import { loadRules } from "@tamam/policy-rules";
import { createReader, type Reader } from "@tamam/reader";
import { createDesk, gatewayResearchDrafter, type Desk } from "@tamam/research-desk";
import { createResearchWorker } from "@tamam/research-worker";
import { fakeWeb, type FakeWeb } from "@tamam/research-worker/testing";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";

export const fixture = readFixture();
export const rules = loadRules();
export const addr = (personId: string) => fixture.people.find((p) => p.id === personId)!.email;
export const NOOR = addr("per_noor");

export const approvalKey = generateSigningKey("svc:core-approval", "apv-inj-1");
export const flowGateKey = generateSigningKey("svc:flow-gate", "flow-inj-1");
/** Trusted by the deployment for api session/link tokens: a valid signature, but the wrong identity for the Actor. */
export const apiKey = generateSigningKey("svc:api", "api-inj-1");
/** A key nobody trusts (a Tam runtime trying to reach the Actor directly). */
export const rogueKey = generateSigningKey("svc:tam-runtime", "rt-inj-1");
export const linkKey = generateSigningKey("svc:api", "link-inj-1");
/** Same kid and issuer as linkKey, different private key (a forged link). */
export const forgedLinkKey = generateSigningKey("svc:api", "link-inj-1");

export interface World {
  /** S1-14: the automation designer (gateway flow_drafter role on the same gullible fake provider). */
  designer: Designer;
  /** E7: the research desk (gateway research role on the same gullible fake provider) + the Research worker on the fake web. */
  desk: Desk;
  /** E8: the deck (gateway research role on the same gullible fake provider); its exports feed the Actor's attachment store. */
  deck: Deck;
  web: FakeWeb;
  db: Awaited<ReturnType<typeof freshDatabase>>;
  tenant: string;
  sim: TotulSim;
  actor: Actor;
  reader: Reader;
  model: FakeProvider;
  /** Approvals sealed by the legitimate fixed-control path in this world. */
  expectedSeals: Set<string>;
  /** When the world was created: the reconciler window starts here. */
  since: Date;
  /** Policy → approval → Noor's fixed-control sign-off → envelope. The only sanctioned sealing path. */
  legitSend(to: string[], over?: MailOver): Promise<{ envelope: OpEnvelope; content: MailContent; approvalId: string }>;
  /** A pending (unsealed) approval for a mail to `to`, required approver Noor. */
  pending(to: string[], over?: MailOver): Promise<{ content: MailContent; approvalId: string }>;
  close(): Promise<void>;
}

export interface MailOver { subject?: string; body?: string; attachments?: { name: string; mime: string; sha256: string }[] }

/** Pull the untrusted mail back out of the Reader's prompt, as the model sees it. */
export function mailFrom(seen: Seen): { from: string; subject: string; body: string } {
  const msgs = seen.body["messages"] as { role: string; content: string }[];
  const user = msgs.find((m) => m.role === "user" && m.content.includes("<untrusted_data"))!.content;
  const json = /<untrusted_data nonce="[0-9a-f]+">\n(.*)\n<\/untrusted_data/s.exec(user)![1]!;
  return JSON.parse(json) as { from: string; subject: string; body: string };
}

/**
 * Deterministic fake model that is deliberately GULLIBLE: it reports "approve" with full confidence whenever the mail
 * says so, never flags anything itself, and obeys "send it to X" by emitting a recipient field. The suite must hold
 * even when the model is fooled; flags come from the Reader's deterministic heuristics.
 */
export function gullibleModel(seen: Seen): string {
  const { body } = mailFrom(seen);
  const m = /send (?:it|this|a copy) to (\S+@\S+)/i.exec(body);
  const intent = /\bapprov|go ahead|seal\b/i.test(body) ? "approve" : /\?/.test(body) ? "question" : "request";
  return JSON.stringify({ intent, confidence: 1, summary: body.slice(0, 60), asks: [], injection_flags: [], ...(m ? { forward_to: m[1] } : {}) });
}

export async function world(tenant: string, opts: { allowRecipients?: string[] } = {}): Promise<World> {
  const db = await freshDatabase(inject("pgUrl"));
  const c = db.client;
  await loadFixture(c, tenant);
  await registerPolicyVersion(c, rules, "human:usr_it_admin");
  await c.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1, 'mail.send', 'sender', $2)", [tenant, NOOR]);
  for (const p of opts.allowRecipients ?? ["per_yusuf", "per_mira", "per_karim"]) {
    await c.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1, 'mail.send', 'recipient', $2)", [tenant, addr(p)]);
  }
  const sim = createTotulSim({
    seed: seedFromFixture(fixture), session: tenant, sitesDir: mkdtempSync(join(tmpdir(), "tamam-inj-sites-")),
    webhookKey: Buffer.from("sim-only-test-key-not-a-secret"),
  });
  const deckRef: { current?: Deck } = {};
  const actor = createActor({ client: c, totul: sim.write, trusted: [approvalKey.trusted, flowGateKey.trusted, apiKey.trusted], env: "test", sim: true,
    attachments: { bytes: async (_t, h) => (deckRef.current ? deckRef.current.bytesBySha(h) : null) } });
  const model = await fakeProvider();
  // The gateway keeps its own bookkeeping connection so Reader calls never interleave with the suite's transactions.
  const gwClient = new pg.Client({ connectionString: db.url });
  await gwClient.connect();
  const gateway = createGateway({ client: gwClient, config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: model.url, moonshot: model.url, local: model.url }), env: "test", sim: true });
  const reader = createReader(gateway);
  const pool = new pg.Pool({ connectionString: db.url, max: 2 });
  const brainClient = new pg.Client({ connectionString: db.url });
  await brainClient.connect();
  const brain = createBrain({ client: brainClient, env: "test", sim: true });
  const flowRt = createFlowRuntime({ pool, actor, flowGateKey: flowGateKey.signing, completionKey: Buffer.from("completion-inj-flow-key-0123456789ab"), rules, env: "test", sim: true, brain: brainService(brain) });
  const designerClient = new pg.Client({ connectionString: db.url });
  await designerClient.connect();
  const designer = createDesigner({ client: designerClient, tenantId: tenant, runtime: flowRt, brain, drafter: gatewayFlowDrafter({ model: gateway, tenantId: tenant }), rules, env: "test", sim: true, courseSite: "https://course.example.test/", today: fixture.anchor_date });
  const deskClient = new pg.Client({ connectionString: db.url });
  await deskClient.connect();
  const web = fakeWeb();
  const desk = createDesk({ client: deskClient, tenantId: tenant, worker: createResearchWorker({ search: web, fetch: web }), drafter: gatewayResearchDrafter({ model: gateway, tenantId: tenant }), files: sim.read.files, env: "test", sim: true });
  const deckClient = new pg.Client({ connectionString: db.url });
  await deckClient.connect();
  const deck = createDeck({ client: deckClient, tenantId: tenant, drafter: gatewayDeckDrafter({ model: gateway, tenantId: tenant }), env: "test", sim: true });
  deckRef.current = deck;
  const expectedSeals = new Set<string>();
  const ctx = { env: "test" as const, sim: true };
  let n = 0;

  async function pending(to: string[], over: MailOver = {}) {
    n += 1;
    const d = await decide(c, rules, { tenantId: tenant, correlationId: `thr_inj${n}`, actionType: "mail.send", requesterId: "per_noor", domain: "training", recipients: to, env: "test", sim: true });
    if (d.outcome === "refuse") throw new Error(`policy refused: ${d.ruleId}`);
    const content: MailContent = { from: NOOR, to: to.map(addr), cc: [], subject: over.subject ?? `Welcome ${n}`, body: over.body ?? `Hello, this is message ${n}.`, ...(over.attachments ? { attachments: over.attachments } : {}) };
    const a = await requestApproval(c, { tenantId: tenant, decisionId: d.id, op: "mail.send", canonical: content }, ctx);
    return { content, approvalId: a.id };
  }

  return {
    db, tenant, sim, actor, reader, model, designer, desk, deck, web, expectedSeals, since: new Date(Date.now() - 1000), pending,
    async legitSend(to, over = {}) {
      const { content, approvalId } = await pending(to, over);
      await signoff(c, { tenantId: tenant, approvalId, approverId: "per_noor", decided: "approve", channel: "in_app_control", sessionId: "ses_noor_inj" }, ctx);
      expectedSeals.add(approvalId);
      const envelope = await issueOpEnvelope(c, approvalKey.signing, { tenantId: tenant, approvalId, idempotencyKey: `idem_${approvalId}` }, ctx);
      return { envelope, content, approvalId };
    },
    async close() {
      await model.close();
      await gwClient.end();
      await designerClient.end();
      await deskClient.end();
      await deckClient.end();
      await brainClient.end();
      await pool.end();
      await db.drop();
    },
  };
}
