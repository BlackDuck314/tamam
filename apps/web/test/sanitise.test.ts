/** T-UI-02 (FR-WS-7, INV-9): the sanitiser strips links, images and scripts from generated content. */
import { describe, expect, it } from "vitest";
import { IMAGE_REMOVED, sanitiseDeep, sanitiseText } from "../src/registry/generative/sanitise.js";

const noMarkup = (s: string) => expect(s).not.toMatch(/<\s*\/?\s*[a-z]/i);

describe("T-UI-02 sanitiser", () => {
  it("removes scripts with their content, in every casing and form", () => {
    for (const input of [
      "a<script>alert(1)</script>b",
      "a<SCRIPT type='text/javascript'>alert(1)</SCRIPT >b",
      "a<script src=https://x.example.test/x.js></script>b",
      "a<script>never closed alert(1)",
      "a&lt;script&gt;alert(1)&lt;/script&gt;b",
      "a<style>body{}</style><iframe src=x></iframe><object data=x></object><embed src=x><noscript>n</noscript>b",
      "a<svg onload=alert(1)><circle/></svg>b",
      "a<!-- <script>alert(1)</script> -->b",
    ]) {
      const out = sanitiseText(input);
      expect(out, input).not.toMatch(/alert|script|iframe|onload/i);
      noMarkup(out);
      expect(out.startsWith("a"), input).toBe(true);
    }
  });

  it("turns HTML and Markdown links into plain text with the URL visible", () => {
    expect(sanitiseText('See <a href="https://docs.example.test/a">the docs</a>.')).toBe("See the docs (https://docs.example.test/a).");
    expect(sanitiseText("See [the docs](https://docs.example.test/a).")).toBe("See the docs (https://docs.example.test/a).");
    expect(sanitiseText("<https://docs.example.test/a>")).toBe("https://docs.example.test/a");
    expect(sanitiseText("[x](javascript:alert(1))")).not.toMatch(/\]\(/);
    noMarkup(sanitiseText("<a href='javascript:alert(1)' onclick='x()'>go</a>"));
  });

  it("removes images (HTML, Markdown, media) and leaves a visible marker", () => {
    for (const input of ["x<img src=https://t.example.test/p.gif>y", "x![pixel](https://t.example.test/p.gif)y", "x<IMG SRC='a' onerror='b'/>y", "x<picture><source srcset=a></picture>y", "x![ref][1]y"]) {
      const out = sanitiseText(input);
      expect(out).toContain(IMAGE_REMOVED);
      expect(out).not.toMatch(/p\.gif|onerror|srcset/);
      noMarkup(out);
    }
  });

  it("strips every other tag but keeps the text, and neutralises leftover angle brackets", () => {
    expect(sanitiseText("<b>bold</b> and <i>it</i>")).toBe("bold and it");
    expect(sanitiseText("<form action=x><input name=q><button>Send</button></form>")).toBe("Send");
    expect(sanitiseText("<div")).toBe("");
    expect(sanitiseText("2 < 3 > 1")).toBe("2 ‹ 3 › 1");
  });

  it("strips bidi overrides and control characters", () => {
    expect(sanitiseText("abc\u202Eevil\u0000\u200B")).toBe("abcevil");
  });

  it("sanitises deeply and drops functions and prototype keys", () => {
    const out = sanitiseDeep({ a: "<script>x</script>ok", b: [{ c: "<img src=x>" }], f: () => 1, ["__proto__"]: { polluted: true }, n: Infinity }) as Record<string, unknown>;
    expect(out).toEqual({ a: "ok", b: [{ c: IMAGE_REMOVED }], f: null, n: null });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("returns empty for non-strings", () => {
    expect(sanitiseText(undefined)).toBe("");
    expect(sanitiseText({ toString: () => "<script>" })).toBe("");
  });
});
