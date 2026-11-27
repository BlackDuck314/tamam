/**
 * Presentation editor API port (E8). `HttpDeckApi` talks to `/api/v1/deck` on the same origin (CSP `connect-src 'self'`),
 * behind S1-08 auth. Every call changes internal deck state or reads an export; nothing here can send. Sending the PDF
 * happens in the Email mode, behind the fixed approval frame, with the export's sha256 sealed into the content hash.
 */
export type WebFlag = "instruction_to_ai" | "role_override" | "tool_call" | "exfiltration" | "hidden_text" | "requests_secret";
export interface Bullet { text: string; cites: number[]; flags: WebFlag[]; uncited: boolean }
export interface SlideCitation { n: number; sourceId: string; sourceTitle: string; quote: string; flags: WebFlag[] }
export interface SlideView {
  id: string; kind: "title" | "content" | "sources"; index: number; title: string; bullets: Bullet[]; notes: string; edited: boolean;
  outlineItemId: string | null; generatedAt: string | null; stale: { reason: string; at: string } | null;
  citations: SlideCitation[]; findings: string[]; uncited: boolean;
}
export interface OutlineItemView { id: string; title: string; findingIds: string[]; findings: string[]; edited: boolean }
export interface ExportView { id: string; name: string; mime: string; sha256: string; size: number; deckVersion: number; current: boolean; createdAt: string }
export interface DeckView {
  threadId: string;
  deck: { id: string; title: string; version: number; state: "outline" | "slides" } | null;
  outline: OutlineItemView[]; slides: SlideView[]; exports: ExportView[]; staleCount: number;
  material: { findings: number; passages: number };
  notice: string | null;
}
export type GenOutcome = { status: "ok"; view: DeckView } | { status: "needs_human"; errors: string[]; view: DeckView };

export class DeckApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "DeckApiError";
  }
}

export interface DeckApi {
  get(threadId: string): Promise<DeckView>;
  generateOutline(threadId: string): Promise<GenOutcome>;
  addOutlineItem(threadId: string, title: string): Promise<DeckView>;
  editOutlineItem(itemId: string, title: string): Promise<DeckView>;
  deleteOutlineItem(itemId: string): Promise<DeckView>;
  moveOutlineItem(itemId: string, dir: "up" | "down"): Promise<DeckView>;
  generateSlides(threadId: string): Promise<GenOutcome>;
  editSlide(slideId: string, patch: { title?: string; bullets?: string[]; notes?: string }): Promise<DeckView>;
  regenerateSlide(slideId: string): Promise<GenOutcome>;
  moveSlide(slideId: string, to: number): Promise<DeckView>;
  exportPdf(threadId: string): Promise<{ export: ExportView; view: DeckView }>;
  /** Same-origin download path of an export (internal; the file never leaves except as a sealed attachment). */
  fileUrl(exportId: string): string;
}

const e = encodeURIComponent;
export class HttpDeckApi implements DeckApi {
  constructor(private readonly base = "/api/v1/deck") {}
  private async call<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(`${this.base}${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new DeckApiError(r.status, json.error ?? `deck API ${r.status}`);
    return json;
  }
  get(threadId: string) { return this.call<DeckView>(`/decks/${e(threadId)}`); }
  generateOutline(threadId: string) { return this.call<GenOutcome>(`/decks/${e(threadId)}/outline`, {}); }
  addOutlineItem(threadId: string, title: string) { return this.call<DeckView>(`/decks/${e(threadId)}/outline/items`, { title }); }
  editOutlineItem(itemId: string, title: string) { return this.call<DeckView>(`/outline/${e(itemId)}`, { title }); }
  deleteOutlineItem(itemId: string) { return this.call<DeckView>(`/outline/${e(itemId)}/delete`, {}); }
  moveOutlineItem(itemId: string, dir: "up" | "down") { return this.call<DeckView>(`/outline/${e(itemId)}/move`, { dir }); }
  generateSlides(threadId: string) { return this.call<GenOutcome>(`/decks/${e(threadId)}/slides`, {}); }
  editSlide(slideId: string, patch: { title?: string; bullets?: string[]; notes?: string }) { return this.call<DeckView>(`/slides/${e(slideId)}`, patch); }
  regenerateSlide(slideId: string) { return this.call<GenOutcome>(`/slides/${e(slideId)}/regenerate`, {}); }
  moveSlide(slideId: string, to: number) { return this.call<DeckView>(`/slides/${e(slideId)}/move`, { to }); }
  exportPdf(threadId: string) { return this.call<{ export: ExportView; view: DeckView }>(`/decks/${e(threadId)}/export`, {}); }
  fileUrl(exportId: string) { return `${this.base}/exports/${e(exportId)}/file`; }
}

/**
 * Spec for the generative registry (INV-9): the slide is DATA. `bullets` rows are [text, "1,2", "flagged" | "",
 * "uncited" | ""]; `citations` rows are [n, source title, verbatim quote, "flagged" | ""].
 */
export function slideSpec(s: SlideView, total: number) {
  return {
    component: "GenSlide",
    props: {
      kind: s.kind,
      label: s.kind === "title" ? "HOUSE TEMPLATE · TITLE" : s.kind === "sources" ? "HOUSE TEMPLATE · SOURCES" : `HOUSE TEMPLATE · SLIDE ${s.index + 1} OF ${total}`,
      title: s.title,
      bullets: s.bullets.map((b) => [b.text, b.cites.join(","), b.flags.length ? "flagged" : "", b.uncited && s.kind === "content" ? "uncited" : ""]),
      citations: s.citations.map((c) => [String(c.n), c.sourceTitle, c.quote, c.flags.length ? "flagged" : ""]),
      notes: s.notes,
      staleNotice: s.stale ? `Stale: ${s.stale.reason}. Regenerate to re-check its sources.` : "",
      footnote: s.edited ? "Edited by you · Tam will not overwrite without a regenerate" : "",
    },
  };
}
