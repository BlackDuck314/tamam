/**
 * Research desk API port (E7). `HttpResearchApi` talks to `/api/v1/research` on the same origin (CSP `connect-src
 * 'self'`), behind S1-08 auth. Every call changes internal desk state only; nothing here can send, publish or fetch a
 * URL (web search runs server-side in the Research worker, which gets the prompt text only).
 */
export type WebFlag = "instruction_to_ai" | "role_override" | "tool_call" | "exfiltration" | "hidden_text" | "requests_secret";
export interface SourceView {
  id: string; kind: "web" | "file"; title: string; publisher: string; published: string | null; urlText: string | null; excerpt: string;
  flags: WebFlag[]; flaggedQuote: string | null; state: "result" | "pinned" | "discarded"; inScope: boolean; bucketIds: string[]; promptId: string | null; createdAt: string;
}
export interface PromptView { id: string; text: string; origin: "tam" | "user"; edited: boolean; state: string; resultCount: number }
export interface BucketView { id: string; name: string; sourceCount: number }
export interface NoteView {
  id: string; bucketId: string; version: number; createdAt: string; uncitedCount: number; sourcesChangedCount: number; sourcesChangedAt: string | null;
  blocks: { text: string; uncited: boolean; citations: { n: number; sourceId: string; sourceTitle: string; quote: string; start: number; end: number; flags: WebFlag[] }[] }[];
  findings: { text: string; sourceIds: string[] }[];
}
export interface DeskView {
  desk: { id: string; threadId: string; topic: string };
  buckets: BucketView[]; prompts: PromptView[]; sources: SourceView[]; notes: NoteView[];
  scope: { buckets: number; sources: number; label: string; web: string };
  promptNotice: string | null;
  /** E8: slides of this thread's deck made stale by desk changes (null = no deck yet). */
  slidesAffected?: number | null;
}
export interface RunOutcome { status: "ok" | "partial" | "no_results"; reason?: string; added: number; flagged: number; view: DeskView }
export type DraftOutcome = { status: "drafted"; noteId: string; uncited: number; view: DeskView } | { status: "needs_human"; errors: string[]; view: DeskView };
export interface FileShortcut { path: string; name: string; size: number | null }

export class ResearchApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ResearchApiError";
  }
}

export interface ResearchApi {
  open(threadId: string, topic: string): Promise<DeskView>;
  addPrompt(threadId: string, text: string): Promise<DeskView>;
  editPrompt(promptId: string, text: string): Promise<DeskView>;
  deletePrompt(promptId: string): Promise<DeskView>;
  runPrompt(promptId: string): Promise<RunOutcome>;
  addBucket(threadId: string, name: string): Promise<DeskView>;
  renameBucket(bucketId: string, name: string): Promise<DeskView>;
  pin(sourceId: string, bucketId: string): Promise<DeskView>;
  unpin(sourceId: string, bucketId: string): Promise<DeskView>;
  discard(sourceId: string): Promise<DeskView>;
  setScope(sourceId: string, inScope: boolean): Promise<DeskView>;
  draftNote(bucketId: string): Promise<DraftOutcome>;
  files(): Promise<FileShortcut[]>;
  addFile(bucketId: string, path: string): Promise<DeskView>;
}

const e = encodeURIComponent;
export class HttpResearchApi implements ResearchApi {
  constructor(private readonly base = "/api/v1/research") {}
  private async call<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(`${this.base}${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new ResearchApiError(r.status, json.error ?? `research API ${r.status}`);
    return json;
  }
  open(threadId: string, topic: string) { return this.call<DeskView>("/desks", { threadId, topic }); }
  addPrompt(threadId: string, text: string) { return this.call<DeskView>(`/desks/${e(threadId)}/prompts`, { text }); }
  editPrompt(promptId: string, text: string) { return this.call<DeskView>(`/prompts/${e(promptId)}`, { text }); }
  deletePrompt(promptId: string) { return this.call<DeskView>(`/prompts/${e(promptId)}/delete`, {}); }
  runPrompt(promptId: string) { return this.call<RunOutcome>(`/prompts/${e(promptId)}/run`, {}); }
  addBucket(threadId: string, name: string) { return this.call<DeskView>(`/desks/${e(threadId)}/buckets`, { name }); }
  renameBucket(bucketId: string, name: string) { return this.call<DeskView>(`/buckets/${e(bucketId)}/rename`, { name }); }
  pin(sourceId: string, bucketId: string) { return this.call<DeskView>(`/sources/${e(sourceId)}/pin`, { bucketId }); }
  unpin(sourceId: string, bucketId: string) { return this.call<DeskView>(`/sources/${e(sourceId)}/unpin`, { bucketId }); }
  discard(sourceId: string) { return this.call<DeskView>(`/sources/${e(sourceId)}/discard`, {}); }
  setScope(sourceId: string, inScope: boolean) { return this.call<DeskView>(`/sources/${e(sourceId)}/scope`, { inScope }); }
  draftNote(bucketId: string) { return this.call<DraftOutcome>(`/buckets/${e(bucketId)}/note`, {}); }
  async files() { return (await this.call<{ files: FileShortcut[] }>("/files")).files; }
  addFile(bucketId: string, path: string) { return this.call<DeskView>(`/buckets/${e(bucketId)}/files`, { path }); }
}

/** Spec for the generative registry (INV-9): the card is DATA; pin/discard are host controls around it. */
export function sourceSpec(s: SourceView) {
  return {
    component: "GenSourceCard",
    props: {
      title: s.title, publisher: s.publisher, date: s.published ?? "", urlText: s.urlText ?? "", excerpt: s.excerpt,
      flags: s.flags, flaggedQuote: s.flaggedQuote ?? "", origin: s.kind === "file" ? "Totul Files" : "web source",
    },
  };
}

/** Spec for the bucket note. Citation numbers are per note, in order of first use. */
export function noteSpec(note: NoteView, bucketName: string, sources: SourceView[], slidesAffected: number | null = null) {
  const nums = new Map<string, number>();
  const citations: string[][] = [];
  const numFor = (sourceId: string, quote: string, flagged: boolean) => {
    const key = `${sourceId}|${quote}`;
    let n = nums.get(key);
    if (!n) {
      n = nums.size + 1;
      nums.set(key, n);
      citations.push([String(n), sources.find((s) => s.id === sourceId)?.title ?? "source", quote, flagged ? "flagged" : ""]);
    }
    return n;
  };
  const blocks = note.blocks.map((b) => [b.text, b.uncited ? "uncited" : "cited", b.citations.map((c) => numFor(c.sourceId, c.quote, c.flags.length > 0)).join(",")]);
  const bySource = new Map<string, number>();
  for (const [key, n] of nums) { const id = key.split("|")[0]!; if (!bySource.has(id)) bySource.set(id, n); }
  const findings = note.findings.map((f) => [f.text, f.sourceIds.map((id) => bySource.get(id)).filter((n): n is number => !!n).join(",")]);
  const staleNotice = note.sourcesChangedCount > 0
    ? `Sources changed since this note was drafted (${note.sourcesChangedCount} change${note.sourcesChangedCount === 1 ? "" : "s"}). ${deckLine(slidesAffected)}`
    : slidesAffected ? deckLine(slidesAffected) : "";
  return { component: "GenResearchNote", props: { title: `Notes · ${bucketName}`, blocks, citations, findings, staleNotice } };
}

/** The desk's view of the deck (E8): the real count of slides made stale by desk changes. */
export const deckLine = (n: number | null) => (n === null ? "Deck: no deck yet." : `Deck: ${n} slide${n === 1 ? "" : "s"} affected.`);
