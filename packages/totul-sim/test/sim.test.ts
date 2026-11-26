import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TotulError, mailContentHash } from "@tamam/totul-port";
import type { SimCall } from "../src/index.js";
import { fixture, makeSim } from "./helpers.js";

describe("TotulSim records every call with sim=true", () => {
  it("records reads, writes, failures and webhook checks, each with sim=true", async () => {
    const seen: SimCall[] = [];
    const sim = makeSim({ recorder: (c) => { seen.push(c); } });
    await sim.read.directory.getPerson("per_noor");
    await sim.read.calendar.listRooms();
    const content = { from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], subject: "Draft deck", body: "Here is the draft." };
    await sim.write.mail.send({ ...content, contentSha256: mailContentHash(content) }, "k1");
    await expect(sim.read.directory.getPerson("nobody")).rejects.toBeInstanceOf(TotulError);
    sim.webhooks.verify(new Uint8Array(), {});
    expect(seen.map((c) => [c.identity, c.capability, c.method, c.ok])).toEqual([
      ["read", "directory", "getPerson", true],
      ["read", "calendar", "listRooms", true],
      ["write", "mail", "send", true],
      ["read", "directory", "getPerson", false],
      ["webhook", "webhooks", "verify", false],
    ]);
    expect(seen.every((c) => c.sim === true && c.session === "sess_test")).toBe(true);
    expect(sim.calls).toEqual(seen);
  });
  it("labels itself SIM", () => {
    expect(makeSim().label).toBe("SIM");
  });
});

describe("TotulSim behaviour beyond the contract", () => {
  it("serves the fixture directory: 40 people, Noor reports to Karim", async () => {
    const sim = makeSim();
    const all = (await sim.read.directory.changesSince("")).changes;
    expect(all).toHaveLength(fixture.people.length);
    expect((await sim.read.directory.getPerson("per_noor")).managerId).toBe("per_karim");
  });
  it("delivers internal mail to the recipient's inbox", async () => {
    const sim = makeSim();
    const content = { from: "karim.mansour@example.test", to: ["noor.haddad@example.test"], subject: "Deck review slot", body: "Thursday works." };
    await sim.write.mail.send({ ...content, contentSha256: mailContentHash(content) }, "k2");
    const hits = await sim.read.mail.search("Deck review slot");
    expect(hits.items).toHaveLength(1);
  });
  it("addJoiner shows up in changesSince and emits a verifiable person.joined webhook; replay is rejected", async () => {
    const sim = makeSim();
    const { next } = await sim.read.directory.changesSince("");
    const hook = await sim.control.addJoiner({ id: "per_new", displayName: "Rana Test", email: "rana.test@example.test", startDate: "2026-12-28", managerId: "per_huda", groups: ["grp_ops"] });
    const delta = await sim.read.directory.changesSince(next);
    expect(delta.changes).toMatchObject([{ kind: "added", person: { id: "per_new" } }]);
    const ok = sim.webhooks.verify(hook.raw, hook.headers);
    expect(ok).toMatchObject({ ok: true, type: "person.joined", payload: { personId: "per_new" } });
    expect(sim.webhooks.verify(hook.raw, hook.headers)).toEqual({ ok: false, reason: "replay" });
  });
  it("rejects forged and stale webhooks", () => {
    let now = new Date("2026-12-01T10:00:00Z");
    const sim = makeSim({ now: () => now });
    const hook = sim.control.signWebhook("person.joined", { personId: "per_x" });
    const forged = new Uint8Array(hook.raw);
    forged[forged.length - 2] = forged[forged.length - 2]! ^ 1;
    expect(sim.webhooks.verify(forged, hook.headers)).toEqual({ ok: false, reason: "bad_signature" });
    now = new Date(now.getTime() + 10 * 60 * 1000);
    expect(sim.webhooks.verify(hook.raw, hook.headers)).toEqual({ ok: false, reason: "stale_timestamp" });
  });
  it("deploy writes the artefact into the sim-sites tree under the session and slot", async () => {
    const sitesDir = (await import("node:fs")).mkdtempSync(join((await import("node:os")).tmpdir(), "tamam-sim-sites-"));
    const sim = makeSim({ sitesDir });
    const bytes = new TextEncoder().encode("<html>course v1</html>");
    const { createHash } = await import("node:crypto");
    const sha = createHash("sha256").update(bytes).digest("hex");
    const d = await sim.write.vps.deploy("slot_course_1", { sha256: sha, tarball: bytes }, "dep-x");
    expect(d.url).toBe("/sim-site/sess_test/slot_course_1/");
    expect(await readFile(join(sitesDir, "sess_test", "slot_course_1", "CURRENT"), "utf8")).toBe(d.version);
    expect(Buffer.from(await readFile(join(sitesDir, "sess_test", "slot_course_1", d.version, "artefact.tar"))).equals(Buffer.from(bytes))).toBe(true);
  });
  it("files.put is limited to allow-listed prefixes and checks the hash", async () => {
    const sim = makeSim();
    const bytes = new TextEncoder().encode("syllabus");
    const { createHash } = await import("node:crypto");
    const sha = createHash("sha256").update(bytes).digest("hex");
    await expect(sim.write.files.put("/payroll/x.txt", bytes, sha, "f1")).rejects.toMatchObject({ code: "not_allow_listed" });
    await expect(sim.write.files.put("/courses/s.txt", bytes, "0".repeat(64), "f2")).rejects.toMatchObject({ code: "hash_mismatch" });
    await sim.write.files.put("/courses/s.txt", bytes, sha, "f3");
    expect((await sim.read.files.stat("/courses/s.txt"))?.sha256).toBe(sha);
  });
});
