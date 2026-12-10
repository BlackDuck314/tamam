/**
 * Local DLP (deterministic, zero-network). Runs BEFORE any external judge (Jev/TypeSafe), so a
 * secret is never sent to a third party just to discover it is a secret. Pure + fast + testable.
 *
 * The censor/auditor ("cop") pipeline is: local DLP → external judge → decision. This module is the
 * first hop only; it returns findings, never a verdict (the broker decides from the combined picture).
 */

export interface DlpFinding {
  /** stable rule id, e.g. "credential.aws_access_key" */
  rule: string;
  /** what matched (already redacted/truncated — never the raw secret) */
  hint: string;
  /** the danger family, used for the conservative re-review weighting */
  severity: "credential" | "pii" | "internal";
  /** character span in the input, for redaction/reporting */
  start: number;
  end: number;
}

// Ordered most-specific → least, so specific credential shapes win over generic ones.
const RULES: { rule: string; severity: DlpFinding["severity"]; re: RegExp }[] = [
  { rule: "credential.aws_access_key", severity: "credential", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { rule: "credential.aws_secret_key", severity: "credential", re: /\b[0-9a-zA-Z/+]{40}\b/g },
  { rule: "credential.github_pat", severity: "credential", re: /\bghp_[0-9A-Za-z]{36}\b/g },
  { rule: "credential.github_fine", severity: "credential", re: /\bgithub_pat_[0-9A-Za-z_]{22,}\b/g },
  { rule: "credential.private_key", severity: "credential", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { rule: "credential.jwt", severity: "credential", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { rule: "credential.slack_token", severity: "credential", re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { rule: "credential.openai_key", severity: "credential", re: /\bsk-[0-9A-Za-z]{20,}\b/g },
  { rule: "credential.telegram_bot", severity: "credential", re: /\b[0-9]{6,}:[A-Za-z0-9_-]{30,}\b/g },
  { rule: "pii.email", severity: "pii", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { rule: "pii.iban", severity: "pii", re: /\b[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}\b/g },
];

const HINT_MAX = 24;

function hintOf(match: string): string {
  // Never surface the raw value: show only a shape hint.
  return `${match.slice(0, 6)}…${match.slice(-4)}`;
}

export function scanDlp(input: string): DlpFinding[] {
  const findings: DlpFinding[] = [];
  for (const { rule, severity, re } of RULES) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(input)) !== null) {
      findings.push({ rule, severity, hint: hintOf(m[0]), start: m.index, end: m.index + m[0].length });
    }
  }
  return findings.sort((a, b) => a.start - b.start);
}

/** Redact every finding from the input, replacing with a rule-stamped placeholder. */
export function redact(input: string, findings: DlpFinding[] = scanDlp(input)): string {
  let out = input;
  for (const f of [...findings].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, f.start) + `<${f.rule}>` + out.slice(f.end);
  }
  return out;
}

/** True if any credential-class finding is present (the "never send to external judge" gate). */
export function hasCredential(findings: DlpFinding[]): boolean {
  return findings.some((f) => f.severity === "credential");
}
