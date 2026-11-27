/**
 * The flow drafter (S1-14; FR-AU-1, §11): the model gateway's `flow_drafter` role with the strict PLAN schema. The
 * gateway validates the JSON against the schema and retries once; the drafter adds ONE domain repair (the compiler's
 * problems are sent back once); anything still wrong is "needs human". The drafter only returns text/JSON: it holds
 * no runtime, no approval service and no Actor, so it cannot save, activate or send anything.
 */
import type { ChatMessage, ModelCaller } from "@tamam/model-gateway/client";
import { PLAN_SCHEMA, SYSTEM_PROMPT, type FlowPlan } from "./plan.js";

export interface PlanDrafter {
  /** `repair` carries the previous plan and the compiler's problems (one repair round). */
  plan(input: { request: string; ownerName: string; courseName: string | null; repair?: { plan: FlowPlan; problems: string[] } }): Promise<{ ok: true; plan: FlowPlan } | { ok: false; errors: string[] }>;
}

export function gatewayFlowDrafter(o: { model: ModelCaller; tenantId: string; sessionId?: string }): PlanDrafter {
  return {
    async plan(input) {
      const messages: ChatMessage[] = [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Owner: ${input.ownerName}\nCourse in this thread: ${input.courseName ?? "none"}\nRequest: ${input.request}` },
      ];
      if (input.repair) {
        messages.push({ role: "assistant", content: JSON.stringify(input.repair.plan) });
        messages.push({ role: "user", content: `That plan does not compile. Fix exactly these problems and reply with the whole plan again:\n- ${input.repair.problems.join("\n- ")}` });
      }
      const res = await o.model.complete({
        tenantId: o.tenantId, role: "flow_drafter", schema: PLAN_SCHEMA, maxTokens: 1800, temperature: 0,
        correlation: { feature: input.repair ? "flow.draft.repair" : "flow.draft" }, ...(o.sessionId ? { sessionId: o.sessionId } : {}), messages,
      });
      if (!res.ok) return { ok: false, errors: res.errors };
      return { ok: true, plan: res.json as FlowPlan };
    },
  };
}
