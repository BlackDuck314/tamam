/**
 * HTTP facade for internal callers (§11), node:http only.
 *  - `POST /v1/complete`          native request (`CompletionRequest`), used by Reader and workers.
 *  - `POST /v1/chat/completions`  OpenAI-compatible facade for the Tam runtime (Letta): `model` names the ROLE,
 *                                  tenant in `x-tamam-tenant`, session in `x-tamam-session`.
 * Callers authenticate with a per-service bearer token; the server stores only SHA-256 digests and the roles each
 * caller may use (the Reader may only use role `reader`). Errors map to HTTP status: cap → 429, halt → 503.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { GatewayError, ROLES, type CompletionRequest, type ModelCaller, type Role } from "./client.js";

export interface CallerGrant { service: string; tokenSha256: string; roles: Role[] }

const sha = (s: string) => createHash("sha256").update(s).digest();

async function readJson(req: IncomingMessage, limit = 1_000_000): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new GatewayError("bad_request", "body too large");
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new GatewayError("bad_request", "invalid JSON");
  }
}

export function authenticate(grants: readonly CallerGrant[], header: string | undefined): CallerGrant {
  const m = /^Bearer (.+)$/.exec(header ?? "");
  if (!m) throw new GatewayError("unauthorised", "missing bearer token");
  const d = sha(m[1]!);
  const g = grants.find((x) => { const b = Buffer.from(x.tokenSha256, "hex"); return b.length === d.length && timingSafeEqual(b, d); });
  if (!g) throw new GatewayError("unauthorised", "unknown caller");
  return g;
}

export function createGatewayServer(gw: ModelCaller, grants: readonly CallerGrant[]): Server {
  return createServer((req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    void (async () => {
      try {
        if (req.method !== "POST") return send(405, { error: { code: "bad_request", message: "POST only" } });
        const caller = authenticate(grants, req.headers.authorization);
        const body = (await readJson(req)) as Record<string, unknown>;
        let creq: CompletionRequest;
        const openai = req.url === "/v1/chat/completions";
        if (req.url === "/v1/complete") {
          creq = body as unknown as CompletionRequest;
        } else if (openai) {
          const tenantId = req.headers["x-tamam-tenant"];
          if (typeof tenantId !== "string") throw new GatewayError("bad_request", "x-tamam-tenant required");
          const session = req.headers["x-tamam-session"];
          creq = {
            tenantId, role: body["model"] as Role, messages: body["messages"] as CompletionRequest["messages"],
            ...(typeof session === "string" ? { sessionId: session } : {}),
            ...(Array.isArray(body["tools"]) ? { tools: body["tools"] as CompletionRequest["tools"] & object } : {}),
            ...(typeof body["max_tokens"] === "number" ? { maxTokens: body["max_tokens"] } : {}),
          };
        } else {
          return send(404, { error: { code: "bad_request", message: "not found" } });
        }
        if (!(ROLES as readonly string[]).includes(creq.role)) throw new GatewayError("bad_request", "unknown role");
        if (!caller.roles.includes(creq.role)) throw new GatewayError("unauthorised", `${caller.service} may not use role ${creq.role}`);
        const out = await gw.complete(creq);
        if (!openai) return send(200, out);
        if (!out.ok) return send(422, { error: { code: "schema_invalid", message: out.errors.join("; ") } });
        return send(200, { id: out.callIds.at(-1), object: "chat.completion", model: creq.role, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: out.content } }] });
      } catch (e) {
        if (e instanceof GatewayError) return send(e.status, { error: { code: e.code, message: e.message } });
        return send(500, { error: { code: "provider_error", message: "internal error" } });
      }
    })();
  });
}
