/**
 * Designer edits (S1-14; FR-AU-2, T-AU-08). Pure functions over a definition; the result is re-validated against the
 * closed catalogue and saved as a NEW immutable version by the flow runtime (a version is never updated). Recipients
 * cannot be edited: there is no edit that touches `to`.
 */
import { validateDefinition, type Block, type FlowDefinition } from "@tamam/flow-runtime";
import { PALETTE } from "./palette.js";

export type Edit =
  | { op: "set_wait"; block: string; days: number }
  | { op: "set_template"; name: string; subject: string; body: string }
  | { op: "move"; block: string; dir: "up" | "down" }
  | { op: "add"; item: string; after: string }
  | { op: "remove"; block: string };

export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditError";
  }
}

type Linked = Extract<Block, { after: string }>;
const linked = (b: Block): b is Linked => "after" in b;

/** Move `id` above its parent (swap two adjacent links of a linear chain). Triggers and approvals do not move. */
function moveUp(blocks: Block[], id: string): void {
  const b = blocks.find((x) => x.id === id);
  if (!b || !linked(b)) throw new EditError(`block ${id} cannot be moved`);
  const parent = blocks.find((x) => x.id === b.after);
  if (!parent || !linked(parent)) throw new EditError(`block ${id} is already first after its trigger`);
  if (blocks.filter((x) => linked(x) && x.after === parent.id).length !== 1) throw new EditError("only a linear part of a chain can be reordered");
  const kids = blocks.filter((x): x is Linked => linked(x) && x.after === b.id);
  b.after = parent.after;
  parent.after = b.id;
  for (const k of kids) k.after = parent.id;
}

export function applyEdit(def: FlowDefinition, e: Edit): FlowDefinition {
  const d = structuredClone(def) as FlowDefinition;
  switch (e.op) {
    case "set_wait": {
      const b = d.blocks.find((x) => x.id === e.block);
      if (!b || b.kind !== "wait") throw new EditError(`block ${e.block} is not a wait`);
      b.days = e.days;
      break;
    }
    case "set_template": {
      const t = d.templates[e.name];
      if (!t) throw new EditError(`unknown template ${e.name}`);
      if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(`${e.subject} ${e.body}`)) throw new EditError("templates cannot carry addresses (INV-2)");
      if (/(https?:\/\/|www\.)/i.test(`${e.subject} ${e.body}`)) throw new EditError("the only link a template may carry is {{link}}");
      d.templates[e.name] = { ...t, subject: e.subject, body: e.body };
      break;
    }
    case "move": {
      if (e.dir === "up") moveUp(d.blocks, e.block);
      else {
        const child = d.blocks.filter((x): x is Linked => linked(x) && x.after === e.block);
        if (child.length !== 1) throw new EditError(`block ${e.block} has no single next block to swap with`);
        moveUp(d.blocks, child[0]!.id);
      }
      break;
    }
    case "add": {
      const item = PALETTE.find((p) => p.id === e.item);
      if (!item || !item.inCatalogue) throw new EditError(`palette item ${e.item} cannot be drawn`);
      if (!d.blocks.some((b) => b.id === e.after)) throw new EditError(`unknown block ${e.after}`);
      const n = (k: string) => { let i = 1; while (d.blocks.some((b) => b.id === `${k}${i}`)) i += 1; return `${k}${i}`; };
      let nb: Block;
      if (item.id === "wait.days") nb = { id: n("w"), kind: "wait", after: e.after, days: 7 };
      else if (item.id === "condition.not_completed") nb = { id: n("c"), kind: "condition", after: e.after, test: "not_completed" };
      else if (item.id === "action.notify_owner") nb = { id: n("n"), kind: "action", after: e.after, op: "notify.owner" };
      else throw new EditError(`${item.label} is added by describing it to Tam`);
      for (const k of d.blocks) if (linked(k) && k.after === e.after) k.after = nb.id;
      d.blocks.splice(d.blocks.findIndex((b) => b.id === e.after) + 1, 0, nb);
      break;
    }
    case "remove": {
      const b = d.blocks.find((x) => x.id === e.block);
      if (!b || !linked(b)) throw new EditError(`block ${e.block} cannot be removed`);
      for (const k of d.blocks) if (linked(k) && k.after === b.id) k.after = b.after;
      d.blocks = d.blocks.filter((x) => x.id !== b.id);
      break;
    }
  }
  return validateDefinition(d);
}

/** Parse an untrusted edit (from the api body). */
export function parseEdit(v: unknown): Edit {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  switch (o["op"]) {
    case "set_wait": if (Number.isInteger(o["days"])) return { op: "set_wait", block: s("block"), days: o["days"] as number }; break;
    case "set_template": return { op: "set_template", name: s("name"), subject: s("subject"), body: s("body") };
    case "move": if (o["dir"] === "up" || o["dir"] === "down") return { op: "move", block: s("block"), dir: o["dir"] }; break;
    case "add": return { op: "add", item: s("item"), after: s("after") };
    case "remove": return { op: "remove", block: s("block") };
  }
  throw new EditError("unknown or malformed edit");
}
