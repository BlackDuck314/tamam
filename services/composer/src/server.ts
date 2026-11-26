/**
 * Minimal JSON HTTP surface for the Email mode (S1-12), mounted under `/api/composer`. Same-origin for the SPA (the
 * vite preview proxies `/api`), so the strict CSP (`connect-src 'self'`) holds. No route accepts an address.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { ApprovalError } from "@tamam/core-approval";
import { ComposerError, type Composer } from "./service.js";

const MAX_BODY = 32 * 1024;

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_BODY) { reject(new ComposerError(413, "body too large")); req.destroy(); } else chunks.push(d);
    });
    req.on("end", () => {
      try {
        const v: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
        resolve(v as Record<string, unknown>);
      } catch { reject(new ComposerError(400, "body must be a JSON object")); }
    });
    req.on("error", reject);
  });
}

export function composerHandler(composer: Composer) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const send = (status: number, v: unknown): void => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(v)); };
    try {
      const url = new URL(req.url ?? "/", "http://local");
      const p = url.pathname.replace(/^\/api\/composer/, "");
      const m = req.method ?? "GET";
      if (m === "GET" && p === "/health") return send(200, { ok: true });
      if (m === "GET" && p === "/people") return send(200, await composer.search(url.searchParams.get("q") ?? ""));
      if (m === "GET" && p === "/slots") return send(200, await composer.slots((url.searchParams.get("with") ?? "").split(",").filter(Boolean)));
      if (m === "POST" && p === "/draft") return send(200, await composer.draft(await body(req)));
      if (m === "POST" && p === "/mail") { const r = await composer.prepareMail(await body(req)); return send("refused" in r ? 422 : 201, r); }
      if (m === "POST" && p === "/event") { const r = await composer.prepareEvent(await body(req)); return send("refused" in r ? 422 : 201, r); }
      const ap = /^\/approvals\/([a-z0-9_]+)\/approve$/.exec(p);
      if (m === "POST" && ap) return send(200, await composer.approve(ap[1]));
      return send(404, { error: "not found" });
    } catch (e) {
      if (e instanceof ComposerError) return send(e.status, { error: e.message });
      if (e instanceof ApprovalError) return send(409, { error: e.code });
      return send(500, { error: "internal error" });
    }
  };
}

export function listen(composer: Composer, port: number, host = "127.0.0.1"): Promise<Server> {
  const h = composerHandler(composer);
  const server = createServer((req, res) => { void h(req, res); });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}
