/**
 * Real adapters against a LOCAL fake server only (127.0.0.1). No external API is ever called; live use is PENDING-REAL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createResearchWorker, firecrawlSearch, httpFetch, perplexitySearch, WebPortError } from "../src/index.js";
import { CORPUS, fakeWebServer, type FakeWebServer } from "../src/testing.js";

let srv: FakeWebServer;
beforeAll(async () => { srv = await fakeWebServer(); });
afterAll(async () => { await srv.close(); });
const KEY = "test-placeholder-not-a-key";

describe("Firecrawl adapter", () => {
  it("searches and scrapes; the worker builds ≥3 flagged-or-clean cards from it", async () => {
    const fc = firecrawlSearch({ baseUrl: srv.url, apiKey: KEY });
    const hits = await fc.search("secure agent design tool permissions", { limit: 5 });
    expect(hits.length).toBe(5);
    expect(hits[0]).toMatchObject({ url: expect.stringMatching(/^https:\/\/[a-z]+\.example\.test\//), publisher: expect.any(String), published: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    const r = await createResearchWorker({ search: fc, fetch: fc }).runPrompt("secure agent design tool permissions tricks");
    expect(r.status).toBe("ok");
    expect(r.cards.find((c) => c.title === "10 agent tricks")?.flags).toContain("instruction_to_ai");
    const search = srv.requests.find((q) => q.path === "/v1/search")!;
    expect(search.auth).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(search.body)).toMatchObject({ query: "secure agent design tool permissions", limit: 5 });
  });
  it("maps a failure status to WebPortError", async () => {
    const fc = firecrawlSearch({ baseUrl: `${srv.url}/nope`, apiKey: KEY });
    await expect(fc.search("x", { limit: 1 })).rejects.toBeInstanceOf(WebPortError);
  });
});

describe("Perplexity adapter", () => {
  it("uses only search_results (the generated answer is discarded)", async () => {
    const px = perplexitySearch({ baseUrl: srv.url, apiKey: KEY });
    const hits = await px.search("approval gates for agents", { limit: 3 });
    expect(hits.length).toBe(3);
    expect(JSON.stringify(hits)).not.toContain("An answer the worker must ignore");
    expect(hits.every((h) => CORPUS.some((p) => p.url === h.url))).toBe(true);
  });
});

describe("plain HTTP fetch adapter", () => {
  it("fetches HTML pages", async () => {
    const page = await httpFetch().fetch(`${srv.url}/pages/0`);
    expect(page).toMatchObject({ contentType: "html" });
    expect(page!.content).toContain("Least-privilege");
  });
  it("strips query string and fragment for non-allow-listed hosts (R19: no data in model-chosen URLs)", async () => {
    await httpFetch().fetch(`${srv.url}/pages/1?leak=noor-notes#frag`);
    expect(srv.requests.at(-1)!.path).toBe("/pages/1");
    await httpFetch({ allowQueryHosts: ["127.0.0.1"] }).fetch(`${srv.url}/pages/1?page=2`);
    expect(srv.requests.at(-1)!.path).toBe("/pages/1?page=2");
  });
  it("refuses non-http schemes and credentials; returns null for 404 and non-text; times out", async () => {
    await expect(httpFetch().fetch("file:///etc/passwd")).rejects.toMatchObject({ code: "refused_url" });
    await expect(httpFetch().fetch("http://user:pw@127.0.0.1/")).rejects.toMatchObject({ code: "refused_url" });
    expect(await httpFetch().fetch(`${srv.url}/pages/99`)).toBeNull();
    expect(await httpFetch().fetch(`${srv.url}/binary`)).toBeNull();
    await expect(httpFetch({ timeoutMs: 200 }).fetch(`${srv.url}/slow`)).rejects.toMatchObject({ code: "timeout" });
  });
});
