/** Strict CSP is consistent everywhere it is delivered; design tokens meet WCAG 2.2 AA. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CSP, CSP_DIRECTIVES, CSP_META } from "../src/csp.js";

const root = join(import.meta.dirname, "..");

describe("CSP (INV-9: no remote fetch)", () => {
  it("is same-origin only, with no unsafe-* and no wildcard", () => {
    expect(CSP_DIRECTIVES["default-src"]).toBe("'none'");
    expect(CSP_DIRECTIVES["connect-src"]).toBe("'self'");
    expect(CSP_DIRECTIVES["script-src"]).toBe("'self'");
    expect(CSP_DIRECTIVES["object-src"]).toBe("'none'");
    expect(CSP).not.toMatch(/unsafe-|\*|https?:|wss?:|blob:/);
  });

  it("Cloudflare Pages _headers and index.html <meta> carry exactly the same policy", () => {
    const headers = readFileSync(join(root, "public/_headers"), "utf8");
    expect(headers).toContain(`Content-Security-Policy: ${CSP}`);
    const html = readFileSync(join(root, "index.html"), "utf8");
    expect(html).toContain(`content="${CSP_META}"`);
  });
});

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

describe("design tokens (ux-spec §6.1) meet WCAG 2.2 AA", () => {
  const css = readFileSync(join(root, "src/styles/tokens.css"), "utf8");
  const tok = Object.fromEntries([...css.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1]!, m[2]!]));

  it("keeps the spec's dark palette values", () => {
    expect(tok).toMatchObject({ bg: "#0B1530", surface: "#122046", "surface-2": "#1A2B5A", text: "#E8ECF8", "text-muted": "#9AA6C8", accent: "#4C6FFF", done: "#F2B84B", "fx-border": "#F2B84B" });
  });

  // Every text/background pair the shell actually uses (1.4.3: 4.5:1 for body text).
  const TEXT_PAIRS: [string, string][] = [
    ["text", "bg"], ["text", "surface"], ["text", "surface-2"],
    ["text-muted", "bg"], ["text-muted", "surface"], ["text-muted", "surface-2"],
    ["accent-text", "bg"], ["accent-text", "surface"], ["accent-text", "surface-2"],
    ["on-accent", "accent-strong"], ["bg", "fx-border"], ["bg", "done"], ["bg", "danger"],
    ["done", "bg"], ["done", "surface"], ["ok", "bg"], ["info", "bg"], ["warn", "bg"],
    ["untrusted", "surface"], ["danger", "bg"], ["danger", "surface"],
  ];
  it.each(TEXT_PAIRS)("%s on %s ≥ 4.5:1", (fg, bg) => {
    expect(tok[fg], fg).toBeDefined();
    expect(ratio(tok[fg]!, tok[bg]!)).toBeGreaterThanOrEqual(4.5);
  });

  // 1.4.11 non-text contrast: control boundaries and the focus ring ≥ 3:1 against their surfaces.
  const UI_PAIRS: [string, string][] = [["line-strong", "bg"], ["line-strong", "surface"], ["accent", "bg"], ["accent", "surface"], ["fx-border", "bg"]];
  it.each(UI_PAIRS)("%s against %s ≥ 3:1", (fg, bg) => {
    expect(ratio(tok[fg]!, tok[bg]!)).toBeGreaterThanOrEqual(3);
  });
});
