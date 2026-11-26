/**
 * Reader proposals in the api (S1-05 follow-through; FR-SC-9, §6.2, T-SC-14).
 * A Reader `ProposedDecision` is stored as `ops.proposed_decisions` (state `proposed`). It NEVER signs off or seals an
 * approval. The owner's fixed-control Confirm only labels it ("confirmed by Noor from Karim's email"); the approval still
 * needs its required approvers' own sign-off (fixed control or signed link).
 */
import { randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type pg from "pg";

export interface ReaderProposalInput {
  tenantId: string;
  approvalId: string | null;
  sourceMailId: string;
  fromPerson: string | null;
  proposal: { state: "proposed"; intent: "approve" | "reject"; confidence: number; caution: boolean };
  injectionFlags: string[];
}

export interface ProposalCtx { client: pg.ClientBase; env: AuditEnv; sim?: boolean; now?: () => Date }

export async function recordReaderProposal(ctx: ProposalCtx, p: ReaderProposalInput): Promise<string> {
  if (p.proposal.state !== "proposed") throw new Error("only proposed decisions can be recorded");
  const id = `pdc_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;
  const now = ctx.now ? ctx.now() : new Date();
  await withTenant(ctx.client, p.tenantId, async () => {
    await ctx.client.query(
      `INSERT INTO ops.proposed_decisions (id, tenant_id, approval_id, source_mail_id, from_person, intent, confidence, injection_flags, state, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'proposed',$9)`,
      [id, p.tenantId, p.approvalId, p.sourceMailId, p.fromPerson, p.proposal.intent, p.proposal.confidence, p.injectionFlags, now]);
    await append(ctx.client, {
      tenantId: p.tenantId, component: "api", eventType: "reader.proposed_decision", actorIdentity: "svc:reader", env: ctx.env, sim: ctx.sim ?? false, ts: now,
      correlation: { pdc: id, ...(p.approvalId ? { apv: p.approvalId } : {}), mail: p.sourceMailId },
      payload: { proposal_id: id, intent: p.proposal.intent, confidence: p.proposal.confidence, caution: p.proposal.caution, injection_flags: p.injectionFlags },
    });
  }, "tamam_app");
  return id;
}

/** Owner's fixed-control Confirm: labels the proposal; does not sign off or seal anything. */
export async function confirmReaderProposal(ctx: ProposalCtx, tenantId: string, proposalId: string, ownerPersonId: string): Promise<{ label: string }> {
  const now = ctx.now ? ctx.now() : new Date();
  return withTenant(ctx.client, tenantId, async () => {
    const r = await ctx.client.query<{ from_person: string | null; intent: string }>(
      "UPDATE ops.proposed_decisions SET state = 'confirmed', confirmed_by = $2, confirmed_at = $3 WHERE id = $1 AND state = 'proposed' RETURNING from_person, intent",
      [proposalId, ownerPersonId, now]);
    if (!r.rows[0]) throw new Error(`no proposed decision ${proposalId}`);
    const label = `${r.rows[0].intent} confirmed by ${ownerPersonId} from ${r.rows[0].from_person ?? "an email"}`;
    await append(ctx.client, {
      tenantId, component: "api", eventType: "reader.proposal_confirmed", actorIdentity: `human:${ownerPersonId}`, env: ctx.env, sim: ctx.sim ?? false, ts: now,
      correlation: { pdc: proposalId }, payload: { proposal_id: proposalId, label },
    });
    return { label };
  }, "tamam_app");
}
