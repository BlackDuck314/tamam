// tamam-brain HTTP service: run the kernel migrations, then serve recall / remember against
// Postgres (ADMIN_URL env). Thin, own engine — no ai-staff code. Used by the cell; the Tams and
// the cop hit this over the private network.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import http from "node:http";
import pg from "pg";

const ADMIN_URL = process.env.ADMIN_URL;
const PG_BIN = process.env.PG_BIN || "psql"; // the pg client installed in the image

function runMigrations() {
  const dir = "/app/brain/migrations";
  const files = ["0001_generic_graph.sql", "0002_embedding_vectors.sql"].sort();
  for (const f of files) {
    const sql = readFileSync(`${dir}/${f}`, "utf8");
    // pipe via psql with ON_ERROR_STOP
    const r = execFileSync(PG_BIN, [ADMIN_URL, "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: sql, stdio: ["pipe", "pipe", "pipe"] });
    process.stderr.write(r.toString("utf8"));
  }
}

const pool = new pg.Pool({ connectionString: ADMIN_URL });

// The kernel's trust-gated recall, exposed as an HTTP route (Tams / cop call this).
async function recall(tenant, query, topK) {
  const res = await pool.query(
    `SELECT id, tenant_id, kind, title, body, tier, quarantine, probeable, pointers, created_by
       FROM knowledge_nodes
      WHERE tenant_id = $1 AND quarantine = false AND tier >= 1
        AND (title ILIKE '%' || $2 || '%' OR body ILIKE '%' || $2 || '%')
      ORDER BY tier DESC, updated_at DESC LIMIT $3`,
    [tenant, query, topK | 8],
  );
  return res.rows;
}

const server = http.createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  if (req.url.startsWith("/healthz")) return res.end(JSON.stringify({ ok: true }));
  if (req.url.startsWith("/recall")) {
    let body = "";
    for await (const c of req) body += c;
    const { tenant, query, topK } = JSON.parse(body || "{}");
    const rows = await recall(tenant || "default", query || "", topK);
    return res.end(JSON.stringify({ nodes: rows }));
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: "not found" }));
});

runMigrations();
server.listen(8080, () => console.log("tamam-brain listening on 8080"));
