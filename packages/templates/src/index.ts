/**
 * @tamam/templates — deterministic message templates with ONE grammar for both sides of the flow gate (S1-13, FR-AU-4).
 *
 * The flow runtime renders a template from a sealed flow version; the Actor re-checks that the content it is asked to
 * send is a rendering of a template in that same sealed version (`matchTemplate`). Neither side involves a model.
 *
 * Grammar: literal text plus `{{var}}` placeholders. Every placeholder has a declared kind:
 *  - `text`: one line, 1..120 chars, no `{{`, `}}`, `<` or `>`;
 *  - `url`:  must start with the template's `urlPrefix` (the course site of the sealed version), no whitespace.
 */
export type VarKind = "text" | "url";
export interface MessageTemplate {
  subject: string;
  body: string;
  vars: Record<string, VarKind>;
  /** Required when any var is a `url`: the only origin/path prefix a link may point to. */
  urlPrefix?: string;
}

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateError";
  }
}

const PLACEHOLDER = /\{\{([a-z_][a-z0-9_]*)\}\}/g;
const TEXT_OK = /^[^\n\r{}<>]{1,120}$/;

/** Static validation of a template (used when a flow definition is saved). */
export function validateTemplate(t: MessageTemplate, where = "template"): void {
  for (const part of [t.subject, t.body]) {
    if (typeof part !== "string" || part.length === 0 || part.length > 4000) throw new TemplateError(`${where}: subject/body must be 1..4000 chars`);
    for (const m of part.matchAll(PLACEHOLDER)) if (!(m[1]! in t.vars)) throw new TemplateError(`${where}: undeclared placeholder {{${m[1]}}}`);
    if (/\{\{(?![a-z_][a-z0-9_]*\}\})/.test(part)) throw new TemplateError(`${where}: malformed placeholder`);
  }
  if (/[\r\n]/.test(t.subject)) throw new TemplateError(`${where}: subject must be one line`);
  for (const [k, kind] of Object.entries(t.vars)) {
    if (kind !== "text" && kind !== "url") throw new TemplateError(`${where}: var ${k} has unknown kind`);
    if (kind === "url" && !(typeof t.urlPrefix === "string" && /^https:\/\/[^\s]+\/$/.test(t.urlPrefix))) {
      throw new TemplateError(`${where}: url var ${k} needs an https urlPrefix ending in /`);
    }
  }
}

function checkValue(t: MessageTemplate, k: string, v: string): boolean {
  const kind = t.vars[k];
  if (kind === "text") return TEXT_OK.test(v);
  if (kind === "url") return !!t.urlPrefix && v.startsWith(t.urlPrefix) && /^[^\s<>"'{}]{1,2048}$/.test(v);
  return false;
}

const fill = (t: MessageTemplate, s: string, vars: Record<string, string>) => s.replace(PLACEHOLDER, (_m, k: string) => {
  const v = vars[k];
  if (v === undefined || !checkValue(t, k, v)) throw new TemplateError(`value for {{${k}}} is missing or not allowed`);
  return v;
});

/** Render a template. Throws if any value is missing or violates its kind. */
export function renderTemplate(t: MessageTemplate, vars: Record<string, string>): { subject: string; body: string } {
  return { subject: fill(t, t.subject, vars), body: fill(t, t.body, vars) };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
function pattern(t: MessageTemplate, s: string): { re: RegExp; names: string[] } {
  const names: string[] = [];
  let src = "";
  let last = 0;
  for (const m of s.matchAll(PLACEHOLDER)) {
    src += esc(s.slice(last, m.index));
    names.push(m[1]!);
    src += t.vars[m[1]!] === "url" ? "(\\S{1,2048})" : "([^\\n\\r]{1,120}?)";
    last = m.index! + m[0].length;
  }
  src += esc(s.slice(last));
  return { re: new RegExp(`^${src}$`, "s"), names };
}

/**
 * Is `content` exactly a rendering of `t`? Returns the bound values, or null. Every value must satisfy its kind and a
 * placeholder used twice must bind the same value. Re-rendering with the bound values must reproduce the content.
 */
export function matchTemplate(t: MessageTemplate, content: { subject: string; body: string }): Record<string, string> | null {
  const vars: Record<string, string> = {};
  for (const [tpl, text] of [[t.subject, content.subject], [t.body, content.body]] as const) {
    const { re, names } = pattern(t, tpl);
    const m = re.exec(text);
    if (!m) return null;
    for (let i = 0; i < names.length; i++) {
      const k = names[i]!;
      const v = m[i + 1]!;
      if (!checkValue(t, k, v)) return null;
      if (k in vars && vars[k] !== v) return null;
      vars[k] = v;
    }
  }
  try {
    const again = renderTemplate(t, vars);
    return again.subject === content.subject && again.body === content.body ? vars : null;
  } catch {
    return null;
  }
}
