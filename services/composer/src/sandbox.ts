/**
 * Sandbox wiring for the composer (S1-12): fixture v1 + policy v1 + TotulSim + Actor + approval key, on a migrated
 * database the caller provides. This is the local API the web E2E drives. It is NOT the production api (S1-08): there,
 * the Actor runs in its own process with the write identity and keys come from the vault.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateSigningKey } from "@tamam/canonical/seal";
import { createActor } from "@tamam/core-actor";
import { registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import { loadRules } from "@tamam/policy-rules";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";
import type pg from "pg";
import { FakeRecipientDirectory, StubDrafter } from "./fakes.js";
import { createComposer, type Composer } from "./service.js";

/** Sandbox "today": Tue 1 Dec 2026, 09:40 Asia/Dubai (the fixture's week; a fixed clock keeps screenshots stable). */
export const SANDBOX_NOW = new Date("2026-12-01T05:40:00.000Z");

export interface Sandbox { composer: Composer; sim: TotulSim; tenantId: string }

export async function createSandbox(client: pg.ClientBase, opts: { tenantId?: string; now?: () => Date } = {}): Promise<Sandbox> {
  const tenantId = opts.tenantId ?? "ten_sandbox";
  const now = opts.now ?? (() => SANDBOX_NOW);
  const fixture = readFixture();
  const rules = loadRules();
  await loadFixture(client, tenantId);
  await registerPolicyVersion(client, rules, "human:usr_it_admin");
  const noor = fixture.people.find((p) => p.id === "per_noor")!;
  // Actor allow-list (IT admin config): Noor may send to and invite tenant people; nothing else.
  await client.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'mail.send','sender',$2), ($1,'mail.send','recipient_domain','example.test'), ($1,'calendar.create_event','sender','per_noor')", [tenantId, noor.email]);
  for (const p of fixture.people) await client.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'calendar.create_event','recipient',$2)", [tenantId, p.id]);
  const sim = createTotulSim({ seed: seedFromFixture(fixture), session: tenantId, sitesDir: mkdtempSync(join(tmpdir(), "tamam-composer-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret"), now });
  // Generated per process, never stored: the sandbox has no vault.
  const approvalKey = generateSigningKey("svc:core-approval", "apv-sandbox-1");
  const actor = createActor({ client, totul: sim.write, trusted: [approvalKey.trusted], env: "test", sim: true, now });
  const composer = createComposer({
    client, tenantId, owner: { id: noor.id, name: noor.name }, read: sim.read, actor, approvalKey: approvalKey.signing, rules,
    directory: new FakeRecipientDirectory(fixture), drafter: new StubDrafter(), env: "test", sim: true, now,
  });
  return { composer, sim, tenantId };
}
