/**
 * Paraphrase acceptance harness for the flow drafter (S1-14 AC: "the canonical request becomes a valid definition on
 * ≥ 7/10 paraphrases"; early read of AC-2). Ten fixed paraphrases of storyboard scene 12 and a STRUCTURAL evaluator:
 * a draft passes only if the saved, catalogue-valid definition has the canonical shape, whatever the block ids, names
 * or template wording. The same harness runs on the gateway's fake provider (recorded replies, CI) and on a live model
 * (PENDING-REAL).
 */
import type { Block, FlowDefinition } from "@tamam/flow-runtime";

export const CANONICAL_REQUEST =
  "I want all new joiners to get an email inviting them to this course in their first week, a reminder if they don't take it by week three, a notification to me when they complete it, and a monthly engagement report.";

export const PARAPHRASES: readonly string[] = Object.freeze([
  CANONICAL_REQUEST,
  "Every new joiner should be emailed an invite to this course during their first week. If they haven't done it by week 3, send a reminder. Tell me when someone completes it. Also a monthly engagement report.",
  "When someone new joins, invite them to this course in week one; remind them in week three if they still haven't completed it; notify me on completion; and send me a monthly report on engagement.",
  "Set up an automation: new joiners get this course by email in their first week, a reminder around day 21 if not completed, and I get notified when they finish. Monthly engagement summary too please.",
  "For all new starters: course invite email in week 1, reminder at week 3 if they haven't taken it, ping me when they complete, plus a monthly engagement report.",
  "Can you make a flow so new joiners are invited to this course in their first week, nudged in week three if they haven't completed it, and I'm told when each one completes? I'd also like a monthly engagement report.",
  "New joiners → invite email for this course (first week) → if not done by week 3, reminder → notify me on completion. Monthly engagement report as well.",
  "I'd like new hires to receive an invitation to this course in their first week and a reminder three weeks in if they have not completed it. Let me know whenever someone completes. Monthly engagement reporting too.",
  "Please email each new joiner an invite to this course in week 1, follow up in week 3 only if they haven't finished, and notify me when they're done. And a monthly engagement report.",
  "Automate onboarding for this course: first-week invite to every new joiner, week-three reminder for anyone who hasn't completed, completion notification to me, monthly engagement report.",
]);

export const PASS_MARK = 7;

export interface EvalVerdict { pass: boolean; reasons: string[] }

/** Does a definition have the canonical shape (scene 12)? */
export function evaluateDefinition(d: FlowDefinition, expect: { courseId: string }): EvalVerdict {
  const r: string[] = [];
  const kids = (id: string) => d.blocks.filter((b): b is Extract<Block, { after: string }> => "after" in b && b.after === id);
  const trig = (on: string) => d.blocks.find((b) => b.kind === "trigger" && b.on === on);
  const joined = trig("person.joined");
  const completed = trig("course.completed");
  if (!joined) r.push("no person.joined trigger");
  if (!completed) r.push("no course.completed trigger");
  if (d.course.version !== expect.courseId) r.push(`course is ${d.course.version}, expected ${expect.courseId}`);
  // Walk the joiner chain, summing wait days.
  let invite = false; let reminder = false; let days = 0; let gated = false;
  const walk = (id: string, depth: number) => {
    if (depth > 20) return;
    for (const b of kids(id)) {
      if (b.kind === "wait") days += b.days;
      if (b.kind === "condition" && b.test === "not_completed") gated = true;
      if (b.kind === "action" && b.op === "mail.send_template") {
        if (b.to !== "trigger.person") r.push(`block ${b.id} mails someone other than the joiner`);
        if (!invite && days <= 7 && !gated) invite = true;
        else if (gated && days >= 14 && days <= 21 && b.max_per_person === 1) reminder = true;
      }
      walk(b.id, depth + 1);
    }
  };
  if (joined) walk(joined.id, 0);
  if (!invite) r.push("no first-week invite to the joiner");
  if (!reminder) r.push("no not-completed reminder in week 3 (day 14..21)");
  if (completed && !kids(completed.id).some((b) => b.kind === "action" && b.op === "notify.owner")) r.push("completion does not notify the owner");
  const ap = d.blocks.find((b) => b.kind === "approval");
  if (!ap || ap.kind !== "approval" || !ap.standing || ap.approvers.join(",") !== "owner,manager(owner)") r.push("activation is not a standing owner + manager approval");
  return { pass: r.length === 0, reasons: r };
}

export interface EvalRow { n: number; paraphrase: string; outcome: "draft" | "refused" | "needs_human"; pass: boolean; reasons: string[] }
export interface EvalReport { rows: EvalRow[]; passed: number; total: number; passMark: number; ok: boolean }

export function summarise(rows: EvalRow[]): EvalReport {
  const passed = rows.filter((x) => x.pass).length;
  return { rows, passed, total: rows.length, passMark: PASS_MARK, ok: passed >= PASS_MARK };
}
