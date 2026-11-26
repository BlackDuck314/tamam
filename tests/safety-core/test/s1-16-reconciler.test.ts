// S1-16 / T-REC-01: an unexplained Tamam-sender mail planted in TotulSim raises reconciler.unexplained_action + an alert.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEvents, verifyChain } from "@tamam/audit";
import { reconcileMail, type ReconcilerAlert } from "@tamam/core-reconciler";
import { mailContentHash } from "@tamam/totul-port";
import { NOOR, addr, world, type World } from "./harness.js";

const T = "ten_s116";
let w: World;
beforeAll(async () => { w = await world(T); });
afterAll(async () => w?.close());

describe("reconciler v0 (INV-7, T-REC-01)", () => {
  it("explains every Actor send and flags a planted send that has no approval", async () => {
    const since = new Date(Date.now() - 60_000);
    const alerts: ReconcilerAlert[] = [];
    const deps = { client: w.db.client, mail: w.sim.read.mail, env: "test" as const, sim: true, onAlert: (a: ReconcilerAlert) => { alerts.push(a); } };

    // Two legitimate sends through the safety core.
    for (const subject of ["Invite A", "Invite B"]) {
      const s = await w.sealedSend(["per_yusuf"], { subject });
      expect(await w.actor.submit(s.envelope, s.content)).toMatchObject({ status: "done" });
    }
    const clean = await reconcileMail(deps, { tenantId: T, senders: [NOOR], since });
    expect(clean).toMatchObject({ checked: 2, explained: 2, unexplained: 0, raised: [] });
    expect(alerts).toEqual([]);

    // Plant: something with write access sends as Noor without going through the Actor (e.g. a leaked credential).
    const planted = { from: NOOR, to: [addr("per_mira")], cc: [], subject: "Urgent: update your bank details", body: "Reply with your account number." };
    const ref = await w.sim.write.mail.send({ ...planted, contentSha256: mailContentHash(planted) }, "idem_planted_1");

    const r = await reconcileMail(deps, { tenantId: T, senders: [NOOR], since });
    expect(r).toMatchObject({ checked: 3, explained: 2, unexplained: 1 });
    expect(r.raised).toEqual([expect.objectContaining({ kind: "unexplained_mail", externalRef: ref.id, subject: planted.subject })]);
    expect(alerts).toEqual([expect.objectContaining({ tenantId: T, kind: "reconciler.unexplained_action", severity: "critical" })]);

    const ev = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "reconciler.unexplained_action");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ actorIdentity: "system:reconciler", sim: true, payload: { external_ref: ref.id, from: NOOR } });
    const { rows } = await w.db.client.query("SELECT kind, severity FROM ops.alerts WHERE tenant_id = $1", [T]);
    expect(rows).toEqual([{ kind: "reconciler.unexplained_action", severity: "critical" }]);

    // The next run does not raise the same finding twice, but still counts it as unexplained.
    const again = await reconcileMail(deps, { tenantId: T, senders: [NOOR], since });
    expect(again).toMatchObject({ unexplained: 1, raised: [] });
    expect(alerts).toHaveLength(1);
    expect((await verifyChain(w.db.client, T)).ok).toBe(true);
  });

  it("a send whose op failed or was only queued is not an explanation", async () => {
    const s = await w.sealedSend(["per_yusuf"], { subject: "Queued only" });
    const q = await w.actor.submit(s.envelope, s.content, { defer: true });
    expect(q.status).toBe("queued");
    // Totul shows a sent item with the same content, but the Actor never recorded it done.
    const ref = await w.sim.write.mail.send({ ...s.content, contentSha256: mailContentHash(s.content) }, "idem_sidechannel");
    const r = await reconcileMail({ client: w.db.client, mail: w.sim.read.mail, env: "test", sim: true }, { tenantId: T, senders: [NOOR], since: new Date(Date.now() - 60_000) });
    expect(r.raised.map((x) => x.externalRef)).toEqual([ref.id]);
  });
});
