/**
 * S1-12 Email mode units: the fixed approval frame shows exactly the sealed record (hash, effect, recipients,
 * policy, approver), only `pending` can be pressed, and the composer API client never sends an address.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HttpComposerApi } from "../src/email/composerApi.js";
import { FxApprovalFrame, type ApprovalRecord } from "../src/registry/controls/index.js";

const rec: ApprovalRecord = {
  id: "apv_test1", verb: "Send invite", effect: "Create 1 event, invite 1 person", recipients: ["Noor", "Karim"],
  contentExcerpt: "Course review", contentSha256: "ab".repeat(32), policy: { ruleId: "R-CAL-001", preconditions: ["internal attendees"] },
  approvers: [{ name: "Noor Haddad (you)", status: "pending" }], facts: [{ label: "When", value: "Tue 1 Dec 10:00–10:30" }, { label: "Where", value: "Video call (tenant default)" }],
};
const free = { held: false } as const;

describe("FxApprovalFrame (fixed registry) for Send / Send invite", () => {
  it("renders the sealed hash, effect, attendees, time, location, policy and approver", () => {
    const html = renderToStaticMarkup(<FxApprovalFrame record={rec} brakes={free} onApprove={() => undefined} />);
    for (const s of ["Send invite", "Create 1 event, invite 1 person", "Attendees", "Noor", "Karim", "When", "Tue 1 Dec 10:00–10:30", "Where", "Video call (tenant default)", "R-CAL-001", "Noor Haddad (you)", `data-hash="${"ab".repeat(32)}"`, "sha256:abababababab…"]) {
      expect(html).toContain(s);
    }
    expect(html).toContain('data-registry="controls"');
  });
  it("only a pending record can be pressed; the brakes disable it", () => {
    const btn = (html: string) => /<button[^>]*>/.exec(html)![0];
    expect(btn(renderToStaticMarkup(<FxApprovalFrame record={rec} brakes={free} onApprove={() => undefined} />))).not.toContain("disabled");
    for (const phase of ["working", "verified", "failed"] as const) {
      expect(btn(renderToStaticMarkup(<FxApprovalFrame record={rec} phase={phase} brakes={free} onApprove={() => undefined} />))).toContain("disabled");
    }
    expect(btn(renderToStaticMarkup(<FxApprovalFrame record={rec} brakes={{ held: true, by: "Lina Ortiz", at: "14:02" }} onApprove={() => undefined} />))).toContain("disabled");
  });
});

describe("HttpComposerApi", () => {
  it("posts person ids only, same-origin", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ id: "apv_x" }), { status: 201 });
    });
    const api = new HttpComposerApi();
    await api.prepareMail({ to: ["per_karim"], subject: "s", body: "b" });
    await api.prepareEvent({ attendees: ["per_karim"], title: "t", start: "2026-12-01T06:00:00.000Z", end: "2026-12-01T06:30:00.000Z", roomId: null });
    vi.unstubAllGlobals();
    expect(calls.map((c) => c.url)).toEqual(["/api/composer/mail", "/api/composer/event"]);
    expect(JSON.stringify(calls)).not.toMatch(/@/);
  });
});
