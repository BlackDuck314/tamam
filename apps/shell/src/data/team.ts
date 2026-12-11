import type { Space, SpaceObject, Tam, Team } from "../model/types.js";

export const TAMS: Tam[] = [
  { id: "cos", name: "CoS", role: "chief of staff · in command", status: "needs-you" },
  { id: "ld", name: "L&D", role: "learning & development", status: "working", badge: 2 },
  { id: "fin", name: "FIN", role: "finance", status: "idle" },
  { id: "sec", name: "SEC", role: "security", status: "watching" },
  { id: "sales", name: "S", role: "sales", status: "idle" },
  { id: "mkt", name: "M", role: "marketing", status: "idle" },
  { id: "lead", name: "L", role: "lead management", status: "idle" },
  { id: "res", name: "R", role: "research", status: "working" },
  { id: "eng", name: "E", role: "engineering", status: "idle" },
];

export const TEAMS: Team[] = [
  { id: "sales", name: "Sales", tamIds: ["sales", "mkt", "lead", "fin"] },
  { id: "delivery", name: "Delivery", tamIds: ["ld", "eng"] },
  { id: "week", name: "This week", tamIds: ["ld", "res"] },
];

export const SPACES: Space[] = [
  { id: "pipeline", name: "Q4 pipeline" },
  { id: "course", name: "New-joiner AI" },
  { id: "invoices", name: "Invoices" },
];

export const OBJECTS: SpaceObject[] = [
  // "needs you" — the live decision lives in its own group, never duplicated
  { id: "decision", type: "decision", name: "Block the €18,400 supplier payment?", meta: "FIN froze · releases 4m 12s · FIN-7", x: 0, y: 0, size: "md", bundle: "needs you" },
  // "this week" — the working set for the course
  { id: "doc", type: "document", name: "New-joiner AI course", meta: "L&D · 6/12 slides", x: 0, y: 0, size: "lg", bundle: "this week" },
  { id: "research", type: "research", name: "What to teach", meta: "3 sources · 2 flagged", x: 0, y: 0, size: "md", bundle: "this week" },
  { id: "note", type: "note", name: "5 things to know", meta: "", x: 0, y: 0, size: "sm", bundle: "this week" },
  // "running" — the automation + the policy it must satisfy
  { id: "flow", type: "flow", name: "Quiz follow-up", meta: "runs Wed · 4/5 pass", x: 0, y: 0, size: "md", bundle: "running" },
  { id: "policy", type: "source", name: "AI policy v3", meta: "pointer", x: 0, y: 0, size: "sm", bundle: "running" },
];
