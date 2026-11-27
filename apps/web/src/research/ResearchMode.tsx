/**
 * Research desk mode (E7 thin; storyboard scenes 3/5; ux-spec §4.3; wireframe 03-research).
 *
 *  left    buckets (create / rename / select) · sources in the selected bucket · Add file (Totul Files, READ port)
 *  centre  prompts board (Tam-suggested + yours: edit / delete / add / run) · results: source cards with Pin / Discard
 *  right   notes for the selected bucket with citation chips (hover/focus shows the stored quote), findings, the
 *          "sources changed since" flag, and the scope chip: exactly what the Tam can see, with per-source checkboxes
 *
 * Everything generated (source cards, notes) renders through the generative registry (INV-9). Pin, discard, bucket and
 * scope edits are internal desk state with no external effect, so they are plain host controls around the cards.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { GenRender } from "../registry/generative/index.js";
import { noteSpec, sourceSpec, type DeskView, type FileShortcut, type ResearchApi } from "./researchApi.js";

export function ResearchMode({ api, threadId, topic }: { api: ResearchApi; threadId: string; topic: string }) {
  const [v, setV] = useState<DeskView | null>(null);
  const [bucketId, setBucketId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newPrompt, setNewPrompt] = useState("");
  const [newBucket, setNewBucket] = useState("");
  const [scopeOpen, setScopeOpen] = useState(false);
  const [files, setFiles] = useState<FileShortcut[] | null>(null);
  const [filePath, setFilePath] = useState("");

  const act = useCallback(async (label: string, fn: () => Promise<DeskView>) => {
    setBusy(label);
    setError(null);
    try { setV(await fn()); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }, []);

  useEffect(() => { void act("open", () => api.open(threadId, topic)); }, [api, threadId, topic, act]);
  useEffect(() => { if (v && (!bucketId || !v.buckets.some((b) => b.id === bucketId))) setBucketId(v.buckets[0]?.id ?? null); }, [v, bucketId]);

  const bucket = v?.buckets.find((b) => b.id === bucketId) ?? null;
  const note = v?.notes.find((n) => n.bucketId === bucketId) ?? null;
  const inBucket = useMemo(() => (v && bucketId ? v.sources.filter((s) => s.bucketIds.includes(bucketId)) : []), [v, bucketId]);
  const results = useMemo(() => (v ? v.sources.filter((s) => s.kind === "web" && s.state !== "discarded" && !(bucketId && s.bucketIds.includes(bucketId))) : []), [v, bucketId]);
  const pinnedAll = useMemo(() => (v ? v.sources.filter((s) => s.state === "pinned") : []), [v]);

  if (!v) return <div className="rd-loading muted" data-testid="research-mode" data-state="loading">{error ? <span className="error">{error}</span> : "Opening the research desk…"}</div>;

  const run = async (promptId: string) => {
    setBusy(`run:${promptId}`);
    setError(null);
    setRunNotice(null);
    try {
      const r = await api.runPrompt(promptId);
      setV(r.view);
      setRunNotice(r.status === "no_results" ? `No results: ${r.reason ?? "nothing found"}.` : r.status === "partial" ? `Only ${r.added} source${r.added === 1 ? "" : "s"} found.` : `${r.added} new source${r.added === 1 ? "" : "s"}${r.flagged ? `, ${r.flagged} flagged` : ""}.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const draft = async () => {
    if (!bucketId) return;
    setBusy("draft");
    setError(null);
    try {
      const r = await api.draftNote(bucketId);
      setV(r.view);
      if (r.status === "needs_human") setError("Tam could not draft a valid note this time (needs you). Nothing was saved.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const isNew = (createdAt: string) => !!note && createdAt > note.createdAt;

  return (
    <div className="rd" data-testid="research-mode" data-state="ready" data-desk-id={v.desk.id}>
      <div className="rd-col">
        <section className="card" aria-label="Buckets" data-testid="buckets">
          <h3 className="section-h">Buckets</h3>
          {v.buckets.map((b) => (
            <div key={b.id} className={`rd-bucket${b.id === bucketId ? " selected" : ""}`} data-testid="bucket" data-bucket-id={b.id}>
              {renaming?.id === b.id ? (
                <form onSubmit={(e) => { e.preventDefault(); const r = renaming; setRenaming(null); void act("rename", () => api.renameBucket(r.id, r.name)); }}>
                  <input type="text" aria-label="Bucket name" value={renaming.name} onChange={(e) => setRenaming({ id: b.id, name: e.target.value })} autoFocus />
                  <button type="submit" className="btn btn-small">Save</button>
                </form>
              ) : (
                <>
                  <label><input type="radio" name={`bucket-${v.desk.id}`} checked={b.id === bucketId} onChange={() => setBucketId(b.id)} /> {b.name}</label>
                  <button type="button" className="btn btn-small" aria-label={`Rename ${b.name}`} onClick={() => setRenaming({ id: b.id, name: b.name })}>✎</button>
                  <span className="rd-count">{b.sourceCount}</span>
                </>
              )}
            </div>
          ))}
          <form className="rd-bucket" onSubmit={(e) => { e.preventDefault(); const n = newBucket; setNewBucket(""); if (n.trim()) void act("bucket", () => api.addBucket(threadId, n)); }}>
            <input type="text" placeholder="+ New bucket" aria-label="New bucket name" value={newBucket} onChange={(e) => setNewBucket(e.target.value)} />
          </form>
        </section>
        <section className="card" aria-label="Sources in bucket" data-testid="bucket-sources">
          <h3 className="section-h">Sources in “{bucket?.name ?? ""}”</h3>
          {inBucket.length === 0 ? <p className="muted small">Pin results here, or add a file.</p> : null}
          {inBucket.map((s) => (
            <div key={s.id} className="rd-source-row" data-testid="bucket-source">
              <span>{s.kind === "file" ? "📄 " : ""}{s.title} <span className="muted">· {s.kind === "file" ? "Totul Files" : s.publisher}</span>
                {isNew(s.createdAt) ? <span className="rd-new"> new</span> : null}
                {s.flags.length ? <span className="error small"> ⚑ flagged</span> : null}
              </span>
              <button type="button" className="btn btn-small" aria-label={`Unpin ${s.title}`} onClick={() => bucketId && void act("unpin", () => api.unpin(s.id, bucketId))}>Unpin</button>
            </div>
          ))}
          <div className="rd-head">
            <button type="button" className="btn btn-small" data-testid="add-file" onClick={() => { setFiles(null); void api.files().then(setFiles).catch((e: Error) => setError(e.message)); }}>+ Add file</button>
          </div>
          {files ? (
            <form className="rd-files" data-testid="file-picker" onSubmit={(e) => { e.preventDefault(); const p = filePath || files[0]?.path; if (p && bucketId) { setFiles(null); void act("file", () => api.addFile(bucketId, p)); } }}>
              <label className="small muted" htmlFor={`file-${v.desk.id}`}>Totul Files (read only)</label>
              <select id={`file-${v.desk.id}`} value={filePath} onChange={(e) => setFilePath(e.target.value)}>
                {files.map((f) => <option key={f.path} value={f.path} disabled={f.size === null}>{f.name}{f.size === null ? " (missing)" : ""}</option>)}
              </select>
              <button type="submit" className="btn btn-small">Add to bucket</button>
            </form>
          ) : null}
        </section>
      </div>

      <div className="rd-col">
        <section className="card" aria-label="Prompts board" data-testid="prompts-board">
          <div className="rd-head">
            <h2>Prompts board</h2>
            <span className="rd-banner" data-testid="desk-status">Research: {v.sources.filter((s) => s.state !== "discarded").length} sources, {v.buckets.length} bucket{v.buckets.length === 1 ? "" : "s"}</span>
            {v.slidesAffected ? <span className="rd-banner dk-stale" data-testid="slides-affected">◐ {v.slidesAffected} slide{v.slidesAffected === 1 ? "" : "s"} affected</span> : null}
          </div>
          {v.promptNotice ? <p className="error small">{v.promptNotice}</p> : null}
          {v.prompts.map((p) => (
            <article key={p.id} className="rd-prompt" data-testid="prompt-card" data-prompt-id={p.id} data-state={p.state}>
              <div className="rd-prompt-top">
                <span className={`rd-state rd-state-${busy === `run:${p.id}` ? "running" : p.state}`}>{busy === `run:${p.id}` ? "running · research worker" : p.state.replace("_", " ")}</span>
                <span className="muted small">{p.origin === "tam" ? (p.edited ? "Tam · edited by you" : "suggested by Tam") : "yours"}</span>
                <span className="spacer" />
                <span className="muted small">web only · no private data</span>
              </div>
              {editing?.id === p.id ? (
                <form onSubmit={(e) => { e.preventDefault(); const ed = editing; setEditing(null); void act("edit", () => api.editPrompt(ed.id, ed.text)); }}>
                  <textarea aria-label="Edit prompt" rows={2} value={editing.text} onChange={(e) => setEditing({ id: p.id, text: e.target.value })} />
                  <button type="submit" className="btn btn-small">Save</button>
                </form>
              ) : <p className="rd-prompt-text">{p.text}</p>}
              <div className="rd-head">
                <button type="button" className="btn btn-small btn-primary" data-testid="run-prompt" disabled={!!busy} onClick={() => void run(p.id)}>▶ Run</button>
                <button type="button" className="btn btn-small" onClick={() => setEditing({ id: p.id, text: p.text })}>Edit</button>
                <button type="button" className="btn btn-small" aria-label={`Delete prompt: ${p.text}`} onClick={() => void act("delete", () => api.deletePrompt(p.id))}>Delete</button>
                {p.resultCount ? <span className="muted small">{p.resultCount} result{p.resultCount === 1 ? "" : "s"}</span> : null}
              </div>
            </article>
          ))}
          <form className="rd-head" onSubmit={(e) => { e.preventDefault(); const t = newPrompt; setNewPrompt(""); if (t.trim()) void act("add", () => api.addPrompt(threadId, t)); }}>
            <input type="text" className="rd-add-prompt" placeholder="Add a prompt" aria-label="Add a prompt" value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} />
            <button type="submit" className="btn btn-small">Add</button>
          </form>
        </section>
        <section aria-label="Results" data-testid="results">
          <h3 className="section-h">Results</h3>
          {runNotice ? <p className="muted small" role="status" data-testid="run-notice">{runNotice}</p> : null}
          {results.map((s) => (
            <div key={s.id} className="rd-result" data-testid="result-card" data-source-id={s.id} data-flagged={s.flags.length ? "true" : "false"}>
              <div className="rd-result-actions">
                <button type="button" className="btn btn-small" data-testid="pin" disabled={!bucketId} aria-label={`Pin ${s.title} to ${bucket?.name ?? "bucket"}`} onClick={() => bucketId && void act("pin", () => api.pin(s.id, bucketId))}>📌 Pin</button>
                <button type="button" className="btn btn-small" data-testid="discard" aria-label={`Discard ${s.title}`} onClick={() => void act("discard", () => api.discard(s.id))}>Discard</button>
              </div>
              <GenRender spec={sourceSpec(s)} />
            </div>
          ))}
        </section>
      </div>

      <div className="rd-col">
        <section className="card" aria-label="Notes" data-testid="notes-panel">
          <div className="rd-head">
            <h2>Notes · {bucket?.name ?? ""}</h2>
            <span className="spacer" />
            <div className="rd-scope">
              <button type="button" className="chip" data-testid="scope-chip" aria-expanded={scopeOpen} onClick={() => setScopeOpen((o) => !o)}>👁 Sees: {v.scope.label}</button>
              {scopeOpen ? (
                <div className="rd-scope-pop" role="dialog" aria-label="What Tam can see" data-testid="scope-pop">
                  <p className="small">Tam drafts notes from exactly these pinned sources. Untick to hide one.</p>
                  {pinnedAll.length === 0 ? <p className="muted small">Nothing pinned yet.</p> : null}
                  {pinnedAll.map((s) => (
                    <label key={s.id} data-testid="scope-source">
                      <input type="checkbox" checked={s.inScope} onChange={(e) => void act("scope", () => api.setScope(s.id, e.target.checked))} />
                      <span>{s.kind === "file" ? "📄 " : ""}{s.title}{s.flags.length ? " ⚑" : ""}</span>
                    </label>
                  ))}
                  <p className="muted small">Mailbox: off in the desk. {v.scope.web}.</p>
                </div>
              ) : null}
            </div>
          </div>
          <p className="muted small" data-testid="worker-scope">{v.scope.web}</p>
          <button type="button" className="btn btn-primary" data-testid="draft-note" disabled={!!busy || inBucket.filter((s) => s.inScope).length === 0} onClick={() => void draft()}>
            {busy === "draft" ? "Tam is drafting…" : note ? "Redraft note" : "Tam: draft note"}
          </button>
          {note && bucket ? <div data-testid="note"><GenRender spec={noteSpec(note, bucket.name, v.sources, v.slidesAffected ?? null)} /></div> : <p className="muted small">No note yet. Pin sources, then ask Tam to draft one; every factual sentence must cite a pinned source.</p>}
        </section>
        {error ? <p className="error" role="alert">{error}</p> : null}
      </div>
    </div>
  );
}
