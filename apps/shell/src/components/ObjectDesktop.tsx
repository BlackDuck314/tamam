import type { SpaceObject } from "../model/types.js";

export function ObjectDesktop({ objects }: { objects: SpaceObject[] }) {
  return (
    <div className="desk">
      {objects.map((o) => (
        <div key={o.id} className={`obj ${o.type}${o.isNew ? " new" : ""}`} role="button" tabIndex={0}>
          <span className="ty">{o.type}</span>
          <span className="nm">{o.name}</span>
          <span className="mt">{o.meta}</span>
          {o.type === "source" ? <span className="ptr">↗ pointer</span> : null}
        </div>
      ))}
    </div>
  );
}
