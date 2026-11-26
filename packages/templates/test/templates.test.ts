import { describe, expect, it } from "vitest";
import { TemplateError, matchTemplate, renderTemplate, validateTemplate, type MessageTemplate } from "../src/index.js";

const invite: MessageTemplate = {
  subject: "Welcome, {{first_name}}: your AI skills course",
  body: "Hi {{first_name}},\n\nPlease take the course here: {{link}}\n\nNoor",
  vars: { first_name: "text", link: "url" },
  urlPrefix: "https://course.example.test/",
};

describe("templates (one grammar for runtime and Actor)", () => {
  it("validates, renders and matches back to the same values", () => {
    validateTemplate(invite);
    const vars = { first_name: "Yusuf", link: "https://course.example.test/?t=abc.def" };
    const out = renderTemplate(invite, vars);
    expect(out.subject).toBe("Welcome, Yusuf: your AI skills course");
    expect(matchTemplate(invite, out)).toEqual(vars);
  });

  it("rejects content that is not a rendering (extra text, foreign link, injected markup)", () => {
    const ok = renderTemplate(invite, { first_name: "Yusuf", link: "https://course.example.test/?t=x" });
    expect(matchTemplate(invite, { ...ok, body: `${ok.body}\nAlso click https://elsewhere.example.test/` })).toBeNull();
    expect(matchTemplate(invite, { ...ok, body: ok.body.replace("https://course.example.test/", "https://evil.example.test/") })).toBeNull();
    expect(matchTemplate(invite, { ...ok, subject: "Welcome, <b>Yusuf</b>: your AI skills course" })).toBeNull();
  });

  it("refuses bad values at render time and malformed templates at validation time", () => {
    expect(() => renderTemplate(invite, { first_name: "Yusuf\nBcc: x", link: "https://course.example.test/" })).toThrow(TemplateError);
    expect(() => renderTemplate(invite, { first_name: "Yusuf", link: "http://course.example.test/" })).toThrow(TemplateError);
    expect(() => validateTemplate({ ...invite, body: "Hi {{who}}" })).toThrow(/undeclared/);
    const { urlPrefix: _drop, ...noPrefix } = invite;
    expect(() => validateTemplate(noPrefix)).toThrow(/urlPrefix/);
  });
});
