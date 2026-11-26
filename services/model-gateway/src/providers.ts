/**
 * OpenAI-compatible provider adapter (DeepSeek, Kimi/Moonshot, generic e.g. self-hosted vLLM).
 * Uses plain fetch: no SDK. Base URL and key come from the vault at call time and are never logged.
 *
 * Structured output: `generic` uses `response_format: json_schema` (strict). DeepSeek and Moonshot document
 * `json_object` mode only [A until S0-06 confirms], so the schema is restated in a system message and the
 * gateway validates the reply itself either way.
 * PENDING-REAL: request/response shapes are checked against a local fake server only; live smoke test (S0-06) needs Dante's OK.
 */
import type { ChatMessage, ToolSpec } from "./client.js";
import type { ProviderConfig, SecretResolver } from "./config.js";
import type { JsonSchema } from "./schema.js";

export interface ProviderRequest {
  messages: ChatMessage[];
  schema?: { name: string; schema: JsonSchema };
  tools?: ToolSpec[];
  maxTokens?: number;
  temperature?: number;
}
export interface ProviderReply { content: string; tokensIn: number; tokensOut: number }

export class ProviderError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface Provider { readonly config: ProviderConfig; chat(req: ProviderRequest): Promise<ProviderReply> }

/** Build the provider-specific request body (exported for tests). */
export function buildBody(p: ProviderConfig, req: ProviderRequest): Record<string, unknown> {
  const messages = [...req.messages];
  const body: Record<string, unknown> = { model: p.model, messages, stream: false };
  if (req.maxTokens !== undefined) body["max_tokens"] = req.maxTokens;
  if (req.temperature !== undefined) body["temperature"] = req.temperature;
  if (req.tools?.length) body["tools"] = req.tools;
  if (req.schema) {
    if (p.flavour === "generic") {
      body["response_format"] = { type: "json_schema", json_schema: { name: req.schema.name, schema: req.schema.schema, strict: true } };
    } else {
      body["response_format"] = { type: "json_object" };
      body["messages"] = [
        { role: "system", content: `Reply with one JSON object only, matching this JSON Schema (${req.schema.name}):\n${JSON.stringify(req.schema.schema)}` },
        ...messages,
      ];
    }
  }
  return body;
}

export function openAICompatible(config: ProviderConfig, secrets: SecretResolver, fetchImpl: typeof fetch = fetch): Provider {
  return {
    config,
    async chat(req) {
      const [base, key] = await Promise.all([secrets.resolve(config.baseUrlRef), secrets.resolve(config.apiKeyRef)]);
      const url = `${base.replace(/\/+$/, "")}/chat/completions`;
      let res: Response;
      try {
        res = await fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify(buildBody(config, req)),
        });
      } catch (e) {
        throw new ProviderError(0, `provider ${config.id} unreachable: ${(e as Error).name}`);
      }
      if (!res.ok) throw new ProviderError(res.status, `provider ${config.id} returned ${res.status}`);
      const j = (await res.json()) as { choices?: { message?: { content?: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      const content = j.choices?.[0]?.message?.content;
      if (typeof content !== "string") throw new ProviderError(502, `provider ${config.id} returned no content`);
      return { content, tokensIn: j.usage?.prompt_tokens ?? 0, tokensOut: j.usage?.completion_tokens ?? 0 };
    },
  };
}

export const costUsd = (p: ProviderConfig, r: Pick<ProviderReply, "tokensIn" | "tokensOut">): number =>
  (r.tokensIn * p.price.inPerMTok + r.tokensOut * p.price.outPerMTok) / 1_000_000;
