export type SheetPos = "docked" | "peek" | "half" | "full";

export type TamStatus = "idle" | "working" | "watching" | "needs-you";

export interface Tam {
  id: string;
  name: string;
  role: string;
  status: TamStatus;
  badge?: number;
  /** a per-Tam identity hue (deg) — the ONLY place "free" color lives (design rule: color in avatars, not chrome) */
  hue?: number;
}

export interface Team {
  id: string;
  name: string;
  tamIds: string[];
}

export interface Space {
  id: string;
  name: string;
}

export interface SpaceObject {
  id: string;
  type: "document" | "flow" | "source" | "note" | "research" | "decision";
  name: string;
  meta: string;
  x: number; // percent, for loose spatial placement
  y: number;
  size: "lg" | "md" | "sm";
  bundle: string; // the associative grouping it belongs to (huddle label)
}

export interface ChatMessage {
  id: string;
  role: "user" | "tam";
  text: string;
  /** what the answer cites / scopes to */
  scopeNote?: string;
}
