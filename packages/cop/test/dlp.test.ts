import { describe, it, expect } from "vitest";
import { scanDlp, redact, hasCredential } from "../src/dlp.js";

describe("scanDlp", () => {
  it("detects an AWS access key", () => {
    const r = scanDlp("key AKIAIOSFODNN7EXAMPLE here");
    expect(r.some((f) => f.rule === "credential.aws_access_key")).toBe(true);
  });

  it("detects a Telegram bot token without leaking it", () => {
    const r = scanDlp("token 123456789:AAH_x3SCDm4Cru7dy38s8mI009Rmj3LDQ done");
    const f = r.find((x) => x.rule === "credential.telegram_bot")!;
    expect(f).toBeDefined();
    expect(f.hint).not.toContain("AAH_x3SCDm4Cru7dy38s8mI009Rmj3LDQ");
    expect(f.hint.endsWith("…3LDQ")).toBe(true);
  });

  it("detects a JWT", () => {
    const r = scanDlp("auth eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sigSigSigSigSigSigSigSig");
    expect(r.some((f) => f.rule === "credential.jwt")).toBe(true);
  });

  it("detects an email (pii)", () => {
    const r = scanDlp("reach me at dante@ferrini.ae please");
    expect(r.some((f) => f.rule === "pii.email")).toBe(true);
  });

  it("returns no findings on clean text", () => {
    expect(scanDlp("Good morning, no secrets here.")).toEqual([]);
  });
});

describe("redact", () => {
  it("replaces the secret with a stamped placeholder", () => {
    const input = "use sk-abcdefghijklmnopqrstuvwxyz123456 to auth";
    const out = redact(input);
    expect(out).not.toContain("abcdefghijklmnopqrstuvwxyz");
    expect(out).toContain("<credential.openai_key>");
  });
});

describe("hasCredential", () => {
  it("flags credential-class but not pii", () => {
    expect(hasCredential(scanDlp("sk-abcdefghijklmnopqrstuvwxyz123456"))).toBe(true);
    expect(hasCredential(scanDlp("email dante@ferrini.ae"))).toBe(false);
  });
});
