/**
 * Canvas layout for the automation designer (S1-14). Pure: definition + brain resolutions → positioned blocks and
 * edges (one lane per trigger chain, the standing approval in its own lane), plus the drag → reorder rule. The canvas
 * (xyflow) only draws what this returns; it never invents a block.
 */
import type { Edit, FlowBlock, FlowDefinition } from "./flowApi.js";

export const COL_W = 240;
export const LANE_H = 175;
export const NODE_W = 190;

export type BlockTone = "trigger" | "wait" | "condition" | "action" | "approval" | "ghost";
export interface BlockData { [k: string]: unknown; blockId: string; title: string; sub: string; resolution: string; tone: BlockTone; lane: string }
export interface LaidNode { id: string; position: { x: number; y: number }; data: BlockData }
export interface LaidEdge { id: string; source: string; target: string }

const sendTitle = (template: string) => (/remind/i.test(template) ? "Send reminder" : /invite|welcome/i.test(template) ? "Send course invite" : `Send "${template}"`);

export function titleOf(b: FlowBlock, d: FlowDefinition): { title: string; sub: string } {
  switch (b.kind) {
    case "trigger": return b.on === "person.joined" ? { title: "Trigger: new joiner", sub: "directory start date reached" } : { title: "Trigger: completed", sub: "signed event from the course site" };
    case "wait": return { title: `Wait ${b.days} days`, sub: "sped up in the sandbox" };
    case "condition": return { title: "Not completed?", sub: "completion record" };
    case "approval": return { title: "Standing approval", sub: "owner + manager · this version only" };
    case "action":
      if (b.op === "notify.owner") return { title: "Notify owner", sub: "you" };
      return { title: sendTitle(b.template), sub: `template: ${d.templates[b.template]?.subject.replace(/\{\{first_name\}\}/g, "…") ?? b.template}${b.max_per_person ? " · max 1 per joiner" : ""}` };
  }
}

const linked = (b: FlowBlock): b is Extract<FlowBlock, { after: string }> => "after" in b;

export function layout(d: FlowDefinition, resolutions: Record<string, string>): { nodes: LaidNode[]; edges: LaidEdge[] } {
  const nodes: LaidNode[] = [];
  const edges: LaidEdge[] = [];
  const kids = (id: string) => d.blocks.filter((b) => linked(b) && b.after === id);
  let lane = 0;
  for (const t of d.blocks.filter((b) => b.kind === "trigger")) {
    const laneName = t.kind === "trigger" && t.on === "person.joined" ? "Enrol" : "Complete";
    const place = (b: FlowBlock, col: number) => {
      nodes.push({ id: b.id, position: { x: col * COL_W, y: lane * LANE_H }, data: { blockId: b.id, ...titleOf(b, d), resolution: resolutions[b.id] ?? "", tone: b.kind, lane: laneName } });
      kids(b.id).forEach((k, i) => {
        edges.push({ id: `${b.id}->${k.id}`, source: b.id, target: k.id });
        if (i > 0) lane += 1;
        place(k, col + 1);
      });
    };
    place(t, 0);
    lane += 1;
  }
  for (const a of d.blocks.filter((b) => b.kind === "approval")) {
    nodes.push({ id: a.id, position: { x: 0, y: lane * LANE_H }, data: { blockId: a.id, ...titleOf(a, d), resolution: resolutions[a.id] ?? "", tone: "approval", lane: "Activation" } });
    lane += 1;
  }
  return { nodes, edges };
}

/** The ghost block shown for a refused request (scene 14): drawn dashed, never part of the definition. */
export function ghostNode(label: string, domain: string, below: LaidNode[]): LaidNode {
  const y = below.reduce((m, n) => Math.max(m, n.position.y), 0) + LANE_H;
  return { id: "ghost_refused", position: { x: COL_W / 2, y }, data: { blockId: "ghost_refused", title: label, sub: `not drawn: domain ${domain}, not in your palette`, resolution: "Refused by policy; API-injected blocks are also rejected at save and activation.", tone: "ghost", lane: "Refused" } };
}

/**
 * Drag → reorder (where the schema allows): dropping a block left of its parent moves it earlier, right of its single
 * child moves it later; anything else snaps back (null). The server re-validates and saves a new version.
 */
export function reorderFromDrop(d: FlowDefinition, laid: LaidNode[], id: string, droppedX: number): Edit | null {
  const b = d.blocks.find((x) => x.id === id);
  if (!b || !linked(b)) return null;
  const pos = new Map(laid.map((n) => [n.id, n.position.x]));
  const parent = d.blocks.find((x) => x.id === b.after);
  if (parent && linked(parent) && droppedX < (pos.get(parent.id) ?? -Infinity)) return { op: "move", block: id, dir: "up" };
  const child = d.blocks.filter((x) => linked(x) && x.after === id);
  if (child.length === 1 && droppedX > (pos.get(child[0]!.id) ?? Infinity)) return { op: "move", block: id, dir: "down" };
  return null;
}
