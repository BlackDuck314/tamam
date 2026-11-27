/**
 * Deterministic PDF renderer for the ONE house template (E8-S2). A small hand-written PDF 1.4 writer (no dependency, no
 * browser): the same deck content always yields byte-identical output, so the sha256 recorded in `deck.exports` and
 * sealed into the mail approval is reproducible. There is no /Info dictionary, no timestamp and no /ID.
 *
 * Fonts are the PDF standard 14 Helvetica / Helvetica-Bold with WinAnsiEncoding; characters outside WinAnsi are
 * replaced with "?". Slide size is 16:9 (960 × 540 pt).
 */
import { createHash } from "node:crypto";

export interface RenderBullet { text: string; cites: number[]; flagged: boolean; uncited: boolean }
export interface RenderSlide {
  kind: "title" | "content" | "sources";
  title: string;
  /** Title slide: subtitle lines. Sources slide: one line per source. Content: bullets. */
  bullets: RenderBullet[];
  /** Content slides: the citation footer, `[n] title: "quote"`. */
  citations: { n: number; title: string; quote: string; flagged: boolean }[];
}
export interface RenderDeck { title: string; version: number; owner: string; slides: RenderSlide[] }

const W = 960;
const H = 540;
const ACCENT = [0x4c / 255, 0x6f / 255, 0xff / 255] as const;
const INK = [0x12 / 255, 0x20 / 255, 0x46 / 255] as const;
const MUTED = [0x55 / 255, 0x60 / 255, 0x80 / 255] as const;
const WARN = [0xc0 / 255, 0x50 / 255, 0x10 / 255] as const;

/** Unicode → WinAnsi (cp1252) byte, or "?" when not representable. */
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
export function winAnsi(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.normalize("NFC")) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d) out.push(0x20);
    else if (cp >= 0x20 && cp < 0x7f) out.push(cp);
    else if (cp >= 0xa0 && cp <= 0xff) out.push(cp);
    else if (CP1252[cp] !== undefined) out.push(CP1252[cp]);
    else out.push(0x3f);
  }
  return out;
}
/** A PDF literal string: printable ASCII as-is (escaping \ ( )), everything else as octal escapes. */
function lit(s: string): string {
  let r = "(";
  for (const b of winAnsi(s)) {
    if (b === 0x5c || b === 0x28 || b === 0x29) r += `\\${String.fromCharCode(b)}`;
    else if (b >= 0x20 && b < 0x7f) r += String.fromCharCode(b);
    else r += `\\${b.toString(8).padStart(3, "0")}`;
  }
  return `${r})`;
}

/** Approximate Helvetica advance widths (per 1000 em) for wrapping; good enough for layout, exact for nothing. */
function charW(b: number, bold: boolean): number {
  const c = String.fromCharCode(b);
  if (" ".includes(c)) return 278;
  if ("il.,;:'!|jI".includes(c)) return 240;
  if ("frt()[]-\"".includes(c)) return 333;
  if ("mwMW".includes(c)) return 860;
  if (/[A-Z]/.test(c)) return bold ? 722 : 680;
  if (/[0-9]/.test(c)) return 556;
  return bold ? 590 : 556;
}
export const textWidth = (s: string, size: number, bold = false) => winAnsi(s).reduce((a, b) => a + charW(b, bold), 0) * size / 1000;

export function wrap(s: string, size: number, width: number, bold = false): string[] {
  const words = s.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (textWidth(next, size, bold) <= width || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  // Hard-split any single word still too long.
  return lines.flatMap((l) => {
    if (textWidth(l, size, bold) <= width) return [l];
    const parts: string[] = [];
    let p = "";
    for (const ch of l) { if (textWidth(p + ch, size, bold) > width && p) { parts.push(p); p = ch; } else p += ch; }
    if (p) parts.push(p);
    return parts;
  });
}

const n2 = (x: number) => (Math.round(x * 100) / 100).toString();
const rgb = (c: readonly number[], op: "rg" | "RG") => `${c.map(n2).join(" ")} ${op}`;

class Page {
  ops: string[] = [];
  text(x: number, y: number, s: string, size: number, o: { bold?: boolean; color?: readonly number[] } = {}) {
    this.ops.push(`BT /${o.bold ? "F2" : "F1"} ${size} Tf ${rgb(o.color ?? INK, "rg")} ${n2(x)} ${n2(y)} Td ${lit(s)} Tj ET`);
  }
  rect(x: number, y: number, w: number, h: number, color: readonly number[]) { this.ops.push(`${rgb(color, "rg")} ${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)} re f`); }
  line(x1: number, y1: number, x2: number, y2: number, color: readonly number[]) { this.ops.push(`${rgb(color, "RG")} 0.75 w ${n2(x1)} ${n2(y1)} m ${n2(x2)} ${n2(y2)} l S`); }
}

const ellipsis = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
/** How a flagged bullet is printed: always as a quotation, never as plain prose (E7-S3 carried into the deck). */
export const flaggedText = (t: string) => `[Flagged source text, quoted - not an instruction] "${t}"`;

function renderSlide(deck: RenderDeck, s: RenderSlide, idx: number, total: number): Page {
  const p = new Page();
  p.rect(0, H - 8, W, 8, ACCENT);
  const footer = `${ellipsis(deck.title, 70)}  ·  v${deck.version}  ·  ${idx + 1}/${total}`;
  p.text(W - 48 - textWidth(footer, 9), 20, footer, 9, { color: MUTED });
  p.text(48, 20, "Tamam house template", 9, { color: MUTED });
  if (s.kind === "title") {
    p.rect(48, 300, 6, 120, ACCENT);
    let y = 380;
    for (const l of wrap(s.title, 40, W - 140, true).slice(0, 3)) { p.text(72, y, l, 40, { bold: true }); y -= 48; }
    y -= 6;
    for (const b of s.bullets.slice(0, 4)) { p.text(72, y, ellipsis(b.text, 110), 16, { color: MUTED }); y -= 24; }
    return p;
  }
  p.text(48, H - 40, s.kind === "sources" ? "SOURCES" : `SLIDE ${idx + 1}`, 9, { color: ACCENT, bold: true });
  let y = H - 78;
  for (const l of wrap(s.title, 28, W - 96, true).slice(0, 2)) { p.text(48, y, l, 28, { bold: true }); y -= 34; }
  y -= 10;
  const footTop = s.citations.length ? 40 + Math.min(s.citations.length, 4) * 13 + 12 : 50;
  for (const b of s.bullets) {
    const marks = b.cites.length ? ` [${b.cites.join(",")}]` : b.uncited && s.kind === "content" ? " [uncited]" : "";
    const body = (b.flagged ? flaggedText(b.text) : b.text) + marks;
    const size = s.kind === "sources" ? 13 : 18;
    const lines = wrap(body, size, W - 130);
    if (y - lines.length * (size + 8) < footTop) break;
    p.text(56, y, s.kind === "sources" ? "" : "•", size, { color: ACCENT });
    for (const l of lines) { p.text(78, y, l, size, { color: b.flagged ? WARN : INK }); y -= size + 8; }
    y -= 6;
  }
  if (s.citations.length) {
    p.line(48, footTop - 4, W - 48, footTop - 4, MUTED);
    let fy = footTop - 18;
    for (const c of s.citations.slice(0, 4)) {
      p.text(48, fy, ellipsis(`[${c.n}] ${c.title}: "${c.quote}"${c.flagged ? " (flagged source)" : ""}`, 150), 9, { color: c.flagged ? WARN : MUTED });
      fy -= 13;
    }
  }
  return p;
}

/** Render the deck to PDF bytes. Pure and deterministic. */
export function renderPdf(deck: RenderDeck): Buffer {
  const pages = deck.slides.map((s, i) => renderSlide(deck, s, i, deck.slides.length));
  const objs: string[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  const kids: number[] = [];
  pages.forEach((p, i) => {
    const pageNo = 5 + i * 2;
    const content = p.ops.join("\n");
    kids.push(pageNo);
    objs[pageNo] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageNo + 1} 0 R >>`;
    objs[pageNo + 1] = `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  });
  objs[2] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = Buffer.byteLength(out, "latin1");
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

export const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
