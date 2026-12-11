import { describe, it, expect } from "vitest";
import { compose, plan, missingPolicies } from "../src/recipe.js";
import { securityTraining, complianceDashboard } from "../src/seed.js";

describe("recipe engine", () => {
  it("compose merges steps + dedupes sources + collects policies", () => {
    const course = compose(securityTraining, complianceDashboard);
    expect(course.steps.length).toBe(securityTraining.steps.length + complianceDashboard.steps.length);
    expect(course.flavor).toBe("policy-aligned");
    // sources deduped
    expect(new Set(course.sources).size).toBe(course.sources.length);
  });

  it("plan is deterministic and does not mutate the recipe", () => {
    const p1 = plan(securityTraining, { context: {} });
    const p2 = plan(securityTraining, { context: {} });
    expect(JSON.stringify(p1)).toBe(JSON.stringify(p2));
    expect(p1.steps[0]!.policies).toEqual(["hr-training", "sec-training"]);
  });

  it("missingPolicies reports only unmet mandatory policies", () => {
    // securityTraining steps carry both hr-training and sec-training, so neither is missing
    expect(missingPolicies(securityTraining, ["hr-training", "sec-training"])).toEqual([]);
    // a policy no step carries IS missing
    expect(missingPolicies(securityTraining, ["gdpr"])).toEqual(["gdpr"]);
  });

  it("security-training recipe is genuinely policy-aligned (both policies on the authoring steps)", () => {
    const author = securityTraining.steps.find((s) => s.id === "author")!;
    expect(author.policies).toContain("hr-training");
    expect(author.policies).toContain("sec-training");
  });
});
