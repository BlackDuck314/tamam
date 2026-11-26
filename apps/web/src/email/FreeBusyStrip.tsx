/** Free/busy strip (stable habit surface, ux-spec §4.5): one row per person, working hours, busy blocks, chosen slot. */
import type { FreeBusy } from "./composerApi.js";

export function FreeBusyStrip({ fb, day, chosen }: { fb: FreeBusy; day: number; chosen: { start: string; end: string } | null }) {
  const [h0, h1] = fb.window.workingHours;
  const dayStart = new Date(fb.window.start).getTime() + day * 86_400_000 + h0 * 3_600_000;
  const span = (h1 - h0) * 3_600_000;
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - dayStart) / span) * 100));
  const block = (s: string, e: string) => ({ left: pct(new Date(s).getTime()), width: pct(new Date(e).getTime()) - pct(new Date(s).getTime()) });
  const hours = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i).filter((h) => (h - h0) % 2 === 0);
  return (
    <div className="fb-strip" data-testid={`fb-day-${day}`}>
      <div className="fb-hours" aria-hidden="true">{hours.map((h) => <span key={h} className="fb-hour" data-left={pct(dayStart + (h - h0) * 3_600_000).toFixed(1)}>{String(h).padStart(2, "0")}</span>)}</div>
      {fb.people.map((p) => (
        <div key={p.id} className="fb-row">
          <span className="fb-name">{p.name.split(" ")[0]}</span>
          <svg className="fb-track" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={`${p.name}: ${p.busy.length ? `${p.busy.length} busy block(s)` : "free"}`}>
            <rect className="fb-bg" x="0" y="0" width="100" height="10" />
            {p.busy.map((b, i) => { const r = block(b.start, b.end); return r.width > 0 ? <rect key={i} className="fb-busy" x={r.left} y="0" width={r.width} height="10" /> : null; })}
            {chosen ? (() => { const r = block(chosen.start, chosen.end); return r.width > 0 ? <rect className="fb-chosen" x={r.left} y="0" width={r.width} height="10" /> : null; })() : null}
          </svg>
        </div>
      ))}
    </div>
  );
}
