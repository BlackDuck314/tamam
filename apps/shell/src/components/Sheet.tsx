import { useEffect, useRef, useState } from "react";
import type { ChatMessage, SheetPos } from "../model/types.js";

const POS_FRAC: Record<SheetPos, number> = { docked: 0.12, peek: 0.26, half: 0.55, full: 0.9 };
const SETTLE_MS = 3000;

export function Sheet({
  focusedName,
  spaceName,
  onSend,
}: {
  focusedName: string | null;
  spaceName: string;
  onSend: (text: string) => Promise<{ text: string; reason?: string }>;
}) {
  const [pos, setPos] = useState<SheetPos>("docked");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [dragging, setDragging] = useState(false);
  const [lastInteraction, setLastInteraction] = useState(0);
  const startYRef = useRef(0);
  const startPosRef = useRef<SheetPos>("docked");

  // Auto-settle: if we've peeked and the user isn't interacting, drift back down.
  useEffect(() => {
    if (pos !== "peek") return;
    const t = setTimeout(() => setPos("docked"), SETTLE_MS);
    return () => clearTimeout(t);
  }, [pos, lastInteraction]);

  const frac = POS_FRAC[pos];
  const height = `calc(100% * ${frac})`;

  const onPointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    startYRef.current = e.clientY;
    startPosRef.current = pos;
    // capture so the drag continues over other elements
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dy = e.clientY - startYRef.current; // negative = dragging up
    const vh = window.innerHeight;
    const fh = POS_FRAC[startPosRef.current];
    const newFrac = fh - dy / vh;
    // snap to nearest position rather than continuous (keeps it legible/stable)
    const f = Math.min(1, Math.max(POS_FRAC.docked, newFrac));
    const closest = (["docked", "peek", "half", "full"] as SheetPos[]).reduce((a, b) =>
      Math.abs(POS_FRAC[b] - f) < Math.abs(POS_FRAC[a] - f) ? b : a
    );
    if (closest !== pos) setPos(closest);
  };

  const onPointerUp = () => {
    setDragging(false);
    setLastInteraction(Date.now());
  };

  const send = () => {
    const text = input.trim();
    if (!text) return;
    setMessages((m) => [...m, { id: String(Date.now()) + "-u", role: "user", text }]);
    setInput("");
    setPos("peek");
    setLastInteraction(Date.now());
    // Real Tam reply from the runtime; on failure show the reason instead of a canned mock.
    void onSend(text).then((r) => {
      const tamText = r.text?.trim() ? r.text : r.reason ? `(runtime) ${r.reason}` : "(no reply)";
      setMessages((m) => [...m, { id: String(Date.now()) + "-t", role: "tam", text: tamText, scopeNote: focusedName ?? spaceName }]);
      setPos("peek");
      setLastInteraction(Date.now());
    });
  };

  return (
    <div className={`sheet ${dragging ? "dragging" : ""}`} style={{ height }} onDoubleClick={() => setPos(pos === "full" ? "docked" : "full")}>
      <div className="grabber" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} title="Drag up for more, down for less">
        <span className="grip" />
      </div>

      <div className="scope">
        <span>context starts from focus, still reaches the brain:</span>
        <span className="chip on"><span className="dot" />focused: {focusedName ?? "(none)"}</span>
        <span className="chip"><span className="dot bg" />space: {spaceName}</span>
        <span className="chip"><span className="dot bg" />brain: reachable</span>
      </div>

      <div className="msgs">
        {messages.length === 0 ? (
          <div className="empty">Message the system — text, voice, or drop a file. It starts from what's in focus.</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`m ${m.role}`}>
              <div className="bub">
                {m.text}
                {m.scopeNote ? <div className="citenote">↳ {m.scopeNote}</div> : null}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="row">
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Message the system…" />
        <span className="modes"><span title="attach">📎</span><span title="voice">🎤</span><span title="send" onClick={send}>➤</span></span>
      </div>
    </div>
  );
}
