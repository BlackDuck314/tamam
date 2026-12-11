import { describe, it, expect, vi } from "vitest";
import { AppServerTam } from "../src/appserver.js";
import type { AppServerClient } from "../src/appserver-client-types.js";

function fakeClient(over: Partial<AppServerClient> = {}): AppServerClient {
  return {
    runtimeStart: vi.fn().mockResolvedValue({ runtime: { agent_id: "ag_cos", conversation_id: "local-conv-1" } }),
    input: vi.fn(),
    submitInput: vi.fn().mockResolvedValue({ accepted: true, disposition: "started" }),
    onMessage: vi.fn().mockReturnValue(() => {}),
    ...over,
  } as unknown as AppServerClient;
}

describe("AppServerTam", () => {
  it("start() returns the agent+conversation identity from runtimeStart", async () => {
    const client = fakeClient();
    const tam = new AppServerTam({ client, agentId: "ag_cos" });
    const run = await tam.start();
    expect(run).toEqual({ agentId: "ag_cos", conversationId: "local-conv-1" });
    expect(client.runtimeStart).toHaveBeenCalledWith(expect.objectContaining({ agent_id: "ag_cos" }));
  });

  it("send() uses submitInput with create_message payload (the CLI's own shape)", async () => {
    const client = fakeClient();
    const tam = new AppServerTam({ client, agentId: "ag_cos" });
    await tam.send({ agentId: "ag_cos", conversationId: "local-conv-1" }, "hello");
    const call = (client.submitInput as any).mock.calls[0][0];
    expect(call.runtime).toEqual({ agent_id: "ag_cos", conversation_id: "local-conv-1" });
    expect(call.payload.kind).toBe("create_message");
    expect(call.payload.messages[0]).toMatchObject({ role: "user", content: "hello" });
    expect(typeof call.payload.messages[0].client_message_id).toBe("string");
    expect(call.payload.image_failure_mode).toBe("drop");
  });

  it("onEvent maps stream_delta frames and ignores unknown ones", () => {
    const handlers: Array<(m: unknown) => void> = [];
    const client = fakeClient({
      onMessage: vi.fn((h) => { handlers.push(h); return () => {}; }),
    });
    const tam = new AppServerTam({ client, agentId: "ag_cos" });
    const seen: unknown[] = [];
    tam.onEvent((e) => seen.push(e));
    handlers[0]!({ type: "stream_delta", delta: { message_type: "assistant_message", content: [{ type: "text", text: "hi there" }] } });
    handlers[0]!({ type: "update_device_status" }); // ignored
    expect(seen).toEqual([{ type: "token", text: "hi there" }]);
  });

  it("uses the supplied conversation id when runtimeStart omits it", async () => {
    const client = fakeClient({ runtimeStart: vi.fn().mockResolvedValue({ runtime: { agent_id: "ag_cos" } }) });
    const tam = new AppServerTam({ client, agentId: "ag_cos" });
    const run = await tam.start("conv-9");
    expect(run.conversationId).toBe("conv-9");
  });
});
