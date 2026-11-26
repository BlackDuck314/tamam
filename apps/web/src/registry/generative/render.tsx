/**
 * The ONLY path from model output to UI. Takes an untrusted `{ component, props }` spec, looks it up
 * in the generative registry (never the controls registry), sanitises every string, coerces each
 * prop to its declared kind, and drops anything undeclared (functions, hrefs, handlers, extra keys).
 */
import { GENERATIVE_REGISTRY, NAV_ACTION_TYPES, type NavAction, type PropSpec } from "./components.js";
import { sanitiseDeep, sanitiseText } from "./sanitise.js";

export interface GenSpec { component: string; props?: unknown }

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.map(str) : []);

function coerce(spec: PropSpec, v: unknown): unknown {
  switch (spec.kind) {
    case "text": return str(v);
    case "enum": return spec.values?.includes(str(v)) ? str(v) : (spec.values?.[0] ?? "");
    case "text-list": return list(v);
    case "table": return Array.isArray(v) ? v.map(list) : [];
    case "steps":
      return Array.isArray(v)
        ? v.map((s) => {
            const o = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
            return { title: str(o.title), mode: str(o.mode), who: str(o.who), needsApproval: o.needsApproval === true };
          })
        : [];
    case "nav-actions":
      return Array.isArray(v)
        ? v
            .map((a) => (a && typeof a === "object" ? (a as Record<string, unknown>) : {}))
            .filter((a) => (NAV_ACTION_TYPES as readonly string[]).includes(str(a.type)))
            .map((a): NavAction => ({ type: str(a.type) as NavAction["type"], label: str(a.label) || "Open", target: str(a.target) }))
            .slice(0, 2)
        : [];
  }
}

export type Validated =
  | { ok: true; name: string; props: Record<string, unknown> }
  | { ok: false; reason: string };

export function validateSpec(raw: unknown): Validated {
  const spec = (raw && typeof raw === "object" ? raw : {}) as Partial<GenSpec>;
  const name = typeof spec.component === "string" ? spec.component : "";
  if (!Object.prototype.hasOwnProperty.call(GENERATIVE_REGISTRY, name)) return { ok: false, reason: `not in generative registry: ${sanitiseText(name).slice(0, 60) || "(none)"}` };
  const def = GENERATIVE_REGISTRY[name]!;
  const clean = (sanitiseDeep(spec.props ?? {}) ?? {}) as Record<string, unknown>;
  const props: Record<string, unknown> = {};
  for (const [key, ps] of Object.entries(def.props as Record<string, PropSpec>)) {
    const v = clean[key];
    if (v === undefined || v === null || v === "") {
      if (ps.required) return { ok: false, reason: `${name}: missing required prop ${key}` };
      continue;
    }
    props[key] = coerce(ps, v);
  }
  return { ok: true, name, props };
}

export function GenRender({ spec }: { spec: unknown }) {
  const v = validateSpec(spec);
  if (!v.ok) {
    return (
      <section className="gen-card gen-rejected" data-registry="generative" role="note">
        <p className="muted small">Generated content was not shown: {v.reason}.</p>
      </section>
    );
  }
  const def = GENERATIVE_REGISTRY[v.name]!;
  return def.render(v.props);
}
