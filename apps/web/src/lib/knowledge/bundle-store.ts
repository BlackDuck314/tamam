import { useSyncExternalStore } from "react";

/**
 * The Knowledge bundle — the context items picked in the Knowledge Navigator drawer.
 *
 * Shared between the drawer (which selects) and the composer (which shows the chips and grounds
 * the next send in them). Persisted per browser so a reload keeps the bundle.
 */

export type BundleItem = { id: string; kind: string; title: string; body?: string };

const STORAGE_KEY = "tamam:knowledge-bundle";
const MAX_BUNDLE_CHARS = 4000;

function read(): BundleItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BundleItem =>
        !!item &&
        typeof item === "object" &&
        typeof (item as BundleItem).id === "string" &&
        typeof (item as BundleItem).title === "string",
    );
  } catch {
    return [];
  }
}

let items: BundleItem[] = typeof window === "undefined" ? [] : read();
const listeners = new Set<() => void>();

function write(next: BundleItem[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked — the bundle still lives for this page
  }
}

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeBundle(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function bundleItems(): BundleItem[] {
  return items;
}

function setBundle(next: BundleItem[]) {
  items = next;
  write(next);
  emit();
}

export function toggleBundleItem(item: BundleItem) {
  setBundle(
    items.some((existing) => existing.id === item.id)
      ? items.filter((existing) => existing.id !== item.id)
      : [...items, item],
  );
}

export function removeBundleItem(id: string) {
  setBundle(items.filter((item) => item.id !== id));
}

export function clearBundle() {
  setBundle([]);
}

/** `useBundleItems()` — subscribe a component to the bundle. */
export function useBundleItems(): BundleItem[] {
  return useSyncExternalStore(subscribeBundle, bundleItems, bundleItems);
}

/**
 * The bundle as a context block for the next message the user sends, or null when empty.
 * Bounded so it cannot eat the message's length budget.
 */
export function bundleContextText(): string | null {
  if (items.length === 0) return null;
  const lines: string[] = [];
  let used = 0;
  for (const item of items) {
    const body = (item.body ?? "").replace(/\s+/g, " ").trim();
    let line = `- [${item.kind.toUpperCase()}] ${item.title}${body ? ` — ${body}` : ""}`;
    if (used + line.length > MAX_BUNDLE_CHARS) {
      line = line.slice(0, Math.max(0, MAX_BUNDLE_CHARS - used));
      if (line.length > 0) lines.push(line);
      break;
    }
    lines.push(line);
    used += line.length;
  }
  if (lines.length === 0) return null;
  return `<knowledge_bundle>\nThe user attached these knowledge items as context:\n${lines.join("\n")}\n</knowledge_bundle>`;
}
