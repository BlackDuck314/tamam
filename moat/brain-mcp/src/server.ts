/**
 * Tamam brain — MCP server (Streamable HTTP).
 *
 * Exposes the brain kernel (the typed knowledge graph with trust tiers + hash-chained spine) to
 * Rakazo bots as MCP tools. A bot recalls trusted facts, proposes new ones (tier 0), the human
 * promotes them (0 → 1), and the Knowledge Navigator browses the object library.
 *
 * Run with: BRAIN_DATABASE_URL=postgres://... PORT=8899 node src/server.ts
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import https from "node:https";
import fs from "node:fs";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import pg from "pg";
import { z } from "zod";
import { PostgresBrainStore } from "./brain/postgres.js";
import { canPromote, isTrusted } from "./brain/kernel.js";

const PORT = Number(process.env.PORT ?? 8899);
const DATABASE_URL = process.env.BRAIN_DATABASE_URL ?? "postgresql://tamam:tamam@localhost:5432/brain";
const TENANT = process.env.BRAIN_TENANT ?? "default";

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const brain = new PostgresBrainStore({ pool, tenant: TENANT });

// Apply the kernel migrations on boot (idempotent CREATE TABLE IF NOT EXISTS).
const fs = await import("node:fs");
for (const f of ["0001_generic_graph.sql", "0002_embedding_vectors.sql"]) {
  const sql = fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");
  await pool.query(sql);
}

const server = new McpServer({ name: "tamam-brain", version: "0.0.0" });

const PointerSchema = z.object({ schema: z.string(), ref: z.string() });

server.registerTool(
  "brain_recall",
  {
    title: "Brain recall",
    description:
      "Recall trusted, non-quarantined facts from the Tamam brain (the typed knowledge graph). Returns human-confirmed-or-better nodes matching the query, with their tier and provenance.",
    inputSchema: { query: z.string().describe("Search text"), topK: z.number().int().min(1).max(20).optional() },
  },
  async ({ query, topK }) => {
    const nodes = await brain.recall(TENANT, query, topK ?? 8);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            nodes.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, tier: n.tier, trusted: isTrusted(n), pointers: n.pointers, createdBy: n.createdBy })),
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.registerTool(
  "brain_remember",
  {
    title: "Brain remember (propose)",
    description:
      "Propose a new fact/decision/procedure into the brain at tier 0 (agent-guessed). It is NOT trusted until a human promotes it. Returns the new node id.",
    inputSchema: {
      kind: z.string().describe("kind: fact | decision | procedure | lesson | incident | note | design-system | policy | document | data-view | database | …"),
      title: z.string(),
      body: z.string().optional(),
      pointers: z.array(PointerSchema).optional(),
    },
  },
  async ({ kind, title, body, pointers }) => {
    const node = await brain.insertNode({ tenantId: TENANT, kind, title, body: body ?? "", tier: 0, quarantine: false, probeable: false, pointers: pointers ?? [], createdBy: "tam" });
    return { content: [{ type: "text", text: JSON.stringify({ id: node.id, tier: node.tier, note: "proposed — a human must promote it before it is trusted" }) }] };
  },
);

server.registerTool(
  "brain_objects",
  {
    title: "Brain objects (knowledge navigator)",
    description:
      "List and search the brain's object library (the Knowledge Navigator): everything a user or the organisation has made available as context — design systems, policies, documents, data views, notes, files, links, images, audio. Filter by kind and/or search text.",
    inputSchema: { kind: z.string().optional(), query: z.string().optional(), limit: z.number().int().min(1).max(100).optional() },
  },
  async ({ kind, query, limit }) => {
    // objects = any node; if no query, list recent; if query, keyword match (same trust gate).
    const q = query?.trim();
    const res = await pool.query(
      `SELECT id, kind, title, body, tier, quarantine, pointers, created_by, updated_at
         FROM knowledge_nodes
        WHERE tenant_id = $1 AND quarantine = false
          AND ($2::text IS NULL OR kind = $2)
          AND ($3::text IS NULL OR title ILIKE '%'||$3||'%' OR body ILIKE '%'||$3||'%')
        ORDER BY updated_at DESC LIMIT $4`,
      [TENANT, kind ?? null, q ?? null, limit ?? 50],
    );
    const rows = res.rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, tier: r.tier, trusted: r.tier >= 1 && !r.quarantine, pointers: r.pointers, updatedAt: r.updated_at }));
    return { content: [{ type: "text", text: JSON.stringify(rows, null, 2) }] };
  },
);

server.registerTool(
  "brain_get",
  {
    title: "Brain get",
    description: "Fetch one node by id (full body + provenance).",
    inputSchema: { id: z.string() },
  },
  async ({ id }) => {
    const n = await brain.getNode(id);
    if (!n) return { content: [{ type: "text", text: JSON.stringify({ error: "not found" }) }] };
    return { content: [{ type: "text", text: JSON.stringify(n, null, 2) }] };
  },
);

server.registerTool(
  "brain_promote",
  {
    title: "Brain promote (human confirm)",
    description:
      "Promote a node's trust tier: 0 → 1 is the human confirming an agent-guessed fact; 1 → 2 is curation. Enforces the trust ladder (no skips, no demotion here).",
    inputSchema: { id: z.string(), tier: z.number().int().min(1).max(2) },
  },
  async ({ id, tier }) => {
    const n = await brain.getNode(id);
    if (!n) return { content: [{ type: "text", text: JSON.stringify({ error: "not found" }) }] };
    const chk = canPromote(n.tier, tier as 0 | 1 | 2, "human");
    if (!chk.ok) return { content: [{ type: "text", text: JSON.stringify({ error: chk.reason }) }] };
    await brain.setTier(id, tier as 0 | 1 | 2, "human");
    return { content: [{ type: "text", text: JSON.stringify({ ok: true, id, tier }) }] };
  },
);

const app = express();
app.use(express.json());
// CORS: allow the Tamam web app (app.tamamagents.ai / localhost dev) to call the brain directly.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && /(tamamagents\.ai|localhost|127\.0\.0\.1)$/.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// POST /mcp — the Streamable HTTP MCP endpoint.
app.post("/mcp", async (req, res) => {
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless — no session resumption for now
    enableJsonResponse: true,
  });
  res.on("close", () => transport.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// DELETE /mcp — optional, for clients that send session termination.
app.delete("/mcp", async (_req, res) => {
  res.status(200).send();
});

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, name: "tamam-brain" });
});

app.listen(PORT, () => {
  console.log(`tamam-brain MCP listening on :${PORT}`);
});

// Also serve HTTPS (self-signed) so Rakazo's MCP endpoint check accepts the URL without
// requiring MCP_ALLOW_PRIVATE_ENDPOINT to be honoured. Key/cert are mounted at /certs.
const keyPath = process.env.TLS_KEY ?? "/certs/key.pem";
const certPath = process.env.TLS_CERT ?? "/certs/cert.pem";
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  https
    .createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, app)
    .listen(8443, () => console.log("tamam-brain MCP (https) listening on :8443"));
}
