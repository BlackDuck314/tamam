import { describe, it, expect } from "vitest";
import { isTrusted, canPromote, isValidTier } from "../src/kernel.js";

describe("brain kernel trust semantics", () => {
  it("isTrusted only when not quarantined and tier >= 1", () => {
    expect(isTrusted({ tier: 0, quarantine: false })).toBe(false); // agent-proposed
    expect(isTrusted({ tier: 1, quarantine: false })).toBe(true);  // human-confirmed
    expect(isTrusted({ tier: 2, quarantine: false })).toBe(true);  // promoted
    expect(isTrusted({ tier: 2, quarantine: true })).toBe(false);  // quarantined
  });

  it("canPromote enforces the 0->1 needs-human, demotion-separate rule", () => {
    expect(canPromote(0, 1, "dante").ok).toBe(true);
    expect(canPromote(0, 1, "").ok).toBe(false);
    expect(canPromote(1, 2, "dante").ok).toBe(true);
    expect(canPromote(2, 1, "dante").ok).toBe(false); // demotion
    expect(canPromote(1, 1, "dante").ok).toBe(true);  // no-op confirm
  });

  it("rejects non-existent tiers", () => {
    expect(isValidTier(3)).toBe(false);
    expect(canPromote(0, 3 as any, "dante").ok).toBe(false);
  });
});
