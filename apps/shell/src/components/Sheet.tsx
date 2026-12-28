import { useRef, useState } from "react";
import type { SheetPos } from "../model/types.js";
import { Thread } from "@/components/assistant-ui/elements/thread.aui";

const POS_FRAC: Record<SheetPos, number> = { docked: 0.12, peek: 0.26, half: 0.55, full: 0.9 };

export function Sheet({
  focusedName,
  spaceName,
}: {
  focusedName: string | null;
  spaceName: string;
}) {
  const [pos, setPos] = useState<SheetPos>("half");
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef(0);
  const startPosRef = useRef<SheetPos>("half");

  const frac = POS_FRAC[pos];
  const height = `calc(100% * ${frac})`;

  const onPointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    startYRef.current = e.clientY;
    startPosRef.current = pos;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dy = e.clientY - startYRef.current;
    const vh = window.innerHeight;
    const fh = POS_FRAC[startPosRef.current];
    const newFrac = fh - dy / vh;
    const f = Math.min(1, Math.max(POS_FRAC.docked, newFrac));
    const closest = (["docked", "peek", "half", "full"] as SheetPos[]).reduce((a, b) =>
      Math.abs(POS_FRAC[b] - f) < Math.abs(POS_FRAC[a] - f) ? b : a,
    );
    if (closest !== pos) setPos(closest);
  };

  const onPointerUp = () => {
    setDragging(false);
  };


  return (
    <div
      className={`sheet ${dragging ? "dragging" : ""}`}
      style={{ height }}
      onDoubleClick={() => setPos(pos === "full" ? "half" : "full")}
    >
      <div
        className="grabber"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        title="Drag up for more, down for less"
      >
        <span className="grip" />
      </div>

      <div className="scope">
        <span>context starts from focus, still reaches the brain:</span>
        <span className="chip on"><span className="dot" />focused: {focusedName ?? "(none)"}</span>
        <span className="chip"><span className="dot bg" />space: {spaceName}</span>
        <span className="chip"><span className="dot bg" />brain: reachable</span>
      </div>

      <div className="thread-host">
        <Thread />
      </div>
    </div>
  );
}
