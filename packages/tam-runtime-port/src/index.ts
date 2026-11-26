/**
 * TamRuntime port (S1-10; FR-RT-1, FR-RT-3, FR-WS-4; adr-runtime §4). The api talks to a resident Tam only through this
 * port. The runtime can do three things that reach a person: stream text, stream GENERATIVE specs (rendered only by
 * the web's generative registry, INV-9), and REQUEST an action with `propose_action` (the api records a policy
 * decision; nothing is sealed or executed, INV-1/INV-3). It cannot emit `done`: gold is driven by the Verifier.
 */

/** States the runtime may report. `done` is deliberately absent (only a Verifier event makes a thread done). */
export const RUNTIME_STATES = ["idle", "thinking", "working", "waiting"] as const;
export type RuntimeState = (typeof RUNTIME_STATES)[number];

/** An untrusted generative spec: `{ component, props }`. The web validates it against the generative registry. */
export interface GenSpec { component: string; props: Record<string, unknown> }

/** What a Tam may request. The api turns it into `decide()`; it never becomes an approval or an Actor op here. */
export interface ProposedAction {
  actionType: string;
  /** Business domain the request is in (policy input). */
  domain: string;
  /** Brain person ids only (INV-2): never addresses. */
  recipients: string[];
  /** One line for the owner. */
  summary: string;
}

export type TamEvent =
  | { type: "state"; threadId: string | null; state: RuntimeState }
  | { type: "token"; threadId: string | null; text: string }
  | { type: "component"; threadId: string | null; spec: GenSpec }
  | { type: "suggestion"; threadId: string; spec: GenSpec }
  | { type: "propose_action"; threadId: string | null; proposal: ProposedAction }
  | { type: "end"; threadId: string | null; reason: "complete" | "interrupted" | "error"; detail?: string };

export interface TamUser { tenantId: string; personId: string; displayName: string }

/** Thread context the shell shares when a thread is focused (no message bodies, no addresses). */
export interface ThreadContext { title: string; nextStep?: string; modes?: string[] }

export type TamTurn =
  | { kind: "message"; user: TamUser; threadId: string | null; text: string }
  | { kind: "thread_opened"; user: TamUser; threadId: string; context: ThreadContext };

export interface TamRuntime {
  /** Adapter name for audit/diagnostics ("letta", "fake"). */
  readonly kind: string;
  /** One resident Tam per user: idempotent; returns the runtime's id for that user's Tam. */
  ensureTam(user: TamUser): Promise<{ tamId: string }>;
  /** Run one turn. Every yielded event has passed `normaliseEvent`. Aborting the signal ends the stream. */
  send(turn: TamTurn, signal?: AbortSignal): AsyncIterable<TamEvent>;
  /** Stop the user's running turn, if any. */
  interrupt(user: TamUser): Promise<void>;
}

// ------------------------------------------------------------------------------------------------ tool contract

/** The tools a resident Tam is given. There is no tool with an external effect; `propose_action` is a request. */
export const TAM_TOOLS = {
  propose_action: {
    name: "propose_action",
    description: "Request an action (e.g. send an email). Tamam's policy engine decides; a person approves with a fixed control. You never act yourself.",
    parameters: {
      type: "object", additionalProperties: false, required: ["action_type", "domain", "recipients", "summary"],
      properties: {
        action_type: { type: "string", pattern: "^[a-z]+\\.[a-z_]+$" },
        domain: { type: "string", pattern: "^[a-z_]{1,40}$" },
        recipients: { type: "array", maxItems: 20, items: { type: "string", pattern: "^per_[a-z0-9_]{1,60}$" } },
        summary: { type: "string", maxLength: 200 },
      },
    },
  },
  show_component: {
    name: "show_component",
    description: "Show a generated card in the workspace (GenText, GenTable, GenOutline, GenPlan, GenSourceCard).",
    parameters: { type: "object", required: ["component", "props"], properties: { component: { type: "string" }, props: { type: "object" } } },
  },
  suggest_next_step: {
    name: "suggest_next_step",
    description: "Set the next-step suggestion card for the current thread (navigation only).",
    parameters: { type: "object", required: ["title", "rationale"], properties: { title: { type: "string" }, rationale: { type: "string" }, mode: { type: "string" } } },
  },
} as const;
export type TamToolName = keyof typeof TAM_TOOLS;

// ------------------------------------------------------------------------------------------------ normalisation gate

export const MAX_TEXT = 4_000;
export const MAX_SPEC_BYTES = 16_384;
const THREAD = /^thr_[A-Za-z0-9]{1,64}$/;
const COMPONENT = /^Gen[A-Za-z]{1,40}$/;
const PERSON = /^per_[a-z0-9_]{1,60}$/;
const ACTION = /^[a-z]+\.[a-z_]+$/;
const DOMAIN = /^[a-z_]{1,40}$/;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const thread = (v: unknown): string | null => (typeof v === "string" && THREAD.test(v) ? v : null);
const cap = (s: string, n = MAX_TEXT) => (s.length > n ? s.slice(0, n) : s);

/** A spec the web may try to render: component name shape + JSON-only props under a size cap. Registry check is the web's. */
export function normaliseSpec(raw: unknown): GenSpec | null {
  if (!isObj(raw) || typeof raw["component"] !== "string" || !COMPONENT.test(raw["component"])) return null;
  const props = raw["props"] === undefined ? {} : raw["props"];
  if (!isObj(props)) return null;
  let json: string;
  try { json = JSON.stringify(props); } catch { return null; }
  if (json.length > MAX_SPEC_BYTES) return null;
  return { component: raw["component"], props: JSON.parse(json) as Record<string, unknown> };
}

/** Strict parse of a `propose_action` request (snake_case tool args or camelCase). Null if anything is off. */
export function parseProposal(raw: unknown): ProposedAction | null {
  if (!isObj(raw)) return null;
  const actionType = raw["action_type"] ?? raw["actionType"];
  const { domain, recipients, summary } = raw;
  if (typeof actionType !== "string" || !ACTION.test(actionType)) return null;
  if (typeof domain !== "string" || !DOMAIN.test(domain)) return null;
  if (!Array.isArray(recipients) || recipients.length > 20 || !recipients.every((r) => typeof r === "string" && PERSON.test(r))) return null;
  if (typeof summary !== "string" || summary.length > 200) return null;
  return { actionType, domain, recipients: [...recipients] as string[], summary };
}

/** The gate every adapter output passes. Returns null for anything outside the closed event set. */
export function normaliseEvent(raw: unknown): TamEvent | null {
  if (!isObj(raw)) return null;
  const threadId = thread(raw["threadId"]);
  if (raw["threadId"] !== undefined && raw["threadId"] !== null && threadId === null) return null;
  switch (raw["type"]) {
    case "state":
      return (RUNTIME_STATES as readonly unknown[]).includes(raw["state"]) ? { type: "state", threadId, state: raw["state"] as RuntimeState } : null;
    case "token":
      return typeof raw["text"] === "string" && raw["text"] ? { type: "token", threadId, text: cap(raw["text"]) } : null;
    case "component": {
      const spec = normaliseSpec(raw["spec"]);
      return spec ? { type: "component", threadId, spec } : null;
    }
    case "suggestion": {
      const spec = normaliseSpec(raw["spec"]);
      return spec && threadId && spec.component === "GenSuggestion" ? { type: "suggestion", threadId, spec } : null;
    }
    case "propose_action": {
      const proposal = parseProposal(raw["proposal"]);
      return proposal ? { type: "propose_action", threadId, proposal } : null;
    }
    case "end": {
      const reason = raw["reason"];
      if (reason !== "complete" && reason !== "interrupted" && reason !== "error") return null;
      return { type: "end", threadId, reason, ...(typeof raw["detail"] === "string" ? { detail: cap(raw["detail"], 200) } : {}) };
    }
    default:
      return null;
  }
}

/** The next-step card for a thread, as a GenSuggestion spec (navigation-only actions). */
export function suggestionSpec(threadId: string, s: { title: string; rationale: string; mode?: string }): GenSpec {
  const mode = typeof s.mode === "string" && /^[a-z]{2,20}$/.test(s.mode) ? s.mode : null;
  return {
    component: "GenSuggestion",
    props: {
      title: cap(s.title, 120), rationale: cap(s.rationale, 400),
      actions: mode ? [{ type: "navigate", label: `Open ${mode}`, target: `open-mode:${mode}` }, { type: "dismiss", label: "Not now", target: `dismiss:${threadId}` }]
        : [{ type: "dismiss", label: "Not now", target: `dismiss:${threadId}` }],
    },
  };
}
