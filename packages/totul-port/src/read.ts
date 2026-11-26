/**
 * @tamam/totul-port/read — read-identity capabilities. Safe to import anywhere except where a
 * component would then hold all three trifecta legs (INV-5).
 *
 * Real-Totul mapping for every method is [A] until the spec arrives on 28 Nov (D-010); S0-01
 * replaces each [A] with Confirmed / Fallback / Gap in docs/architecture/totul-capability-matrix.md.
 */
import type {
  Address, Bytes, CalEvent, DirChange, ExternalRef, FileMeta, FreeBusy, Interval, MailHeader, MailId,
  MailMessage, Note, Page, Person, PersonId, Query, Room, SyncToken, AllowListedSlot,
} from "./types.js";

export * from "./types.js";

/** Directory (FR-BR-5, FR-TA-3). */
export interface TotulDirectoryRead {
  /** List people, paged. Real mapping: [A] REST directory list; fallback CardDAV/LDAP read. */
  listPeople(cursor?: string): Promise<Page<Person>>;
  /** Get one person; throws TotulError("not_found"). Real mapping: [A] REST directory get. */
  getPerson(id: PersonId): Promise<Person>;
  /** Changes since a token (joiner detection). Real mapping: [A] REST delta/webhook; fallback poll diff of listPeople. */
  changesSince(token: SyncToken): Promise<{ changes: DirChange[]; next: SyncToken }>;
}

/** Mail read (FR-TA-1, FR-IN-1). Bodies go to the Reader, never straight to an LLM. */
export interface TotulMailRead {
  /** List a folder. Real mapping: [A] REST mail list; fallback IMAP with read identity. */
  list(folder: string, q?: Query): Promise<Page<MailHeader>>;
  /** Get one message with body. Real mapping: [A] REST mail get; fallback IMAP FETCH. */
  get(id: MailId): Promise<MailMessage>;
  /** Full-text search. Real mapping: [A] REST mail search; fallback IMAP SEARCH. */
  search(q: string): Promise<Page<MailHeader>>;
  /** Fetch a sent item by the ref returned from send (Verifier/reconciler). Real mapping: [A] REST get by id; fallback IMAP Sent folder by Message-ID. */
  getSentItem(ref: ExternalRef): Promise<MailMessage | null>;
  /** Everything a sender sent since a time (reconciler). Real mapping: [A] REST sent-items query; fallback IMAP Sent SINCE. */
  listSentBy(sender: Address, since: Date): Promise<MailHeader[]>;
}

/** Calendar read. */
export interface TotulCalendarRead {
  /** Busy intervals for people within a window. Real mapping: [A] REST free/busy; fallback CalDAV free-busy-query. */
  freeBusy(people: PersonId[], window: Interval): Promise<FreeBusy[]>;
  /** Get an event by ref (Verifier). Real mapping: [A] REST event get; fallback CalDAV GET. */
  getEvent(ref: ExternalRef): Promise<CalEvent | null>;
  /** Bookable rooms. Real mapping: [A] REST resources list; fallback CalDAV principal search. */
  listRooms(): Promise<Room[]>;
}

/** Files read. */
export interface TotulFilesRead {
  /** Metadata or null. Real mapping: [A] REST files stat; fallback WebDAV PROPFIND. */
  stat(path: string): Promise<FileMeta | null>;
  /** File bytes; throws TotulError("not_found"). Real mapping: [A] REST files download; fallback WebDAV GET. */
  get(path: string): Promise<Bytes>;
}

/** Notes read (C: research desk input only). */
export interface TotulNotesRead {
  /** Notes owned by a person. Real mapping: [A] REST notes list; fallback none (upload instead). */
  list(owner: PersonId): Promise<Note[]>;
}

/** Read-only view of a VPS slot (Verifier). */
export interface TotulVpsRead {
  /** Currently deployed version of a slot. Real mapping: [A] REST VPS status; fallback pull-agent manifest (ADR-118). */
  current(slot: AllowListedSlot): Promise<{ version: string; sha256: string }>;
}

/** Everything the read identity can do. */
export interface TotulRead {
  directory: TotulDirectoryRead;
  mail: TotulMailRead;
  calendar: TotulCalendarRead;
  files: TotulFilesRead;
  notes: TotulNotesRead;
  vps: TotulVpsRead;
}
