import type { SpaceObject } from "../model/types.js";

export function ObjectField({
  objects,
  focusedId,
  onFocus,
  onPark,
}: {
  objects: SpaceObject[];
  focusedId: string | null;
  onFocus: (id: string) => void;
  onPark: (id: string, x: number, y: number) => void;
}) {
  // Group objects into bundles (associative memory: the system regrouped them)
  const bundles = new Map<string, SpaceObject[]>();
  for (const o of objects) {
    if (!bundles.has(o.bundle)) bundles.set(o.bundle, []);
    bundles.get(o.bundle)!.push(o);
  }

  return (
    <div className="field">
      <div className="zone edge" />
      <div className="zone center" />

      {[...bundles.entries()].map(([label, items], bi) => {
        const x0 = 6 + bi * 2;
        const y0 = 16 + bi * 30;
        return (
          <div key={label} className="huddle" style={{ left: `${x0}%`, top: `${y0}%` }}>
            <span className="lbl">associative · {label}</span>
            {items.map((o) => (
              <ObjectCard key={o.id} obj={o} focused={focusedId === o.id} onFocus={onFocus} onPark={onPark} />
            ))}
          </div>
        );
      })}

      {/* the urgent decision sits outside bundles, near the notch's natural path */}
      {objects.filter((o) => o.bundle === "urgent").map((o) => (
        <ObjectCard key={o.id} obj={o} focused={focusedId === o.id} onFocus={onFocus} onPark={onPark} />
      ))}
    </div>
  );
}

function ObjectCard({
  obj,
  focused,
  onFocus,
  onPark,
}: {
  obj: SpaceObject;
  focused: boolean;
  onFocus: (id: string) => void;
  onPark: (id: string, x: number, y: number) => void;
}) {
  return (
    <div
      className={`obj ${obj.size} ${focused ? "focused" : ""}`}
      style={focused ? undefined : { left: `${obj.x}%`, top: `${obj.y}%` }}
      onClick={(e) => {
        e.stopPropagation();
        onFocus(obj.id);
      }}
    >
      <span className="ty">{obj.type === "source" ? "source ↗" : obj.type}</span>
      <span className="nm">{obj.name}</span>
      {obj.meta ? <span className="mt">{obj.meta}</span> : null}
    </div>
  );
}
