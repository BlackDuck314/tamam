import type { Tam } from "../model/types.js";

export const TEAM: Tam[] = [
  { id: "cos", name: "CoS", role: "chief of staff · in command", boss: "you", status: "watching", autonomy: "act-with-approval", notify: "cos-urgent-only", objective: "keep you in command, not in every loop", attentionPerOutcome: 0 },
  { id: "ld", name: "L&D", role: "learning & development", boss: "Mariam", status: "working", badge: 2, autonomy: "act-alone", notify: "done-and-waiting", objective: "course live Monday", attentionPerOutcome: 4 },
  { id: "fin", name: "FIN", role: "finance", boss: "Mariam", status: "idle", autonomy: "act-with-approval", notify: "waiting-only", objective: "98% reconciled", attentionPerOutcome: 1 },
  { id: "sec", name: "SEC", role: "security", boss: "platform admin", status: "watching", autonomy: "watch", notify: "cos-urgent-only", objective: "nightly watch, zero criticals", attentionPerOutcome: 0 },
];
