import { describe, expect, it } from "vitest";
import { buildBody, ConfigError, parseAndValidate, parseRoutingConfig, validate, type JsonSchema } from "../src/index.js";
import { RAW_CONFIG } from "./fake-provider.js";

const clone = () => structuredClone(RAW_CONFIG) as unknown as { providers: Record<string, Record<string, unknown>>; roles: Record<string, unknown> };

describe("role routing config (vault references only, §14)", () => {
  it("parses a config of vault references and routes every role", () => {
    const c = parseRoutingConfig(RAW_CONFIG);
    expect(c.roles.reader).toEqual({ primary: "deepseek", fallback: "local" });
    expect(c.roles.tam.primary).toBe("moonshot");
    expect(c.providers["deepseek"]!.apiKeyRef).toBe("vault://kv/gateway/deepseek/api_key");
  });
  it("rejects a literal API key", () => {
    const c = clone();
    c.providers["deepseek"]!["apiKeyRef"] = "sk-literal-value-in-config";
    expect(() => parseRoutingConfig(c)).toThrow(ConfigError);
  });
  it("rejects a literal base URL", () => {
    const c = clone();
    c.providers["moonshot"]!["baseUrlRef"] = "https://provider.invalid/v1";
    expect(() => parseRoutingConfig(c)).toThrow(/vault:\/\/ reference/);
  });
  it("rejects extra keys that could smuggle values", () => {
    const c = clone();
    c.providers["local"]!["apiKey"] = "x";
    expect(() => parseRoutingConfig(c)).toThrow(/unknown keys apiKey/);
  });
  it("rejects a role without a route and unknown providers or roles", () => {
    const a = clone(); delete a.roles["tam"];
    expect(() => parseRoutingConfig(a)).toThrow(/role tam has no route/);
    const b = clone(); b.roles["reader"] = { primary: "nope" };
    expect(() => parseRoutingConfig(b)).toThrow(/unknown provider nope/);
    const d = clone(); d.roles["admin"] = { primary: "local" };
    expect(() => parseRoutingConfig(d)).toThrow(/unknown role admin/);
  });
});

describe("structured output validation", () => {
  const schema: JsonSchema = {
    type: "object", additionalProperties: false, required: ["intent", "confidence"],
    properties: { intent: { type: "string", enum: ["approve", "reject"] }, confidence: { type: "number", minimum: 0, maximum: 1 }, flags: { type: "array", items: { type: "string", maxLength: 5 } } },
  };
  it("accepts a valid object, including inside a json fence", () => {
    expect(parseAndValidate(schema, '{"intent":"approve","confidence":0.9}')).toEqual({ ok: true, value: { intent: "approve", confidence: 0.9 } });
    expect(parseAndValidate(schema, '```json\n{"intent":"reject","confidence":1}\n```').ok).toBe(true);
  });
  it("reports enum, range, extra property, missing and nested errors", () => {
    expect(validate(schema, { intent: "send", confidence: 2, to: "x", flags: ["toolong"] })).toEqual([
      "$.intent: not in enum", "$.confidence: above 1", "$.to: additional property not allowed", "$.flags[0]: longer than 5",
    ]);
    expect(validate(schema, {})).toEqual(["$.intent: required", "$.confidence: required"]);
  });
  it("rejects non-JSON", () => {
    expect(parseAndValidate(schema, "Sure! Here it is")).toEqual({ ok: false, errors: ["$: not valid JSON"] });
  });
});

describe("provider request bodies", () => {
  const c = parseRoutingConfig(RAW_CONFIG);
  const schema = { name: "s", schema: { type: "object" } as JsonSchema };
  it("DeepSeek/Moonshot use json_object mode with the schema restated in a system message", () => {
    const b = buildBody(c.providers["deepseek"]!, { messages: [{ role: "user", content: "hi" }], schema });
    expect(b["response_format"]).toEqual({ type: "json_object" });
    expect((b["messages"] as { role: string; content: string }[])[0]!.content).toContain('{"type":"object"}');
  });
  it("generic providers use strict json_schema", () => {
    const b = buildBody(c.providers["local"]!, { messages: [{ role: "user", content: "hi" }], schema });
    expect(b["response_format"]).toEqual({ type: "json_schema", json_schema: { name: "s", schema: { type: "object" }, strict: true } });
  });
});
