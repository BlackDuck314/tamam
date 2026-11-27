/**
 * Resident Tam dock (FR-WS-4, ux-spec §3). Always on the right, same place in every mode.
 * Static SVG avatar states for S1 (Rive state machine `tam` replaces it later, same `state` input). The state is driven
 * by the resident Tam's SSE stream (S1-10); `done` only by the Verifier event (src/tam/tamStream.ts `avatarFor`).
 */
import { forwardRef, type ReactNode } from "react";

export type AvatarState = "idle" | "thinking" | "working" | "waiting" | "done";

export const AVATAR_LABEL: Readonly<Record<AvatarState, string>> = {
  idle: "Tam is idle",
  thinking: "Tam is thinking",
  working: "Tam is working",
  waiting: "Waiting for you",
  done: "Tamam! Done, with evidence",
};

/** Eight-point star (two overlaid squares). Gold only in the `done` state (gold is reserved). */
export function TamAvatar({ state, size = 56 }: { state: AvatarState; size?: number }) {
  const done = state === "done";
  return (
    <svg className={`tam-avatar tam-${state}`} width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true" data-avatar-state={state}>
      {state === "waiting" ? <circle r="47" className="tam-ring" /> : null}
      <g className="tam-star">
        <rect x="-30" y="-30" width="60" height="60" rx="6" className={done ? "tam-fill-done" : "tam-fill"} />
        <rect x="-30" y="-30" width="60" height="60" rx="6" transform="rotate(45)" className={done ? "tam-fill-done" : "tam-fill"} />
      </g>
      {done ? (
        <path d="M-14 0 L-4 10 L16 -12" className="tam-check" />
      ) : (
        <g className="tam-eyes">
          <circle cx="-9" cy={state === "thinking" ? -6 : 0} r="4.5" />
          <circle cx="9" cy={state === "thinking" ? -6 : 0} r="4.5" />
        </g>
      )}
      {state === "working" ? (
        <g className="tam-orbit">
          <circle cx="0" cy="-44" r="3" />
          <circle cx="44" cy="0" r="3" />
          <circle cx="0" cy="44" r="3" />
          <circle cx="-44" cy="0" r="3" />
        </g>
      ) : null}
    </svg>
  );
}

export const TamDock = forwardRef<HTMLInputElement, { state: AvatarState; scope: string; owner: string; children?: ReactNode; onAsk?: (text: string) => void; connected?: boolean; collapsed?: boolean }>(
  function TamDock({ state, scope, owner, children, onAsk, connected, collapsed }, composerRef) {
    if (collapsed) {
      // ux D5: in the automation designer the chat is on the left; the dock shows only the avatar (one chat, not two).
      return (
        <aside className="dock dock-collapsed" aria-label="Tam dock (collapsed: chat is in the designer)" id="tam-dock" data-testid="dock-collapsed">
          <TamAvatar state={state} size={44} />
          <div className="dock-state small" role="status" aria-live="polite" data-testid="avatar-state">{AVATAR_LABEL[state]}</div>
        </aside>
      );
    }
    return (
      <aside className="dock" aria-label="Tam dock" id="tam-dock">
        <header className="dock-head">
          <TamAvatar state={state} />
          <div>
            <div className="dock-name">{owner}&rsquo;s Tam</div>
            <div className="dock-state" role="status" aria-live="polite" data-testid="avatar-state">{AVATAR_LABEL[state]}</div>
          </div>
        </header>
        <div className="scope-chip" title="What your Tam can see">
          <span aria-hidden="true">👁</span> Sees: {scope}
        </div>
        <div className="dock-cards">{children}</div>
        <form className="dock-composer" aria-label="Ask your Tam" data-connected={connected ? "yes" : "no"} onSubmit={(e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.namedItem("tam-composer") as HTMLInputElement | null;
          const text = input?.value.trim();
          if (text && onAsk) { onAsk(text); input!.value = ""; }
        }}>
          <label htmlFor="tam-composer" className="sr-only">Ask your Tam</label>
          <input id="tam-composer" name="tam-composer" ref={composerRef} placeholder="Ask your Tam…" autoComplete="off" />
          <kbd className="kbd">Ctrl</kbd><span aria-hidden="true">+</span><kbd className="kbd">J</kbd>
        </form>
      </aside>
    );
  },
);
