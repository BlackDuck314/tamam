import type { Tam } from "../model/types.js";

const STATUS_LABEL: Record<Tam["status"], string> = {
  idle: "idle",
  working: "working",
  watching: "watching",
  "needs-you": "needs you",
};

export function TeamNotch({ tams, coS }: { tams: Tam[]; coS: Tam }) {
  const specialists = tams.filter((t) => t.id !== "cos");
  const coHasBadge = coS.status === "needs-you";
  return (
    <button type="button" className="notch" aria-label="Your team of Tams">
      <span className="cos">
        <span className="face" aria-hidden="true">{coS.name.slice(0, 1)}</span>
        <span className="t">
          {coS.name} Tam
          <small>{coS.role}</small>
        </span>
        {coHasBadge ? <b className="badge">!</b> : null}
      </span>
      <span className="faces">
        {specialists.map((t) => (
          <span key={t.id} className={`f ${t.status}`} title={`${t.name} · ${STATUS_LABEL[t.status]} · ${t.role}`}>
            {t.name.slice(0, 1)}
            {t.badge ? <b className="badge">{t.badge}</b> : null}
          </span>
        ))}
        <span className="f add" aria-hidden="true">+</span>
      </span>
      <span className="mini" aria-hidden="true">⌄</span>
    </button>
  );
}
