import type { SpaceObject } from "../model/types.js";

/**
 * The object field. Layout model:
 *  - Each bundle is a HUDDLE (a labelled frame) laid out in a column on the field.
 *  - Objects flow INSIDE their huddle (no absolute positioning — otherwise they escape and stack).
 *  - Only free-standing objects (bundle === "loose") are positioned absolutely by their own x/y.
 * This keeps "associative grouping" visible without the two layout systems fighting each other.
 */
export function ObjectField({
  objects,
  focusedId,
  onFocus,
}: {
  objects: SpaceObject[];
  focusedId: string | null;
  onFocus: (id: string) => void;
}) {
  const bundles = new Map<string, SpaceObject[]>();
  for (const o of objects) {
    const key = o.bundle || "loose";
    if (!bundles.has(key)) bundles.set(key, []);
    bundles.get(key)!.push(o);
  }
  const grouped = [...bundles.entries()].filter(([k]) => k !== "loose");
  const loose = bundles.get("loose") ?? [];

  return (
    <div className="field">
      <div className="zone edge" />
      <div className="zone center" />

      {grouped.map(([label, items], i) => (
        <section key={label} className={`huddle huddle-${i}`} aria-label={`group: ${label}`}>
          <span className="lbl">associative · {label}</span>
          <div className="huddle-items">
            {items.map((o) => (
              <ObjectCard key={o.id} obj={o} focused={focusedId === o.id} onFocus={onFocus} />
            ))}
          </div>
        </section>
      ))}

      {loose.map((o) => (
        <ObjectCard key={o.id} obj={o} focused={focusedId === o.id} onFocus={onFocus} loose />
      ))}
    </div>
  );
}

function ObjectCard({
  obj,
  focused,
  onFocus,
  loose,
}: {
  obj: SpaceObject;
  focused: boolean;
  onFocus: (id: string) => void;
  loose?: boolean;
}) {
  const cls = ["obj", obj.size, focused ? "focused" : "", loose ? "loose" : ""].filter(Boolean).join(" ");
  return (
    <div
      className={cls}
      style={loose && !focused ? { left: `${obj.x}%`, top: `${obj.y}%` } : undefined}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        onFocus(obj.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onFocus(obj.id);
        }
      }}
    >
      <span className="ty">{obj.type === "source" ? "source ↗" : obj.type}</span>
      <span className="nm">{obj.name}</span>
      {obj.meta ? <span className="mt">{obj.meta}</span> : null}
    </div>
  );
}
