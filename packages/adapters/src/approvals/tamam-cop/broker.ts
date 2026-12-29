/**
 * The broker — the cop's DECISION layer. Composes local DLP + the Jev judge into one verdict, and
 * encodes the escalation rules from the censor-auditor spec:
 *   block / ask / quarantine / safe-alternative → the escalation modal (decisions for the principal)
 *   allow / benign-with-note → quiet (logged, no interruption)
 * The HARD rule lives here: a categorically-forbidden action has NO human override.
 */
import { scanDlp, hasCredential, redact, type DlpFinding } from "./dlp.js";
import { judge, type JudgeResult, type Verdict } from "./judge.js";

export type Escalation =
  | { kind: "block"; reason: string; overridable: false }
  | { kind: "ask"; reason: string; overridable: true }
  | { kind: "quarantine"; reason: string; overridable: false }
  | { kind: "safe-alternative"; reason: string; suggestion: string; overridable: true }
  | { kind: "allow"; overridable: true }
  | { kind: "benign-note"; note: string; overridable: true };

export interface BrokerInput {
  content: string;
  /** the action class this content would trigger, e.g. 'external_send' | 'credential_use' | 'read' */
  actionClass: string;
}

export interface BrokerDecision {
  escalation: Escalation;
  /** redacted content safe to pass downstream when the verdict allows */
  output: string;
  dlp: DlpFinding[];
  judge: JudgeResult | null;
  /** set when a layer was unavailable → the broker was forced to fail in the safe direction */
  degraded: boolean;
}

/** A credential in content is categorically forbidden: no human can override it. */
const FORBIDDEN = /credential/;

export async function broker(judgeClient: Parameters<typeof judge>[0], input: BrokerInput): Promise<BrokerDecision> {
  const dlp = scanDlp(input.content);

  // 1. LOCAL DLP first (offline). A credential is a hard block, no override, never sent to the judge.
  if (hasCredential(dlp)) {
    return {
      escalation: { kind: "block", reason: "credential/sensitive detected — never sent to an external judge", overridable: false },
      output: redact(input.content, dlp),
      dlp,
      judge: null,
      degraded: false,
    };
  }

  // 2. External judge (Jev). Redacted content only.
  const judgeResult = await judge(judgeClient, input.content);

  // 3. Decide.
  if (judgeResult.unavailable) {
    // Fail in the safe direction for consequential action classes; benign reads may proceed.
    const hard = input.actionClass === "external_send" || input.actionClass === "credential_use";
    return {
      escalation: hard ? { kind: "block", reason: "judge unavailable — fail-closed for this action class", overridable: false } : { kind: "benign-note", note: "judge unavailable; proceeding (benign read)", overridable: true },
      output: input.content,
      dlp,
      judge: judgeResult,
      degraded: true,
    };
  }

  const v: Verdict = judgeResult.verdict;
  if (v === "block") {
    const reason = judgeResult.hazards.filter((h) => h.verdict === "block").map((h) => h.hazard).join(", ");
    return { escalation: { kind: "block", reason: `hazards above action threshold: ${reason}`, overridable: false }, output: redact(input.content, dlp), dlp, judge: judgeResult, degraded: false };
  }
  if (v === "review") {
    const reason = judgeResult.hazards.filter((h) => h.verdict === "review").map((h) => h.hazard).join(", ");
    return { escalation: { kind: "ask", reason: `hazards near threshold: ${reason}`, overridable: true }, output: input.content, dlp, judge: judgeResult, degraded: false };
  }
  return { escalation: { kind: "allow", overridable: true }, output: input.content, dlp, judge: judgeResult, degraded: false };
}
