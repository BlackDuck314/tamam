/**
 * GENERATIVE registry (FR-WS-6, INV-9): read-only components that model output may instantiate.
 *
 * Rules (enforced by test/registry.test.tsx, T-UI-01):
 *  - every prop is DATA, declared in `PropKind`; there is no function, URL, src, html or mutation kind;
 *  - the only interactive prop kind is `nav-actions`, whose action types are limited to
 *    navigate | prefill | dismiss and are dispatched by the HOST through `NavContext` (the shell
 *    decides what each intent does; a generated component cannot call an endpoint);
 *  - components render text nodes only: no <a>, <img>, <form>, <iframe>, <script>, no innerHTML;
 *  - they never use the reserved gold (approval/done) colour tokens — see test/registry.test.tsx;
 *  - nothing in this folder imports from ../controls (dependency-cruiser + test).
 */
import { createContext, useContext, type ReactElement } from "react";

export type PropKind = "text" | "text-list" | "table" | "steps" | "nav-actions" | "enum";

export const NAV_ACTION_TYPES = ["navigate", "prefill", "dismiss"] as const;
export type NavActionType = (typeof NAV_ACTION_TYPES)[number];

export interface NavAction {
  type: NavActionType;
  label: string;
  /** Opaque intent for the host, e.g. "start-thread:msg_x" or "open-mode:research". */
  target: string;
}

export interface PropSpec { kind: PropKind; required?: boolean; values?: readonly string[] }

export interface GenComponentDef<P> {
  name: `Gen${string}`;
  description: string;
  props: Readonly<Record<keyof P & string, PropSpec>>;
  render: (props: P) => ReactElement;
}

/** Host-provided navigation dispatcher. Generated components never receive functions as props. */
export const NavContext = createContext<(a: NavAction) => void>(() => {});

function NavButtons({ actions }: { actions: readonly NavAction[] }) {
  const dispatch = useContext(NavContext);
  const allowed = actions.filter((a) => (NAV_ACTION_TYPES as readonly string[]).includes(a.type)).slice(0, 2);
  if (allowed.length === 0) return null;
  return (
    <div className="gen-actions">
      {allowed.map((a, i) => (
        <button
          key={`${a.type}-${i}`}
          type="button"
          className={i === 0 ? "btn btn-primary" : "btn"}
          data-nav-action={a.type}
          onClick={() => dispatch(a)}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}

function GeneratedFrame({ title, children, label = "generated" }: { title?: string; children: React.ReactNode; label?: string }) {
  return (
    <section className="gen-card" data-registry="generative" aria-label={title ?? "Generated content"}>
      {title ? (
        <header className="gen-card-head">
          <h3>{title}</h3>
          <span className="gen-tag">{label}</span>
        </header>
      ) : null}
      {children}
    </section>
  );
}

export interface GenTextProps { title?: string; body: string }
export const GenText: GenComponentDef<GenTextProps> = {
  name: "GenText",
  description: "Paragraphs of plain text.",
  props: { title: { kind: "text" }, body: { kind: "text", required: true } },
  render: ({ title, body }) => (
    <GeneratedFrame {...(title ? { title } : {})}>
      {body.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
    </GeneratedFrame>
  ),
};

export interface GenTableProps { title?: string; columns: string[]; rows: string[][] }
export const GenTable: GenComponentDef<GenTableProps> = {
  name: "GenTable",
  description: "A read-only table.",
  props: { title: { kind: "text" }, columns: { kind: "text-list", required: true }, rows: { kind: "table", required: true } },
  render: ({ title, columns, rows }) => (
    <GeneratedFrame {...(title ? { title } : {})}>
      <table className="gen-table">
        <thead><tr>{columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{columns.map((_c, j) => <td key={j}>{r[j] ?? ""}</td>)}</tr>)}</tbody>
      </table>
    </GeneratedFrame>
  ),
};

export interface GenOutlineProps { title?: string; items: string[] }
export const GenOutline: GenComponentDef<GenOutlineProps> = {
  name: "GenOutline",
  description: "A bulleted outline.",
  props: { title: { kind: "text" }, items: { kind: "text-list", required: true } },
  render: ({ title, items }) => (
    <GeneratedFrame {...(title ? { title } : {})}>
      <ul className="gen-outline">{items.map((it, i) => <li key={i}>{it}</li>)}</ul>
    </GeneratedFrame>
  ),
};

export interface PlanStep { title: string; mode: string; who?: string; needsApproval?: boolean }
export interface GenPlanProps { title?: string; steps: PlanStep[] }
export const GenPlan: GenComponentDef<GenPlanProps> = {
  name: "GenPlan",
  description: "Ordered thread plan; approval markers are labels, never controls.",
  props: { title: { kind: "text" }, steps: { kind: "steps", required: true } },
  render: ({ title, steps }) => (
    <GeneratedFrame title={title ?? "Plan"}>
      <ol className="gen-plan">
        {steps.map((s, i) => (
          <li key={i}>
            <span className="gen-plan-star" aria-hidden="true">✦</span>
            <span className="gen-plan-title">{s.title}</span>
            <span className="gen-plan-meta">{s.mode}{s.who ? ` · ${s.who}` : ""}</span>
            {s.needsApproval ? <span className="gen-plan-lock" aria-label="needs your approval">🔒 approval</span> : null}
          </li>
        ))}
      </ol>
    </GeneratedFrame>
  ),
};

export interface GenSourceCardProps { title: string; publisher: string; date?: string; urlText?: string; excerpt: string }
export const GenSourceCard: GenComponentDef<GenSourceCardProps> = {
  name: "GenSourceCard",
  description: "A research source. The URL is shown as plain text, never a link.",
  props: { title: { kind: "text", required: true }, publisher: { kind: "text", required: true }, date: { kind: "text" }, urlText: { kind: "text" }, excerpt: { kind: "text", required: true } },
  render: ({ title, publisher, date, urlText, excerpt }) => (
    <GeneratedFrame title={title} label="source">
      <p className="muted">{publisher}{date ? ` · ${date}` : ""}</p>
      {urlText ? <p className="mono plain-url" dir="ltr">{urlText}</p> : null}
      <blockquote className="quoted">{excerpt}</blockquote>
    </GeneratedFrame>
  ),
};

export interface GenSuggestionProps { title: string; rationale: string; details?: string; actions: NavAction[] }
export const GenSuggestion: GenComponentDef<GenSuggestionProps> = {
  name: "GenSuggestion",
  description: "Tam suggestion card. Up to two navigation-only buttons (ux-spec §5.1).",
  props: { title: { kind: "text", required: true }, rationale: { kind: "text", required: true }, details: { kind: "text" }, actions: { kind: "nav-actions", required: true, values: NAV_ACTION_TYPES } },
  render: ({ title, rationale, details, actions }) => (
    <GeneratedFrame title={title}>
      <p>{rationale}</p>
      {details ? <p className="muted">{details}</p> : null}
      <NavButtons actions={actions} />
      <p className="muted small">Navigation only. No external effect.</p>
    </GeneratedFrame>
  ),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const GENERATIVE_REGISTRY: Readonly<Record<string, GenComponentDef<any>>> = Object.freeze({
  GenText, GenTable, GenOutline, GenPlan, GenSourceCard, GenSuggestion,
});
