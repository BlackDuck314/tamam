import type { Tam } from "../model/types.js";

const STATUS_LABEL: Record<Tam["status"], string> = { idle: "idle", working: "working", watching: "watching", "needs-you": "needs you" };

export function TeamNotch({
  cos,
  roster,
  teamName,
  onTeamSwitch,
}: {
  cos: Tam;
  roster: Tam[];
  teamName: string;
  onTeamSwitch: () => void;
}) {
  return (
    <div className="notch">
      <span className="face" style={cos.hue != null ? { background: `hsl(${cos.hue} 42% 38%)` } : undefined}>{cos.name.slice(0, 1)}</span>
      <span className="t">
        {cos.name} Tam
        <small>{cos.role}</small>
      </span>
      <button type="button" className="team-pill" onClick={onTeamSwitch} aria-label="Switch team">
        <b>{teamName}</b> <span className="arw">▾</span>
      </button>
      <span className="faces">
        {roster.map((t) => (
          <span key={t.id}
            className={`f ${t.status}`}
            style={t.hue != null ? { background: `hsl(${t.hue} 42% 38%)`, color: "#fff" } : undefined}
            title={`${t.name} · ${STATUS_LABEL[t.status]}`}>
            {t.name.slice(0, 1)}
            {t.badge ? <b className={`badge ${t.status === "needs-you" ? "needs-you" : ""}`}>{t.badge}</b> : null}
          </span>
        ))}
        <span className="f add" aria-hidden="true">+</span>
      </span>
      <span className="chev" aria-hidden="true">›</span>
    </div>
  );
}
