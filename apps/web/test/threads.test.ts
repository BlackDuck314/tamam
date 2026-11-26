/** T-WS-01 thread model persisted via the API stub; rolodex order logic (FR-WS-1/2/3/5). */
import { describe, expect, it } from "vitest";
import { JsonThreadApi, MemoryStore, STORE_KEY, inferResumeCondition } from "../src/api/threadApi.js";
import { seedThreads } from "../src/api/seed.js";
import { current, jump, keyIntent, startSession, step } from "../src/model/rolodex.js";
import { assertValidThread, touch } from "../src/model/threads.js";

describe("T-WS-01 thread model + API stub", () => {
  it("seeds, persists and reloads from the store (survives a new API instance)", async () => {
    const store = new MemoryStore();
    const api = new JsonThreadApi(store, seedThreads);
    const t = await api.create({ title: "New-joiner course", origin: { kind: "mail", ref: "msg_karim_newjoiner" }, firstMode: "plan" });
    const t2 = await api.openView(t.id, "research");
    expect(t2.mru[0]).toBe(t2.views[1]!.id);
    await api.saveViewState(t.id, t2.views[1]!.id, { notes: "start with OWASP-like principles" });

    const reloaded = new JsonThreadApi(store, () => { throw new Error("must not reseed"); });
    const got = await reloaded.get(t.id);
    expect(got?.views.map((v) => v.mode)).toEqual(["plan", "research"]);
    expect(got?.views[1]!.state.notes).toBe("start with OWASP-like principles");
    expect(got?.origin).toEqual({ kind: "mail", ref: "msg_karim_newjoiner" });
    expect(JSON.parse(store.getItem(STORE_KEY)!).version).toBe(1);
    expect((await reloaded.list()).length).toBe(4);
  });

  it("one thread per origin: starting twice from the same mail reopens it", async () => {
    const api = new JsonThreadApi(new MemoryStore());
    const a = await api.create({ title: "x", origin: { kind: "mail", ref: "m1" }, firstMode: "plan" });
    const b = await api.create({ title: "x", origin: { kind: "mail", ref: "m1" }, firstMode: "research" });
    expect(b.id).toBe(a.id);
  });

  it("park requires a resume condition, resume clears it; done needs evidence", async () => {
    const api = new JsonThreadApi(new MemoryStore());
    const t = await api.create({ title: "x", origin: { kind: "mail", ref: "m2" }, firstMode: "plan" });
    await expect(api.park(t.id, "  ")).rejects.toThrow(/resume condition/);
    const parked = await api.park(t.id, inferResumeCondition(t));
    expect(parked.state).toBe("parked");
    expect(parked.resumeCondition).toMatch(/Reply from the requester/);
    const resumed = await api.resume(t.id);
    expect(resumed.state).toBe("active");
    expect(resumed.resumeCondition).toBeUndefined();
    expect(() => assertValidThread({ ...resumed, state: "done" })).toThrow(/evidence/);
  });

  it("openView reuses an existing mode and touchView reorders MRU", async () => {
    const api = new JsonThreadApi(new MemoryStore());
    const t = await api.create({ title: "x", origin: { kind: "manual" }, firstMode: "plan" });
    await api.openView(t.id, "research");
    const again = await api.openView(t.id, "plan");
    expect(again.views.length).toBe(2);
    expect(again.mru[0]).toBe(again.views[0]!.id);
    await expect(api.touchView(t.id, "view_nope")).rejects.toThrow(/not in thread/);
  });
});

describe("rolodex (FR-WS-3)", () => {
  it("walks the MRU snapshot instead of toggling, wraps, and commits on release", () => {
    const mru = ["c", "b", "a"];
    let s = startSession(mru);
    s = step(s, 1);
    expect(current(s)).toBe("b");
    s = step(s, 1);
    expect(current(s)).toBe("a");
    s = step(s, 1);
    expect(current(s)).toBe("c");
    s = step(s, -1);
    expect(current(s)).toBe("a");
    expect(touch(mru, current(s)!)).toEqual(["a", "c", "b"]);
    expect(current(jump(s, 1))).toBe("b");
    expect(current(jump(s, 9))).toBe("a");
  });

  it("maps keys: Ctrl+Tab, Ctrl+Shift+Tab, Alt+arrows, Alt+1..9", () => {
    const k = (key: string, m: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) =>
      keyIntent({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m });
    expect(k("Tab", { ctrlKey: true })).toEqual({ kind: "step", dir: 1, modifier: "Control" });
    expect(k("Tab", { ctrlKey: true, shiftKey: true })).toEqual({ kind: "step", dir: -1, modifier: "Control" });
    expect(k("ArrowRight", { altKey: true })).toEqual({ kind: "step", dir: 1, modifier: "Alt" });
    expect(k("ArrowLeft", { altKey: true })).toEqual({ kind: "step", dir: -1, modifier: "Alt" });
    expect(k("3", { altKey: true })).toEqual({ kind: "jump", index: 2 });
    expect(k("Tab")).toBeNull();
    expect(k("ArrowRight")).toBeNull();
    expect(k("Tab", { ctrlKey: true, metaKey: true })).toBeNull();
  });
});
