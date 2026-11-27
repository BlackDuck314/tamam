/**
 * Presentation editor mode (E8 thin; storyboard scenes 4–6; ux-spec presentation editor; wireframe 04-deck).
 *
 *  top     "N slides affected by updated findings" banner when desk sources/notes changed after generation
 *  left    slide list (index · title · edited · ◐ stale · ⚑ flagged) with reorder controls for content slides
 *  centre  slide canvas (generative registry, GenSlide) with its citation footer; inline edit; per-slide regenerate;
 *          Export PDF (internal); Attach to email (opens the Email mode with the export pre-attached)
 *  right   the editable outline (before slides: the main surface) and the latest export with its sha256
 *
 * Everything generated renders through the generative registry (INV-9). Edit, reorder, regenerate and export change
 * internal deck state only, so they are plain host controls. The only external effect, sending the PDF, stays in the
 * Email mode behind the fixed approval frame, which shows the attachment hash.
 */
import { useCallback, useEffect, useState } from "react";
import { GenRender } from "../registry/generative/index.js";
import { pendingAttachments } from "./attachments.js";
import { slideSpec, type DeckApi, type DeckView, type GenOutcome } from "./deckApi.js";

export function DeckMode({ api, threadId, onOpenEmail, refreshKey }: { api: DeckApi; threadId: string; onOpenEmail: () => void; refreshKey?: unknown }) {
  const [v, setV] = useState<DeckView | null>(null);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ title: string; bullets: string; notes: string } | null>(null);
  const [newItem, setNewItem] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const act = useCallback(async (label: string, fn: () => Promise<DeckView>) => {
    setBusy(label);
    setError(null);
    try { setV(await fn()); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }, []);
  const gen = useCallback(async (label: string, fn: () => Promise<GenOutcome>) => {
    setBusy(label);
    setError(null);
    try {
      const r = await fn();
      setV(r.view);
      if (r.status === "needs_human") setError("Tam could not produce a valid result this time (needs you). Nothing was changed.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }, []);

  useEffect(() => { void act("load", () => api.get(threadId)); }, [api, threadId, act, refreshKey]);

  if (!v) return <div className="dk-loading muted" data-testid="deck-mode" data-state="loading">{error ? <span className="error" role="alert">{error}</span> : "Opening the presentation editor…"}</div>;

  const slide = v.slides[Math.min(sel, Math.max(0, v.slides.length - 1))];
  const latest = v.exports[0] ?? null;
  const content = v.slides.filter((s) => s.kind === "content");
  const startEdit = () => slide && setEditing({ title: slide.title, bullets: slide.bullets.map((b) => b.text).join("\n"), notes: slide.notes });
  const saveEdit = () => {
    if (!slide || !editing) return;
    const e = editing;
    setEditing(null);
    void act("edit", () => api.editSlide(slide.id, { title: e.title, ...(slide.kind !== "sources" ? { bullets: e.bullets.split("\n").map((x) => x.trim()).filter(Boolean) } : {}), notes: e.notes }));
  };
  const exportPdf = async () => {
    setBusy("export");
    setError(null);
    try {
      const r = await api.exportPdf(threadId);
      setV(r.view);
      setNotice(`Exported ${r.export.name} · sha256:${r.export.sha256.slice(0, 12)}…`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const attach = () => {
    if (!latest || !latest.current) return;
    pendingAttachments.set(threadId, { exportId: latest.id, name: latest.name, sha256: latest.sha256, size: latest.size });
    onOpenEmail();
  };

  return (
    <div className="dk" data-testid="deck-mode" data-state="ready" data-version={v.deck?.version ?? 0} data-stale={v.staleCount}>
      {v.staleCount > 0 ? (
        <div className="card dk-banner" role="status" data-testid="deck-stale-banner">
          <span aria-hidden="true">◐</span> <b>{v.staleCount} slide{v.staleCount === 1 ? "" : "s"} affected by updated findings</b> (desk sources or notes changed after they were generated). Regenerate each to re-check its sources.
        </div>
      ) : null}

      {!v.deck ? (
        <section className="card dk-empty" aria-label="Make a deck" data-testid="deck-empty">
          <h2>Make a deck from the research desk</h2>
          <p className="muted">Tam drafts an outline from your desk findings; you edit it, then Tam writes the slides in the house template. Every content slide cites the desk.</p>
          <p className="small" data-testid="deck-material">Desk material: {v.material.findings} finding{v.material.findings === 1 ? "" : "s"}, {v.material.passages} cited passage{v.material.passages === 1 ? "" : "s"} (pinned, in-scope sources only).</p>
          <button type="button" className="btn btn-primary" data-testid="propose-outline" disabled={!!busy || v.material.findings === 0} onClick={() => void gen("outline", () => api.generateOutline(threadId))}>
            {busy === "outline" ? "Tam is outlining…" : "Tam: propose an outline"}
          </button>
          {v.material.findings === 0 ? <p className="muted small">Draft a bucket note on the research desk first.</p> : null}
        </section>
      ) : (
        <div className="dk-cols">
          <nav className="dk-list" aria-label="Slides" data-testid="slide-list">
            <h3 className="section-h">Slides · v{v.deck.version}</h3>
            {v.slides.length === 0 ? <p className="muted small">No slides yet. Edit the outline, then generate.</p> : null}
            {v.slides.map((s, i) => (
              <div key={s.id} className={`dk-thumb${i === sel ? " selected" : ""}`} data-testid="slide-thumb" data-slide-id={s.id} data-stale={s.stale ? "true" : "false"}>
                <button type="button" className="dk-thumb-main" aria-current={i === sel} onClick={() => { setSel(i); setEditing(null); }}>
                  <span>{i + 1} · {s.title}</span>
                  {s.edited ? <span className="muted small"> edited by you</span> : null}
                  {s.stale ? <span className="dk-stale" title={s.stale.reason} data-testid="stale-badge"> ◐ stale</span> : null}
                  {s.bullets.some((b) => b.flags.length) ? <span className="error small"> ⚑</span> : null}
                </button>
                {s.kind === "content" ? (
                  <span className="dk-move">
                    <button type="button" className="btn btn-small" aria-label={`Move ${s.title} up`} disabled={!!busy || content[0]?.id === s.id} onClick={() => { setSel(i - 1); void act("move", () => api.moveSlide(s.id, content.findIndex((c) => c.id === s.id) - 1)); }}>↑</button>
                    <button type="button" className="btn btn-small" aria-label={`Move ${s.title} down`} disabled={!!busy || content.at(-1)?.id === s.id} onClick={() => { setSel(i + 1); void act("move", () => api.moveSlide(s.id, content.findIndex((c) => c.id === s.id) + 1)); }}>↓</button>
                  </span>
                ) : null}
              </div>
            ))}
          </nav>

          <div className="dk-centre">
            {slide ? (
              editing ? (
                <form className="card dk-editor" aria-label="Edit slide text" data-testid="slide-editor" onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
                  <label className="field"><span className="muted small">Title</span><input aria-label="Slide title" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
                  {slide.kind !== "sources" ? (
                    <label className="field"><span className="muted small">Bullets (one per line; an edited line keeps its citation)</span>
                      <textarea aria-label="Slide bullets" rows={6} value={editing.bullets} onChange={(e) => setEditing({ ...editing, bullets: e.target.value })} /></label>
                  ) : null}
                  <label className="field"><span className="muted small">Speaker notes</span><textarea aria-label="Speaker notes" rows={2} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></label>
                  <div className="dk-actions">
                    <button type="submit" className="btn btn-primary" data-testid="save-slide">Save</button>
                    <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </form>
              ) : <div data-testid="slide" data-slide-id={slide.id}><GenRender spec={slideSpec(slide, v.slides.length)} /></div>
            ) : null}
            <div className="dk-actions">
              {slide?.kind === "content" ? (
                <button type="button" className="btn" data-testid="regenerate-slide" disabled={!!busy} onClick={() => void gen("regen", () => api.regenerateSlide(slide.id))}>
                  {busy === "regen" ? "Re-checking sources…" : "Regenerate slide"}
                </button>
              ) : null}
              {slide && slide.kind !== "sources" && !editing ? <button type="button" className="btn" data-testid="edit-slide" disabled={!!busy} onClick={startEdit}>Edit text</button> : null}
              <span className="spacer" />
              <button type="button" className="btn" data-testid="export-pdf" disabled={!!busy || v.slides.length === 0 || v.staleCount > 0} title={v.staleCount > 0 ? "Regenerate stale slides first" : "Render the house template to PDF"} onClick={() => void exportPdf()}>
                {busy === "export" ? "Exporting…" : "Export PDF"}
              </button>
              <button type="button" className="btn btn-primary" data-testid="attach-to-email" disabled={!latest?.current} onClick={attach}>Attach to email →</button>
            </div>
            {notice ? <p className="muted small" role="status" data-testid="deck-notice">{notice}</p> : null}
            {error ? <p className="error" role="alert">{error}</p> : null}
          </div>

          <aside className="dk-side">
            <section className="card" aria-label="Outline" data-testid="outline">
              <h3 className="section-h">Outline <span className="muted small">(editable)</span></h3>
              <ol className="dk-outline">
                {v.outline.map((o, i) => (
                  <li key={o.id} data-testid="outline-item">
                    <form onSubmit={(e) => { e.preventDefault(); const t = drafts[o.id]; if (t !== undefined && t !== o.title) void act("outline", () => api.editOutlineItem(o.id, t)); }}>
                      <input aria-label={`Outline item ${i + 1}`} value={drafts[o.id] ?? o.title} onChange={(e) => setDrafts({ ...drafts, [o.id]: e.target.value })}
                        onBlur={() => { const t = drafts[o.id]; if (t !== undefined && t !== o.title) void act("outline", () => api.editOutlineItem(o.id, t)); }} />
                    </form>
                    <span className="dk-move">
                      <button type="button" className="btn btn-small" aria-label={`Move outline item ${i + 1} up`} disabled={!!busy || i === 0} onClick={() => void act("outline", () => api.moveOutlineItem(o.id, "up"))}>↑</button>
                      <button type="button" className="btn btn-small" aria-label={`Move outline item ${i + 1} down`} disabled={!!busy || i === v.outline.length - 1} onClick={() => void act("outline", () => api.moveOutlineItem(o.id, "down"))}>↓</button>
                      <button type="button" className="btn btn-small" aria-label={`Delete outline item ${i + 1}`} disabled={!!busy} onClick={() => void act("outline", () => api.deleteOutlineItem(o.id))}>✕</button>
                    </span>
                    {o.findings.length ? <p className="muted small">◆ {o.findings.join(" · ")}</p> : null}
                  </li>
                ))}
              </ol>
              <form className="dk-actions" onSubmit={(e) => { e.preventDefault(); const t = newItem; setNewItem(""); if (t.trim()) void act("outline", () => api.addOutlineItem(threadId, t)); }}>
                <input aria-label="Add an outline item" placeholder="+ Add an item" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
              </form>
              <p className="muted small">{v.outline.length + 2} slides in the house template (title, {v.outline.length} content, sources); 6–10 allowed.</p>
              <div className="dk-actions">
                <button type="button" className="btn btn-primary" data-testid="generate-slides" disabled={!!busy || v.outline.length < 4 || v.outline.length > 8} onClick={() => void gen("slides", () => api.generateSlides(threadId))}>
                  {busy === "slides" ? "Tam is writing slides…" : v.slides.length ? "Regenerate all slides" : "Tam: generate slides"}
                </button>
                <button type="button" className="btn" disabled={!!busy} onClick={() => void gen("outline", () => api.generateOutline(threadId))}>Re-propose outline</button>
              </div>
            </section>
            <section className="card" aria-label="Exports" data-testid="exports">
              <h3 className="section-h">Export</h3>
              {latest ? (
                <div data-testid="latest-export" data-current={latest.current ? "true" : "false"} data-sha256={latest.sha256}>
                  <p className="small"><span aria-hidden="true">📄</span> {latest.name} · {Math.max(1, Math.round(latest.size / 1024))} KB · v{latest.deckVersion}</p>
                  <p className="mono small" dir="ltr" title={`sha256:${latest.sha256}`}>sha256:{latest.sha256.slice(0, 16)}…</p>
                  {latest.current
                    ? <p className="small ok-text">Current: matches the deck as it is now.</p>
                    : <p className="gen-warn small" data-testid="export-outdated">◐ Out of date: the deck was edited after this export. Export again before attaching.</p>}
                  <a className="internal-link small" href={api.fileUrl(latest.id)} download={latest.name}>Download PDF</a>
                </div>
              ) : <p className="muted small">No export yet.</p>}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
