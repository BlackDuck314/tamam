// "Every Sim call writes sim=true" end to end: the Sim recorder appends to the audit chain.
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { append, readEvents, verifyChain } from "@tamam/audit";
import { freshDatabase } from "@tamam/db/testing";
import { mailContentHash } from "@tamam/totul-port";
import { makeSim } from "./helpers.js";

let db: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => { db = await freshDatabase(inject("pgUrl")); });
afterAll(async () => db?.drop());

it("each Sim call becomes a chained audit event with sim=true", async () => {
  const c = db.client;
  const sim = makeSim({
    recorder: (call) => append(c, {
      tenantId: call.session, component: "totul-sim", eventType: `totul.${call.capability}.${call.method}`,
      actorIdentity: `sim:${call.identity}`, env: "sandbox", sim: call.sim, ts: call.at, correlation: { req: `req_sim${call.method}` },
      payload: { ok: call.ok, error: call.error ?? null },
    }).then(() => undefined),
  });
  await c.query("BEGIN");
  await sim.read.directory.getPerson("per_noor");
  const content = { from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], subject: "Deck", body: "Draft attached." };
  await sim.write.mail.send({ ...content, contentSha256: mailContentHash(content) }, "idem-1");
  await c.query("COMMIT");
  const events = await readEvents(c, "sess_test");
  expect(events.map((e) => [e.eventType, e.sim])).toEqual([["totul.directory.getPerson", true], ["totul.mail.send", true]]);
  expect((await verifyChain(c, "sess_test")).ok).toBe(true);
});
