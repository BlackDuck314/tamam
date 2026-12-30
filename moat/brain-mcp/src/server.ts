/**
 * Tamam brain — MCP server (Streamable HTTP).
 *
 * Exposes the brain kernel (the typed knowledge graph with trust tiers + hash-chained spine) to
 * Rakazo bots as MCP tools. A bot recalls trusted facts, proposes new ones (tier 0), the human
 * promotes them (0 → 1), and the Knowledge Navigator browses the object library.
 *
 * Multi-org: every organization is its own brain tenant. Callers pass
 *   x-tamam-org: <organization id>
 *   x-tamam-key: <that org's key>      (BRAIN_TENANT_KEYS = JSON map orgId -> key)
 * and all reads/writes are scoped to that tenant. No header = the legacy `default` tenant.
 *
 * Run with: BRAIN_DATABASE_URL=postgres://... PORT=8899 node src/server.ts
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import https from "node:https";
import fs from "node:fs";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import crypto from "node:crypto";
import express from "express";
import pg from "pg";
import { z } from "zod";
import { PostgresBrainStore } from "./brain/postgres.js";
import { canPromote, isTrusted } from "./brain/kernel.js";

const PORT = Number(process.env.PORT ?? 8899);
const DATABASE_URL = process.env.BRAIN_DATABASE_URL ?? "postgresql://tamam:tamam@localhost:5432/brain";
const LEGACY_TENANT = process.env.BRAIN_TENANT ?? "default";

const pool = new pg.Pool({ connectionString: DATABASE_URL });

// Apply the kernel migrations on boot (idempotent CREATE TABLE IF NOT EXISTS).
for (const f of ["0001_generic_graph.sql", "0002_embedding_vectors.sql", "0003_brain_tenants.sql"]) {
  const sql = fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");
  await pool.query(sql);
}

/** Per-organization keys: {"<orgId>": "<key>", …} from BRAIN_TENANT_KEYS. */
function tenantKeys(): Record<string, string> {
  try {
    const raw = process.env.BRAIN_TENANT_KEYS ?? "";
    if (!raw.trim()) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [org, key] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key === "string" && key.length > 0) out[org] = key;
    }
    return out;
  } catch {
    return {};
  }
}

const PointerSchema = z.object({ schema: z.string(), ref: z.string() });

/** An MCP server bound to one tenant (organization). */
function brainServerFor(tenant: string): McpServer {
  const server = new McpServer({ name: "tamam-brain", version: "0.0.0" });
  const brain = new PostgresBrainStore({ pool, tenant });

  server.registerTool(
    "brain_recall",
    {
      title: "Brain recall",
      description:
        "Recall trusted, non-quarantined facts from the Tamam brain (the typed knowledge graph). Returns human-confirmed-or-better nodes matching the query, with their tier and provenance.",
      inputSchema: { query: z.string().describe("Search text"), topK: z.number().int().min(1).max(20).optional() },
    },
    async ({ query, topK }) => {
      const nodes = await brain.recall(tenant, query, topK ?? 8);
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
      const node = await brain.insertNode({ tenantId: tenant, kind, title, body: body ?? "", tier: 0, quarantine: false, probeable: false, pointers: pointers ?? [], createdBy: "tam" });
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
      const q = query?.trim();
      const res = await pool.query(
        `SELECT id, kind, title, body, tier, quarantine, pointers, created_by, updated_at
           FROM knowledge_nodes
          WHERE tenant_id = $1 AND quarantine = false
            AND ($2::text IS NULL OR kind = $2)
            AND ($3::text IS NULL OR title ILIKE '%'||$3||'%' OR body ILIKE '%'||$3||'%')
          ORDER BY updated_at DESC LIMIT $4`,
        [tenant, kind ?? null, q ?? null, limit ?? 50],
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
      // Tenant boundary: a node of another organization is not found here.
      if (!n || n.tenantId !== tenant) return { content: [{ type: "text", text: JSON.stringify({ error: "not found" }) }] };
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
      if (!n || n.tenantId !== tenant) return { content: [{ type: "text", text: JSON.stringify({ error: "not found" }) }] };
      const chk = canPromote(n.tier, tier as 0 | 1 | 2, "human");
      if (!chk.ok) return { content: [{ type: "text", text: JSON.stringify({ error: chk.reason }) }] };
      await brain.setTier(id, tier as 0 | 1 | 2, "human");
      return { content: [{ type: "text", text: JSON.stringify({ ok: true, id, tier }) }] };
    },
  );

  return server;
}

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
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, x-tamam-org, x-tamam-key");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

/** Resolves the tenant for a request: the org + key (env map or brain_tenants table), or legacy. */
const dbKeyCache = new Map<string, { key: string; at: number }>();
const KEY_CACHE_MS = 30_000;

async function tenantKeyFor(org: string): Promise<string | undefined> {
  const fromEnv = tenantKeys()[org];
  if (fromEnv) return fromEnv;
  const cached = dbKeyCache.get(org);
  if (cached && Date.now() - cached.at < KEY_CACHE_MS) return cached.key;
  const res = await pool.query("SELECT key FROM brain_tenants WHERE tenant_id = $1", [org]);
  const key = res.rows[0]?.key as string | undefined;
  if (key) dbKeyCache.set(org, { key, at: Date.now() });
  return key;
}

async function tenantFor(
  req: express.Request,
): Promise<{ tenant: string } | { error: string }> {
  const org = String(req.headers["x-tamam-org"] ?? req.query.org ?? "").trim();
  const key = String(req.headers["x-tamam-key"] ?? req.query.key ?? "").trim();
  if (!org) return { tenant: LEGACY_TENANT };
  const expected = await tenantKeyFor(org);
  if (!expected || expected !== key) return { error: "unknown organization or bad key" };
  return { tenant: org };
}

// POST /admin/tenants { org } — ensure a brain tenant exists (create a key when new); returns it.
const ADMIN_TOKEN = process.env.BRAIN_ADMIN_TOKEN ?? "";
app.post("/admin/tenants", async (req, res) => {
  if (!ADMIN_TOKEN || String(req.headers["x-tamam-admin"] ?? "") !== ADMIN_TOKEN)
    return res.status(403).json({ error: "forbidden" });
  const org = String((req.body as { org?: unknown } | undefined)?.org ?? "").trim();
  if (!org) return res.status(400).json({ error: "org required" });
  await pool.query(
    "INSERT INTO brain_tenants (tenant_id, key) VALUES ($1, $2) ON CONFLICT (tenant_id) DO NOTHING",
    [org, crypto.randomBytes(24).toString("hex")],
  );
  const row = await pool.query("SELECT key FROM brain_tenants WHERE tenant_id = $1", [org]);
  return res.json({ org, key: row.rows[0].key });
});

// POST /mcp — the Streamable HTTP MCP endpoint.
app.post("/mcp", async (req, res) => {
  const resolved = await tenantFor(req);
  if ("error" in resolved) return res.status(401).json({ error: resolved.error });
  const server = brainServerFor(resolved.tenant);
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

// Also serve HTTPS (self-signed), kept for deployments that need it. Key/cert at /certs.
const keyPath = process.env.TLS_KEY ?? "/certs/key.pem";
const certPath = process.env.TLS_CERT ?? "/certs/cert.pem";
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  https
    .createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, app)
    .listen(8443, () => console.log("tamam-brain MCP (https) listening on :8443"));
}
