/**
 * The production Drafter (S1-25): the model gateway's `composer` role (S1-06). Structured output only: the gateway
 * validates `{ subject, body }` against the schema and retries once; a reply that still fails is "needs human" and the
 * owner writes the mail (no fallback text is invented). The prompt carries names and titles, never addresses; the
 * draft carries no recipients and no send control.
 */
import type { JsonSchema, ModelCaller } from "@tamam/model-gateway/client";
import type { Draft, Drafter, DraftRequest } from "./ports.js";

export const DRAFT_SCHEMA: { name: string; schema: JsonSchema } = {
  name: "mail_draft",
  schema: {
    type: "object", additionalProperties: false, required: ["subject", "body"],
    properties: { subject: { type: "string", minLength: 1, maxLength: 200 }, body: { type: "string", minLength: 1, maxLength: 20_000 } },
  },
};

export class DraftNeedsHuman extends Error {
  constructor(readonly errors: string[]) {
    super("the drafter's output failed validation; write this one yourself");
    this.name = "DraftNeedsHuman";
  }
}

export function gatewayDrafter(o: { model: ModelCaller; tenantId: string; sessionId?: string }): Drafter {
  return {
    async draft(r: DraftRequest): Promise<Draft> {
      const to = r.to.map((p) => `${p.name} (${p.title})`).join("; ");
      const res = await o.model.complete({
        tenantId: o.tenantId, role: "composer", schema: DRAFT_SCHEMA, maxTokens: 800, temperature: 0.3,
        correlation: { feature: "composer.draft" }, ...(o.sessionId ? { sessionId: o.sessionId } : {}),
        messages: [
          { role: "system", content: "You draft short internal work emails for the sender to edit. Reply with JSON {\"subject\", \"body\"} only. Do not add recipients, links or attachments. Sign with the sender's first name." },
          { role: "user", content: `Sender: ${r.ownerName}\nTo: ${to}\nTopic: ${r.topic}` },
        ],
      });
      if (!res.ok) throw new DraftNeedsHuman(res.errors);
      const v = res.json as { subject: string; body: string };
      return { subject: v.subject, body: v.body, by: "tam" };
    },
  };
}
