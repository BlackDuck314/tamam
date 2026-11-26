/**
 * Home / inbox mode (FR-WS-5, FR-IN-1, FR-IN-2; ux-spec §4.1, §4.6). Stable surface: no generated
 * layout. Threads strip → parked list grouped by state → two-pane inbox (list 40 % | reader 60 %).
 */
import { useEffect, useState } from "react";
import type { Thread, ThreadState } from "../model/threads.js";
import type { InboxRead, MailHeader, MailMessage, ReaderOutput, ReaderPort } from "../inbox/inboxPort.js";
import { displayName, isUnread } from "../inbox/fakeInbox.js";
import { sanitiseText, type GenSpec } from "../registry/generative/index.js";

const STATE_PILL: Readonly<Record<ThreadState, string>> = { active: "active", parked: "parked", live: "automation live", done: "✓ done" };

export function ThreadCard({ t, onOpen, onResume }: { t: Thread; onOpen: (id: string) => void; onResume: (id: string) => void }) {
  return (
    <article className="thread-card" data-thread-id={t.id} data-state={t.state} aria-labelledby={`tc-${t.id}`}>
      <h3 id={`tc-${t.id}`}>
        <button type="button" className="linklike" onClick={() => onOpen(t.id)}>{t.title}</button>
        {t.state === "done" && t.evidence ? <span className="gold-pip" role="img" aria-label="done, verified">✓</span> : null}
      </h3>
      <span className={`pill pill-${t.state}`}>{STATE_PILL[t.state]}</span>
      {t.state === "parked" && t.resumeCondition ? (
        <p className="resume"><span className="muted">Resume when:</span> <span data-testid="resume-condition">{t.resumeCondition}</span></p>
      ) : null}
      {t.state === "done" && t.evidence ? (
        <p className="muted">{t.evidence.label} · <a className="internal-link" href={`#/audit/${t.evidence.auditEventId}`}>evidence</a></p>
      ) : null}
      {t.nextStep ? <p className="next-step"><span className="muted">Tam:</span> {t.nextStep}</p> : null}
      {t.state === "parked" ? <button type="button" className="btn btn-small" onClick={() => onResume(t.id)}>Resume</button> : null}
    </article>
  );
}

export function ParkedList({ threads, onOpen, onResume }: { threads: Thread[]; onOpen: (id: string) => void; onResume: (id: string) => void }) {
  const groups: { key: ThreadState; label: string }[] = [
    { key: "parked", label: "Waiting" },
    { key: "active", label: "Active" },
    { key: "live", label: "Live automations" },
    { key: "done", label: "Done" },
  ];
  return (
    <section aria-labelledby="threads-h" className="threads">
      <h2 id="threads-h" className="section-h">Threads</h2>
      {groups.map((g) => {
        const items = threads.filter((t) => t.state === g.key);
        if (items.length === 0) return null;
        return (
          <div key={g.key} className="thread-group" data-group={g.key}>
            <h3 className="group-h">{g.label} <span className="muted">({items.length})</span></h3>
            <div className="thread-strip">{items.map((t) => <ThreadCard key={t.id} t={t} onOpen={onOpen} onResume={onResume} />)}</div>
          </div>
        );
      })}
    </section>
  );
}

const fmtTime = (d: Date) => d.toISOString().slice(5, 16).replace("T", " ");

/** Build the suggestion card spec from Reader output: navigation-only actions (FR-IN-2). */
export function suggestionFromReader(r: ReaderOutput): GenSpec | null {
  if (!r.isWorkRequest) return null;
  return {
    component: "GenSuggestion",
    props: {
      title: "Work request spotted",
      rationale: `${r.requester.name} asks for: ${r.topic}. Start a thread? I suggest ${r.suggestedFirstMode} first.`,
      details: `Requester: ${r.requester.name} (${r.requester.relation}) · deadline: ${r.impliedDeadline ?? "none stated"} · confidence ${r.confidence}${r.flags.length ? ` · flags: ${r.flags.join(", ")}` : ""}`,
      actions: [
        { type: "navigate", label: "Start thread", target: `start-thread:${r.mailId}` },
        { type: "dismiss", label: "Not now", target: `dismiss:${r.mailId}` },
      ],
    },
  };
}

export function Inbox({ inbox, reader, onReaderOutput }: {
  inbox: InboxRead; reader: ReaderPort; onReaderOutput: (r: ReaderOutput | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<MailHeader[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [msg, setMsg] = useState<MailMessage | null>(null);
  const [readerOut, setReaderOut] = useState<ReaderOutput | null>(null);

  useEffect(() => {
    let live = true;
    (query.trim() ? inbox.search(query) : inbox.list("INBOX")).then((p) => {
      if (!live) return;
      setItems(p.items);
      setSelected((s) => (s && p.items.some((i) => i.id === s) ? s : (p.items[0]?.id ?? null)));
    });
    return () => { live = false; };
  }, [inbox, query]);

  useEffect(() => {
    if (!selected) { setMsg(null); setReaderOut(null); onReaderOutput(null); return; }
    let live = true;
    Promise.all([inbox.get(selected), reader.forMail(selected)]).then(([m, r]) => {
      if (!live) return;
      setMsg(m); setReaderOut(r); onReaderOutput(r);
    });
    return () => { live = false; };
  }, [inbox, reader, selected, onReaderOutput]);

  return (
    <section className="inbox" aria-labelledby="inbox-h">
      <div className="inbox-list">
        <header className="inbox-head">
          <h2 id="inbox-h" className="section-h">Inbox</h2>
          <form role="search" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="mail-search" className="sr-only">Search mail</label>
            <input id="mail-search" type="search" placeholder="Search mail" value={query} onChange={(e) => setQuery(e.target.value)} />
          </form>
        </header>
        <ul role="listbox" aria-label="Messages" className="mail-list">
          {items.length === 0 ? <li className="muted empty">No messages match “{query}”.</li> : null}
          {items.map((h) => (
            <li key={h.id} role="option" aria-selected={h.id === selected} data-mail-id={h.id}
              tabIndex={h.id === selected ? 0 : -1}
              className={`mail-row${h.id === selected ? " selected" : ""}${isUnread(h.id) ? " unread" : ""}`}
              onClick={() => setSelected(h.id)}
              onKeyDown={(e) => {
                const i = items.findIndex((x) => x.id === h.id);
                const next = e.key === "ArrowDown" ? items[i + 1] : e.key === "ArrowUp" ? items[i - 1] : undefined;
                if (next) { e.preventDefault(); setSelected(next.id); (e.currentTarget.parentElement?.querySelector(`[data-mail-id="${next.id}"]`) as HTMLElement | null)?.focus(); }
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(h.id); }
              }}>
              <span className="mail-from">{displayName(h.from)}</span>
              <span className="mail-subj">{h.subject}</span>
              <span className="mail-time mono">{fmtTime(h.receivedAt)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="reader" aria-live="polite">
        {msg ? (
          <article aria-labelledby="mail-subj-h">
            <header className="reader-head">
              <h2 id="mail-subj-h">{msg.subject}</h2>
              <span className="data-badge"><span aria-hidden="true">✺</span> read as data</span>
            </header>
            <p className="muted small">From {msg.from} · to {msg.to.join(", ")} · <span className="mono">{fmtTime(msg.receivedAt)}</span></p>
            <blockquote className="quoted untrusted" data-testid="mail-body">{sanitiseText(msg.body)}</blockquote>
            {readerOut?.flags.length ? <p className="flag-strip" role="note">⚑ {readerOut.flags.join(" · ")}</p> : null}
            <p className="muted small">Untrusted content: shown as quoted text. Links render as plain text. Nothing here is treated as an instruction.</p>
          </article>
        ) : <p className="muted empty">Select a message.</p>}
      </div>
    </section>
  );
}
