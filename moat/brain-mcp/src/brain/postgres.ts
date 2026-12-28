/**
 * PostgresBrainStore — the kernel over our own generic graph (migrations/0001 + 0002).
 * No ai-staff coupling: it speaks SQL against the columns WE defined. Tenant-scoped, trust-aware,
 * and every mutation appends a hash-chained brain_spine row (the tamper-evident audit).
 *
 * This is the thing the cell's `tamam-brain` container runs, pointing at `tamam-postgres`.
 */
import type pg from "pg";
import type { BrainStore, Edge, Node, Pointer, Tier } from "./kernel.js";

export interface PostgresBrainOptions {
  pool: pg.Pool;
  /** default tenant for writes that don't pass one */
  tenant?: string;
}

export class PostgresBrainStore implements BrainStore {
  private readonly o: PostgresBrainOptions;
  constructor(options: PostgresBrainOptions) {
    this.o = options;
  }

  private rowToNode(r: any): Node {
    return {
      id: r.id,
      tenantId: r.tenant_id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      tier: r.tier,
      quarantine: r.quarantine,
      probeable: r.probeable,
      pointers: (r.pointers ?? []) as Pointer[],
      createdBy: r.created_by,
    };
  }

  async insertNode(n: Omit<Node, "id">): Promise<Node> {
    const tenant = n.tenantId || this.o.tenant || "default";
    const res = await this.o.pool.query(
      `INSERT INTO knowledge_nodes (tenant_id, kind, title, body, tier, quarantine, probeable, pointers, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) RETURNING id, tenant_id, kind, title, body, tier, quarantine, probeable, pointers, created_by`,
      [tenant, n.kind, n.title, n.body, n.tier, n.quarantine, n.probeable, JSON.stringify(n.pointers ?? []), n.createdBy],
    );
    const node = this.rowToNode(res.rows[0]);
    await this.appendSpine(tenant, "node", node.id, "insert", n.createdBy, { kind: n.kind, title: n.title, tier: n.tier });
    return node;
  }

  async getNode(id: string): Promise<Node | null> {
    const res = await this.o.pool.query(
      `SELECT id, tenant_id, kind, title, body, tier, quarantine, probeable, pointers, created_by FROM knowledge_nodes WHERE id = $1`,
      [id],
    );
    return res.rows[0] ? this.rowToNode(res.rows[0]) : null;
  }

  async recall(tenantId: string, query: string, topK = 8): Promise<Node[]> {
    // Keyword + title match first (recall without vectors is still useful; vectors come when the
    // embed lane is wired). Sanitised to TS as a parameter so `query` can't inject SQL.
    const res = await this.o.pool.query(
      `SELECT id, tenant_id, kind, title, body, tier, quarantine, probeable, pointers, created_by
         FROM knowledge_nodes
        WHERE tenant_id = $1 AND quarantine = false AND tier >= 1
          AND (title ILIKE '%' || $2 || '%' OR body ILIKE '%' || $2 || '%')
        ORDER BY tier DESC, updated_at DESC
        LIMIT $3`,
      [tenantId, query, topK],
    );
    return res.rows.map((r) => this.rowToNode(r));
  }

  async link(e: Omit<Edge, "id">): Promise<Edge> {
    const tenant = e.tenantId || this.o.tenant || "default";
    const res = await this.o.pool.query(
      `INSERT INTO knowledge_edges (tenant_id, source_id, target_id, kind, tier, quarantine)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, tenant_id, source_id, target_id, kind, tier, quarantine`,
      [tenant, e.sourceId, e.targetId, e.kind, e.tier, e.quarantine],
    );
    const edge = res.rows[0];
    await this.appendSpine(tenant, "edge", edge.id, "insert", "", { kind: e.kind, source: e.sourceId, target: e.targetId });
    return {
      id: edge.id,
      tenantId: edge.tenant_id,
      sourceId: edge.source_id,
      targetId: edge.target_id,
      kind: edge.kind,
      tier: edge.tier,
      quarantine: edge.quarantine,
    };
  }

  async setTier(id: string, tier: Tier, actor: string): Promise<void> {
    await this.o.pool.query(`UPDATE knowledge_nodes SET tier = $1, updated_at = now() WHERE id = $2`, [tier, id]);
    await this.appendSpine(this.o.tenant || "default", "node", id, "promote", actor, { tier });
  }

  async setQuarantine(id: string, quarantine: boolean, actor: string): Promise<void> {
    await this.o.pool.query(`UPDATE knowledge_nodes SET quarantine = $1, updated_at = now() WHERE id = $2`, [quarantine, id]);
    await this.appendSpine(this.o.tenant || "default", "node", id, "quarantine", actor, { quarantine });
  }

  async appendSpine(tenantId: string, entityType: string, entityId: string, op: string, actor: string, payload: Record<string, unknown>): Promise<void> {
    await this.o.pool.query(
      `INSERT INTO brain_spine (tenant_id, entity_type, entity_id, op, actor, payload)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
      [tenantId, entityType, entityId, op, actor, JSON.stringify(payload)],
    );
  }
}
