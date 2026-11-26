/**
 * LettaRuntime (S1-10; adr-runtime §4.1): the resident Tam is one Letta agent per user on our own Letta server.
 *
 * Uses only Letta's documented REST API:
 *   GET  /v1/agents/?tags=…&match_all_tags=true      find the user's agent by its tag
 *   POST /v1/agents/                                  create it once (persona block, tool names, tags)
 *   POST /v1/agents/{id}/messages/stream              run a turn; SSE frames `data: {message_type, …}` then `data: [DONE]`
 *   POST /v1/agents/{id}/messages/cancel              interrupt
 *
 * Letta messages are mapped onto the closed `TamEvent` set and every event passes `normaliseEvent`. Tool calls are
 * OBSERVED: `propose_action` becomes a request event the api turns into a policy decision; `show_component` and
 * `suggest_next_step` become generative specs; any other tool only moves the avatar to "working". The agent is given
 * no credentials for anything with an external effect (ADR runtime §4.3).
 *
 * PENDING-REAL: tested against a local fake Letta server only (test/fake-letta.ts). The Letta version is pinned at
 * deployment; tool registration (MCP served by the api) and a live turn are not proven.
 */
import {
  normaliseEvent, parseProposal, suggestionSpec, TAM_TOOLS, type TamEvent, type TamRuntime, type TamTurn, type TamUser,
} from "@tamam/tam-runtime-port";
import { sseData } from "./sse.js";

export interface LettaRuntimeOptions {
  baseUrl: string;
  /** Letta server token, resolved by the deployment from its vault path. Never in config or code. */
  token: string;
  /** Model handle for new agents (e.g. an OpenAI-compatible provider configured on the Letta server). */
  model: string;
  /** Persona text for the `persona` memory block. Organisational facts live in the brain, not here. */
  persona: string;
  fetchImpl?: typeof fetch;
}

export class LettaError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "LettaError";
  }
}

interface LettaMessage {
  message_type?: string;
  content?: unknown;
  tool_call?: { name?: string | null; arguments?: string | null; tool_call_id?: string | null };
  stop_reason?: string;
  detail?: string;
}

export const userTag = (u: TamUser) => `tamam-user:${u.tenantId}:${u.personId}`;

const textOf = (c: unknown): string => {
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((p) => (p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : "")).join("");
  return "";
};

export function lettaRuntime(o: LettaRuntimeOptions): TamRuntime {
  const f = o.fetchImpl ?? fetch;
  const agents = new Map<string, Promise<string>>();
  const running = new Map<string, AbortController>();
  const headers = { authorization: `Bearer ${o.token}`, "content-type": "application/json" };

  async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const r = await f(new URL(path, o.baseUrl), { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), ...(signal ? { signal } : {}) });
    if (!r.ok) throw new LettaError(r.status, `letta ${method} ${path} → ${r.status}`);
    return (await r.json()) as T;
  }

  function ensureTam(user: TamUser): Promise<{ tamId: string }> {
    const key = userTag(user);
    let p = agents.get(key);
    if (!p) {
      p = (async () => {
        const found = await call<{ id: string }[]>("GET", `/v1/agents/?tags=${encodeURIComponent(key)}&match_all_tags=true&limit=2`);
        if (found.length > 1) throw new LettaError(409, `more than one agent tagged ${key}`);
        if (found[0]) return found[0].id;
        const created = await call<{ id: string }>("POST", "/v1/agents/", {
          name: `tam-${user.tenantId}-${user.personId}`,
          description: `Resident Tam for ${user.displayName}`,
          tags: [key, "tamam-resident"],
          model: o.model,
          memory_blocks: [{ label: "persona", value: o.persona }, { label: "human", value: `Owner: ${user.displayName}` }],
          tools: Object.keys(TAM_TOOLS),
          include_base_tools: false,
        });
        return created.id;
      })();
      agents.set(key, p);
      p.catch(() => agents.delete(key));
    }
    return p.then((tamId) => ({ tamId }));
  }

  async function* send(turn: TamTurn, signal?: AbortSignal): AsyncGenerator<TamEvent> {
    const threadId = turn.threadId;
    const out = (raw: unknown): TamEvent | null => normaliseEvent(raw);
    const { tamId } = await ensureTam(turn.user);
    const ctl = new AbortController();
    const key = userTag(turn.user);
    running.get(key)?.abort();
    running.set(key, ctl);
    signal?.addEventListener("abort", () => ctl.abort(), { once: true });
    const text = turn.kind === "message"
      ? turn.text
      : `[thread opened] ${turn.context.title}${turn.context.nextStep ? `\nKnown next step: ${turn.context.nextStep}` : ""}\nCall suggest_next_step once for this thread.`;
    const content = [{ type: "text", text: threadId ? `[thread ${threadId}]\n${text}` : text }];

    const s = out({ type: "state", threadId, state: "thinking" });
    if (s) yield s;
    // Tool calls stream as chunks keyed by tool_call_id; they are emitted once complete (next message or end).
    const calls = new Map<string, { name: string; args: string }>();
    let lastCall: string | null = null;
    let working = false;
    const flush = function* (): Generator<TamEvent> {
      for (const [, c] of calls) {
        let args: unknown;
        try { args = JSON.parse(c.args || "{}"); } catch { continue; }
        const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
        let e: TamEvent | null = null;
        if (c.name === "propose_action") {
          const proposal = parseProposal(a);
          e = proposal ? { type: "propose_action", threadId, proposal } : null;
        } else if (c.name === "show_component") {
          e = out({ type: "component", threadId, spec: { component: a["component"], props: a["props"] } });
        } else if (c.name === "suggest_next_step" && threadId) {
          e = out({ type: "suggestion", threadId, spec: suggestionSpec(threadId, { title: String(a["title"] ?? ""), rationale: String(a["rationale"] ?? ""), ...(typeof a["mode"] === "string" ? { mode: a["mode"] } : {}) }) });
        }
        if (e) yield e;
      }
      calls.clear();
      lastCall = null;
    };

    let reason: "complete" | "interrupted" | "error" = "complete";
    let detail: string | undefined;
    try {
      const r = await f(new URL(`/v1/agents/${encodeURIComponent(tamId)}/messages/stream`, o.baseUrl), {
        method: "POST", headers: { ...headers, accept: "text/event-stream" }, signal: ctl.signal,
        body: JSON.stringify({ messages: [{ role: "user", content }], stream_tokens: true }),
      });
      if (!r.ok || !r.body) throw new LettaError(r.status, `letta stream → ${r.status}`);
      for await (const data of sseData(r.body)) {
        if (data === "[DONE]") break;
        let m: LettaMessage;
        try { m = JSON.parse(data) as LettaMessage; } catch { continue; }
        const mt = m.message_type;
        if (mt !== "tool_call_message" && calls.size) yield* flush();
        if (mt === "assistant_message") {
          const e = out({ type: "token", threadId, text: textOf(m.content) });
          if (e) yield e;
        } else if (mt === "tool_call_message" && m.tool_call) {
          const id: string = m.tool_call.tool_call_id ?? lastCall ?? `call_${calls.size}`;
          const cur = calls.get(id) ?? { name: "", args: "" };
          if (m.tool_call.name) cur.name = m.tool_call.name;
          if (m.tool_call.arguments) cur.args += m.tool_call.arguments;
          calls.set(id, cur);
          lastCall = id;
          if (!working && !(cur.name in TAM_TOOLS)) {
            working = true;
            const w = out({ type: "state", threadId, state: "working" });
            if (w) yield w;
          }
        } else if (mt === "stop_reason" && m.stop_reason && !["end_turn", "requires_approval"].includes(m.stop_reason)) {
          reason = m.stop_reason === "cancelled" ? "interrupted" : "error";
          detail = m.stop_reason;
        } else if (mt === "error_message") {
          reason = "error";
          detail = typeof m.detail === "string" ? m.detail : "letta error";
        }
      }
      yield* flush();
    } catch (e) {
      if (ctl.signal.aborted) reason = "interrupted";
      else { reason = "error"; detail = e instanceof LettaError ? e.message : "letta stream failed"; }
    } finally {
      if (running.get(key) === ctl) running.delete(key);
    }
    const idle = out({ type: "state", threadId, state: "idle" });
    if (idle) yield idle;
    yield { type: "end", threadId, reason, ...(detail ? { detail } : {}) };
  }

  return {
    kind: "letta",
    ensureTam,
    send: (turn, signal) => send(turn, signal),
    async interrupt(user) {
      const key = userTag(user);
      running.get(key)?.abort();
      const p = agents.get(key);
      if (p) await call("POST", `/v1/agents/${encodeURIComponent(await p)}/messages/cancel`, {}).catch(() => undefined);
    },
  };
}
