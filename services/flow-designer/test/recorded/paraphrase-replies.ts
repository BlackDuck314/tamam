/**
 * Recorded `flow_drafter` replies for the 10 paraphrases (one array per paraphrase, consumed in order by the fake
 * provider). HAND-WRITTEN in the shape a model returns, with realistic variation (other block ids, names, wording,
 * week-3 as 14/18/21 days, a schema slip the gateway repairs, a compile slip the drafter repairs, one draft that
 * forgets the reminder). They prove the harness discriminates; they say NOTHING about real model accuracy
 * (PENDING-REAL: run the same harness against a live model behind the gateway).
 */
import { canonicalPlan } from "../../src/testing.js";
import type { FlowPlan, PlanBlock } from "../../src/plan.js";

const blk = (id: string, kind: PlanBlock["kind"], after: string | null, f: Partial<PlanBlock> = {}): PlanBlock =>
  ({ id, kind, after, on: null, days: null, test: null, op: null, template: null, ...f });
const shape = (ids: [string, string, string, string, string, string, string], days: number, names: [string, string] = ["invite", "reminder"]): PlanBlock[] => [
  blk(ids[0], "trigger", null, { on: "person.joined" }),
  blk(ids[1], "action", ids[0], { op: "mail.send_template", template: names[0] }),
  blk(ids[2], "wait", ids[1], { days }),
  blk(ids[3], "condition", ids[2], { test: "not_completed" }),
  blk(ids[4], "action", ids[3], { op: "mail.send_template", template: names[1] }),
  blk(ids[5], "trigger", null, { on: "course.completed" }),
  blk(ids[6], "action", ids[5], { op: "notify.owner" }),
];
const tpl = (names: [string, string] = ["invite", "reminder"]): FlowPlan["templates"] => ({
  [names[0]]: { subject: "Your new-joiner course, {{first_name}}", body: "Hi {{first_name}}, welcome aboard. Please take this short course in your first week: {{link}}" },
  [names[1]]: { subject: "Reminder: your course, {{first_name}}", body: "Hi {{first_name}}, a reminder to complete the course: {{link}}" },
});
const plan = (over: Partial<FlowPlan>) => JSON.stringify(canonicalPlan(over));
const REPORT = ["monthly engagement report (no report block in the catalogue)"];

export const RECORDED: string[][] = [
  // 1. canonical wording
  [plan({})],
  // 2. different ids and names, wait 14
  [plan({ name: "New joiner course invites", blocks: shape(["join", "send_inv", "wait3", "not_done", "send_rem", "done", "tell_me"], 14), templates: tpl(), unsupported: REPORT })],
  // 3. "remind them in week three" → 21 days; audience phrased differently
  [plan({ refs: { audience: "someone new joins", course: "this course", notify: "me" }, blocks: shape(["t1", "a1", "w1", "c1", "a2", "t2", "a3"], 21) })],
  // 4. first reply slips the schema (missing `unsupported`); the GATEWAY's one repair returns a valid plan
  [JSON.stringify({ ...canonicalPlan(), unsupported: undefined }), plan({ blocks: shape(["t1", "a1", "w1", "c1", "a2", "t2", "a3"], 21) })],
  // 5. "new starters", 18 days, template names changed
  [plan({ refs: { audience: "new starters", course: "this course", notify: "me" }, blocks: shape(["s1", "inv", "w", "nc", "rem", "cc", "ping"], 18, ["welcome", "nudge"]), templates: tpl(["welcome", "nudge"]) })],
  // 6. question form, notify phrased "I'm told"
  [plan({ refs: { audience: "new joiners", course: "this course", notify: "me" }, blocks: shape(["t1", "a1", "w1", "c1", "a2", "t2", "a3"], 21) })],
  // 7. first reply does not COMPILE (wait hangs off a missing block); the DRAFTER's one repair fixes it
  [plan({ blocks: shape(["t1", "a1", "w1", "c1", "a2", "t2", "a3"], 21).map((b) => (b.id === "w1" ? { ...b, after: "a0" } : b)) }), plan({})],
  // 8. "new hires", "three weeks in" → 21
  [plan({ refs: { audience: "new hires", course: "this course", notify: "me" }, blocks: shape(["hire", "a1", "w1", "c1", "a2", "t2", "a3"], 21) })],
  // 9. forgets the reminder entirely (valid flow, wrong shape → the evaluator must FAIL it)
  [plan({ blocks: shape(["t1", "a1", "w1", "c1", "a2", "t2", "a3"], 21).filter((b) => !["w1", "c1", "a2"].includes(b.id)), templates: { invite: tpl()["invite"]! } })],
  // 10. terse request, all parts present
  [plan({ name: "Onboarding: course automation", blocks: shape(["t1", "a1", "w1", "c1", "a2", "t2", "a3"], 21) })],
];

/** What the recorded set must score: 9/10 (paraphrase 9 fails on shape). */
export const RECORDED_EXPECTED = { passed: 9, failed: [9] };
