# @tamam/model-gateway

Model gateway v1 (S1-06; solution-architecture §11). The ONLY package that may talk to model providers
(dependency-cruiser `llm-clients-only-in-gateway`, `gateway-client-only-outside-gateway`).

- **Providers:** OpenAI-compatible adapter (`flavour`: `deepseek`, `moonshot` (Kimi), `generic`, e.g. self-hosted vLLM), plain `fetch`, no SDK.
- **Config:** `parseRoutingConfig` accepts `vault://kv/...` references only for base URL and API key; literal values are rejected.
  A `SecretResolver` (OpenBao AppRole, ADR-116) resolves them per call. Roles `reader|research|composer|flow_drafter|tam|build` → `{primary, fallback?}`.
- **Per call:** secret-pattern refusal → `rt.model_halt` check → `rt.caps` check → provider → `rt.llm_calls` row + `llm.call` audit in one transaction.
  Halt and caps are checked before every provider attempt (repair retry and fallback included).
- **Structured output:** schema validated here (`src/schema.ts`), one repair retry, then `{ok:false, reason:"schema_invalid"}` → caller marks needs-human.
- **Tools:** stripped for worker roles (`reader`, `research`, `composer`, `flow_drafter`).
- **HTTP:** `POST /v1/complete` (native) and `POST /v1/chat/completions` (OpenAI facade, `model` = role); per-caller bearer tokens stored as SHA-256 with allowed roles; cap → 429, halt → 503.
- **Callers** import `@tamam/model-gateway/client` only (types + HTTP client, no credentials).

PENDING-REAL: DeepSeek/Moonshot request shapes are tested against a local fake server only; live structured-output smoke (S0-06) needs Dante's OK and provider keys.
