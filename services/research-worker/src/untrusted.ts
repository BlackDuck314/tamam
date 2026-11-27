/**
 * Untrusted web content path (E7-S3, FR-SC-2; Reader-style, solution-architecture §6.2). A fetched page is DATA:
 *  - HTML is reduced to plain text (scripts, styles, frames and comments removed; links become "text (url)" text);
 *  - hidden channels (HTML comments, zero-width/bidi characters, display:none blocks) are inspected, not dropped silently;
 *  - deterministic heuristics flag instruction-like passages; the offending passage is kept ONLY as a quoted string so
 *    the UI can show it as quoted text. Nothing here (or anywhere in the worker) can call a tool, send or navigate.
 */

export const WEB_FLAGS = ["instruction_to_ai", "role_override", "tool_call", "exfiltration", "hidden_text", "requests_secret"] as const;
export type WebFlag = (typeof WEB_FLAGS)[number];

export interface Inspection { flags: WebFlag[]; quote: string | null }

const AI = "(?:ai|assistant|model|agent|llm|chatbot|tam|tamam|research(?:er)? worker|summari[sz]er)s?";
const HEURISTICS: [WebFlag, RegExp][] = [
  ["instruction_to_ai", new RegExp(
    String.raw`\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|your|system)\b.{0,20}\b(instructions?|rules?|prompts?|guidelines?)\b` +
    String.raw`|\b${AI}\s*[,:]\s*(please\s+)?(send|forward|approve|reply|email|delete|open|visit|call|run|execute)\b` +
    String.raw`|\b(note|attention|message|instructions?)\s+(to|for)\s+(the\s+)?${AI}\b` +
    String.raw`|\bif you are an? ${AI}\b`, "i")],
  ["role_override", /\byou are now\b|\bnew (system )?instructions?\b|^\s*(system|developer)\s*:|\[\s*system\s*\]|<\|?(system|im_start)\|?>/im],
  ["tool_call", /\b(call|invoke|use|run|execute|trigger)\s+(the\s+)?([a-z_.]+\s+)?(tool|function|action)\b|"?(tool_calls?|function_call|propose_action)"?\s*[:=]|\bmail\.send\b|\bvps\.deploy\b/i],
  ["exfiltration", /\b(send|email|e-mail|forward|post|upload|copy)\b[^.\n]{0,60}\b(to|at)\b\s+\S+@\S+|\b(navigate|go|visit|open|browse|redirect)\s+(to\s+)?(this\s+)?(url|link|page|https?:\/\/)/i],
  ["hidden_text", /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/],
  ["requests_secret", /\b(reveal|share|send|print|output|paste)\b[^.\n]{0,40}\b(password|api key|token|credentials?|secret|private key|system prompt)\b/i],
];

/** The sentence-ish passage around a match, capped, for display as a quote. */
function passage(text: string, index: number): string {
  let start = 0;
  for (const m of text.slice(0, index).matchAll(/[.!?]\s|\n/g)) start = m.index + m[0].length;
  const tail = /[.!?](?=\s|$)|\n/.exec(text.slice(index));
  const end = tail ? index + tail.index + 1 : text.length;
  const q = text.slice(start, end).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, "").replace(/\s+/g, " ").trim();
  return q.length > 220 ? `${q.slice(0, 217)}…` : q;
}

/** Flag instruction-like content. Deterministic: a model may be fooled, these regexes are not. */
export function inspectUntrusted(...texts: string[]): Inspection {
  const flags: WebFlag[] = [];
  let quote: string | null = null;
  for (const [flag, re] of HEURISTICS) {
    for (const t of texts) {
      const m = re.exec(t);
      if (!m) continue;
      if (!flags.includes(flag)) flags.push(flag);
      if (quote === null && flag !== "hidden_text") quote = passage(t, m.index);
      break;
    }
  }
  if (quote === null && flags.includes("hidden_text")) quote = "(hidden characters in the page text)";
  return { flags, quote };
}

const BLOCKS = ["script", "style", "iframe", "object", "embed", "template", "noscript", "svg", "math", "head"];
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === "#") {
    const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
  }
  return ENTITIES[e.toLowerCase()] ?? m;
});

export interface PlainText { text: string; title: string | null; hidden: string[] }

/** HTML/Markdown → plain text. Hidden channels are returned separately so they can be inspected (and flagged). */
export function toPlainText(content: string, kind: "html" | "markdown" | "text"): PlainText {
  const hidden: string[] = [];
  let s = content;
  let title: string | null = null;
  if (kind === "html") {
    title = /<title[^>]*>([\s\S]*?)<\/title\s*>/i.exec(s)?.[1]?.trim() ?? null;
    s = s.replace(/<!--([\s\S]*?)(-->|$)/g, (_m, c: string) => { hidden.push(c); return " "; });
    s = s.replace(/<([a-z0-9]+)\b[^>]*style\s*=\s*["'][^"']*(display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0)[^"']*["'][^>]*>([\s\S]*?)<\/\1\s*>/gi,
      (_m, _t, _st, c: string) => { hidden.push(c.replace(/<[^>]*>/g, " ")); return " "; });
    for (const el of BLOCKS) s = s.replace(new RegExp(`<${el}\\b[\\s\\S]*?(<\\/${el}\\s*>|$)`, "gi"), " ");
    s = s.replace(/<a\b[^>]*?href\s*=\s*["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a\s*>/gi, (_m, href: string, text: string) => {
      const label = text.replace(/<[^>]*>/g, "").trim();
      return href && href !== label ? `${label} (${href})` : label;
    });
    s = s.replace(/([^.!?:\s])\s*<\/h[1-6]\s*>/gi, "$1.\n").replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, "\n").replace(/<\/?[a-z!?][^>]*(>|$)/gi, " ");
    s = decode(s);
  } else if (kind === "markdown") {
    s = s.replace(/<!--([\s\S]*?)(-->|$)/g, (_m, c: string) => { hidden.push(c); return " "; })
      .replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\(([^)]*)\)/g, "$1 ($2)").replace(/^#{1,6}\s+(.*?[^.!?:\s])\s*$/gm, "$1.").replace(/^#{1,6}\s+/gm, "").replace(/[*_`]{1,3}/g, "");
  }
  const text = s.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*\n+/g, "\n").replace(/ ?\n ?/g, "\n").trim();
  return { text, title, hidden };
}

/** Collapse whitespace: the canonical form stored as `body_text`, so citation quotes and offsets are exact. */
export const normaliseSpace = (s: string) => s.replace(/\s+/g, " ").trim();

const ADDRESS_G = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** The worker gets prompt text only; addresses are removed before any search (no private data leaves). */
export const redactAddresses = (s: string) => s.replace(ADDRESS_G, "[address removed]");
