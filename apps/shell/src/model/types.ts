export type TamStatus = "idle" | "working" | "watching" | "needs-you";

export type Autonomy = "watch" | "suggest" | "act-with-approval" | "act-alone";

export type NotifyPolicy =
  | "all-activity"
  | "done-and-waiting"
  | "waiting-only"
  | "cos-urgent-only"
  | "none";

export interface Tam {
  id: string;
  name: string;
  role: string;
  boss: string;
  status: TamStatus;
  badge?: number;
  autonomy: Autonomy;
  notify: NotifyPolicy;
  objective: string;
  /** minutes of the boss's attention per delivered outcome */
  attentionPerOutcome: number;
}

export interface Interruption {
  id: string;
  decision: string;
  reason: string;
  deadline: string;
  owner: "cos";
  policyRef: string;
}

export interface BriefingChoice {
  id: string;
  title: string;
  detail: string;
  tam: string;
}

export interface SpaceObject {
  id: string;
  type: "agent" | "document" | "source" | "flow" | "media" | "note";
  name: string;
  meta: string;
  isNew?: boolean;
}
