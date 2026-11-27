/**
 * Thread workspace: tab strip (FR-WS-2) + mounted views + rolodex overlay (FR-WS-3).
 * All views of the thread stay mounted; only the shown one is visible, so switching never loses
 * state and costs one React commit.
 */
import { useEffect, useState } from "react";
import { MODE_LABEL, MODES, type Mode, type Thread, type View } from "../model/threads.js";
import type { BrakesState } from "../api/threadApi.js";
import { GenRender } from "../registry/generative/index.js";
import type { ComposerApi } from "../email/composerApi.js";
import { EmailMode } from "../email/EmailMode.js";
import { AutomationMode } from "../automation/AutomationMode.js";
import type { FlowApi } from "../automation/flowApi.js";

export const MODE_ICON: Readonly<Record<Mode, string>> = {
  plan: "☰", research: "⌕", deck: "▭", email: "✉", design: "◇", build: "⚒", automation: "⟲",
};

const PLAN_SPEC = {
  component: "GenPlan",
  props: {
    title: "Plan: new-joiner course",
    steps: [
      { title: "Research AI skills and secure agent design", mode: "research" },
      { title: "Deck for Karim's review", mode: "deck", who: "Karim" },
      { title: "Send deck and book a review", mode: "email", who: "Karim", needsApproval: true },
      { title: "Design the course (≤45 min)", mode: "design" },
      { title: "Build and publish to training-portal", mode: "build", needsApproval: true },
      { title: "Automate invites for new joiners", mode: "automation", needsApproval: true },
    ],
  },
};

const SOURCE_SPECS = [
  { component: "GenSourceCard", props: { title: "Secure agent design principles", publisher: "Example Standards Body", date: "2026", urlText: "https://standards.example.test/agents", excerpt: "Agents should hold the minimum capability needed and act only through reviewed, auditable paths." } },
  { component: "GenSourceCard", props: { title: "AI literacy for new staff", publisher: "Learning Lab (fictitious)", date: "2025", urlText: "https://lab.example.test/literacy", excerpt: "Short, practical modules outperform long lectures for onboarding cohorts. <img src=x onerror=alert(1)>" } },
];

function ModeBody({ view, brakes, composer, flows, topic, threadId }: { view: View; brakes: BrakesState; composer: ComposerApi; flows: FlowApi; topic: string; threadId: string }) {
  switch (view.mode) {
    case "plan":
      return <GenRender spec={PLAN_SPEC} />;
    case "research":
      return (
        <div className="desk">
          <p className="done-line muted">Research desk preview (S1-09 shell). Sources render from the generative registry: URLs are text, images are removed.</p>
          {SOURCE_SPECS.map((s, i) => <GenRender key={i} spec={s} />)}
        </div>
      );
    case "email":
      return <EmailMode api={composer} brakes={brakes} topic={topic} threadId={threadId} />;
    case "automation":
      return <AutomationMode api={flows} brakes={brakes} threadId={threadId} role="training-lead" />;
    default:
      return <p className="muted empty">{MODE_LABEL[view.mode]} arrives in a later story. Notes below keep their state across the rolodex.</p>;
  }
}

function ViewPanel({ view, shown, brakes, onSaveState, composer, flows, topic, threadId }: {
  view: View; shown: boolean; brakes: BrakesState; onSaveState: (viewId: string, s: Record<string, string>) => void; composer: ComposerApi; flows: FlowApi; topic: string; threadId: string;
}) {
  const [notes, setNotes] = useState(view.state.notes ?? "");
  useEffect(() => {
    if ((view.state.notes ?? "") === notes) return;
    const h = setTimeout(() => onSaveState(view.id, { ...view.state, notes }), 250);
    return () => clearTimeout(h);
  }, [notes, view.id, view.state, onSaveState]);
  return (
    <section id={`panel-${view.id}`} role="tabpanel" aria-labelledby={`tab-${view.id}`} hidden={!shown}
      className="view-panel" data-view-id={view.id} data-mode={view.mode} data-shown={shown ? "true" : "false"}>
      <ModeBody view={view} brakes={brakes} composer={composer} flows={flows} topic={topic} threadId={threadId} />
      <label className="notes">
        <span className="muted small">My notes ({MODE_LABEL[view.mode]})</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} data-testid={`notes-${view.mode}`} />
      </label>
    </section>
  );
}

export function ThreadView({ thread, shownViewId, rolodex, brakes, onSelect, onOpenMode, onPark, onSaveState, composer, flows }: {
  thread: Thread;
  shownViewId: string;
  rolodex: { order: readonly string[]; index: number } | null;
  brakes: BrakesState;
  onSelect: (viewId: string) => void;
  onOpenMode: (m: Mode) => void;
  onPark: () => void;
  onSaveState: (viewId: string, s: Record<string, string>) => void;
  composer: ComposerApi;
  flows: FlowApi;
}) {
  const [picker, setPicker] = useState(false);
  const byId = new Map(thread.views.map((v) => [v.id, v]));
  return (
    <div className="thread-view">
      <div className="tabstrip">
        <div className="thread-title">
          <h1 title={thread.title}>{thread.title}</h1>
          <span className={`pill pill-${thread.state}`}>{thread.state}</span>
        </div>
        <div role="tablist" aria-label="Views in this thread" className="tabs">
          {thread.views.map((v, i) => (
            <button key={v.id} id={`tab-${v.id}`} role="tab" type="button" aria-selected={v.id === shownViewId} aria-controls={`panel-${v.id}`}
              tabIndex={v.id === shownViewId ? 0 : -1} className="tab" data-mode={v.mode} onClick={() => onSelect(v.id)}
              title={`${v.title} (Alt+${i + 1})`}>
              <span aria-hidden="true">{MODE_ICON[v.mode]}</span> {v.title}
            </button>
          ))}
          <div className="mode-picker">
            <button type="button" className="tab tab-add" aria-haspopup="menu" aria-expanded={picker} onClick={() => setPicker((p) => !p)} aria-label="Open a mode">+</button>
            {picker ? (
              <ul role="menu" className="menu" aria-label="Modes">
                {MODES.map((m) => (
                  <li key={m} role="none">
                    <button role="menuitem" type="button" onClick={() => { setPicker(false); onOpenMode(m); }}>
                      <span aria-hidden="true">{MODE_ICON[m]}</span> {MODE_LABEL[m]}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
        {thread.state === "active" ? <button type="button" className="btn" onClick={onPark}>Park</button> : null}
      </div>
      <div className="views">
        {thread.views.map((v) => (
          <ViewPanel key={v.id} view={v} shown={v.id === shownViewId} brakes={brakes} onSaveState={onSaveState} composer={composer} flows={flows} topic={thread.title} threadId={thread.id} />
        ))}
      </div>
      {rolodex ? (
        <div className="rolodex" role="dialog" aria-label="Rolodex: views in last-used order" data-testid="rolodex">
          {rolodex.order.map((id, i) => {
            const v = byId.get(id);
            if (!v) return null;
            return (
              <div key={id} className={`rolodex-card${i === rolodex.index ? " current" : ""}`} aria-current={i === rolodex.index}>
                <span aria-hidden="true">{MODE_ICON[v.mode]}</span> {v.title}
              </div>
            );
          })}
          <p className="muted small">Release to open · Ctrl+Tab / Alt+← → · Alt+1..9</p>
        </div>
      ) : null}
    </div>
  );
}
