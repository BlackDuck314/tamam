import type { Tam } from "../model/types.js";

export function Header({
  cos,
  teamName,
  spaceName,
}: {
  cos: Tam;
  teamName: string;
  spaceName: string;
}) {
  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-border bg-card px-5">
      <span
        className="flex size-7 items-center justify-center rounded-md text-[11px] font-semibold text-white"
        style={{ background: `hsl(${cos.hue} 42% 38%)` }}
        aria-hidden
      >
        {cos.name.slice(0, 1)}
      </span>
      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          {cos.name} Tam
          {cos.status === "needs-you" ? (
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
              needs you
            </span>
          ) : null}
        </div>
        <div className="truncate text-xs text-muted-foreground">{cos.role}</div>
      </div>

      <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
        <span className="rounded-full border border-border bg-card px-2.5 py-1">
          team · <b className="font-medium text-foreground">{teamName}</b>
        </span>
        <span className="rounded-full border border-border bg-card px-2.5 py-1">
          space · <b className="font-medium text-foreground">{spaceName}</b>
        </span>
        <span className="rounded-full border border-border bg-card px-2.5 py-1">
          brain · <b className="font-medium text-foreground">reachable</b>
        </span>
      </div>
    </header>
  );
}
