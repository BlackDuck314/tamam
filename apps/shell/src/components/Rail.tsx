import type { Space, Tam, Team } from "../model/types.js";

export function Rail({
  teams,
  spaces,
  roster,
  teamId,
  spaceId,
  onTeam,
  onSpace,
}: {
  teams: Team[];
  spaces: Space[];
  roster: Tam[];
  teamId: string;
  spaceId: string;
  onTeam: (id: string) => void;
  onSpace: (id: string) => void;
}) {
  return (
    <aside className="flex w-[264px] shrink-0 flex-col border-r border-border bg-muted/40">
      <div className="flex h-[52px] items-center gap-2 px-4">
        <span className="serif text-lg font-semibold tracking-tight text-foreground">Tamam</span>
        <span className="ml-auto text-[11px] uppercase tracking-wider text-muted-foreground">v0</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-3">
        <Section label="Team">
          {teams.map((t) => (
            <Row
              key={t.id}
              active={t.id === teamId}
              onClick={() => onTeam(t.id)}
              title={t.name}
              meta={`${t.tamIds.length} Tams`}
            />
          ))}
        </Section>

        <Section label="Space">
          {spaces.map((s) => (
            <Row
              key={s.id}
              active={s.id === spaceId}
              onClick={() => onSpace(s.id)}
              title={s.name}
            />
          ))}
        </Section>

        <Section label="Tams">
          {roster.map((t) => (
            <Row
              key={t.id}
              active={false}
              onClick={() => {}}
              title={t.name}
              meta={t.role}
              dot={<span className={`tam-dot ${t.status}`} style={{ background: `hsl(${t.hue} 42% 38%)` }} />}
            />
          ))}
          <button
            type="button"
            className="mt-1 flex w-full items-center gap-2.5 rounded-lg border border-dashed border-border px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
          >
            <span className="text-base leading-none">+</span> Add a Tam
          </button>
        </Section>
      </div>

      <div className="border-t border-border px-3 py-3">
        <button
          type="button"
          className="flex w-full flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-foreground/30"
        >
          <span className="text-[11px] font-medium uppercase tracking-wider text-destructive">Needs you</span>
          <span className="text-sm font-medium text-foreground">Block the €18,400 supplier payment?</span>
          <span className="text-xs text-muted-foreground">FIN froze · releases 4m 12s</span>
        </button>
      </div>
    </aside>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className="serif mb-1.5 px-2 text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

function Row({
  title,
  meta,
  active,
  onClick,
  dot,
}: {
  title: string;
  meta?: string;
  active: boolean;
  onClick: () => void;
  dot?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
        active
          ? "bg-card font-medium text-foreground shadow-sm"
          : "text-foreground/80 hover:bg-accent"
      }`}
    >
      {dot}
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {meta ? <span className="truncate text-xs text-muted-foreground">{meta}</span> : null}
    </button>
  );
}
