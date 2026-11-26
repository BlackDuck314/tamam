/**
 * @tamam/model-gateway/client — what internal callers (Reader, workers, Tam runtime) import.
 * Contains only request/response types and an HTTP client for the gateway facade. It holds no
 * provider credentials and cannot reach a provider; only the gateway process can (§11, INV-3).
 */
import type { JsonSchema } from "./schema.js";

export type { JsonSchema } from "./schema.js";

export const ROLES = ["reader", "research", "composer", "flow_drafter", "tam", "build"] as const;
export type Role = (typeof ROLES)[number];
/** Worker roles get `tools` stripped by the gateway (§11). */
export const WORKER_ROLES: ReadonlySet<Role> = new Set<Role>(["reader", "research", "composer", "flow_drafter"]);

export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }
export interface ToolSpec { type: "function"; function: { name: string; description?: string; parameters?: unknown } }

export interface CompletionRequest {
  tenantId: string;
  role: Role;
  messages: ChatMessage[];
  correlation?: Record<string, string>;
  sessionId?: string;
  /** Structured output: the gateway validates the reply against this schema and retries once. */
  schema?: { name: string; schema: JsonSchema };
  tools?: ToolSpec[];
  maxTokens?: number;
  temperature?: number;
}

export type CompletionResult =
  | { ok: true; content: string; json?: unknown; callIds: string[]; provider: string; model: string }
  /** Output failed validation after one repair retry: the caller must mark the item "needs human" (§11). */
  | { ok: false; reason: "schema_invalid"; errors: string[]; callIds: string[] };

export type GatewayErrorCode = "cap_exceeded" | "halted" | "bad_request" | "secret_in_prompt" | "provider_error" | "unauthorised";
const STATUS: Record<GatewayErrorCode, number> = {
  cap_exceeded: 429, halted: 503, bad_request: 400, secret_in_prompt: 400, provider_error: 502, unauthorised: 401,
};

export class GatewayError extends Error {
  readonly status: number;
  constructor(readonly code: GatewayErrorCode, message: string) {
    super(message);
    this.name = "GatewayError";
    this.status = STATUS[code];
  }
}

/** Anything that can complete a request: the in-process Gateway or the HTTP client below. */
export interface ModelCaller { complete(req: CompletionRequest): Promise<CompletionResult> }

/**
 * HTTP client for the gateway facade (`POST /v1/complete`). `serviceToken` is the caller's gateway token,
 * injected by the deployment from its own vault path; it authorises the call, it is not a provider key.
 */
export function gatewayClient(opts: { baseUrl: string; serviceToken: string; fetchImpl?: typeof fetch }): ModelCaller {
  const f = opts.fetchImpl ?? fetch;
  return {
    async complete(req) {
      const res = await f(new URL("/v1/complete", opts.baseUrl), {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${opts.serviceToken}` }, body: JSON.stringify(req),
      });
      const body = (await res.json()) as CompletionResult | { error: { code: GatewayErrorCode; message: string } };
      if ("error" in body) throw new GatewayError(body.error.code, body.error.message);
      return body;
    },
  };
}
