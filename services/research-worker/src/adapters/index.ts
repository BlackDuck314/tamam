/**
 * Real search/fetch adapters behind the worker's port. Tested ONLY against local fake servers (test/adapters.test.ts);
 * live use is PENDING-REAL (Dante's spend OK; keys come from the vault at deploy time, never from config or code).
 *
 *  - Firecrawl: `POST {base}/v1/search` (search + markdown) and `POST {base}/v1/scrape` (single page).
 *  - Perplexity: `POST {base}/chat/completions` with a sonar model; ONLY the returned `search_results` are used (the
 *    generated answer is discarded: the worker never trusts a remote model's prose as a source).
 *  - Plain HTTP fetch: GET, http(s) only, size cap, timeout, no cookies; the query string and fragment are stripped for
 *    hosts that are not allow-listed (R19: a model-chosen URL cannot carry data out).
 */
import { WebPortError, type FetchPort, type FetchedPage, type SearchHit, type SearchPort } from "../port.js";

type Fetch = typeof fetch;
interface Common { baseUrl: string; apiKey: string; fetchImpl?: Fetch; timeoutMs?: number }

async function call(f: Fetch, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await f(url, { ...init, signal: ctl.signal, redirect: "error" });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new WebPortError("timeout", `timed out after ${timeoutMs} ms`);
    throw e;
  } finally { clearTimeout(t); }
}
const join = (base: string, path: string) => `${base.replace(/\/+$/, "")}${path}`;
const s = (v: unknown) => (typeof v === "string" ? v : undefined);

async function json(r: Response): Promise<Record<string, unknown>> {
  if (!r.ok) throw new WebPortError("bad_status", `status ${r.status}`);
  const v: unknown = await r.json().catch(() => null);
  if (!v || typeof v !== "object") throw new WebPortError("bad_response", "not a JSON object");
  return v as Record<string, unknown>;
}

export function firecrawlSearch(o: Common): SearchPort & FetchPort {
  const f = o.fetchImpl ?? fetch;
  const headers = { "content-type": "application/json", authorization: `Bearer ${o.apiKey}` };
  const timeout = o.timeoutMs ?? 30_000;
  return {
    async search(query, { limit }) {
      const body = await json(await call(f, join(o.baseUrl, "/v1/search"), { method: "POST", headers, body: JSON.stringify({ query, limit, scrapeOptions: { formats: ["markdown"] } }) }, timeout));
      if (body["success"] === false || !Array.isArray(body["data"])) throw new WebPortError("bad_response", "firecrawl: no data");
      return (body["data"] as Record<string, unknown>[]).flatMap((d): SearchHit[] => {
        const url = s(d["url"]);
        if (!url) return [];
        const meta = (d["metadata"] ?? {}) as Record<string, unknown>;
        const pub = s(meta["publishedTime"]) ?? s(meta["publishedDate"]);
        const site = s(meta["ogSiteName"]) ?? s(meta["siteName"]);
        return [{ url, title: s(d["title"]) ?? s(meta["title"]) ?? url, snippet: s(d["description"]) ?? "", ...(pub ? { published: pub.slice(0, 10) } : {}), ...(site ? { publisher: site } : {}) }];
      });
    },
    async fetch(url) {
      const body = await json(await call(f, join(o.baseUrl, "/v1/scrape"), { method: "POST", headers, body: JSON.stringify({ url, formats: ["markdown"] }) }, timeout));
      const d = (body["data"] ?? null) as Record<string, unknown> | null;
      const md = d ? s(d["markdown"]) : undefined;
      if (!d || md === undefined) return null;
      const meta = (d["metadata"] ?? {}) as Record<string, unknown>;
      const page: FetchedPage = { url, content: md, contentType: "markdown" };
      const title = s(meta["title"]);
      if (title) page.title = title;
      const site = s(meta["ogSiteName"]);
      if (site) page.publisher = site;
      return page;
    },
  };
}

export function perplexitySearch(o: Common & { model?: string }): SearchPort {
  const f = o.fetchImpl ?? fetch;
  return {
    async search(query, { limit }) {
      const body = await json(await call(f, join(o.baseUrl, "/chat/completions"), {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${o.apiKey}` },
        body: JSON.stringify({ model: o.model ?? "sonar", messages: [{ role: "user", content: query }], max_tokens: 1 }),
      }, o.timeoutMs ?? 30_000));
      const results = Array.isArray(body["search_results"]) ? (body["search_results"] as Record<string, unknown>[]) : [];
      const fromResults = results.flatMap((r): SearchHit[] => {
        const url = s(r["url"]);
        if (!url) return [];
        const date = s(r["date"]);
        return [{ url, title: s(r["title"]) ?? url, snippet: s(r["snippet"]) ?? "", ...(date ? { published: date } : {}) }];
      });
      const urls = fromResults.length ? fromResults : (Array.isArray(body["citations"]) ? (body["citations"] as unknown[]) : []).flatMap((u): SearchHit[] => (typeof u === "string" ? [{ url: u, title: u, snippet: "" }] : []));
      return urls.slice(0, limit);
    },
  };
}

export function httpFetch(o: { fetchImpl?: Fetch; timeoutMs?: number; maxBytes?: number; allowQueryHosts?: readonly string[] } = {}): FetchPort {
  const f = o.fetchImpl ?? fetch;
  const maxBytes = o.maxBytes ?? 2 * 1024 * 1024;
  return {
    async fetch(raw) {
      let u: URL;
      try { u = new URL(raw); } catch { throw new WebPortError("refused_url", "not a URL"); }
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new WebPortError("refused_url", `scheme ${u.protocol}`);
      if (u.username || u.password) throw new WebPortError("refused_url", "credentials in URL");
      u.hash = "";
      if (!(o.allowQueryHosts ?? []).includes(u.hostname)) u.search = "";
      const r = await call(f, u.toString(), { method: "GET", headers: { accept: "text/html, text/markdown, text/plain;q=0.9" }, credentials: "omit" }, o.timeoutMs ?? 15_000);
      if (r.status === 404 || r.status === 410) return null;
      if (!r.ok) throw new WebPortError("bad_status", `status ${r.status}`);
      const type = (r.headers.get("content-type") ?? "").toLowerCase();
      const kind: FetchedPage["contentType"] | null = type.includes("html") ? "html" : type.includes("markdown") ? "markdown" : type.startsWith("text/") ? "text" : null;
      if (!kind) return null;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.byteLength > maxBytes) throw new WebPortError("too_large", `${buf.byteLength} bytes`);
      return { url: u.toString(), content: new TextDecoder().decode(buf), contentType: kind };
    },
  };
}
