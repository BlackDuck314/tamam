/**
 * Thread API port (stub for services/api, S1-08). The shell only talks to `ThreadApi`; the
 * implementation here persists a small JSON document in a `KeyValueStore` (localStorage in the
 * browser, a Map in tests). The real BFF replaces `JsonThreadApi` without touching the UI.
 */
import { assertValidThread, newId, touch, type Mode, type Thread, type ThreadOrigin, MODE_LABEL } from "../model/threads.js";

export type BrakesState = { held: false } | { held: true; by: string; at: string };

export interface ThreadApi {
  list(): Promise<Thread[]>;
  get(id: string): Promise<Thread | null>;
  create(input: { title: string; origin: ThreadOrigin; firstMode: Mode; nextStep?: string }): Promise<Thread>;
  openView(threadId: string, mode: Mode): Promise<Thread>;
  /** Record that a view was used (rolodex commit / tab click). */
  touchView(threadId: string, viewId: string): Promise<Thread>;
  saveViewState(threadId: string, viewId: string, state: Record<string, string>): Promise<Thread>;
  park(threadId: string, resumeCondition: string): Promise<Thread>;
  resume(threadId: string): Promise<Thread>;
  /** Kill-switch state (INV-6). Read-only for the shell; the control lives in the fixed registry/cockpit. */
  brakes(): Promise<BrakesState>;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class MemoryStore implements KeyValueStore {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

interface Doc { version: 1; threads: Thread[]; brakes: BrakesState }

export const STORE_KEY = "tamam.threads.v1";

export class JsonThreadApi implements ThreadApi {
  constructor(private readonly store: KeyValueStore, private readonly seed: () => Thread[] = () => [], private readonly now: () => Date = () => new Date()) {}

  private read(): Doc {
    const raw = this.store.getItem(STORE_KEY);
    if (raw) {
      const doc = JSON.parse(raw) as Doc;
      if (doc.version === 1 && Array.isArray(doc.threads)) return doc;
    }
    const doc: Doc = { version: 1, threads: this.seed(), brakes: { held: false } };
    this.write(doc);
    return doc;
  }

  private write(doc: Doc) {
    for (const t of doc.threads) assertValidThread(t);
    this.store.setItem(STORE_KEY, JSON.stringify(doc));
  }

  private mutate(id: string, fn: (t: Thread) => Thread): Thread {
    const doc = this.read();
    const i = doc.threads.findIndex((t) => t.id === id);
    const existing = doc.threads[i];
    if (!existing) throw new Error(`thread not found: ${id}`);
    const next = { ...fn(structuredClone(existing)), updatedAt: this.now().toISOString() };
    assertValidThread(next);
    doc.threads[i] = next;
    this.write(doc);
    return structuredClone(next);
  }

  async list() { return structuredClone(this.read().threads); }

  async get(id: string) {
    const t = this.read().threads.find((x) => x.id === id);
    return t ? structuredClone(t) : null;
  }

  async create(input: { title: string; origin: ThreadOrigin; firstMode: Mode; nextStep?: string }) {
    const doc = this.read();
    if (input.origin.ref) {
      const dup = doc.threads.find((t) => t.origin.ref === input.origin.ref);
      if (dup) return structuredClone(dup); // one thread per origin: Start thread twice reopens it
    }
    const view = { id: newId("view"), mode: input.firstMode, title: MODE_LABEL[input.firstMode], state: {} };
    const t: Thread = {
      id: newId("thr"),
      title: input.title,
      state: "active",
      origin: input.origin,
      views: [view],
      mru: [view.id],
      ...(input.nextStep ? { nextStep: input.nextStep } : {}),
      updatedAt: this.now().toISOString(),
    };
    assertValidThread(t);
    doc.threads.unshift(t);
    this.write(doc);
    return structuredClone(t);
  }

  async openView(threadId: string, mode: Mode) {
    return this.mutate(threadId, (t) => {
      const existing = t.views.find((v) => v.mode === mode);
      if (existing) return { ...t, mru: touch(t.mru, existing.id) };
      const v = { id: newId("view"), mode, title: MODE_LABEL[mode], state: {} };
      return { ...t, views: [...t.views, v], mru: touch(t.mru, v.id) };
    });
  }

  async touchView(threadId: string, viewId: string) {
    return this.mutate(threadId, (t) => {
      if (!t.views.some((v) => v.id === viewId)) throw new Error(`view not in thread: ${viewId}`);
      return { ...t, mru: touch(t.mru, viewId) };
    });
  }

  async saveViewState(threadId: string, viewId: string, state: Record<string, string>) {
    return this.mutate(threadId, (t) => ({ ...t, views: t.views.map((v) => (v.id === viewId ? { ...v, state: { ...state } } : v)) }));
  }

  async park(threadId: string, resumeCondition: string) {
    return this.mutate(threadId, (t) => {
      if (t.state === "done") throw new Error("a done thread cannot be parked");
      return { ...t, state: "parked", resumeCondition: resumeCondition.trim() };
    });
  }

  async resume(threadId: string) {
    return this.mutate(threadId, (t) => {
      const { resumeCondition: _drop, ...rest } = t;
      return { ...rest, state: t.state === "parked" ? "active" : t.state };
    });
  }

  async brakes() { return this.read().brakes; }
}

/** Resume-condition inference stub (the Tam infers it in S1-10; ux-spec §4.6: Park asks for nothing). */
export function inferResumeCondition(t: Thread): string {
  if (t.origin.kind === "mail") return "Reply from the requester, or Tue 10:30 review ends";
  return "When you come back to it";
}
