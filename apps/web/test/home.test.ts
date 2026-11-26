/** S1-11: FAKE inbox via the read-port shape; request suggestion card is navigation-only (FR-IN-1/2). */
import { describe, expect, it } from "vitest";
import { FakeInbox, INBOX_FIXTURE, READER_FIXTURE, StubReader } from "../src/inbox/fakeInbox.js";
import { suggestionFromReader } from "../src/shell/Home.js";
import { validateSpec, type NavAction } from "../src/registry/generative/index.js";

describe("FakeInbox (InboxRead = TotulMailRead list/get/search)", () => {
  const inbox = new FakeInbox();

  it("lists INBOX newest first and nothing for other folders", async () => {
    const { items } = await inbox.list("INBOX");
    expect(items.length).toBe(INBOX_FIXTURE.length);
    expect(items[0]!.id).toBe("msg_karim_newjoiner");
    for (let i = 1; i < items.length; i++) expect(items[i - 1]!.receivedAt >= items[i]!.receivedAt).toBe(true);
    expect((await inbox.list("Sent")).items).toEqual([]);
  });

  it("gets a message with a real sha256 of its body", async () => {
    const m = await inbox.get("msg_karim_newjoiner");
    expect(m.bodySha256).toMatch(/^[0-9a-f]{64}$/);
    expect(m.from).toBe("karim.mansour@example.test");
    await expect(inbox.get("nope")).rejects.toThrow(/not_found/);
  });

  it("searches subject, body and sender", async () => {
    expect((await inbox.search("audit")).items.map((h) => h.id)).toEqual(["msg_ana_audit"]);
    expect((await inbox.search("KARIM")).items.map((h) => h.id)).toContain("msg_karim_newjoiner");
    expect((await inbox.search("Yusuf")).items.map((h) => h.id).sort()).toEqual(["msg_hrops_starters", "msg_karim_newjoiner"]);
    expect((await inbox.search("zzz")).items).toEqual([]);
  });

  it("uses only fictitious example.test addresses", () => {
    for (const m of INBOX_FIXTURE) expect(m.from).toMatch(/@example\.test$/);
  });
});

describe("request suggestion card (FR-IN-2)", () => {
  it("is built from Reader output with exactly Start thread / Not now, both navigation-only", async () => {
    const r = await new StubReader().forMail("msg_karim_newjoiner");
    const spec = suggestionFromReader(r!);
    const v = validateSpec(spec);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    const actions = v.props.actions as NavAction[];
    expect(actions.map((a) => a.label)).toEqual(["Start thread", "Not now"]);
    expect(actions.map((a) => a.type)).toEqual(["navigate", "dismiss"]);
    expect(String(v.props.details)).toMatch(/Karim Mansour.*this week.*confidence high/);
  });

  it("is not shown for mail the Reader did not classify as a work request", () => {
    for (const r of READER_FIXTURE.filter((x) => !x.isWorkRequest)) expect(suggestionFromReader(r)).toBeNull();
  });
});
