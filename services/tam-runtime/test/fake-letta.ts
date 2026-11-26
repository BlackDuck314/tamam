/**
 * A local fake Letta server (127.0.0.1, random port) speaking the documented REST/SSE shapes the adapter uses.
 * Responses are recorded frames, not a model. No real Letta server or agent is ever touched by tests.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface Seen { method: string; path: string; auth: string | undefined; body: unknown }
export interface FakeLetta {
  url: string;
  seen: Seen[];
  agents: { id: string; tags: string[] }[];
  /** Frames (objects or "[DONE]") the next stream call returns; `hang` keeps the stream open until the client aborts. */
  streams: ({ frames: (Record<string, unknown> | "[DONE]")[]; hang?: boolean; status?: number })[];
  close(): Promise<void>;
}

export async function fakeLetta(): Promise<FakeLetta> {
  const seen: Seen[] = [];
  const agents: FakeLetta["agents"] = [];
  const streams: FakeLetta["streams"] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://fake");
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown : null;
      seen.push({ method: req.method ?? "", path: url.pathname + url.search, auth: req.headers.authorization, body });
      const json = (status: number, v: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
      if (req.headers.authorization !== "Bearer test-placeholder-letta") return json(401, { detail: "unauthorised" });
      if (req.method === "GET" && url.pathname === "/v1/agents/") {
        const tags = url.searchParams.getAll("tags");
        return json(200, agents.filter((a) => tags.every((t) => a.tags.includes(t))));
      }
      if (req.method === "POST" && url.pathname === "/v1/agents/") {
        const b = body as { tags: string[] };
        const a = { id: `agent-${agents.length + 1}`, tags: b.tags };
        agents.push(a);
        return json(200, { ...a, name: (body as { name: string }).name });
      }
      const m = /^\/v1\/agents\/([^/]+)\/messages\/(stream|cancel)$/.exec(url.pathname);
      if (req.method === "POST" && m) {
        if (!agents.some((a) => a.id === m[1])) return json(404, { detail: "agent not found" });
        if (m[2] === "cancel") return json(200, { cancelled: true });
        const s = streams.shift() ?? { frames: ["[DONE]"] };
        if (s.status) return json(s.status, { detail: "fake failure" });
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        for (const f of s.frames) res.write(`data: ${f === "[DONE]" ? f : JSON.stringify(f)}\n\n`);
        if (!s.hang) res.end();
        return;
      }
      json(404, { detail: "not found" });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, seen, agents, streams, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}
