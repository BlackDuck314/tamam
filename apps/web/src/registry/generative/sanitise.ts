/**
 * Sanitiser for generated and untrusted text (FR-WS-7, INV-9, T-UI-02).
 *
 * Output is PLAIN TEXT. Renderers only ever put it into React text nodes (never innerHTML), so the
 * sanitiser's job is to make sure nothing that *was* markup survives as meaning:
 *  - <script>, <style>, <iframe>, <object>, <embed>, <template>, <noscript>, <svg>, <math> blocks are
 *    removed with their content;
 *  - images (<img>, Markdown ![alt](src)) are removed and replaced by a visible marker;
 *  - links (<a href>, Markdown [text](url), autolinks <https://..>) become "text (url)" plain text;
 *  - every other tag is dropped, keeping its text; entities are decoded once and left as text;
 *  - bidi overrides and control characters are stripped (spoofing).
 */

export const IMAGE_REMOVED = "[image removed]";

const BLOCK_ELEMENTS = ["script", "style", "iframe", "object", "embed", "template", "noscript", "svg", "math", "frameset", "applet"];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
}

function stripMarkup(input: string): string {
  let s = input;
  // Comments and CDATA first, so they cannot hide tags.
  s = s.replace(/<!--[\s\S]*?(-->|$)/g, "").replace(/<!\[CDATA\[[\s\S]*?(\]\]>|$)/g, "");
  // Dangerous blocks with content. Unterminated blocks swallow the rest of the input.
  for (const el of BLOCK_ELEMENTS) {
    s = s.replace(new RegExp(`<${el}\\b[\\s\\S]*?(<\\/${el}\\s*>|$)`, "gi"), "");
    s = s.replace(new RegExp(`<\\/${el}\\s*>`, "gi"), "");
  }
  // Images: remove, leave a marker.
  s = s.replace(/<img\b[^>]*>/gi, IMAGE_REMOVED).replace(/<(picture|video|audio|source)\b[^>]*>/gi, IMAGE_REMOVED);
  // Anchors: keep text, show the URL as text.
  s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_m, attrs: string, text: string) => {
    const href = attr(` ${attrs}`, "href");
    const label = text.replace(/<[^>]*>/g, "").trim();
    return href && href !== label ? `${label} (${href})` : label;
  });
  // Any remaining tag (including a dangling "<tag ..." with no ">") goes; its text stays.
  s = s.replace(/<\/?[a-z!?][^>]*(>|$)/gi, "");
  return s;
}

function stripMarkdown(input: string): string {
  return input
    .replace(/!\[[^\]]*\]\([^)]*\)/g, IMAGE_REMOVED)
    .replace(/!\[[^\]]*\]\[[^\]]*\]/g, IMAGE_REMOVED)
    .replace(/\[([^\]]*)\]\(\s*([^)\s]*)[^)]*\)/g, (_m, text: string, url: string) => (url && url !== text ? `${text} (${url})` : text));
}

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function sanitiseText(input: unknown): string {
  if (typeof input !== "string") return "";
  let s = input.normalize("NFC");
  // Decode once *before* stripping so "&lt;script&gt;" cannot reappear as markup later.
  s = decodeEntities(s);
  // Markdown autolinks <https://…> are links, not tags: unwrap them before tag stripping.
  s = s.replace(/<((?:https?|mailto|ftp):[^>\s]+)>/gi, "$1");
  s = stripMarkup(s);
  s = stripMarkdown(s);
  s = s.replace(CONTROL, "");
  // Neutralise any "<" left over so a downstream HTML context can never see a tag.
  s = s.replace(/</g, "‹").replace(/>/g, "›");
  return s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Recursively sanitise every string inside a JSON-like value (used on generated component props). */
export function sanitiseDeep(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (typeof value === "string") return sanitiseText(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 200).map((v) => sanitiseDeep(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = sanitiseDeep(v, depth + 1);
    }
    return out;
  }
  return null; // functions, symbols, bigint, undefined: dropped
}
