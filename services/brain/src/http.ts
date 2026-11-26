/**
 * Brain HTTP server (node:http): REST under `/brain/v1` (§9) and the MCP endpoint at `/mcp`.
 * Authentication is pluggable (`authenticate`): service tokens for workers/ingest, user sessions from the api.
 * Tenant always comes from the principal, never from the request.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import { BrainError, type Brain } from "./brain.js";
import { createMcpHandler, type Principal } from "./mcp.js";

export type Authenticate = (req: IncomingMessage) => Promise<Principal | null>;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > 256_000) throw new BrainError("invalid", "body too large");
    chunks.push(c as Buffer);
  }
  if (!n) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BrainError("invalid", "invalid JSON");
  }
}

const STATUS: Record<BrainError["code"], number> = { invalid: 400, forbidden: 403, not_found: 404, conflict: 409 };

export function createBrainServer(brain: Brain, authenticate: Authenticate): Server {
  const mcp = createMcpHandler(brain);
  return createServer((req, res) => {
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    void (async () => {
      try {
        const p = await authenticate(req);
        if (!p) return send(401, { error: "unauthenticated" });
        const url = new URL(req.url ?? "/", "http://brain.invalid");
        const path = url.pathname;
        const qs = (k: string) => url.searchParams.get(k) ?? undefined;
        const method = req.method ?? "GET";
        let m: RegExpExecArray | null;

        if (path === "/mcp") {
          if (method !== "POST") return send(405, { error: "POST only (no SSE stream offered)" });
          const sid = req.headers["mcp-session-id"];
          const r = await mcp.handle(p, await readJson(req), typeof sid === "string" ? sid : undefined);
          return send(r.status, r.response ?? undefined, r.sessionId ? { "mcp-session-id": r.sessionId } : {});
        }
        if (!path.startsWith("/brain/v1/")) return send(404, { error: "not found" });
        const route = path.slice("/brain/v1".length);
        const ctxUser = p.personId ? { currentUser: p.personId } : {};

        if (method === "GET" && (m = /^\/entities\/([A-Za-z0-9_]+)$/.exec(route))) return send(200, await brain.getEntity(p.tenantId, m[1]!));
        if (method === "GET" && route === "/entities") {
          const kind = qs("kind");
          const q = qs("q");
          return send(200, await brain.search(p.tenantId, { ...(kind ? { kind } : {}), ...(q ? { q } : {}) }));
        }
        if (method === "POST" && route === "/resolve") {
          const b = (await readJson(req)) as { phrase?: unknown; context?: { course_id?: unknown; thread_id?: unknown; today?: unknown } };
          if (typeof b.phrase !== "string") throw new BrainError("invalid", "phrase required");
          const c = b.context ?? {};
          return send(200, await brain.resolve(p.tenantId, b.phrase, {
            ...ctxUser,
            ...(typeof c.course_id === "string" ? { courseId: c.course_id } : {}),
            ...(typeof c.thread_id === "string" ? { threadId: c.thread_id } : {}),
            ...(typeof c.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.today) ? { today: c.today } : {}),
          }));
        }
        if (method === "GET" && route === "/facts") {
          const subject = qs("subject");
          const status = qs("status");
          return send(200, await brain.facts(p.tenantId, { ...(subject ? { subject } : {}), ...(status ? { status } : {}) }));
        }
        if (method === "POST" && route === "/facts") {
          const b = (await readJson(req)) as { subject_id?: string; predicate?: string; object_id?: string; object_value?: unknown; confidence?: number; source?: string };
          const source = p.kind === "user" ? `human:usr_${p.personId ?? p.id}` : (b.source ?? "");
          return send(201, await brain.proposeFact(p.tenantId, {
            subjectId: String(b.subject_id), predicate: String(b.predicate), confidence: Number(b.confidence ?? 1), source: source.replace(/[^A-Za-z0-9_:-]/g, ""),
            ...(b.object_id !== undefined ? { objectId: b.object_id } : { objectValue: b.object_value }),
          }, p.kind === "user" ? `human:${p.id}` : p.id));
        }
        if (method === "POST" && (m = /^\/facts\/(fct_[A-Za-z0-9]+)\/(confirm|reject)$/.exec(route))) {
          if (p.kind !== "user" || !p.personId) return send(403, { error: "human session required" });
          return send(200, await brain.decideFact(p.tenantId, m[1]!, m[2] as "confirm" | "reject", p.personId));
        }
        if (method === "GET" && (m = /^\/permissions\/(rol_[a-z0-9_]+)$/.exec(route))) {
          const v = qs("version");
          return send(200, await brain.permissions(p.tenantId, m[1]!, v ? Number(v) : undefined));
        }
        if (method === "GET" && route === "/joiners") {
          const w = /^(\d+)d$/.exec(qs("window") ?? "30d");
          if (!w) throw new BrainError("invalid", "window must look like 30d");
          const anchor = qs("anchor");
          return send(200, await brain.joiners(p.tenantId, { windowDays: Number(w[1]), ...(anchor ? { anchor } : {}) }));
        }
        if (method === "GET" && route === "/recipients") {
          const ids = (qs("ids") ?? "").split(",").filter(Boolean);
          if (!ids.length || ids.length > 50) throw new BrainError("invalid", "ids: 1..50 brain ids");
          return send(200, await brain.recipients(p.tenantId, ids));
        }
        if (method === "GET" && route === "/recipients/search") {
          return send(200, await brain.searchRecipients(p.tenantId, qs("q") ?? ""));
        }
        return send(404, { error: "not found" });
      } catch (e) {
        if (e instanceof BrainError) return send(STATUS[e.code], { error: e.code, message: e.message });
        return send(500, { error: "internal" });
      }
    })();
  });
}
