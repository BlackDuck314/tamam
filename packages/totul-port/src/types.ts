/**
 * Shared domain types for the Totul adapter port.
 * Every shape here is [A] (assumed) until the Totul spec arrives on 28 Nov (D-010, S0-01).
 */

export type PersonId = string & { readonly __brand?: "PersonId" };
export type MailId = string & { readonly __brand?: "MailId" };
export type Address = string;
/** Opaque reference to an object created in Totul (message id, event id, deploy id...). */
export interface ExternalRef { kind: "mail" | "event" | "file" | "deploy"; id: string }
export type SyncToken = string;
export type Bytes = Uint8Array;

export interface Page<T> { items: T[]; next?: string }
export interface Interval { start: Date; end: Date }

export interface Person {
  id: PersonId;
  displayName: string;
  email: Address;
  title?: string;
  /** ISO date (YYYY-MM-DD). */
  startDate?: string;
  managerId?: PersonId;
  groups: string[];
}

export type DirChange = { kind: "added" | "updated"; person: Person } | { kind: "removed"; id: PersonId };

export interface Query { unreadOnly?: boolean; from?: Address; since?: Date }

export interface MailHeader { id: MailId; folder: string; from: Address; to: Address[]; subject: string; receivedAt: Date }
export interface MailMessage extends MailHeader { body: string; bodySha256: string }

/** Mail content exactly as approved. `contentSha256` = sha256(JCS({from,to,cc,subject,body})). */
export interface SealedMail {
  from: Address;
  to: Address[];
  cc?: Address[];
  subject: string;
  body: string;
  contentSha256: string;
}

export interface FreeBusy { personId: PersonId; busy: Interval[] }
export interface Room { id: string; name: string; capacity: number }

/** Event content exactly as approved. `contentSha256` = sha256(JCS({organizer,attendees,title,start,end,roomId})). */
export interface SealedEvent {
  organizer: PersonId;
  attendees: PersonId[];
  title: string;
  start: Date;
  end: Date;
  roomId?: string;
  contentSha256: string;
}
export interface CalEvent extends Omit<SealedEvent, "contentSha256"> { ref: ExternalRef }

export interface FileMeta { path: string; size: number; sha256: string; modifiedAt: Date }
/** A path that passed the Actor allow-list (ops.actor_allowlist). */
export type AllowListedPath = string & { readonly __allowListed?: "path" };
/** A VPS slot that passed the Actor allow-list. */
export type AllowListedSlot = string & { readonly __allowListed?: "slot" };

export interface Note { id: string; owner: PersonId; title: string; body: string; updatedAt: Date }

/** Minimal audit-event view forwarded as security evidence (full shape in @tamam/audit). */
export interface EvidenceEvent { tenantId: string; seq: number; eventType: string; hash: string }

export interface VerifiedEvent { ok: true; id: string; type: string; payload: unknown; receivedAt: Date }
export interface Rejected { ok: false; reason: "bad_signature" | "stale_timestamp" | "replay" | "malformed" }
export type WebhookHeaders = Record<string, string | undefined>;

export type AdapterLabel = "REAL" | "SIM";

/** Errors every implementation must use so callers can branch without string matching. */
export class TotulError extends Error {
  constructor(
    readonly code: "not_found" | "hash_mismatch" | "not_allow_listed" | "idempotency_conflict" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "TotulError";
  }
}
