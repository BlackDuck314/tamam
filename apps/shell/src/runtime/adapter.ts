/**
 * The assistant-ui ChatModelAdapter over our runtime seam.
 * Each turn POSTs the last user message to /send and yields the accumulated text
 * as the cell streams NDJSON tokens — so the assistant-ui thread renders token-by-token.
 * A cop block (403) surfaces in the thread with the cop's reason.
 */
import type { ChatModelAdapter } from "@assistant-ui/react";
import { streamTam } from "./client.js";

type AnyMessage = { role?: string; content?: unknown };

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((p) => {
      if (!p || typeof p !== "object") return "";
      const part = p as { type?: string; text?: unknown };
      return part.type === "text" ? String(part.text ?? "") : "";
    })
    .join("");
}

export function makeTamAdapter(tamId = "cos"): ChatModelAdapter {
  return {
    async *run({ messages, abortSignal }) {
      const list = messages as unknown as AnyMessage[];
      const lastUser = [...list].reverse().find((m) => m.role === "user");
      const prompt = lastUser ? textOf(lastUser.content) : "";

      let acc = "";
      for await (const ev of streamTam(tamId, prompt, abortSignal)) {
        if (ev.type === "token") {
          acc += ev.text;
          yield { content: [{ type: "text" as const, text: acc }] };
        } else if (ev.type === "blocked") {
          acc = acc ? `${acc}\n\n⛔ ${ev.reason}` : `⛔ Blocked by the cop — ${ev.reason}`;
          yield {
            content: [{ type: "text" as const, text: acc }],
            status: { type: "incomplete" as const, reason: "error" as const },
          };
          return;
        } else {
          acc = acc ? `${acc}\n\n⚠️ ${ev.reason}` : `⚠️ ${ev.reason}`;
          yield {
            content: [{ type: "text" as const, text: acc }],
            status: { type: "incomplete" as const, reason: "error" as const },
          };
          return;
        }
      }
    },
  };
}
