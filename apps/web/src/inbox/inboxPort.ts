/**
 * Inbox read port for Home (FR-IN-1). This is deliberately the read-only slice of the Totul mail
 * port (`@tamam/totul-port/read`), so the fake below is replaced by the real read identity (via the
 * api BFF) without touching the UI. The web app never sees a write capability.
 */
import type { TotulMailRead } from "@tamam/totul-port/read";

export type InboxRead = Pick<TotulMailRead, "list" | "get" | "search">;
export type { MailHeader, MailMessage } from "@tamam/totul-port/read";

/**
 * Reader output (FR-IN-2, `tams/reader` schema). Produced by the tool-less Reader from untrusted
 * mail; the UI treats every string in it as data.
 */
export interface ReaderOutput {
  mailId: string;
  isWorkRequest: boolean;
  topic: string;
  requester: { name: string; relation: string };
  impliedDeadline: string | null;
  confidence: "low" | "medium" | "high";
  flags: string[];
  suggestedFirstMode: "research" | "plan";
}

export interface ReaderPort {
  /** Latest Reader output for a message, or null if the Reader has not processed it. */
  forMail(mailId: string): Promise<ReaderOutput | null>;
}
