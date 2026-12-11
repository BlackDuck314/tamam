import { describe, it, expect } from "vitest";
import { simAdapters } from "../src/sim.js";

describe("simulated adapters", () => {
  it("HRMS emits a hire with a stable ref", () => {
    const a = simAdapters().hrms;
    const r = a.emitHire({ employee: "Dana Silva", role: "Cyber Analyst", department: "Security", regulated: true, startDate: "2026-12-18" });
    expect(r.ok).toBe(true);
    expect(r.ref).toBe("hrms://hire/danasilva");
  });

  it("helpdesk files tickets with incrementing refs", () => {
    const h = simAdapters().helpdesk;
    expect(h.fileTicket("account", "d").ref).toBe("ticket-1001");
    expect(h.fileTicket("account", "d").ref).toBe("ticket-1002");
  });

  it("lms publish + evaluation return refs and remember state", () => {
    const l = simAdapters().lms;
    expect(l.publish("cyber-sec-101").ref).toContain("lms.sim/t/cyber-sec-101");
    l.recordEvaluation("dana", true);
    expect(l.evaluations.dana).toBe(true);
  });

  it("compliance tracker + bi publish work deterministically", () => {
    const a = simAdapters();
    a.compliance.updateTracker("dana", "completed");
    expect(a.compliance.tracker.dana).toBe("completed");
    expect(a.bi.publishDashboard("onboarding").ref).toBe("https://bi.sim/d/onboarding");
  });
});
