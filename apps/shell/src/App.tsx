import { useState } from "react";
import { TEAM } from "./data/team.js";
import { TeamNotch } from "./components/TeamNotch.js";
import { ObjectDesktop } from "./components/ObjectDesktop.js";
import { Briefing } from "./components/Briefing.js";
import { InterruptionCard } from "./components/InterruptionCard.js";
import type { Interruption, SpaceObject } from "./model/types.js";

const OBJECTS: SpaceObject[] = [
  { id: "tam", type: "agent", name: "L&D Tam", meta: "working · 6/12 slides" },
  { id: "deck", type: "document", name: "New-joiner AI", meta: "being built", isNew: true },
  { id: "policy", type: "source", name: "AI policy v3", meta: "pointer" },
  { id: "quiz", type: "flow", name: "Quiz follow-up", meta: "runs Wed" },
];

const INTERRUPTION: Interruption = {
  id: "int-1",
  decision: "Block the €18,400 supplier payment?",
  reason: "Releases in 4 min 12s. New bank details arrived 9 minutes ago, outside the 24-hour cooling-off rule. FIN Tam froze it.",
  deadline: "4m 12s",
  owner: "cos",
  policyRef: "rule FIN-7",
};

export default function App() {
  const cos = TEAM.find((t) => t.id === "cos")!;
  const [state, setState] = useState<"ambient" | "briefing" | "interrupt">("ambient");

  return (
    <div className="app">
      <TeamNotch tams={TEAM} coS={cos} />

      <div className="rail" aria-label="Spaces">
        <span className="sp on">Home</span>
        <span className="sp">New-joiner AI</span>
        <span className="sp">Invoices</span>
        <span className="sp add">+</span>
        <span className="sp brain">Brain</span>
      </div>

      <main className="main">
        <div className="statebar">
          <button onClick={() => setState("ambient")} className={state === "ambient" ? "on" : ""}>ambient</button>
          <button onClick={() => setState("briefing")} className={state === "briefing" ? "on" : ""}>briefing</button>
          <button onClick={() => setState("interrupt")} className={state === "interrupt" ? "on" : ""}>interrupt</button>
          <span className="hint">tap to preview each attention state</span>
        </div>

        {state === "interrupt" ? (
          <InterruptionCard item={INTERRUPTION} />
        ) : state === "briefing" ? (
          <>
            <div className="hdr"><h1>Morning, Mariam</h1><span>08:30 briefing · next 17:30</span></div>
            <Briefing choices={[
              { id: "b1", tam: "L&D Tam", title: "Publish the course after HR + Security review", detail: "L&D sends for both approvals and books Friday 15:00." },
              { id: "b2", tam: "FIN Tam", title: "Chase the 2 unmatched invoices", detail: "Within supplier-contact policy. Reports tomorrow." },
              { id: "b3", tam: "CoS", title: "Give the Championship project its own Tam", detail: "You've asked the CoS about it 4 times this week." },
            ]} />
          </>
        ) : (
          <>
            <div className="hdr"><h1>New-joiner AI course</h1><span>2 Tams active here</span></div>
            <ObjectDesktop objects={OBJECTS} />
          </>
        )}
      </main>
    </div>
  );
}
