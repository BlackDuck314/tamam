/**
 * @tamam/totul-port/write — write-identity capabilities.
 * Importable ONLY by services/core-actor and packages/totul-sim (dependency-cruiser rule
 * `inv8-totul-write-only-in-actor`, INV-8). Every method takes an idempotency key.
 *
 * Real-Totul mapping for every method is [A] until the spec arrives on 28 Nov (D-010).
 */
import type {
  AllowListedPath, AllowListedSlot, Bytes, EvidenceEvent, ExternalRef, SealedEvent, SealedMail,
} from "./types.js";

export * from "./types.js";

/** Mail send (actor only). */
export interface TotulMailWrite {
  /** Send exactly the sealed content once per idem key; rejects hash mismatch. Real mapping: [A] REST send-as owner; fallback SMTP submission (delegated) or tamam@ on behalf of. */
  send(m: SealedMail, idem: string): Promise<ExternalRef>;
}

/** Calendar create (actor only). */
export interface TotulCalendarWrite {
  /** Create exactly the sealed event once per idem key. Real mapping: [A] REST event create; fallback CalDAV PUT. */
  createEvent(e: SealedEvent, idem: string): Promise<ExternalRef>;
}

/** Files write (actor only). */
export interface TotulFilesWrite {
  /** Put bytes to an allow-listed path; rejects sha256 mismatch. Real mapping: [A] REST files upload; fallback WebDAV PUT. */
  put(path: AllowListedPath, bytes: Bytes, sha256: string, idem: string): Promise<ExternalRef>;
}

/** VPS deploy (FR-TA-4, actor only). */
export interface TotulVpsDeploy {
  /** Deploy a content-addressed artefact to an allow-listed slot. Real mapping: [A] REST deploy to existing slot; fallback signed manifest for the pull agent (ADR-118). */
  deploy(slot: AllowListedSlot, artefact: { sha256: string; tarball: Bytes }, idem: string): Promise<{ version: string; url: string }>;
  /** Roll a slot back to an earlier version. Real mapping: [A] REST rollback; fallback pull-agent manifest pointing at old version. */
  rollback(slot: AllowListedSlot, toVersion: string): Promise<void>;
  /** Currently deployed version. Real mapping: [A] REST VPS status; fallback pull-agent manifest. */
  current(slot: AllowListedSlot): Promise<{ version: string; sha256: string }>;
}

/** Security evidence (FR-TA-6, C). */
export interface TotulSecurityEvidence {
  /** Forward audit events to the SIEM. Real mapping: [A] SIEM ingest API; fallback daily signed export file to an allow-listed folder. */
  forward(batch: EvidenceEvent[]): Promise<void>;
}

/** Everything the write identity can do. */
export interface TotulWrite {
  mail: TotulMailWrite;
  calendar: TotulCalendarWrite;
  files: TotulFilesWrite;
  vps: TotulVpsDeploy;
  evidence: TotulSecurityEvidence;
}
