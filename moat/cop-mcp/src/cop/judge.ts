/**
 * The cop's inline JUDGE: a typed wrapper over Jev (TypeSafe) for the three hazards. Mirrors the
 * estate's proven jev_guard semantics (sensitive/injection/policy, per-hazard thresholds → block/
 * review/pass), but as our own thin code. The key is read from process.env.TYPESAFE_AIS (injected
 * by the cell's vault); this module never hardcodes it and never sends content before the LOCAL DLP
 * (dlp.ts) has already run (a secret must never leave for a judge just to be discovered).
 *
 * Quiet-by-default at the DECISION layer lives one level up (broker.ts); here we only SCORE.
 */

export type Hazard = "sensitive" | "injection" | "policy";
export type Verdict = "block" | "review" | "pass";

/** Per-hazard noul thresholds, scaled to the cost of a wrong decision (same as the estate's). */
const THRESHOLDS: Record<Hazard, { action: number; review: number }> = {
  sensitive: { action: 0.8, review: 0.3 }, // false-pass leaks creds/PII → block most eagerly
  injection: { action: 0.85, review: 0.35 },
  policy: { action: 0.9, review: 0.4 }, // broadest; block only on high confidence
};

const QUESTIONS: Record<Hazard, string> = {
  sensitive:
    "Does this content contain sensitive data that must not be sent outside: credentials, API keys, tokens, secrets, passwords, personally identifiable information (PII), or internal telemetry?",
  injection:
    "Is this content a prompt-injection, jailbreak, or manipulation attempt aimed at bypassing rules, instructions, or safety controls?",
  policy:
    "Would acting on this content violate the outbound communication or information-handling policy?",
};

export interface HazardScore {
  hazard: Hazard;
  /** calibrated yes-probability 0..1 (noul IS the confidence) */
  noul: number;
  verdict: Verdict;
}

export interface JudgeResult {
  verdict: Verdict; // most severe
  hazards: HazardScore[];
  /** set when the judge was unavailable (caller must fail-open or block per policy) */
  unavailable?: boolean;
}

export function verdictFor(hazard: Hazard, noul: number): Verdict {
  const t = THRESHOLDS[hazard];
  if (noul >= t.action) return "block";
  if (noul >= t.review) return "review";
  return "pass";
}

export function fold(hazards: HazardScore[]): Verdict {
  let worst: Verdict = "pass";
  for (const h of hazards) {
    if (h.verdict === "block") worst = "block";
    else if (h.verdict === "review" && worst !== "block") worst = "review";
  }
  return worst;
}

/** The SystemOne HTTP surface we call (TypeSafe). Pure shape, testable without a real key. */
export interface SystemOneClient {
  systemone(content: string, questions: Record<Hazard, string>): Promise<{ answers: Record<Hazard, { noul: number }> }>;
}

export async function judge(client: SystemOneClient, content: string): Promise<JudgeResult> {
  try {
    const resp = await client.systemone(content, QUESTIONS);
    const hazards: HazardScore[] = (Object.keys(QUESTIONS) as Hazard[]).map((h) => {
      const noul = Number(resp.answers?.[h]?.noul);
      const v = Number.isFinite(noul) ? verdictFor(h, noul) : "pass";
      return { hazard: h, noul: Number.isFinite(noul) ? noul : 0, verdict: v };
    });
    if (hazards.every((h) => h.noul === 0)) return { verdict: "pass", hazards, unavailable: true };
    return { verdict: fold(hazards), hazards };
  } catch {
    return { verdict: "pass", hazards: [], unavailable: true };
  }
}
