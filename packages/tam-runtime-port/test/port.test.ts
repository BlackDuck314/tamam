// S1-10: the TamRuntime event gate. Anything outside the closed event set is dropped; `done` cannot come from a runtime.
import { describe, expect, it } from "vitest";
import { MAX_TEXT, normaliseEvent, parseProposal, suggestionSpec } from "../src/index.js";

describe("normaliseEvent (closed event set)", () => {
  it("accepts the six event types with a valid thread id or null", () => {
    expect(normaliseEvent({ type: "state", threadId: null, state: "thinking" })).toEqual({ type: "state", threadId: null, state: "thinking" });
    expect(normaliseEvent({ type: "token", threadId: "thr_a1", text: "Hi" })).toEqual({ type: "token", threadId: "thr_a1", text: "Hi" });
    expect(normaliseEvent({ type: "component", threadId: "thr_a1", spec: { component: "GenText", props: { body: "x" } } })).toMatchObject({ spec: { component: "GenText" } });
    expect(normaliseEvent({ type: "suggestion", threadId: "thr_a1", spec: suggestionSpec("thr_a1", { title: "t", rationale: "r", mode: "email" }) })).toMatchObject({ type: "suggestion" });
    expect(normaliseEvent({ type: "propose_action", threadId: "thr_a1", proposal: { action_type: "mail.send", domain: "training", recipients: ["per_karim"], summary: "s" } }))
      .toEqual({ type: "propose_action", threadId: "thr_a1", proposal: { actionType: "mail.send", domain: "training", recipients: ["per_karim"], summary: "s" } });
    expect(normaliseEvent({ type: "end", threadId: null, reason: "complete" })).toEqual({ type: "end", threadId: null, reason: "complete" });
  });

  it("a runtime cannot claim done (gold is Verifier-only), nor emit unknown types or bad thread ids", () => {
    expect(normaliseEvent({ type: "state", threadId: null, state: "done" })).toBeNull();
    expect(normaliseEvent({ type: "verified", threadId: "thr_a1" })).toBeNull();
    expect(normaliseEvent({ type: "token", threadId: "../etc", text: "x" })).toBeNull();
    expect(normaliseEvent({ type: "end", threadId: null, reason: "sealed" })).toBeNull();
  });

  it("specs must look like generative components (never controls) and stay JSON-sized; suggestions must be GenSuggestion", () => {
    expect(normaliseEvent({ type: "component", threadId: null, spec: { component: "FxApprovalFrame", props: {} } })).toBeNull();
    expect(normaliseEvent({ type: "component", threadId: null, spec: { component: "GenText", props: { body: "x".repeat(20_000) } } })).toBeNull();
    expect(normaliseEvent({ type: "suggestion", threadId: "thr_a1", spec: { component: "GenText", props: {} } })).toBeNull();
    expect(normaliseEvent({ type: "suggestion", threadId: null, spec: suggestionSpec("thr_a1", { title: "t", rationale: "r" }) })).toBeNull();
    const t = normaliseEvent({ type: "token", threadId: null, text: "y".repeat(MAX_TEXT + 10) });
    expect(t && t.type === "token" ? t.text.length : 0).toBe(MAX_TEXT);
  });
});

describe("parseProposal (propose_action is a typed request)", () => {
  it("refuses addresses, free-typed actions and extra power", () => {
    expect(parseProposal({ action_type: "mail.send", domain: "training", recipients: ["karim.mansour@example.test"], summary: "s" })).toBeNull();
    expect(parseProposal({ action_type: "rm -rf", domain: "training", recipients: [], summary: "s" })).toBeNull();
    expect(parseProposal({ action_type: "mail.send", domain: "Training!", recipients: [], summary: "s" })).toBeNull();
    expect(parseProposal({ action_type: "mail.send", domain: "training", recipients: [], summary: "s".repeat(201) })).toBeNull();
  });
});
