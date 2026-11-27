/**
 * FIXED controls registry (FR-WS-6, INV-9). These are the only components that may carry action
 * controls. They are bound to server-side records (approval `apv_…`, brakes state, policy decision),
 * are instantiated by shell code only, and are NOT reachable from model output: the generative
 * renderer looks names up in GENERATIVE_REGISTRY and nothing in ../generative imports this folder.
 *
 * Visual grammar (ux-spec §5.2): 2 px solid --fx-border frame, radius 6, lock glyph, monospaced hash.
 */
import type { BrakesState } from "../../api/threadApi.js";

export interface ApprovalRecord {
  id: `apv_${string}`;
  verb: "Send" | "Send invite" | "Publish" | "Activate" | "Approve approach";
  effect: string;
  recipients: string[];
  contentExcerpt: string;
  contentSha256: string;
  policy: { ruleId: string; preconditions: string[] };
  approvers: { name: string; status: "pending" | "approved" }[];
  expiresAt?: string;
  /** Extra sealed facts shown as rows (e.g. When / Where for an invite, an attachment reference). */
  facts?: { label: string; value: string }[];
}

/** Where the bound approval is in its life: only `pending` can be pressed. */
export type ApprovalPhase = "pending" | "working" | "verified" | "failed";

export function FxApprovalFrame({ record, brakes, onApprove, phase = "pending", testId }: {
  record: ApprovalRecord; brakes: BrakesState; onApprove: (id: string) => void; phase?: ApprovalPhase; testId?: string;
}) {
  const held = brakes.held;
  const hashShort = record.contentSha256.slice(0, 12);
  const title = record.verb === "Send" ? "Send email" : record.verb === "Send invite" ? "Send invite" : "Approval needed";
  const isInvite = record.verb === "Send invite";
  return (
    <section className="fx-frame" data-registry="controls" data-testid={testId} data-approval-id={record.id} data-phase={phase} aria-label={`Approval: ${record.effect}`}>
      <header className="fx-head">
        <span className="fx-lock" aria-hidden="true">🔒</span>
        <h3>{title}</h3>
        <span className="mono muted small" dir="ltr">{record.id}</span>
      </header>
      <dl className="fx-grid">
        <dt>Effect</dt><dd>{record.effect}</dd>
        <dt>{isInvite ? "Attendees" : "Recipients"}</dt>
        <dd>{record.recipients.map((r) => <span key={r} className="chip">{r}</span>)}</dd>
        {(record.facts ?? []).map((f) => [<dt key={`t-${f.label}`}>{f.label}</dt>, <dd key={`d-${f.label}`}>{f.value}</dd>])}
        <dt>Content</dt><dd className="quoted">{record.contentExcerpt}</dd>
        <dt>Sealed hash</dt><dd className="mono" dir="ltr" title={`sha256:${record.contentSha256}`} data-testid="sealed-hash" data-hash={record.contentSha256}>sha256:{hashShort}…</dd>
        <dt>Policy</dt><dd>{record.policy.ruleId} · {record.policy.preconditions.map((p) => `✓ ${p}`).join(" · ")}</dd>
        <dt>Approver</dt><dd>{record.approvers.map((a) => `${a.name}${a.status === "approved" ? " ✓" : ""}`).join(", ")}</dd>
      </dl>
      {held ? <p className="fx-held" role="status">Actions are held by {brakes.by}. Approval is disabled until the kill switch is released.</p> : null}
      {phase === "verified" ? <p className="fx-status" role="status">Approved, executed once and verified by read-back.</p> : null}
      {phase === "failed" ? <p className="fx-held" role="status">Not completed. Nothing further will be sent; see the audit log.</p> : null}
      <div className="fx-actions">
        <button type="button" className="btn btn-fx" disabled={held || phase !== "pending"} aria-label={`${record.verb}: ${record.effect}`} onClick={() => onApprove(record.id)}>
          {phase === "working" ? "Working…" : record.verb}
        </button>
      </div>
    </section>
  );
}

export function FxKillSwitchBanner({ brakes }: { brakes: BrakesState }) {
  if (!brakes.held) return null;
  return (
    <div className="fx-killbanner" role="alert" data-registry="controls">
      <span aria-hidden="true">⏸</span> Actions held by {brakes.by} at {brakes.at}. Nothing external will happen until IT releases the kill switch.
    </div>
  );
}

export function FxPolicyNotice({ domain, owner, auditId, ruleId, yourDomains }: { domain: string; owner: string; auditId: string; ruleId?: string; yourDomains?: string }) {
  return (
    <section className="fx-policy" role="note" data-registry="controls" data-testid="fx-policy-notice" data-rule-id={ruleId}>
      <p><strong>Not permitted by policy.</strong>{" "}
        {yourDomains
          ? <>{domain.charAt(0).toUpperCase() + domain.slice(1)} actions are outside your automation permissions (domain {yourDomains}). Owner of {domain}: {owner}.</>
          : <>This is outside your automation permissions (domain {domain}). Owner: {owner}.</>}
      </p>
      {ruleId ? <p className="small">Rule <span className="mono" dir="ltr">{ruleId}</span> · nothing was drawn or saved. Fixed notice, not generated text.</p> : null}
      <p className="mono muted small" dir="ltr">{auditId}</p>
    </section>
  );
}

export const CONTROLS_REGISTRY = Object.freeze({ FxApprovalFrame, FxKillSwitchBanner, FxPolicyNotice });
