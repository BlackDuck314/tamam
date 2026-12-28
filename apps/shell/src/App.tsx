import { useMemo, useState } from "react";
import { AssistantRuntimeProvider, useLocalRuntime } from "@assistant-ui/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SPACES, TAMS, TEAMS } from "./data/team.js";
import { Rail } from "./components/Rail.js";
import { Header } from "./components/Header.js";
import { Thread } from "@/components/assistant-ui/elements/thread.aui";
import { makeTamAdapter } from "./runtime/adapter.js";

export default function App() {
  const runtime = useLocalRuntime(useMemo(() => makeTamAdapter("cos"), []));
  const [teamId, setTeamId] = useState("sales");
  const [spaceId, setSpaceId] = useState("pipeline");

  const team = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0]!;
  const space = SPACES.find((s) => s.id === spaceId) ?? SPACES[0]!;
  const roster = useMemo(
    () => team.tamIds.map((id) => TAMS.find((t) => t.id === id)!).filter(Boolean),
    [team],
  );
  const cos = TAMS.find((t) => t.id === "cos")!;

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <TooltipProvider>
        <div className="workspace">
          <Rail
            teams={TEAMS}
            spaces={SPACES}
            roster={roster}
            teamId={teamId}
            spaceId={spaceId}
            onTeam={setTeamId}
            onSpace={setSpaceId}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <Header cos={cos} teamName={team.name} spaceName={space.name} />
            <div className="thread-host">
              <Thread />
            </div>
          </div>
        </div>
      </TooltipProvider>
    </AssistantRuntimeProvider>
  );
}
