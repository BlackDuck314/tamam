import { useCallback, useMemo, useState } from "react";
import { AssistantRuntimeProvider, useLocalRuntime } from "@assistant-ui/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OBJECTS, SPACES, TAMS, TEAMS } from "./data/team.js";
import { TeamNotch } from "./components/TeamNotch.js";
import { TeamShelf } from "./components/TeamShelf.js";
import { ObjectField } from "./components/ObjectField.js";
import { Sheet } from "./components/Sheet.js";
import { makeTamAdapter } from "./runtime/adapter.js";

export default function App() {
  const runtime = useLocalRuntime(useMemo(() => makeTamAdapter("cos"), []));
  const cos = TAMS.find((t) => t.id === "cos")!;
  const [teamId, setTeamId] = useState("sales");
  const [spaceId] = useState("pipeline");
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [teams, setTeams] = useState(TEAMS);

  const team = teams.find((t) => t.id === teamId) ?? teams[0]!;
  const roster = useMemo(() => team.tamIds.map((id) => TAMS.find((t) => t.id === id)!).filter(Boolean), [team]);
  const space = SPACES.find((s) => s.id === spaceId)!;
  const focused = OBJECTS.find((o) => o.id === focusedId) ?? null;

  const switchTeam = useCallback((id: string) => {
    setTeamId(id);
    setShelfOpen(false);
  }, []);

  const newTeam = useCallback(() => {
    const name = "New team";
    const t = { id: `t${Date.now()}`, name, tamIds: ["cos"] };
    setTeams((ts) => [...ts, t]);
    setTeamId(t.id);
    setShelfOpen(false);
  }, []);


  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <TooltipProvider>
      <div className="app v5">
        <TeamNotch cos={cos} roster={roster} teamName={team.name} onTeamSwitch={() => setShelfOpen((v) => !v)} />

        {shelfOpen ? (
          <TeamShelf teams={teams} tams={TAMS} current={teamId} onSelect={switchTeam} onNew={newTeam} onClose={() => setShelfOpen(false)} />
        ) : null}

        <div className="space-tag">space · <b>{space.name}</b></div>

        <ObjectField objects={OBJECTS} focusedId={focusedId} onFocus={(id) => setFocusedId((cur) => (cur === id ? null : id))} />

        <Sheet focusedName={focused?.name ?? null} spaceName={space.name} />

        <div className="legend">click object → <b>focus</b> · click team pill → <b>switch team</b> · drag the sheet's grip ↔ <b>more/less chat</b> · double-click sheet → <b>full</b></div>
      </div>
      </TooltipProvider>
    </AssistantRuntimeProvider>
  );
}
