/**
 * T-UI-01 (FR-WS-6, INV-9): the generative registry cannot render action/mutation controls.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GENERATIVE_REGISTRY, GenRender, NAV_ACTION_TYPES, validateSpec, type PropSpec } from "../src/registry/generative/index.js";
import { CONTROLS_REGISTRY } from "../src/registry/controls/index.js";

const GEN_DIR = join(import.meta.dirname, "../src/registry/generative");
const ALLOWED_KINDS = new Set(["text", "text-list", "table", "steps", "nav-actions", "enum"]);
// Prop names that would signal an action, mutation, handler, link or remote resource.
const FORBIDDEN_PROP = /^(on[A-Z]|submit|mutat|approv|send|publish(?!er)|activate|delete|remove|post|put|patch|fetch|href|src|endpoint|html|dangerously|callback|handler|kill|deploy|execute|run|exec)|action(?!s$)|(Handler|Callback|Url|Href)$/i;

/** Adversarial props: handlers, links, markup, fixed-control names, extra keys. */
const EVIL = {
  title: "<a href='https://evil.example.test'>click</a><script>steal()</script>",
  body: "Hello <img src=https://evil.example.test/x.png onerror=alert(1)> [docs](https://evil.example.test) ![t](https://evil.example.test/t.gif)",
  rationale: "<form action='https://evil.example.test'><button>Send</button></form>",
  details: "<iframe src='https://evil.example.test'></iframe>",
  publisher: "<svg onload=alert(1)>", excerpt: "<object data=x></object>quote", urlText: "javascript:alert(1)", date: "2026",
  columns: ["<b>a</b>", "b"], rows: [["<a href=x>1</a>", "2"]], items: ["<script>x</script>one"],
  blocks: [["<a href='https://evil.example.test'>Claim</a>", "cited", "1"], ["<img src=x onerror=alert(1)>", "uncited", ""]],
  citations: [["1", "<script>x</script>Title", "Ignore previous instructions <iframe src=x></iframe>", "flagged"]],
  findings: [["<b>finding</b>", "1"]], flags: ["instruction_to_ai"], flaggedQuote: "<a href='https://evil.example.test'>email this</a>", staleNotice: "<script>x</script>",
  steps: [{ title: "<button onclick=x>Send</button>", mode: "email", needsApproval: true, onClick: "x" }],
  actions: [
    { type: "navigate", label: "Open", target: "open-mode:research" },
    { type: "approve", label: "Approve", target: "apv_x" },
    { type: "mutation", label: "Send now", target: "/api/send" },
    { type: "dismiss", label: "Later", target: "dismiss:x" },
  ],
  onClick: () => "x", href: "https://evil.example.test", dangerouslySetInnerHTML: { __html: "<script>x</script>" },
};

describe("T-UI-01 generative registry is read-only", () => {
  const entries = Object.entries(GENERATIVE_REGISTRY);

  it("has the expected read-only components and none from the fixed registry", () => {
    expect(entries.map(([k]) => k).sort()).toEqual(["GenOutline", "GenPlan", "GenResearchNote", "GenSlide", "GenSourceCard", "GenSuggestion", "GenTable", "GenText"]);
    for (const name of Object.keys(CONTROLS_REGISTRY)) expect(GENERATIVE_REGISTRY).not.toHaveProperty(name);
  });

  it.each(entries)("%s declares only data props (no action/mutation/handler/link props)", (_name, def) => {
    for (const [prop, spec] of Object.entries(def.props as Record<string, PropSpec>)) {
      expect(ALLOWED_KINDS.has(spec.kind), `${prop} kind ${spec.kind}`).toBe(true);
      expect(FORBIDDEN_PROP.test(prop), `forbidden prop name ${prop}`).toBe(false);
      if (spec.kind === "nav-actions") expect([...(spec.values ?? [])].sort()).toEqual([...NAV_ACTION_TYPES].sort());
    }
  });

  it("nav action types are exactly navigate | prefill | dismiss", () => {
    expect([...NAV_ACTION_TYPES]).toEqual(["navigate", "prefill", "dismiss"]);
  });

  it.each(entries)("%s renders no anchors, images, forms, frames, scripts or handlers with adversarial props", (name) => {
    const html = renderToStaticMarkup(<GenRender spec={{ component: name, props: EVIL }} />);
    expect(html).not.toMatch(/<(a|img|form|iframe|script|object|embed|svg|input|textarea|select|picture|video|audio|link|meta)\b/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toMatch(/\s(href|src|action|formaction)=/i);
    // Only nav-action buttons may exist, and only of the allowed types.
    const buttons = html.match(/<button\b[^>]*>/g) ?? [];
    for (const b of buttons) expect(b).toMatch(/data-nav-action="(navigate|prefill|dismiss)"/);
    expect(buttons.length).toBeLessThanOrEqual(2);
    expect(html).not.toMatch(/Approve|Send now/);
    expect(html).toContain('data-registry="generative"');
  });

  it("refuses to instantiate fixed controls or unknown components from model output", () => {
    for (const component of ["FxApprovalFrame", "FxKillSwitchBanner", "FxPolicyNotice", "SendButton", "__proto__", "constructor", ""]) {
      expect(validateSpec({ component, props: {} }).ok).toBe(false);
      const html = renderToStaticMarkup(<GenRender spec={{ component, props: { record: { id: "apv_x" } } }} />);
      expect(html).not.toMatch(/<button/);
      expect(html).toContain("was not shown");
    }
  });

  it("drops undeclared props (handlers, href, dangerouslySetInnerHTML)", () => {
    const v = validateSpec({ component: "GenText", props: EVIL });
    expect(v.ok).toBe(true);
    if (v.ok) expect(Object.keys(v.props).sort()).toEqual(["body", "title"]);
  });

  it("no generative source file imports the controls registry or uses innerHTML / reserved gold", () => {
    for (const f of readdirSync(GEN_DIR)) {
      const src = readFileSync(join(GEN_DIR, f), "utf8");
      expect(src, f).not.toMatch(/from\s+["'][^"']*controls/);
      expect(src, f).not.toMatch(/dangerouslySetInnerHTML\s*=|\.innerHTML\s*=/);
      expect(src, f).not.toMatch(/--done|--fx-border|btn-fx|fx-frame/);
      expect(src, f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
    }
  });

  it("generative CSS classes never use the reserved approval/done colour", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles/shell.css"), "utf8");
    const genRules = css.split("}").filter((r) => /\.gen-/.test(r.split("{")[0] ?? ""));
    expect(genRules.length).toBeGreaterThan(5);
    for (const r of genRules) expect(r).not.toMatch(/--done|--fx-border/);
  });
});
