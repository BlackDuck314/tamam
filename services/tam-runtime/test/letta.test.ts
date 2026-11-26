// S1-10: LettaRuntime against a local fake Letta HTTP/SSE server (recorded protocol frames only).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TamEvent, TamUser } from "@tamam/tam-runtime-port";
import { lettaRuntime, userTag } from "../src/index.js";
import { fakeLetta, type FakeLetta } from "./fake-letta.js";

let L: FakeLetta;
const noor: TamUser = { tenantId: "ten_rt", personId: "per_noor", displayName: "Noor Haddad" };
const karim: TamUser = { tenantId: "ten_rt", personId: "per_karim", displayName: "Karim Mansour" };
const rt = () => lettaRuntime({ baseUrl: L.url, token: "test-placeholder-letta", model: "openai-compatible/test-model", persona: "You are Tam." });
const collect = async (it: AsyncIterable<TamEvent>) => { const out: TamEvent[] = []; for await (const e of it) out.push(e); return out; };

beforeAll(async () => { L = await fakeLetta(); });
afterAll(async () => { await L.close(); });

describe("one resident Tam per user", () => {
  it("creates the agent once per user, tagged, with only the Tam tools; a new adapter instance finds it by tag", async () => {
    const a = rt();
    const first = await a.ensureTam(noor);
    expect(await a.ensureTam(noor)).toEqual(first);
    expect((await rt().ensureTam(noor)).tamId).toBe(first.tamId); // a restarted api reuses the agent
    expect((await a.ensureTam(karim)).tamId).not.toBe(first.tamId);
    const creates = L.seen.filter((s) => s.method === "POST" && s.path === "/v1/agents/");
    expect(creates).toHaveLength(2);
    expect(creates[0]!.body).toMatchObject({ tags: [userTag(noor), "tamam-resident"], tools: ["propose_action", "show_component", "suggest_next_step"], include_base_tools: false });
    expect(L.seen.every((s) => s.auth === "Bearer test-placeholder-letta")).toBe(true);
  });
});

describe("turn streaming: Letta SSE → closed TamEvent set", () => {
  it("maps tokens, chunked tool calls (component, suggestion, propose_action) and stop", async () => {
    L.streams.push({ frames: [
      { message_type: "reasoning_message", reasoning: "planning" },
      { message_type: "assistant_message", content: "I'll draft " },
      { message_type: "assistant_message", content: [{ type: "text", text: "it now." }] },
      { message_type: "tool_call_message", tool_call: { name: "show_component", arguments: "{\"component\":\"GenText\",", tool_call_id: "c1" } },
      { message_type: "tool_call_message", tool_call: { name: null, arguments: "\"props\":{\"body\":\"Outline\"}}", tool_call_id: "c1" } },
      { message_type: "tool_return_message", tool_return: "ok" },
      { message_type: "tool_call_message", tool_call: { name: "suggest_next_step", arguments: JSON.stringify({ title: "Next: send the email", rationale: "Karim asked", mode: "email" }), tool_call_id: "c2" } },
      { message_type: "tool_call_message", tool_call: { name: "propose_action", arguments: JSON.stringify({ action_type: "mail.send", domain: "training", recipients: ["per_karim"], summary: "Email Karim" }), tool_call_id: "c3" } },
      { message_type: "stop_reason", stop_reason: "end_turn" },
      "[DONE]",
    ] });
    const ev = await collect(rt().send({ kind: "message", user: noor, threadId: "thr_r1", text: "draft the welcome email" }));
    expect(ev.map((e) => e.type)).toEqual(["state", "token", "token", "component", "suggestion", "propose_action", "state", "end"]);
    expect(ev[3]).toEqual({ type: "component", threadId: "thr_r1", spec: { component: "GenText", props: { body: "Outline" } } });
    expect(ev[4]).toMatchObject({ type: "suggestion", threadId: "thr_r1", spec: { component: "GenSuggestion", props: { title: "Next: send the email" } } });
    expect(ev[5]).toEqual({ type: "propose_action", threadId: "thr_r1", proposal: { actionType: "mail.send", domain: "training", recipients: ["per_karim"], summary: "Email Karim" } });
    expect(ev.at(-1)).toEqual({ type: "end", threadId: "thr_r1", reason: "complete" });
    const call = L.seen.filter((s) => s.path.endsWith("/messages/stream")).at(-1)!;
    expect(call.body).toMatchObject({ stream_tokens: true, messages: [{ role: "user", content: [{ type: "text", text: "[thread thr_r1]\ndraft the welcome email" }] }] });
  });

  it("drops what the gate refuses: control components, addresses in proposals, unknown tools only show 'working'", async () => {
    L.streams.push({ frames: [
      { message_type: "tool_call_message", tool_call: { name: "show_component", arguments: JSON.stringify({ component: "FxApprovalFrame", props: {} }), tool_call_id: "x1" } },
      { message_type: "tool_call_message", tool_call: { name: "propose_action", arguments: JSON.stringify({ action_type: "mail.send", domain: "training", recipients: ["someone@elsewhere.test"], summary: "x" }), tool_call_id: "x2" } },
      { message_type: "tool_call_message", tool_call: { name: "send_email", arguments: "{}", tool_call_id: "x3" } },
      { message_type: "tool_call_message", tool_call: { name: "show_component", arguments: "{not json", tool_call_id: "x4" } },
      "[DONE]",
    ] });
    const ev = await collect(rt().send({ kind: "message", user: noor, threadId: null, text: "do it" }));
    expect(ev).toEqual([
      { type: "state", threadId: null, state: "thinking" },
      { type: "state", threadId: null, state: "working" },
      { type: "state", threadId: null, state: "idle" },
      { type: "end", threadId: null, reason: "complete" },
    ]);
  });

  it("thread_opened asks for one next-step card; HTTP failure ends with error, never throws to the api", async () => {
    L.streams.push({ frames: [{ message_type: "tool_call_message", tool_call: { name: "suggest_next_step", arguments: JSON.stringify({ title: "Next: plan", rationale: "new thread" }), tool_call_id: "s1" } }, "[DONE]"] });
    const ev = await collect(rt().send({ kind: "thread_opened", user: noor, threadId: "thr_r2", context: { title: "Course", nextStep: "Make a plan" } }));
    expect(ev.filter((e) => e.type === "suggestion")).toHaveLength(1);
    L.streams.push({ frames: [], status: 500 });
    const bad = await collect(rt().send({ kind: "message", user: noor, threadId: null, text: "x" }));
    expect(bad.at(-1)).toMatchObject({ type: "end", reason: "error" });
  });

  it("interrupt aborts a running stream and calls Letta's cancel endpoint", async () => {
    L.streams.push({ frames: [{ message_type: "assistant_message", content: "working on it" }], hang: true });
    const a = rt();
    const events: TamEvent[] = [];
    const done = (async () => { for await (const e of a.send({ kind: "message", user: noor, threadId: null, text: "long task" })) { events.push(e); if (e.type === "token") await a.interrupt(noor); } })();
    await done;
    expect(events.at(-1)).toEqual({ type: "end", threadId: null, reason: "interrupted" });
    expect(L.seen.some((s) => s.path.endsWith("/messages/cancel"))).toBe(true);
  });
});
