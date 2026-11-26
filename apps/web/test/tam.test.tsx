/**
 * S1-10 dock stream (FR-WS-4, INV-9): every runtime-streamed item renders only as a generative spec; done/gold comes
 * only from the Verifier event for the open thread; the reducer is pure and bounded.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GenRender, validateSpec } from "../src/registry/generative/index.js";
import { EMPTY_TAM, avatarFor, itemSpec, reduceTam, type StreamEvent, type TamView } from "../src/tam/tamStream.js";

const run = (events: StreamEvent[], from: TamView = EMPTY_TAM) => events.reduce(reduceTam, from);
const turn: StreamEvent[] = [
  { type: "snapshot", state: "idle", suggestions: {}, verified: {} },
  { type: "state", threadId: "thr_a", state: "thinking" },
  { type: "token", threadId: "thr_a", text: "I'll prepare the welcome email. " },
  { type: "token", threadId: "thr_a", text: "Nothing is sent until you approve it." },
  { type: "state", threadId: "thr_a", state: "working" },
  { type: "component", threadId: "thr_a", spec: { component: "GenPlan", props: { steps: [{ title: "Draft", mode: "email" }] } } },
  { type: "proposal", threadId: "thr_a", decisionId: "dec_1", outcome: "require_approval", ruleId: "R-MAIL-001", summary: "Email Karim", reason: "A person approves this.", approvers: ["per_noor"] },
  { type: "suggestion", threadId: "thr_a", spec: { component: "GenSuggestion", props: { title: "Next: send", rationale: "r", actions: [{ type: "navigate", label: "Open email", target: "open-mode:email" }] } } },
  { type: "state", threadId: "thr_a", state: "idle" },
  { type: "end", threadId: "thr_a", reason: "complete" },
];

describe("reduceTam", () => {
  it("joins token runs into one text item, keeps components and proposals per thread, and the suggestion per thread", () => {
    const v = run(turn);
    expect(v.connected).toBe(true);
    expect(v.items["thr_a"]!.map((i) => i.kind)).toEqual(["text", "spec", "proposal"]);
    expect(v.items["thr_a"]![0]).toEqual({ kind: "text", text: "I'll prepare the welcome email. Nothing is sent until you approve it." });
    expect(Object.keys(v.suggestions)).toEqual(["thr_a"]);
    expect(v.state).toBe("idle");
  });
});

describe("INV-9: everything streamed renders through the generative registry", () => {
  it("each dock item is a valid generative spec; a proposal is explanatory text, never a control", () => {
    const v = run(turn);
    for (const i of v.items["thr_a"]!) expect(validateSpec(itemSpec(i))).toMatchObject({ ok: true });
    const html = renderToStaticMarkup(<GenRender spec={itemSpec(v.items["thr_a"]![2]!)} />);
    expect(html).toContain("needs approval (R-MAIL-001)");
    expect(html).toContain('data-registry="generative"');
    expect(html).not.toMatch(/<button|<form|fx-approval/);
  });
  it("a control component smuggled into the stream is not shown", () => {
    const v = run([{ type: "component", threadId: null, spec: { component: "FxApprovalFrame", props: { approval: { id: "apv_x" } } } }]);
    const html = renderToStaticMarkup(<GenRender spec={itemSpec(v.items["_dock"]![0]!)} />);
    expect(html).toMatch(/not in generative registry/);
    expect(html).not.toMatch(/<button/);
  });
});

describe("avatar: done only from the Verifier event", () => {
  const base = { rolodex: false, homeSuggestion: false, threadLive: false };
  it("thinking/working follow the stream for the open thread; a suggestion waits for you", () => {
    expect(avatarFor(run(turn.slice(0, 2)), { ...base, threadId: "thr_a" })).toBe("thinking");
    expect(avatarFor(run(turn.slice(0, 5)), { ...base, threadId: "thr_a" })).toBe("working");
    expect(avatarFor(run(turn.slice(0, 5)), { ...base, threadId: "thr_b" })).toBe("idle");
    expect(avatarFor(run(turn), { ...base, threadId: "thr_a" })).toBe("waiting");
  });
  it("no runtime event makes it gold; the api's verified event for THIS thread does", () => {
    const v = run(turn);
    expect(avatarFor(v, { ...base, threadId: "thr_a" })).not.toBe("done");
    const done = reduceTam(v, { type: "verified", threadId: "thr_a", label: "email sent and verified", evidenceSeq: 42, opId: "op_1" });
    expect(avatarFor(done, { ...base, threadId: "thr_a" })).toBe("done");
    expect(avatarFor(done, { ...base, threadId: "thr_b" })).not.toBe("done");
    // A forged runtime state "done" is not a TamView state and is ignored by the avatar.
    const forged = reduceTam(v, { type: "state", threadId: "thr_a", state: "done" as never });
    expect(avatarFor(forged, { ...base, threadId: "thr_a" })).not.toBe("done");
  });
});
