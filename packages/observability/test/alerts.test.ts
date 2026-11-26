/** FR-OB-4 / NFR-OBS-3: alerts reach a NAMED owner (local test sink; real channel ADR-120 PENDING). */
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { readEvents } from "@tamam/audit";
import { reconcileMail } from "@tamam/core-reconciler";
import { readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { mailContentHash } from "@tamam/totul-port";
import { createTotulSim, seedFromFixture } from "@tamam/totul-sim";
import { createAlertRouter, KNOWN_ALERT_KINDS, memorySink, parseTargets, probeOnce, runProbe, stderrSink, type AlertRouting } from "../src/index.js";

const T = "ten_obs_alerts";
/** Routing is data. Owners are handles, never contact details. */
const ROUTING: AlertRouting = {
  owners: {
    "verify.failed": "role:loop_owner_on_call", "reconciler.unexplained_action": "role:security_owner", "brakes.engaged": "role:it_admin",
    "flow.paused": "role:loop_owner_on_call", "audit.chain_tamper": "role:security_owner", "probe.down": "role:ops_owner",
  },
  fallbackOwner: "role:ops_owner",
};
let db: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => { db = await freshDatabase(inject("pgUrl")); });
afterAll(async () => db?.drop());

describe("alert router", () => {
  it("every NFR-OBS-3 kind has a named owner, and the local sink receives it in that owner's inbox", async () => {
    const sink = memorySink();
    const router = createAlertRouter({ routing: ROUTING, sinks: [sink], client: db.client, env: "test", sim: true });
    for (const kind of KNOWN_ALERT_KINDS) {
      const d = await router.raise({ tenantId: T, kind, severity: "critical", detail: { test: kind } });
      expect(d.owner).toBe(ROUTING.owners[kind]);
    }
    expect(sink.deliveries.map((d) => d.alert.kind)).toEqual([...KNOWN_ALERT_KINDS]);
    expect(sink.inbox("role:security_owner").map((d) => d.alert.kind)).toEqual(["reconciler.unexplained_action", "audit.chain_tamper"]);
    const { rows } = await db.client.query("SELECT kind, owner, channel, delivered_at IS NOT NULL AS delivered FROM ops.alerts WHERE tenant_id = $1 ORDER BY id", [T]);
    expect(rows).toEqual(KNOWN_ALERT_KINDS.map((kind) => ({ kind, owner: ROUTING.owners[kind], channel: "memory", delivered: true })));
    const ev = (await readEvents(db.client, T)).filter((e) => e.eventType === "alert.delivered");
    expect(ev).toHaveLength(KNOWN_ALERT_KINDS.length);
    expect(ev[0]!.correlation["alr"]).toMatch(/^alr_\d+$/);
  });

  it("an unknown kind goes to the fallback owner; anonymous owners and sink-less routers are refused", async () => {
    const sink = memorySink();
    const router = createAlertRouter({ routing: ROUTING, sinks: [sink] });
    expect((await router.raise({ tenantId: T, kind: "something.new", severity: "warning", detail: {} })).owner).toBe("role:ops_owner");
    expect(() => createAlertRouter({ routing: { owners: {}, fallbackOwner: "" }, sinks: [sink] })).toThrow(/named owner/);
    expect(() => createAlertRouter({ routing: { owners: { "probe.down": "ops@example.test" }, fallbackOwner: "role:x" }, sinks: [sink] })).toThrow(/named owner/);
    expect(() => createAlertRouter({ routing: ROUTING, sinks: [] })).toThrow(/at least one sink/);
  });

  it("a failing sink fails the raise loudly, after the other sinks got it", async () => {
    const ok = memorySink("ok");
    const bad = { channel: "bad", deliver: () => Promise.reject(new Error("down")) };
    const router = createAlertRouter({ routing: ROUTING, sinks: [bad, ok] });
    await expect(router.raise({ tenantId: T, kind: "probe.down", severity: "critical", detail: {} })).rejects.toThrow(/failed on 1 sink/);
    expect(ok.deliveries).toHaveLength(1);
  });

  it("stderr sink writes one line naming the owner", async () => {
    const lines: string[] = [];
    const router = createAlertRouter({ routing: ROUTING, sinks: [stderrSink((l) => lines.push(l))] });
    await router.raise({ tenantId: T, kind: "brakes.engaged", severity: "warning", detail: { by: "per_x" } });
    expect(lines).toEqual([expect.stringMatching(/^ALERT WARNING brakes\.engaged owner=role:it_admin tenant=ten_obs_alerts /)]);
  });

  it("a reconciler finding (service-written ops.alerts row) is claimed and delivered to the security owner", async () => {
    const R = "ten_obs_rec";
    const sink = memorySink();
    const router = createAlertRouter({ routing: ROUTING, sinks: [sink], client: db.client, env: "test", sim: true });
    const fx = readFixture();
    const sim = createTotulSim({ seed: seedFromFixture(fx), session: R, sitesDir: mkdtempSync(join(tmpdir(), "tamam-obs-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret") });
    const from = fx.people.find((p) => p.id === "per_noor")!.email;
    const planted = { from, to: [fx.people.find((p) => p.id === "per_mira")!.email], cc: [], subject: "Planted", body: "No approval." };
    const ref = await sim.write.mail.send({ ...planted, contentSha256: mailContentHash(planted) }, "idem_obs_planted");
    await reconcileMail({ client: db.client, mail: sim.read.mail, env: "test", sim: true, onAlert: async (a) => { await router.raise({ tenantId: a.tenantId, kind: a.kind, severity: a.severity, detail: { ...a.detail } }); } },
      { tenantId: R, senders: [from], since: new Date(Date.now() - 60_000) });
    expect(sink.inbox("role:security_owner")).toEqual([expect.objectContaining({ alert: expect.objectContaining({ kind: "reconciler.unexplained_action", tenantId: R }) })]);
    const { rows } = await db.client.query("SELECT owner, detail->>'external_ref' AS ref FROM ops.alerts WHERE tenant_id = $1", [R]);
    expect(rows).toEqual([{ owner: "role:security_owner", ref: ref.id }]); // claimed, not duplicated
  });
});

describe("uptime probe (5-minute CI schedule)", () => {
  let up: Server, down: Server, slow: Server;
  const url = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}/healthz`;
  beforeAll(async () => {
    up = createServer((_q, r) => r.writeHead(200).end("ok"));
    down = createServer((_q, r) => r.writeHead(503).end());
    slow = createServer(() => undefined); // never answers
    await Promise.all([up, down, slow].map((s) => new Promise<void>((r) => s.listen(0, "127.0.0.1", r))));
  });
  afterAll(async () => {
    slow.closeAllConnections();
    await Promise.all([up, down, slow].map((s) => new Promise((r) => s.close(r))));
  });

  it("parses name=url targets from configuration and refuses junk", () => {
    expect(parseTargets(" web=https://app.example.test/healthz , api=http://api.example.test/h ")).toEqual([
      { name: "web", url: "https://app.example.test/healthz" }, { name: "api", url: "http://api.example.test/h" }]);
    expect(parseTargets(undefined)).toEqual([]);
    expect(() => parseTargets("Web=https://x.example.test")).toThrow(/name/);
    expect(() => parseTargets("web=ftp://x.example.test")).toThrow(/http/);
  });

  it("up is up; 503 and a timeout are down and each raise probe.down to the ops owner", async () => {
    const sink = memorySink();
    const router = createAlertRouter({ routing: ROUTING, sinks: [sink], client: db.client, env: "test", sim: true });
    expect(await probeOnce({ name: "up", url: url(up) })).toMatchObject({ ok: true, status: 200 });
    const r = await runProbe([{ name: "up", url: url(up) }, { name: "down", url: url(down) }, { name: "slow", url: url(slow) }], router, { timeoutMs: 300, tenantId: T });
    expect(r.down).toEqual(["down", "slow"]);
    expect(r.results.find((x) => x.name === "slow")).toMatchObject({ ok: false, status: null, error: "timeout" });
    expect(sink.inbox("role:ops_owner").map((d) => d.alert.detail["target"])).toEqual(["down", "slow"]);
    expect(r.alerts).toHaveLength(2);
  });
});
