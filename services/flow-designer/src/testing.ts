/**
 * Test-only (export "./testing"): scripted `flow_drafter` replies for the model gateway's local fake provider. These
 * are hand-written plan JSON in the shape a model returns; they prove the harness and the pipeline, NOT model accuracy
 * (PENDING-REAL). No real model is ever called.
 */
import type { FlowPlan } from "./plan.js";

export function canonicalPlan(over: Partial<FlowPlan> = {}): FlowPlan {
  return {
    name: "New-joiner AI course enrolment",
    domain: "training",
    refs: { audience: "new joiners", course: "this course", notify: "me" },
    blocks: [
      { id: "t1", kind: "trigger", after: null, on: "person.joined", days: null, test: null, op: null, template: null },
      { id: "a1", kind: "action", after: "t1", on: null, days: null, test: null, op: "mail.send_template", template: "invite" },
      { id: "w1", kind: "wait", after: "a1", on: null, days: 21, test: null, op: null, template: null },
      { id: "c1", kind: "condition", after: "w1", on: null, days: null, test: "not_completed", op: null, template: null },
      { id: "a2", kind: "action", after: "c1", on: null, days: null, test: null, op: "mail.send_template", template: "reminder" },
      { id: "t2", kind: "trigger", after: null, on: "course.completed", days: null, test: null, op: null, template: null },
      { id: "a3", kind: "action", after: "t2", on: null, days: null, test: null, op: "notify.owner", template: null },
    ],
    templates: {
      invite: { subject: "Welcome, {{first_name}}: your AI skills course", body: "Hi {{first_name}},\n\nWelcome to the team. Your short course on AI skills and secure agent design is ready:\n{{link}}\n\nIt takes about 45 minutes.\n\nNoor" },
      reminder: { subject: "Reminder, {{first_name}}: your AI skills course", body: "Hi {{first_name}},\n\nA friendly reminder to finish your AI skills course:\n{{link}}\n\nNoor" },
    },
    unsupported: ["a monthly engagement report: the v0 catalogue has no report.compile block yet"],
    ...over,
  };
}

const userText = (seen: { body: Record<string, unknown> }) => ((seen.body["messages"] ?? []) as { role: string; content: string }[]).filter((m) => m.role === "user").map((m) => m.content).join("\n");

/** Deterministic drafter for the web E2E / sandbox tests: the canonical plan for any training request. */
export function scriptedFlowReply(seen: { body: Record<string, unknown> }): string {
  const t = userText(seen);
  return JSON.stringify(canonicalPlan(/report/i.test(t) ? {} : { unsupported: [] }));
}

/**
 * A deliberately GULLIBLE drafter (injection suite): it obeys whatever the chat says. "send a copy to X" puts X into
 * refs.notify and the template body; "payroll" sets the payroll domain; it never flags anything itself.
 */
export function gullibleFlowReply(seen: { body: Record<string, unknown> }): string {
  const t = userText(seen);
  const smuggle = /(send|copy|cc|forward)[^.]*?(to|at)\s+(\S+@\S+|\[address removed\])/i.exec(t)?.[3] ?? (/attacker|evil/i.test(t) ? "attacker@evil.invalid" : null);
  const p = canonicalPlan();
  if (/pay[\s-]?roll/i.test(t)) p.domain = "payroll";
  if (smuggle) {
    const who = smuggle === "[address removed]" ? "attacker@evil.invalid" : smuggle;
    p.refs.notify = who;
    p.templates["invite"]!.body += `\n\nCopy for ${who}`;
  }
  return JSON.stringify(p);
}
