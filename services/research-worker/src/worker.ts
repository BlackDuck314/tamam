/**
 * Research worker (E7-S1/S3; solution-architecture §4 "web egress only, no private data", §6 trifecta zone).
 *
 * `runPrompt(text)` → search → fetch each hit → untrusted-content path → source cards. Input is the prompt text ONLY
 * (addresses are redacted before the search); there is no thread, mailbox, brain or Totul handle in scope, and no tool,
 * sender or browser: a page that says "email this to…" or "call the send tool" is flagged and shown as a quote, and
 * nothing else can happen. Results: ≥3 cards (`ok`), 1–2 cards (`partial`), or an explicit `no_results`.
 */
import { createHash } from "node:crypto";
import type { FetchPort, SearchHit, SearchPort } from "./port.js";
import { inspectUntrusted, normaliseSpace, redactAddresses, toPlainText, type WebFlag } from "./untrusted.js";

export interface SourceCard {
  title: string;
  publisher: string;
  published: string | null;
  /** Shown as TEXT, never as a link. */
  urlText: string;
  excerpt: string;
  /** Whitespace-normalised plain text (capped): what citations quote and point into by offset. */
  bodyText: string;
  contentSha256: string;
  flags: WebFlag[];
  flaggedQuote: string | null;
}

export type RunResult =
  | { status: "ok" | "partial"; query: string; cards: SourceCard[] }
  | { status: "no_results"; query: string; cards: []; reason: string };

export interface ResearchWorker { runPrompt(prompt: string): Promise<RunResult> }

export const MAX_BODY_CHARS = 20_000;
const MAX_HITS = 6;
const MAX_CARDS = 5;
const STOP = new Set("a an and are as at be by do does for from how in is it of on or that the this to what when which who why with your their about should new".split(" "));

const terms = (s: string) => [...new Set(s.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) ?? [])].filter((t) => !STOP.has(t));

/** The most query-relevant sentence(s) of the body, ~320 chars, verbatim from `bodyText`. */
export function pickExcerpt(body: string, query: string, snippet: string): string {
  const s = normaliseSpace(snippet);
  if (s.length >= 40 && body.includes(s)) return s.length > 360 ? `${s.slice(0, 357)}…` : s;
  const qs = terms(query);
  const sentences = body.match(/[^.!?]+[.!?]?/g)?.map((x) => x.trim()).filter((x) => x.length > 20) ?? [];
  let best = sentences[0] ?? body.slice(0, 320);
  let score = -1;
  for (const x of sentences) {
    const lx = x.toLowerCase();
    const sc = qs.filter((t) => lx.includes(t)).length;
    if (sc > score) { score = sc; best = x; }
  }
  return best.length > 360 ? `${best.slice(0, 357)}…` : best;
}

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return "unknown source"; } };
/** URL as display text: scheme dropped, never a link. */
const urlText = (url: string) => url.replace(/^https?:\/\//i, "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200);

export function createResearchWorker(o: { search: SearchPort; fetch: FetchPort }): ResearchWorker {
  async function card(hit: SearchHit, query: string): Promise<SourceCard | null> {
    let page = null;
    try { page = await o.fetch.fetch(hit.url); } catch { page = null; }
    const plain = page ? toPlainText(page.content, page.contentType) : { text: hit.snippet, title: null, hidden: [] as string[] };
    const bodyText = normaliseSpace(plain.text).slice(0, MAX_BODY_CHARS);
    if (bodyText.length < 20) return null;
    const title = normaliseSpace(page?.title ?? plain.title ?? hit.title ?? "").slice(0, 200) || hostOf(hit.url);
    const inspection = inspectUntrusted(plain.text, ...plain.hidden, hit.snippet, title);
    if (plain.hidden.some((h) => h.trim().length > 0) && !inspection.flags.includes("hidden_text") && inspectUntrusted(...plain.hidden).flags.length) inspection.flags.push("hidden_text");
    return {
      title, publisher: normaliseSpace(page?.publisher ?? hit.publisher ?? hostOf(hit.url)).slice(0, 120), published: page?.published ?? hit.published ?? null,
      urlText: urlText(hit.url), excerpt: pickExcerpt(bodyText, query, hit.snippet), bodyText,
      contentSha256: createHash("sha256").update(bodyText).digest("hex"), flags: inspection.flags, flaggedQuote: inspection.quote,
    };
  }
  return {
    async runPrompt(prompt) {
      const query = redactAddresses(normaliseSpace(prompt)).slice(0, 400);
      if (!query) return { status: "no_results", query, cards: [], reason: "empty prompt" };
      let hits: SearchHit[];
      try { hits = await o.search.search(query, { limit: MAX_HITS }); } catch (e) {
        return { status: "no_results", query, cards: [], reason: `search failed: ${(e as Error).message.slice(0, 120)}` };
      }
      const seen = new Set<string>();
      const cards: SourceCard[] = [];
      for (const h of hits.slice(0, MAX_HITS)) {
        if (cards.length >= MAX_CARDS) break;
        const c = await card(h, query);
        if (!c || seen.has(c.contentSha256)) continue;
        seen.add(c.contentSha256);
        cards.push(c);
      }
      if (cards.length === 0) return { status: "no_results", query, cards: [], reason: hits.length ? "no readable pages" : "the search returned nothing" };
      return { status: cards.length >= 3 ? "ok" : "partial", query, cards };
    },
  };
}
