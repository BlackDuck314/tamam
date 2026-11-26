/**
 * The production RecipientDirectory (S1-25): the S1-07 brain service. Candidates are confirmed people with exactly one
 * confirmed email; the address is display only (the composer re-resolves it from confirmed facts at seal time, INV-2).
 */
import type { Brain } from "@tamam/brain";
import type { Candidate, RecipientDirectory } from "./ports.js";

export interface BrainDirectoryOptions {
  brain: Pick<Brain, "searchRecipients" | "person">;
  tenantId: string;
  /** Tenant mail domains (deployment config): a candidate is `internal` only if its confirmed address is in one. */
  tenantDomains: readonly string[];
}

export function brainRecipientDirectory(o: BrainDirectoryOptions): RecipientDirectory {
  const domains = o.tenantDomains.map((d) => d.toLowerCase());
  const internal = (email: string) => domains.includes(email.slice(email.lastIndexOf("@") + 1).toLowerCase());
  const card = async (id: string): Promise<Candidate | null> => {
    const p = await o.brain.person(o.tenantId, id);
    return p ? { id: p.id, name: p.displayName, title: p.title, email: p.email, internal: internal(p.email) } : null;
  };
  return {
    async search(q, limit = 8) {
      const n = q.trim();
      // Addresses are not search terms: typing one must never turn into a chip (INV-2, FR-EM-1).
      if (!n || n.includes("@")) return [];
      const hits = await o.brain.searchRecipients(o.tenantId, n.slice(0, 64), limit);
      const out: Candidate[] = [];
      for (const h of hits) {
        const c = await card(h.id);
        if (c) out.push(c);
      }
      return out;
    },
    get: (id) => card(id),
  };
}
