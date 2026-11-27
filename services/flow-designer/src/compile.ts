/**
 * Plan → flow definition (S1-14; FR-AU-1/2, INV-2, INV-14). Deterministic: every name the user used is resolved
 * through the brain SERVICE ("new joiners" → the directory join event, "this course" → the course entity, "me" →
 * the signed-in owner, "my boss" → the confirmed manager), the approval block is fixed by policy (owner +
 * manager(owner)), recipients come only from the catalogue (`trigger.person`), and the result must pass
 * `validateDefinition` (the S1-13 gate). Any problem is returned, never patched over.
 */
import type { Brain, EntityRef } from "@tamam/brain";
import { FlowValidationError, SCHEMA_ID, validateDefinition, type Block, type FlowDefinition } from "@tamam/flow-runtime";
import type { FlowPlan } from "./plan.js";

export type BrainPort = Pick<Brain, "resolve" | "person" | "joiners" | "search" | "permissions" | "rolesOf">;

export interface CompileContext {
  tenantId: string;
  /** The signed-in owner (brain person id). */
  ownerId: string;
  /** The course of the current thread, if any (context for "this course"). */
  courseId?: string;
  /** Deployment config: the only origin a template link may point to. */
  courseSite: string;
  /** ISO date for "new joiners" (fixture/sandbox today). */
  today?: string;
}

/** One line per block saying what the brain resolved it to (shown on the canvas). */
export type Resolutions = Record<string, string>;

export interface Compiled { definition: FlowDefinition; resolutions: Resolutions; people: { owner: EntityRef; manager: EntityRef | null; joiners: EntityRef[] }; course: EntityRef }

export class CompileError extends Error {
  constructor(readonly problems: string[]) {
    super(`plan does not compile: ${problems.join("; ")}`);
    this.name = "CompileError";
  }
}

const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const URLISH = /(https?:\/\/|www\.)/i;
const firstNames = (es: EntityRef[]) => es.map((e) => e.displayName.split(" ")[0]).join(", ");

/** Resolve a phrase, falling back to the catalogue's own phrase (the brain alias that DEFINES the term). */
async function resolveWith(brain: BrainPort, ctx: CompileContext, phrase: string, fallback: string, kind: string) {
  const rctx = { currentUser: ctx.ownerId, ...(ctx.courseId ? { courseId: ctx.courseId } : {}), ...(ctx.today ? { today: ctx.today } : {}) };
  if (!ADDRESS.test(phrase)) {
    const r = await brain.resolve(ctx.tenantId, phrase, rctx);
    if (r.status === "resolved" && r.kind === kind) return { r, said: phrase };
  }
  return { r: await brain.resolve(ctx.tenantId, fallback, rctx), said: phrase };
}

export async function compilePlan(brain: BrainPort, ctx: CompileContext, plan: FlowPlan): Promise<Compiled> {
  const p: string[] = [];
  // ---- brain resolution of the things the request named
  const ownerCard = await brain.person(ctx.tenantId, ctx.ownerId);
  if (!ownerCard) throw new CompileError(["the signed-in owner is not a confirmed brain person"]);
  const owner: EntityRef = { id: ownerCard.id, kind: "person", displayName: ownerCard.displayName };
  const boss = await brain.resolve(ctx.tenantId, "my boss", { currentUser: ctx.ownerId });
  const manager = boss.status === "resolved" ? boss.entities[0]! : null;
  if (!manager) p.push("no confirmed manager to co-approve the activation (policy R-FLOW-001)");
  const course = await resolveWith(brain, ctx, plan.refs.course, "this course", "course");
  if (course.r.status !== "resolved" || course.r.kind !== "course") p.push(`'${plan.refs.course}' does not resolve to one course (${course.r.status})`);
  const audience = await resolveWith(brain, ctx, plan.refs.audience, "new joiners", "person");
  const joiners = audience.r.status === "resolved" ? audience.r.entities : [];
  if (plan.refs.notify !== null) {
    const n = plan.refs.notify.trim().toLowerCase();
    if (ADDRESS.test(n)) p.push("refs.notify: an address is not a recipient; notify.owner only ever notifies you (INV-2)");
    else if (!["me", "myself", "i", "the owner", "owner"].includes(n)) {
      const r = await brain.resolve(ctx.tenantId, plan.refs.notify, { currentUser: ctx.ownerId });
      if (!(r.status === "resolved" && r.entities[0]?.id === ctx.ownerId)) p.push(`refs.notify: '${plan.refs.notify}' is not you; the catalogue can only notify the flow owner`);
    }
  }
  const courseEnt = course.r.entities[0] ?? { id: "crs_unknown", kind: "course", displayName: plan.refs.course };

  // ---- blocks (closed catalogue; recipients fixed by the catalogue)
  const blocks: Block[] = [];
  const res: Resolutions = {};
  const under = new Set<string>(); // blocks downstream of a not_completed condition
  for (const b of plan.blocks) {
    if (b.after && (under.has(b.after) || plan.blocks.some((x) => x.id === b.after && x.kind === "condition"))) under.add(b.id);
    switch (b.kind) {
      case "trigger":
        if (b.on === "person.joined") {
          blocks.push({ id: b.id, kind: "trigger", on: "person.joined" });
          res[b.id] = `"${audience.said}" → new joiners: directory start date reached (now: ${firstNames(joiners) || "none upcoming"})`;
        } else if (b.on === "course.completed") {
          blocks.push({ id: b.id, kind: "trigger", on: "course.completed" });
          res[b.id] = `${courseEnt.displayName} completed: signed event from the course site`;
        } else p.push(`block ${b.id}: trigger '${String(b.on)}' is not in the catalogue`);
        break;
      case "wait":
        blocks.push({ id: b.id, kind: "wait", after: b.after ?? "", days: b.days ?? 0 });
        res[b.id] = `${b.days ?? "?"} days after the previous step (sim clock in the sandbox)`;
        break;
      case "condition":
        blocks.push({ id: b.id, kind: "condition", after: b.after ?? "", test: (b.test ?? "") as "not_completed" });
        res[b.id] = `not completed: no confirmed course_completed fact for ${courseEnt.displayName}`;
        break;
      case "action":
        if (b.op === "mail.send_template") {
          blocks.push({ id: b.id, kind: "action", after: b.after ?? "", op: "mail.send_template", template: b.template ?? "", to: "trigger.person", ...(under.has(b.id) ? { max_per_person: 1 as const } : {}) });
          res[b.id] = `to the joiner (trigger.person, internal) from ${owner.displayName} via Totul mail · template "${b.template ?? "?"}"`;
        } else if (b.op === "notify.owner") {
          blocks.push({ id: b.id, kind: "action", after: b.after ?? "", op: "notify.owner" });
          res[b.id] = `"${plan.refs.notify ?? "me"}" → ${owner.displayName} (flow owner)`;
        } else p.push(`block ${b.id}: action '${String(b.op)}' is not in the catalogue`);
        break;
    }
  }
  blocks.push({ id: "ap", kind: "approval", standing: true, approvers: ["owner", "manager(owner)"] });
  res["ap"] = `standing approval over the version hash · owner → ${owner.displayName} · manager(owner) → ${manager?.displayName ?? "unresolved"}`;

  // ---- templates: the two catalogue vars only; no addresses, no URLs, no foreign links (INV-2/INV-7)
  const templates: FlowDefinition["templates"] = {};
  for (const [name, t] of Object.entries(plan.templates)) {
    for (const [part, text] of [["subject", t.subject], ["body", t.body]] as const) {
      if (ADDRESS.test(text)) p.push(`template ${name}.${part}: contains an address; templates cannot carry recipients (INV-2)`);
      if (URLISH.test(text)) p.push(`template ${name}.${part}: contains a URL; the only link is {{link}} to the course site`);
    }
    const body = /\{\{link\}\}/.test(t.body) ? t.body : `${t.body}\n\n{{link}}`;
    templates[name] = { subject: t.subject, body, vars: { first_name: "text", link: "url" }, urlPrefix: ctx.courseSite };
  }

  const definition = {
    schema: SCHEMA_ID, name: plan.name, domain: plan.domain, course: { version: courseEnt.id, site: ctx.courseSite },
    blocks, templates, rate_limit: { sends_per_day: 50 },
  };
  try { validateDefinition(definition); } catch (e) { if (e instanceof FlowValidationError) p.push(...e.problems); else throw e; }
  if (p.length) throw new CompileError(p);
  return { definition: definition as FlowDefinition, resolutions: res, people: { owner, manager, joiners }, course: courseEnt };
}

/** Recompute the canvas resolutions for a stored definition (after an edit). */
export async function resolutionsFor(brain: BrainPort, ctx: CompileContext, d: FlowDefinition): Promise<Resolutions> {
  const plan: FlowPlan = {
    name: d.name, domain: d.domain, refs: { audience: "new joiners", course: d.course.version, notify: "me" }, unsupported: [],
    templates: Object.fromEntries(Object.entries(d.templates).map(([k, t]) => [k, { subject: t.subject, body: t.body }])),
    blocks: d.blocks.filter((b) => b.kind !== "approval").map((b) => ({
      id: b.id, kind: b.kind as "trigger", after: "after" in b ? b.after : null, on: "on" in b ? b.on : null, days: "days" in b ? b.days : null,
      test: "test" in b ? b.test : null, op: "op" in b ? b.op : null, template: "template" in b ? b.template : null,
    })),
  };
  return (await compilePlan(brain, { ...ctx, courseId: d.course.version }, plan)).resolutions;
}
