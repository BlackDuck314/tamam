/**
 * Thread model (FR-WS-1, FR-WS-2, FR-WS-5). A thread is one piece of work, linked to its origin
 * (e.g. a mail message id), with views (mode instances, shown as tabs) kept in last-used order.
 */
export type ThreadState = "active" | "parked" | "live" | "done";

export type Mode = "plan" | "research" | "deck" | "email" | "design" | "build" | "automation";

export const MODES: readonly Mode[] = ["plan", "research", "deck", "email", "design", "build", "automation"];

export const MODE_LABEL: Readonly<Record<Mode, string>> = {
  plan: "Plan",
  research: "Research desk",
  deck: "Deck",
  email: "Email",
  design: "Design studio",
  build: "Build",
  automation: "Automation",
};

export interface ThreadOrigin {
  kind: "mail" | "manual";
  /** e.g. the mail message id that started the thread. */
  ref?: string;
}

export interface View {
  id: string;
  mode: Mode;
  title: string;
  /** Opaque per-view UI state, persisted so a deep link or reload restores it. */
  state: Record<string, string>;
}

export interface Evidence {
  label: string;
  /** Audit event id the evidence link opens (rendered as an internal route, never an external anchor). */
  auditEventId: string;
}

export interface Thread {
  id: string;
  title: string;
  state: ThreadState;
  origin: ThreadOrigin;
  views: View[];
  /** View ids, most recently used first (rolodex order, FR-WS-3). */
  mru: string[];
  /** Required when parked (FR-WS-5). */
  resumeCondition?: string;
  /** Tam's next-step suggestion shown on Home cards. */
  nextStep?: string;
  /** Only set by a Verifier event; a thread is shown gold only when this exists (ux-spec §5.9). */
  evidence?: Evidence;
  updatedAt: string;
}

export function newId(prefix: string): string {
  const rnd = globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  return `${prefix}_${rnd}`;
}

/** Move `viewId` to the front of the last-used order. */
export function touch(mru: readonly string[], viewId: string): string[] {
  return [viewId, ...mru.filter((v) => v !== viewId)];
}

export function activeView(t: Thread): View | undefined {
  const id = t.mru[0];
  return t.views.find((v) => v.id === id) ?? t.views[0];
}

/** Validation used by the API stub on every write (the real API re-validates server-side). */
export function assertValidThread(t: Thread): void {
  if (!t.id || !t.title.trim()) throw new Error("thread: id and title are required");
  if (t.state === "parked" && !t.resumeCondition?.trim()) throw new Error("thread: a parked thread needs a resume condition");
  if (t.state === "done" && !t.evidence) throw new Error("thread: done requires Verifier evidence");
  const ids = new Set(t.views.map((v) => v.id));
  if (ids.size !== t.views.length) throw new Error("thread: duplicate view id");
  if (t.mru.length !== ids.size || t.mru.some((id) => !ids.has(id))) throw new Error("thread: mru must be a permutation of view ids");
  for (const v of t.views) if (!MODES.includes(v.mode)) throw new Error(`thread: unknown mode ${v.mode}`);
}
