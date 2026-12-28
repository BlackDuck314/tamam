/**
 * Tamam brain kernel — the thin, generic engine. Domain-agnostic: any Tamam user structure
 * (team/space/fact/procedure/decision) is a typed node; knowledge is nodes + edges + trust tiers +
 * a hash-chained spine. No ai-staff coupling; this is the product's own memory.
 *
 * The engine is DATA-shape driven, not schema-per-domain: `kind` is a free tag, and `pointers`
 * are typed refs to data owned elsewhere (brain = index, not store).
 */

export type NodeKind =
  | "fact" | "decision" | "procedure" | "lesson" | "incident" | "space" | "team" | string;

export type Tier = 0 | 1 | 2; // 0 proposed (agent) · 1 human-confirmed · 2 promoted

export interface Pointer {
  schema: string; // 'lms' | 'helpdesk' | 'hrms' | 'file' | 'drive' | 'git' | ...
  ref: string;
}

export interface Node {
  id: string;
  tenantId: string;
  kind: NodeKind;
  title: string;
  body: string;
  tier: Tier;
  quarantine: boolean;
  probeable: boolean;
  pointers: Pointer[];
  createdBy: string;
}

export interface Edge {
  id: string;
  tenantId: string;
  sourceId: string;
  targetId: string;
  kind: string; // 'derived_from' | 'points_to' | 'contradicts' | 'supersedes' | 'part_of' | ...
  tier: Tier;
  quarantine: boolean;
}

/** The engine's port: a thin SQL surface the cell's brain container implements for Postgres. */
export interface BrainStore {
  insertNode(n: Omit<Node, "id">): Promise<Node>;
  getNode(id: string): Promise<Node | null>;
  recall(tenantId: string, query: string, topK?: number): Promise<Node[]>;
  link(e: Omit<Edge, "id">): Promise<Edge>;
  setTier(id: string, tier: Tier, actor: string): Promise<void>;
  setQuarantine(id: string, quarantine: boolean, actor: string): Promise<void>;
  appendSpine(tenantId: string, entityType: string, entityId: string, op: string, actor: string, payload: Record<string, unknown>): Promise<void>;
}

/** Pure helpers shared by any store impl — trust semantics, not SQL. These are what make the
 *  kernel "ours": the rules, independent of where the rows live. */

export const isValidTier = (t: number): t is Tier => t === 0 || t === 1 || t === 2;

/** A node the user may rely on: not quarantined and confirmed-or-better. */
export function isTrusted(n: { tier: Tier; quarantine: boolean }): boolean {
  return !n.quarantine && n.tier >= 1;
}

/** Promotion rule (the trust ladder): 0 -> 1 (human confirms); 1 -> 2 (curated); never skip 2->? */
export function canPromote(from: Tier, to: Tier, actor: string): { ok: boolean; reason?: string } {
  if (!isValidTier(to)) return { ok: false, reason: "invalid target tier" };
  if (to < from) return { ok: false, reason: "demotion is a separate operation" };
  if (from === 0 && to === 1 && actor === "") return { ok: false, reason: "0->1 needs a human actor" };
  if (from === 1 && to === 2 && to > 2) return { ok: false, reason: "no tier above promoted" };
  return { ok: true };
}
