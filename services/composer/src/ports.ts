/**
 * Ports the composer depends on (S1-12). Production wiring (S1-25): `brainRecipientDirectory` (brain service) and
 * `gatewayDrafter` (model gateway, `composer` role). Test doubles live in `./testing` only.
 *
 *  - RecipientDirectory: the brain PICKER (S1-07 `GET /brain/v1/entities?kind=person&q=`). Recipients exist only as
 *    brain person ids picked from this port; there is no API that takes a typed address (INV-2, FR-EM-1).
 *  - Drafter: Tam's body draft (later: the Composer worker behind the model gateway, S1-06). Its output is plain
 *    text the owner can edit; it never carries recipients or a send control.
 */
export interface Candidate {
  /** Brain person id. */
  id: string;
  name: string;
  title: string;
  /** Display only; the server re-resolves the address from confirmed brain facts at seal time. */
  email: string;
  internal: boolean;
}

export interface RecipientDirectory {
  search(q: string, limit?: number): Promise<Candidate[]>;
  get(id: string): Promise<Candidate | null>;
}

export interface DraftRequest { ownerName: string; to: Candidate[]; topic: string }
export interface Draft { subject: string; body: string; by: "tam" | "tam-stub" }
export interface Drafter { draft(r: DraftRequest): Promise<Draft> }

/**
 * E8-S2: the deck exports, as the composer sees them. Read-only. An attachment is chosen by export id; the composer seals
 * its sha256 into the mail content hash and refuses an export that is no longer the deck's current render.
 */
export interface DeckAttachmentRef { exportId: string; name: string; mime: string; sha256: string; size: number; current: boolean; threadId: string }
export interface AttachmentSource {
  attachment(ownerId: string, exportId: string): Promise<DeckAttachmentRef | null>;
  isCurrent(sha256: string): Promise<boolean>;
}
