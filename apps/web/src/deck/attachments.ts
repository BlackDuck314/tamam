/**
 * Hand-off from the Presentation editor to the Email mode (E8-S2): "Attach to email" puts the current export here, per
 * thread; the composer shows it and sends only its export id. The server re-resolves the export, refuses it if the deck
 * changed since, and seals its sha256 into the mail content hash. Nothing here is trusted for the seal.
 */
import { useSyncExternalStore } from "react";

export interface PendingAttachment { exportId: string; name: string; sha256: string; size: number }

const byThread = new Map<string, PendingAttachment>();
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export const pendingAttachments = {
  get: (threadId: string): PendingAttachment | null => byThread.get(threadId) ?? null,
  set(threadId: string, a: PendingAttachment) { byThread.set(threadId, a); emit(); },
  clear(threadId: string) { if (byThread.delete(threadId)) emit(); },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

export function usePendingAttachment(threadId: string | undefined): PendingAttachment | null {
  return useSyncExternalStore(pendingAttachments.subscribe, () => (threadId ? pendingAttachments.get(threadId) : null), () => null);
}
