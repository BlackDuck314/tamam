/**
 * People picker (FR-EM-1, INV-2). A chip can only come from a directory candidate (brain person id). Typed text is a
 * SEARCH query and nothing else: pressing Enter on text that matches no candidate adds nothing, so a free-typed
 * address can never become a recipient.
 */
import { useEffect, useId, useState } from "react";
import type { ComposerApi, Person } from "./composerApi.js";

export function RecipientPicker({ api, label, value, onChange }: { api: ComposerApi; label: string; value: Person[]; onChange: (p: Person[]) => void }) {
  const [q, setQ] = useState("");
  const [cands, setCands] = useState<Person[]>([]);
  const [active, setActive] = useState(0);
  const listId = useId();
  useEffect(() => {
    let live = true;
    if (!q.trim()) { setCands([]); return; }
    const h = setTimeout(() => { void api.people(q).then((r) => { if (live) { setCands(r.filter((p) => !value.some((v) => v.id === p.id))); setActive(0); } }, () => live && setCands([])); }, 120);
    return () => { live = false; clearTimeout(h); };
  }, [api, q, value]);
  const add = (p: Person) => { onChange([...value, p]); setQ(""); setCands([]); };
  return (
    <div className="picker">
      <span className="picker-label muted">{label}</span>
      <div className="picker-field">
        {value.map((p) => (
          <span key={p.id} className="chip person-chip" data-person-id={p.id}>
            <span aria-hidden="true">👤</span> {p.name} · {p.internal ? "internal" : "external"}
            <button type="button" className="chip-x" aria-label={`Remove ${p.name}`} onClick={() => onChange(value.filter((v) => v.id !== p.id))}>×</button>
          </span>
        ))}
        <input role="combobox" aria-label={`${label}: search people`} aria-expanded={cands.length > 0} aria-controls={listId} aria-autocomplete="list"
          placeholder={value.length ? "" : "Search people…"} value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, cands.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === "Enter") { e.preventDefault(); const c = cands[active]; if (c) add(c); }
            if (e.key === "Escape") setCands([]);
          }} />
      </div>
      {cands.length ? (
        <ul id={listId} role="listbox" className="menu picker-list" aria-label="People">
          {cands.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === active} className={i === active ? "current" : ""} onMouseDown={(e) => { e.preventDefault(); add(c); }}>
              <strong>{c.name}</strong> <span className="muted small">{c.title}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
