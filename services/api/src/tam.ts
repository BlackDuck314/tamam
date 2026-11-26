/**
 * Tam hub (S1-10; FR-RT-1, FR-RT-3, FR-WS-4). The api side of the TamRuntime port:
 *
 *  - one SSE stream per signed-in user (`GET /v1/tam/stream`) carrying the runtime's events to the dock;
 *  - turns in (`POST /v1/tam/messages`, `POST /v1/tam/focus` for the next-step card of a thread);
 *  - `propose_action` from the runtime becomes a POLICY REQUEST (`decide()`, audited by core-policy). It never creates
 *    an approval, a seal, an envelope or an Actor op: those only follow a person's fixed-control press (INV-1/INV-3);
 *  - `verified` events come ONLY from the api's own Verifier path (composer approve → `verify.ok`), never from a
 *    runtime. They are what turns the dock gold (ux-spec §5.9).
 *
 * Everything on the stream that came from a runtime has passed `normaliseEvent`; the web renders text, components and
 * suggestions only through its generative registry (INV-9).
 */
import type { ServerResponse } from "node:http";
import type { AuditEnv } from "@tamam/audit";
import { decide } from "@tamam/core-policy";
import type { LoadedRules } from "@tamam/policy-rules";
import type { GenSpec, RuntimeState, TamEvent, TamRuntime, TamTurn, TamUser, ThreadContext } from "@tamam/tam-runtime-port";
import type pg from "pg";

/** What the dock receives. `proposal` and `verified` are produced by the api, not the runtime. */
export type StreamEvent =
  | TamEvent
  | { type: "proposal"; threadId: string | null; decisionId: string; outcome: string; ruleId: string; summary: string; reason: string; approvers: string[] }
  | { type: "verified"; threadId: string | null; label: string; evidenceSeq: number | null; opId: string }
  | { type: "snapshot"; state: RuntimeState; suggestions: Record<string, GenSpec>; verified: Record<string, { label: string; evidenceSeq: number | null; opId: string }> };

export interface TamHubOptions {
  runtime: TamRuntime;
  /** A pg client for policy decisions (its own connection). */
  client: pg.ClientBase;
  rules: LoadedRules;
  env: AuditEnv;
  sim: boolean;
  heartbeatMs?: number;
}

interface UserState {
  streams: Set<ServerResponse>;
  state: RuntimeState;
  suggestions: Map<string, GenSpec>;
  verified: Map<string, { label: string; evidenceSeq: number | null; opId: string }>;
  seq: number;
  busy: boolean;
}

const THREAD = /^thr_[A-Za-z0-9]{1,64}$/;

export class TamInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TamInputError";
  }
}

export function createTamHub(o: TamHubOptions) {
  const users = new Map<string, UserState>();
  const key = (u: TamUser) => `${u.tenantId}:${u.personId}`;
  const st = (u: TamUser): UserState => {
    let s = users.get(key(u));
    if (!s) users.set(key(u), (s = { streams: new Set(), state: "idle", suggestions: new Map(), verified: new Map(), seq: 0, busy: false }));
    return s;
  };
  let lock: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = lock.then(fn, fn);
    lock = run.catch(() => undefined);
    return run;
  };

  function publish(u: TamUser, e: StreamEvent): void {
    const s = st(u);
    if (e.type === "state") s.state = e.state;
    if (e.type === "suggestion") s.suggestions.set(e.threadId, e.spec);
    if (e.type === "verified" && e.threadId) s.verified.set(e.threadId, { label: e.label, evidenceSeq: e.evidenceSeq, opId: e.opId });
    s.seq++;
    const frame = `id: ${s.seq}\ndata: ${JSON.stringify(e)}\n\n`;
    for (const res of s.streams) res.write(frame);
  }

  /** `propose_action` → policy request only. */
  async function propose(u: TamUser, e: Extract<TamEvent, { type: "propose_action" }>): Promise<void> {
    const d = await serial(() => decide(o.client, o.rules, {
      tenantId: u.tenantId, correlationId: e.threadId ?? "thr_dock", actionType: e.proposal.actionType, requesterId: u.personId,
      domain: e.proposal.domain, recipients: e.proposal.recipients, env: o.env, sim: o.sim,
    }));
    publish(u, {
      type: "proposal", threadId: e.threadId, decisionId: d.id, outcome: d.outcome, ruleId: d.ruleId, summary: e.proposal.summary,
      reason: d.outcome === "refuse" ? d.reason : "A person approves this with a fixed control before anything happens.", approvers: d.outcome === "refuse" ? [] : d.requiredApprovers,
    });
  }

  async function run(u: TamUser, turn: TamTurn): Promise<void> {
    const s = st(u);
    if (s.busy) throw new TamInputError("your Tam is still answering; interrupt it first");
    s.busy = true;
    try {
      for await (const e of o.runtime.send(turn)) {
        if (e.type === "propose_action") await propose(u, e).catch(() => publish(u, { type: "end", threadId: e.threadId, reason: "error", detail: "policy request failed" }));
        else publish(u, e);
      }
    } catch {
      publish(u, { type: "state", threadId: turn.threadId, state: "idle" });
      publish(u, { type: "end", threadId: turn.threadId, reason: "error", detail: "runtime failed" });
    } finally {
      s.busy = false;
    }
  }

  return {
    /** Attach an SSE response. Sends a snapshot first (state, per-thread suggestions, per-thread Verifier events). */
    subscribe(u: TamUser, res: ServerResponse): void {
      const s = st(u);
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
      res.write(`retry: 2000\n\n`);
      const snap: StreamEvent = { type: "snapshot", state: s.state, suggestions: Object.fromEntries(s.suggestions), verified: Object.fromEntries(s.verified) };
      res.write(`id: ${s.seq}\ndata: ${JSON.stringify(snap)}\n\n`);
      s.streams.add(res);
      const hb = setInterval(() => res.write(": ping\n\n"), o.heartbeatMs ?? 15_000);
      res.on("close", () => { clearInterval(hb); s.streams.delete(res); });
      void o.runtime.ensureTam(u).catch(() => undefined);
    },

    /** A user's message. Returns once the turn has been accepted; events arrive on the stream. */
    message(u: TamUser, body: { threadId?: unknown; text?: unknown }): { accepted: true; done: Promise<void> } {
      const threadId = body.threadId === undefined || body.threadId === null ? null : String(body.threadId);
      if (threadId !== null && !THREAD.test(threadId)) throw new TamInputError("threadId");
      if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 4_000) throw new TamInputError("text must be 1..4000 chars");
      if (st(u).busy) throw new TamInputError("your Tam is still answering; interrupt it first");
      return { accepted: true, done: run(u, { kind: "message", user: u, threadId, text: body.text }) };
    },

    /** The shell focused a thread: ask for its next-step card once (cached per thread). */
    focus(u: TamUser, body: { threadId?: unknown; title?: unknown; nextStep?: unknown }): { accepted: boolean; done: Promise<void> } {
      const threadId = String(body.threadId ?? "");
      if (!THREAD.test(threadId)) throw new TamInputError("threadId");
      if (typeof body.title !== "string" || !body.title.trim() || body.title.length > 200) throw new TamInputError("title");
      const s = st(u);
      if (s.suggestions.has(threadId) || s.busy) return { accepted: false, done: Promise.resolve() };
      const context: ThreadContext = { title: body.title, ...(typeof body.nextStep === "string" && body.nextStep.length <= 200 ? { nextStep: body.nextStep } : {}) };
      return { accepted: true, done: run(u, { kind: "thread_opened", user: u, threadId, context }) };
    },

    interrupt: (u: TamUser) => o.runtime.interrupt(u),

    /** Verifier read-back succeeded for an op the user approved: the ONLY source of the dock's done/gold state. */
    verified(u: TamUser, v: { threadId: string | null; label: string; evidenceSeq: number | null; opId: string }): void {
      publish(u, { type: "verified", ...v });
    },

    /** For tests and diagnostics. */
    subscribers: (u: TamUser) => st(u).streams.size,
  };
}

export type TamHub = ReturnType<typeof createTamHub>;
