/** Test-only (export "./testing"). A local fake OpenAI-compatible provider (127.0.0.1, random port). No real model is ever called in tests. */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { RoutingConfig, SecretResolver } from "./index.js";

export interface Seen { path: string; auth: string | undefined; body: Record<string, unknown> }
export type Reply = string | { status: number } | ((seen: Seen) => Promise<string> | string);

export interface FakeProvider { url: string; seen: Seen[]; queue: Reply[]; close(): Promise<void> }

export async function fakeProvider(): Promise<FakeProvider> {
  const seen: Seen[] = [];
  const queue: Reply[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      void (async () => {
        const s: Seen = { path: req.url ?? "", auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown> };
        seen.push(s);
        const next = queue.shift() ?? "{}";
        if (typeof next === "object") {
          res.writeHead(next.status, { "content-type": "application/json" });
          return res.end(JSON.stringify({ error: { message: "fake failure" } }));
        }
        const content = typeof next === "function" ? await next(s) : next;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "fake", choices: [{ index: 0, message: { role: "assistant", content } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
      })();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/v1`, seen, queue, close: () => new Promise((r) => server.close(() => r())) };
}

/** In-memory resolver standing in for OpenBao. Values are test-only placeholders, never real secrets. */
export function fakeVault(values: Record<string, string>): SecretResolver & { resolved: string[] } {
  const resolved: string[] = [];
  return {
    resolved,
    resolve(ref) {
      resolved.push(ref);
      const v = values[ref];
      if (v === undefined) return Promise.reject(new Error(`no such ref ${ref}`));
      return Promise.resolve(v);
    },
  };
}

export const RAW_CONFIG = {
  providers: {
    deepseek: { kind: "openai-compatible", flavour: "deepseek", baseUrlRef: "vault://kv/gateway/deepseek/base_url", apiKeyRef: "vault://kv/gateway/deepseek/api_key", model: "deepseek-chat", region: "cn", price: { inPerMTok: 0.27, outPerMTok: 1.1 } },
    moonshot: { kind: "openai-compatible", flavour: "moonshot", baseUrlRef: "vault://kv/gateway/moonshot/base_url", apiKeyRef: "vault://kv/gateway/moonshot/api_key", model: "kimi-k2", region: "cn", price: { inPerMTok: 0.6, outPerMTok: 2.5 } },
    local: { kind: "openai-compatible", flavour: "generic", baseUrlRef: "vault://kv/gateway/local/base_url", apiKeyRef: "vault://kv/gateway/local/api_key", model: "open-weights-test", price: { inPerMTok: 0, outPerMTok: 0 } },
  },
  roles: {
    reader: { primary: "deepseek", fallback: "local" },
    research: { primary: "deepseek" },
    composer: { primary: "moonshot", fallback: "deepseek" },
    flow_drafter: { primary: "deepseek" },
    tam: { primary: "moonshot" },
    build: { primary: "local" },
  },
};

/** Vault values pointing every provider at the given fake servers. */
export function vaultFor(urls: { deepseek: string; moonshot: string; local: string }) {
  return fakeVault({
    "vault://kv/gateway/deepseek/base_url": urls.deepseek, "vault://kv/gateway/deepseek/api_key": "test-placeholder-deepseek",
    "vault://kv/gateway/moonshot/base_url": urls.moonshot, "vault://kv/gateway/moonshot/api_key": "test-placeholder-moonshot",
    "vault://kv/gateway/local/base_url": urls.local, "vault://kv/gateway/local/api_key": "test-placeholder-local",
  });
}

export type { RoutingConfig };
