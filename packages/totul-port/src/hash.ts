import { hashCanonical } from "@tamam/canonical";
import type { AttachmentRef, SealedEvent, SealedMail } from "./types.js";

/** Mail content as hashed: the sealed fields, with attachment REFERENCES (bytes are bound through their sha256). */
export type MailHashInput = Omit<SealedMail, "contentSha256" | "attachments"> & { attachments?: readonly AttachmentRef[] };

/**
 * The content hash an approval seals for mail (part of the port contract). Attachments (E8-S2) enter the hashed object
 * as `[{name, mime, sha256}]` in order, and only when there is at least one, so every attachment-free mail keeps the
 * exact hash it had before attachments existed.
 */
export function mailContentHash(m: MailHashInput): string {
  const base = { from: m.from, to: m.to, cc: m.cc ?? [], subject: m.subject, body: m.body };
  const atts = (m.attachments ?? []).map((a) => ({ name: a.name, mime: a.mime, sha256: a.sha256 }));
  return hashCanonical(atts.length ? { ...base, attachments: atts } : base).toString("hex");
}

/** The content hash an approval seals for a calendar event. */
export function eventContentHash(e: Omit<SealedEvent, "contentSha256">): string {
  return hashCanonical({
    organizer: e.organizer, attendees: e.attendees, title: e.title,
    start: e.start.toISOString(), end: e.end.toISOString(), roomId: e.roomId ?? null,
  }).toString("hex");
}
