/**
 * AppServerTam — the LIVE Tam runtime (S1-03/04, resolved 2026-12-11).
 *
 * Drives a Tam over Letta's OWN App Server WebSocket protocol via the official client
 * (letta-code's dist/app-server-client.js), NOT its REST API. The old REST-based letta.ts
 * is obsolete and is kept only as reference.
 *
 * Protocol (verified against a live `letta server --listen`):
 *   runtimeStart({ agent_id, conversation_id }) → process_id
 *   input({ runtime: { process_id, thread_id? }, text }) → user turn
 *   onMessage → token / state / external_tool_call_request / end events
 *
 * The model still cannot act: any tool with an external effect arrives as an
 * `external_tool_call_request` that the BROKER (cop) must decide, never auto-executed here.
 */
import type { AppServerClient } from "./appserver-client-types.js";

export interface AppServerTamOptions {
  client: AppServerClient;
  agentId: string;
}

export interface TamRun {
  agentId: string;
  conversationId: string;
}

export type TamStreamEvent =
  | { type: "token"; text: string }
  | { type: "tool_request"; name: string; args: unknown }
  | { type: "turn_end"; text: string }
  | { type: "error"; detail: string };

let seq = 0;
const nextId = (p: string) => `${p}_${(++seq).toString(36)}`;

export class AppServerTam {
  private readonly o: AppServerTamOptions;
  constructor(options: AppServerTamOptions) {
    this.o = options;
  }

  /** Begin a run on a conversation; returns the agent+conversation identity the input/runtime frames carry. */
  async start(conversationId?: string): Promise<TamRun> {
    const resp = await this.o.client.runtimeStart({
      agent_id: this.o.agentId,
      ...(conversationId ? { conversation_id: conversationId } : {}),
    });
    // Verified live: runtime_start_response.runtime = { agent_id, conversation_id }.
    const runtime = (resp as any)?.runtime;
    const agentId = runtime?.agent_id ?? this.o.agentId;
    const convId = runtime?.conversation_id ?? conversationId ?? "";
    if (!convId) throw new Error(`runtimeStart returned no conversation id: ${JSON.stringify(resp).slice(0, 200)}`);
    return { agentId, conversationId: convId };
  }

  /** Send a user message into a started run (awaited: mirrors the CLI's own submitInput). */
  async send(run: TamRun, text: string): Promise<void> {
    // Verified against the CLI's own working delivery (letta.js submitDelivery): it uses
    // client.submitInput({ runtime, payload:{ kind:"create_message", messages:[{role,content,
    // client_message_id}], image_failure_mode:"drop", client_preferences:{} } }), and the ack
    // carries {accepted, disposition}. The fire-and-forget input() never starts the turn.
    const msgId = nextId("ui-msg");
    await this.o.client.submitInput({
      runtime: { agent_id: run.agentId, conversation_id: run.conversationId },
      payload: {
        kind: "create_message",
        messages: [{ role: "user", content: text, client_message_id: msgId }],
        image_failure_mode: "drop",
        client_preferences: {},
      },
    });
  }

  /** Subscribe to the live stream; returns an unsubscribe fn. */
  onEvent(handler: (e: TamStreamEvent) => void): () => void {
    return this.o.client.onMessage((message: any) => {
      switch (message?.type) {
        case "stream_delta": {
          // Verified against letta.js: assistant_message deltas carry `content` (array of
          // {type:"text",text} blocks, or a plain string); loop_error is an error delta.
          const d = message.delta ?? {};
          const mt = d.message_type;
          if (mt === "loop_error" || d.stop_reason === "error") {
            handler({ type: "error", detail: typeof d.message === "string" ? d.message : "loop_error" });
            break;
          }
          if (mt === "assistant_message") {
            const c = d.content;
            const text = typeof c === "string"
              ? c
              : Array.isArray(c)
                ? c.map((p: any) => (p && typeof p === "object" && typeof p.text === "string" ? p.text : "")).join("")
                : "";
            if (text) handler({ type: "token", text });
          }
          break;
        }
        case "external_tool_call_request":
        case "tool_call_request":
          handler({ type: "tool_request", name: message.name ?? message.tool_call?.name ?? "", args: message.arguments ?? message.arguments_json ?? {} });
          break;
        case "turn_finished": {
          // Verified live (2026-12-24): the App Server emits turn_finished (stop_reason end_turn)
          // right after the last stream_delta — this is the turn-end signal the shell/api can
          // close the response on (no need to wait out a fixed timeout).
          handler({ type: "turn_end", text: "" });
          break;
        }
        default:
          break; // state/heartbeat/other frames are ignored by the shell
      }
    });
  }
}
