import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { eventContentHash, mailContentHash } from "../src/index.js";

const files = ["read.ts", "write.ts", "webhooks.ts"].map((f) => fileURLToPath(new URL(`../src/${f}`, import.meta.url)));

function methods(): { file: string; iface: string; name: string; doc: string }[] {
  const out: { file: string; iface: string; name: string; doc: string }[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    sf.forEachChild((node) => {
      if (!ts.isInterfaceDeclaration(node)) return;
      for (const m of node.members) {
        if (!ts.isMethodSignature(m)) continue;
        const ranges = ts.getLeadingCommentRanges(text, m.getFullStart()) ?? [];
        const doc = ranges.map((r) => text.slice(r.pos, r.end)).join("\n");
        out.push({ file, iface: node.name.text, name: m.name.getText(sf), doc });
      }
    });
  }
  return out;
}

describe("port interfaces", () => {
  it("cover every capability split into read and write entry points", () => {
    const ifaces = new Set(methods().map((m) => m.iface));
    for (const i of ["TotulDirectoryRead", "TotulMailRead", "TotulMailWrite", "TotulCalendarRead", "TotulCalendarWrite", "TotulFilesRead", "TotulFilesWrite", "TotulNotesRead", "TotulVpsRead", "TotulVpsDeploy", "TotulSecurityEvidence", "TotulWebhooks"]) {
      expect(ifaces, i).toContain(i);
    }
    const writeInRead = methods().filter((m) => m.file.endsWith("read.ts") && /Write|Deploy|Evidence/.test(m.iface));
    expect(writeInRead).toEqual([]);
  });
  it("mark every method's real-Totul mapping as [A] in TSDoc (spec due 28 Nov)", () => {
    const all = methods();
    expect(all.length).toBeGreaterThan(15);
    const missing = all.filter((m) => !/\/\*\*[\s\S]*Real mapping: \[A\]/.test(m.doc)).map((m) => `${m.iface}.${m.name}`);
    expect(missing).toEqual([]);
  });
});

describe("content hashes", () => {
  const mail = { from: "a@example.test", to: ["b@example.test"], subject: "s", body: "b" };
  it("mail hash ignores key order and treats missing cc as empty", () => {
    expect(mailContentHash(mail)).toBe(mailContentHash({ body: "b", subject: "s", to: ["b@example.test"], from: "a@example.test", cc: [] }));
  });
  it("mail hash changes when any sealed field changes", () => {
    expect(mailContentHash({ ...mail, to: ["c@example.test"] })).not.toBe(mailContentHash(mail));
    expect(mailContentHash({ ...mail, body: "b " })).not.toBe(mailContentHash(mail));
  });
  it("attachments (E8-S2): no attachment keeps the pre-E8 hash; the attachment sha256, name and mime are all sealed", () => {
    // Pinned value from before attachments existed: sha256(JCS({from,to,cc,subject,body})).
    expect(mailContentHash(mail)).toBe(mailContentHash({ ...mail, attachments: [] }));
    const legacy = createHash("sha256").update('{"body":"b","cc":[],"from":"a@example.test","subject":"s","to":["b@example.test"]}').digest("hex");
    expect(mailContentHash(mail)).toBe(legacy);
    const att = { name: "deck-v3.pdf", mime: "application/pdf", sha256: "ab".repeat(32) };
    const h = mailContentHash({ ...mail, attachments: [att] });
    expect(h).not.toBe(mailContentHash(mail));
    expect(mailContentHash({ ...mail, attachments: [{ ...att, sha256: "cd".repeat(32) }] })).not.toBe(h);
    expect(mailContentHash({ ...mail, attachments: [{ ...att, name: "other.pdf" }] })).not.toBe(h);
    expect(mailContentHash({ ...mail, attachments: [{ ...att, mime: "text/html" }] })).not.toBe(h);
    // Bytes never enter the hash directly: they are bound by their sha256.
    expect(mailContentHash({ ...mail, attachments: [{ ...att, bytes: new Uint8Array([1]) } as typeof att] })).toBe(h);
  });
  it("event hash depends on time", () => {
    const e = { organizer: "p1", attendees: ["p2"], title: "t", start: new Date("2026-12-01T09:00:00Z"), end: new Date("2026-12-01T09:30:00Z") };
    expect(eventContentHash(e)).not.toBe(eventContentHash({ ...e, end: new Date("2026-12-01T10:00:00Z") }));
  });
});
