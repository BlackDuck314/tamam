/**
 * Deterministic citation post-check (E7-S2). The model's note is not trusted to cite honestly, so after the gateway:
 *  1. every block is split into sentences; each sentence becomes one stored block;
 *  2. a citation counts only if its ref is one of the PINNED, in-scope sources given to the drafter, its quote occurs
 *     VERBATIM (whitespace-normalised) in that source's stored text (→ start/end offsets), and the quote supports the
 *     sentence (≥ 2 shared content words, or the sentence is short and shares ≥ 1);
 *  3. a factual sentence with no valid citation is marked `uncited`. Questions and headings are not factual claims.
 * Citations whose quote itself looks like an instruction are kept (they are true quotes) but carry flags, so the UI
 * shows them flagged and as quoted text only.
 */
import { inspectUntrusted, normaliseSpace, type WebFlag } from "@tamam/research-worker";
import type { NoteDraft } from "./drafter.js";

export interface CheckSource { ref: string; id: string; bodyText: string }
export interface CheckedCitation { sourceId: string; quote: string; start: number; end: number; flags: WebFlag[] }
export interface CheckedBlock { text: string; uncited: boolean; citations: CheckedCitation[] }
export interface CheckedNote {
  blocks: CheckedBlock[];
  uncitedCount: number;
  findings: { text: string; sourceIds: string[] }[];
  /** Citations the check threw away, with the reason (for the audit record). */
  rejected: { ref: string; reason: "not_pinned" | "quote_not_in_source" | "does_not_support" }[];
}

const STOP = new Set("the and for with that this from are was were has have had not but its their they them than then into onto over also more most such each only should would could which what when where who whom will shall been being about".split(" "));
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9][a-z0-9'-]{3,}/g) ?? []).filter((w) => !STOP.has(w)));

export function splitSentences(text: string): string[] {
  const t = normaliseSpace(text);
  if (!t) return [];
  return (t.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [t]).map((s) => s.trim()).filter(Boolean);
}

export const isFactual = (s: string) => !/[?:]$/.test(s) && words(s).size >= 2;

function supports(quote: string, sentence: string): boolean {
  const q = words(quote);
  const shared = [...words(sentence)].filter((w) => q.has(w)).length;
  return shared >= 2 || (shared >= 1 && words(sentence).size <= 3);
}

export function checkNote(draft: NoteDraft, sources: CheckSource[]): CheckedNote {
  const byRef = new Map(sources.map((s) => [s.ref, s]));
  const rejected: CheckedNote["rejected"] = [];
  const blocks: CheckedBlock[] = [];
  for (const b of draft.blocks) {
    // Resolve the block's citations once: pinned + verbatim.
    const resolved: CheckedCitation[] = [];
    for (const c of b.citations) {
      const src = byRef.get(c.source);
      if (!src) { rejected.push({ ref: c.source, reason: "not_pinned" }); continue; }
      const quote = normaliseSpace(c.quote).replace(/^["“']|["”']$/g, "").replace(/…$/, "");
      const start = quote ? src.bodyText.indexOf(quote) : -1;
      if (start < 0) { rejected.push({ ref: c.source, reason: "quote_not_in_source" }); continue; }
      resolved.push({ sourceId: src.id, quote, start, end: start + quote.length, flags: inspectUntrusted(quote).flags });
    }
    for (const sentence of splitSentences(b.text)) {
      const factual = isFactual(sentence);
      const cites = resolved.filter((c) => supports(c.quote, sentence));
      if (factual && resolved.length && !cites.length) rejected.push(...resolved.map((c) => ({ ref: sources.find((s) => s.id === c.sourceId)!.ref, reason: "does_not_support" as const })));
      blocks.push({ text: sentence, uncited: factual && cites.length === 0, citations: cites });
    }
  }
  const findings = draft.findings.flatMap((f) => {
    const ids = [...new Set(f.sources.map((r) => byRef.get(r)?.id).filter((x): x is string => !!x))];
    return ids.length ? [{ text: normaliseSpace(f.text), sourceIds: ids }] : [];
  });
  return { blocks, uncitedCount: blocks.filter((b) => b.uncited).length, findings, rejected };
}
