import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFixture } from "@tamam/db";
import type { ContractHarness } from "@tamam/totul-port/contract";
import { createTotulSim, seedFromFixture, type SimOptions, type TotulSim } from "../src/index.js";

export const fixture = readFixture();

export function makeSim(over: Partial<SimOptions> = {}): TotulSim {
  return createTotulSim({
    seed: seedFromFixture(fixture),
    session: "sess_test",
    sitesDir: mkdtempSync(join(tmpdir(), "tamam-sim-sites-")),
    webhookKey: Buffer.from("sim-only-test-key-not-a-secret"),
    filePrefixes: ["/courses/"],
    ...over,
  });
}

export function harness(sim: TotulSim): ContractHarness {
  return {
    adapter: sim,
    known: {
      personId: "per_noor",
      managerId: "per_karim",
      sender: "noor.haddad@example.test",
      recipient: "yusuf.rahman@example.test",
      attendees: ["per_noor", "per_karim"],
      slot: "slot_course_1",
      window: { start: new Date("2026-12-02T08:00:00Z"), end: new Date("2026-12-02T17:00:00Z") },
    },
  };
}
