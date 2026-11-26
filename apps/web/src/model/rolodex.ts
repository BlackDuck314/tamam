/**
 * Rolodex (FR-WS-3): flip between a thread's views in last-used order.
 *
 * A session starts when the user presses Ctrl+Tab or Alt+Arrow. It snapshots the MRU order so that
 * repeated presses walk further back instead of toggling between two views. Every step shows the
 * target view immediately (views stay mounted, so state is preserved). Releasing the modifier commits
 * the shown view to the front of the MRU order.
 */
export interface RolodexSession {
  readonly order: readonly string[];
  readonly index: number;
}

export function startSession(mru: readonly string[]): RolodexSession {
  return { order: [...mru], index: 0 };
}

export function step(s: RolodexSession, dir: 1 | -1): RolodexSession {
  const n = s.order.length;
  if (n === 0) return s;
  return { order: s.order, index: (((s.index + dir) % n) + n) % n };
}

export function jump(s: RolodexSession, index: number): RolodexSession {
  if (index < 0 || index >= s.order.length) return s;
  return { order: s.order, index };
}

export function current(s: RolodexSession): string | undefined {
  return s.order[s.index];
}

export type RolodexKey =
  | { kind: "step"; dir: 1 | -1; modifier: "Control" | "Alt" }
  | { kind: "jump"; index: number }
  | null;

/** Map a keydown to a rolodex intent. Kept pure for unit tests. */
export function keyIntent(e: { key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): RolodexKey {
  if (e.metaKey) return null;
  if (e.ctrlKey && !e.altKey && e.key === "Tab") return { kind: "step", dir: e.shiftKey ? -1 : 1, modifier: "Control" };
  if (e.altKey && !e.ctrlKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    return { kind: "step", dir: e.key === "ArrowRight" ? 1 : -1, modifier: "Alt" };
  }
  if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) return { kind: "jump", index: Number(e.key) - 1 };
  return null;
}
