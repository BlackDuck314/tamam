import { hashCanonical } from "@tamam/canonical";
import type { SealedEvent, SealedMail } from "./types.js";

/** The content hash an approval seals for mail (part of the port contract). */
export function mailContentHash(m: Omit<SealedMail, "contentSha256">): string {
  return hashCanonical({ from: m.from, to: m.to, cc: m.cc ?? [], subject: m.subject, body: m.body }).toString("hex");
}

/** The content hash an approval seals for a calendar event. */
export function eventContentHash(e: Omit<SealedEvent, "contentSha256">): string {
  return hashCanonical({
    organizer: e.organizer, attendees: e.attendees, title: e.title,
    start: e.start.toISOString(), end: e.end.toISOString(), roomId: e.roomId ?? null,
  }).toString("hex");
}
