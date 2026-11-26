/**
 * Resident Tam stream for the dock (S1-10; FR-WS-4). One SSE stream per signed-in user from the api
 * (`/api/v1/tam/stream`, same origin, CSP `connect-src 'self'`), turns posted to `/api/v1/tam/messages`, and the
 * thread's next-step card requested with `/api/v1/tam/focus`.
 *
 * INV-9: nothing here renders. `tamItems` turns stream events into GENERATIVE specs (`{ component, props }`) that the
 * dock passes to `GenRender`, the only path from model output to UI. Gold comes only from a `verified` event, which
 * the api publishes after the Verifier's read-back; a runtime cannot produce it.
 */
import type { AvatarState } from "../shell/TamDock.js";

export type RuntimeState = "idle" | "thinking" | "working" | "waiting";
export interface Spec { component: string; props?: unknown }
export interface Verified { label: string; evidenceSeq: number | null; opId: string }

export type StreamEvent =
  | { type: "snapshot"; state: RuntimeState; suggestions: Record<string, Spec>; verified: Record<string, Verified> }
  | { type: "state"; threadId: string | null; state: RuntimeState }
  | { type: "token"; threadId: string | null; text: string }
  | { type: "component"; threadId: string | null; spec: Spec }
  | { type: "suggestion"; threadId: string; spec: Spec }
  | { type: "proposal"; threadId: string | null; decisionId: string; outcome: string; ruleId: string; summary: string; reason: string; approvers: string[] }
  | { type: "verified"; threadId: string | null; label: string; evidenceSeq: number | null; opId: string }
  | { type: "end"; threadId: string | null; reason: string; detail?: string };

export type DockItem = { kind: "text"; text: string } | { kind: "spec"; spec: Spec } | { kind: "proposal"; e: Extract<StreamEvent, { type: "proposal" }> };

export interface TamView {
  connected: boolean;
  state: RuntimeState;
  /** Scope of the last state change (null = dock-wide). */
  stateThread: string | null;
  items: Record<string, DockItem[]>;
  suggestions: Record<string, Spec>;
  verified: Record<string, Verified>;
}

export const EMPTY_TAM: TamView = { connected: false, state: "idle", stateThread: null, items: {}, suggestions: {}, verified: {} };
export const DOCK_SCOPE = "_dock";
const scope = (t: string | null) => t ?? DOCK_SCOPE;
const MAX_ITEMS = 40;

/** Pure reducer: stream event → dock view. Unknown events leave the view unchanged. */
export function reduceTam(v: TamView, e: StreamEvent): TamView {
  const push = (t: string | null, item: DockItem): TamView => {
    const k = scope(t);
    const cur = v.items[k] ?? [];
    const last = cur.at(-1);
    const next = item.kind === "text" && last?.kind === "text" ? [...cur.slice(0, -1), { kind: "text" as const, text: last.text + item.text }] : [...cur, item];
    return { ...v, items: { ...v.items, [k]: next.slice(-MAX_ITEMS) } };
  };
  switch (e.type) {
    case "snapshot": return { ...v, connected: true, state: e.state, suggestions: { ...e.suggestions }, verified: { ...e.verified } };
    case "state": return { ...v, state: e.state, stateThread: e.threadId };
    case "token": return push(e.threadId, { kind: "text", text: e.text });
    case "component": return push(e.threadId, { kind: "spec", spec: e.spec });
    case "proposal": return push(e.threadId, { kind: "proposal", e });
    case "suggestion": return { ...v, suggestions: { ...v.suggestions, [e.threadId]: e.spec } };
    case "verified": return e.threadId ? { ...v, verified: { ...v.verified, [e.threadId]: { label: e.label, evidenceSeq: e.evidenceSeq, opId: e.opId } } } : v;
    case "end": {
      // Close the current text run so the next turn starts a new card.
      const k = scope(e.threadId);
      const cur = v.items[k] ?? [];
      return e.reason === "error" ? push(e.threadId, { kind: "text", text: "\n(Your Tam hit a problem; nothing was done.)" }) : { ...v, items: { ...v.items, [k]: [...cur] } };
    }
    default: return v;
  }
}

/** Dock items as generative specs. Text is a GenText; a policy request is a GenText that explains, never a control. */
export function itemSpec(i: DockItem): Spec {
  if (i.kind === "text") return { component: "GenText", props: { body: i.text } };
  if (i.kind === "spec") return i.spec;
  const p = i.e;
  const body = p.outcome === "refuse"
    ? `${p.summary}: refused by policy ${p.ruleId}. ${p.reason}`
    : `${p.summary}: needs approval (${p.ruleId}). ${p.reason}`;
  return { component: "GenText", props: { title: "Policy request", body } };
}

/** Avatar for the dock. `done` ONLY from a Verifier event for the open thread (ux-spec §5.9). */
export function avatarFor(v: TamView, o: { threadId: string | null; rolodex: boolean; homeSuggestion: boolean; threadLive: boolean }): AvatarState {
  if (o.threadId && v.verified[o.threadId]) return "done";
  if (o.rolodex) return "thinking";
  const mine = v.stateThread === null || v.stateThread === o.threadId;
  if (mine && (v.state === "thinking" || v.state === "working")) return v.state;
  if (o.homeSuggestion) return "waiting";
  if (o.threadLive) return "working";
  if (o.threadId && v.suggestions[o.threadId]) return "waiting";
  return "idle";
}

export interface TamPort {
  connect(onEvent: (e: StreamEvent) => void, onStatus?: (connected: boolean) => void): () => void;
  send(threadId: string | null, text: string): Promise<void>;
  focus(threadId: string, title: string, nextStep?: string): Promise<void>;
}

/** Same-origin HTTP + EventSource client. The session cookie / Access assertion authenticates (S1-08). */
export class HttpTamPort implements TamPort {
  constructor(private readonly base = "/api/v1/tam") {}
  connect(onEvent: (e: StreamEvent) => void, onStatus?: (connected: boolean) => void): () => void {
    const es = new EventSource(`${this.base}/stream`);
    es.onmessage = (m) => {
      try { onEvent(JSON.parse(String(m.data)) as StreamEvent); } catch { /* ignore malformed frames */ }
    };
    es.onopen = () => onStatus?.(true);
    es.onerror = () => onStatus?.(false);
    return () => es.close();
  }
  private async post(path: string, body: unknown): Promise<void> {
    const r = await fetch(`${this.base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`tam ${path} ${r.status}`);
  }
  send(threadId: string | null, text: string) { return this.post("/messages", { threadId, text }); }
  focus(threadId: string, title: string, nextStep?: string) { return this.post("/focus", { threadId, title, ...(nextStep ? { nextStep } : {}) }); }
}
