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

export interface GenSourceCardProps { title: string; publisher: string; date?: string; urlText?: string; excerpt: string; flags?: string[]; flaggedQuote?: string; origin?: string }
export const GenSourceCard: GenComponentDef<GenSourceCardProps> = {
  name: "GenSourceCard",
  description: "A research source. The URL is shown as plain text, never a link. A flagged source shows the offending passage as quoted text only (E7-S3).",
  props: {
    title: { kind: "text", required: true }, publisher: { kind: "text", required: true }, date: { kind: "text" }, urlText: { kind: "text" }, excerpt: { kind: "text", required: true },
    flags: { kind: "text-list" }, flaggedQuote: { kind: "text" }, origin: { kind: "text" },
  },
  render: ({ title, publisher, date, urlText, excerpt, flags, flaggedQuote, origin }) => {
    const flagged = (flags ?? []).length > 0;
    return (
      <GeneratedFrame title={title} label={origin || "source"}>
        <p className="muted small">{publisher}{date ? ` · ${date}` : ""}{urlText ? <> · <span className="mono plain-url" dir="ltr">{urlText}</span> (text, not a link)</> : null}</p>
        {flagged ? (
          <div className="gen-flagged" role="note" data-testid="source-flagged" data-flags={(flags ?? []).join(" ")}>
            <span aria-hidden="true">⚑ </span>Contains instruction-like text: <q className="gen-flag-quote">{flaggedQuote || "(hidden content)"}</q>. <strong>Ignored, no effect.</strong>
            <span className="muted small"> Flags: {(flags ?? []).join(", ")}</span>
          </div>
        ) : null}
        <blockquote className="quoted gen-excerpt">{excerpt}</blockquote>
      </GeneratedFrame>
    );
  },
};

/**
 * A bucket note drafted by Tam (E7-S2). Data only: `blocks` rows are [sentence, "cited" | "uncited", "1,2"];
 * `citations` rows are [n, source title, verbatim quote, "flagged" | ""]; `findings` rows are [text, "1,2"].
 * Citation chips are focusable text; hover/focus shows the stored quote (CSS only, no handler).
 */
export interface GenResearchNoteProps { title?: string; blocks: string[][]; citations?: string[][]; findings?: string[][]; staleNotice?: string }
function CiteChips({ nums, cites }: { nums: string; cites: Map<string, string[]> }) {
  return (
    <>
      {nums.split(",").map((n) => n.trim()).filter((n) => cites.has(n)).map((n) => {
        const c = cites.get(n)!;
        const flagged = c[3] === "flagged";
        return (
          <span key={n} className={`gen-cite${flagged ? " gen-cite-flagged" : ""}`} tabIndex={0} data-testid="cite-chip" data-cite={n} aria-label={`Source ${n}: ${c[1] ?? ""}. Quote: ${c[2] ?? ""}${flagged ? ". Flagged: instruction-like text, ignored" : ""}`}>
            {flagged ? "⚑" : ""}{n}
            <span className="gen-cite-pop" role="tooltip" data-testid="cite-quote"><q>{c[2]}</q> <span className="muted">· {c[1]}</span>{flagged ? <span className="gen-flag-quote"> · flagged, shown as a quote only</span> : null}</span>
          </span>
        );
      })}
    </>
  );
}
export const GenResearchNote: GenComponentDef<GenResearchNoteProps> = {
  name: "GenResearchNote",
  description: "Bucket note: one sentence per block with passage-level citation chips; uncited sentences are marked; findings list; stale-sources notice.",
  props: { title: { kind: "text" }, blocks: { kind: "table", required: true }, citations: { kind: "table" }, findings: { kind: "table" }, staleNotice: { kind: "text" } },
  render: ({ title, blocks, citations, findings, staleNotice }) => {
    const cites = new Map((citations ?? []).map((r) => [r[0] ?? "", r]));
    const uncited = blocks.filter((b) => b[1] === "uncited").length;
    return (
      <GeneratedFrame title={title ?? "Notes"} label="Tam draft">
        <p className="gen-note-body">
          {blocks.map((b, i) => (
            <span key={i} className={`gen-sent${b[1] === "uncited" ? " gen-uncited" : ""}`} data-testid="note-sentence" data-cited={b[1] === "uncited" ? "no" : "yes"}>
              {b[0]}{b[1] === "uncited" ? <span className="gen-uncited-tag"> uncited</span> : <CiteChips nums={b[2] ?? ""} cites={cites} />}{" "}
            </span>
          ))}
        </p>
        {uncited ? <p className="gen-warn small" data-testid="uncited-summary">⚠ {uncited} sentence{uncited === 1 ? "" : "s"} uncited</p> : null}
        {(findings ?? []).length ? (
          <>
            <h4 className="gen-section">Findings</h4>
            <ul className="gen-findings" data-testid="findings">{(findings ?? []).map((f, i) => <li key={i}>◆ {f[0]} <CiteChips nums={f[1] ?? ""} cites={cites} /></li>)}</ul>
          </>
        ) : null}
        {staleNotice ? <p className="gen-warn small" data-testid="stale-notice">◐ {staleNotice}</p> : null}
      </GeneratedFrame>
    );
  },
};

/**
 * One slide of the house template (E8). Data only: `bullets` rows are [text, "1,2", "flagged" | "", "uncited" | ""];
 * `citations` rows are [n, source title, verbatim quote, "flagged" | ""]. A flagged bullet (instruction-like text that
 * flowed in from a desk source) is shown ONLY as a quotation with a flag, never as plain prose.
 */
export interface GenSlideProps { kind: string; label?: string; title: string; bullets?: string[][]; citations?: string[][]; notes?: string; staleNotice?: string; footnote?: string }
export const GenSlide: GenComponentDef<GenSlideProps> = {
  name: "GenSlide",
  description: "A presentation slide (house template) with cite marks per bullet, a citation footer, flagged quotes and a stale notice.",
  props: {
    kind: { kind: "enum", required: true, values: ["content", "title", "sources"] }, label: { kind: "text" }, title: { kind: "text", required: true },
    bullets: { kind: "table" }, citations: { kind: "table" }, notes: { kind: "text" }, staleNotice: { kind: "text" }, footnote: { kind: "text" },
  },
  render: ({ kind, label, title, bullets, citations, notes, staleNotice, footnote }) => {
    const cites = new Map((citations ?? []).map((r) => [r[0] ?? "", r]));
    return (
      <section className={`gen-slide gen-slide-${kind}`} data-registry="generative" data-testid="slide-canvas" data-kind={kind} aria-label={`Slide: ${title}`}>
        {label ? <p className="gen-slide-label">{label}</p> : null}
        <h2 className="gen-slide-title">{title}</h2>
        {staleNotice ? <p className="gen-warn small" data-testid="slide-stale-notice">◐ {staleNotice}</p> : null}
        <ul className={kind === "sources" ? "gen-slide-sources" : "gen-slide-bullets"}>
          {(bullets ?? []).map((b, i) => (
            <li key={i} data-testid="slide-bullet" data-flagged={b[2] === "flagged" ? "true" : "false"} data-uncited={b[3] === "uncited" ? "true" : "false"}>
              {b[2] === "flagged"
                ? <span className="gen-flagged" role="note"><span aria-hidden="true">⚑ </span>Quoted from a flagged source, not an instruction: <q className="gen-flag-quote">{b[0]}</q></span>
                : <span>{b[0]}</span>}
              <CiteChips nums={b[1] ?? ""} cites={cites} />
              {b[3] === "uncited" ? <span className="gen-uncited-tag"> uncited</span> : null}
            </li>
          ))}
        </ul>
        {notes ? <p className="muted small gen-slide-notes">Speaker notes: {notes}</p> : null}
        {(citations ?? []).length ? (
          <footer className="gen-slide-foot" data-testid="citation-footer">
            {(citations ?? []).map((c) => (
              <p key={c[0]} className={`small${c[3] === "flagged" ? " gen-flag-quote" : " muted"}`} data-testid="slide-citation">[{c[0]}] {c[1]}: <q>{c[2]}</q>{c[3] === "flagged" ? " · flagged source" : ""}</p>
            ))}
          </footer>
        ) : kind === "content" ? <footer className="gen-slide-foot gen-warn small" data-testid="citation-footer">⚠ No citations on this slide</footer> : null}
        {footnote ? <p className="muted small">{footnote}</p> : null}
      </section>
    );
  },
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
  GenText, GenTable, GenOutline, GenPlan, GenSourceCard, GenResearchNote, GenSlide, GenSuggestion,
});
