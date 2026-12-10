import type { Team, Tam } from "../model/types.js";

export function TeamShelf({
  teams,
  tams,
  current,
  onSelect,
  onNew,
  onClose,
}: {
  teams: Team[];
  tams: Tam[];
  current: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const initials = (ids: string[]) => ids.map((id) => tams.find((t) => t.id === id)?.name.slice(0, 1) ?? "?");

  return (
    <div className="shelf open" role="dialog" aria-label="Teams">
      <h2>Your teams</h2>
      <div className="teams">
        {teams.map((tm) => (
          <button key={tm.id} type="button" className={`team${tm.id === current ? " on" : ""}`} onClick={() => onSelect(tm.id)}>
            <b>{tm.name}</b>
            <span className="faces-mini">{initials(tm.tamIds).map((ini, i) => <span key={i} className="fm">{ini}</span>)}</span>
          </button>
        ))}
        <button type="button" className="team plus" onClick={onNew}>+ new team</button>
      </div>
      <div className="drop">drag a Tam face here to add it · drag out to remove</div>
      <div className="hint">Teams are <b>who is here</b>; spaces are <b>what you look at</b>.</div>
      <button type="button" className="shelf-close" onClick={onClose} aria-label="Close">done</button>
    </div>
  );
}
