/**
 * The Tamam brain proxy: the Knowledge Navigator drawer's way into the org's brain.
 *
 * The drawer runs in the signed-in browser, so it calls this same-origin route; the route finds
 * the organization behind the actor's Space and forwards the tool call to the brain MCP with
 * that organization's tenant headers (x-tamam-org + x-tamam-key from BRAIN_TENANT_KEYS).
 * Only the drawer's two tools are allowed.
 */
import type { Actor } from "@rakazo/contracts";
import type { Hono } from "hono";
import type { isTrustedOrigin } from "../auth/trusted-origins.js";
import { crossSiteCookieRequest } from "./rpc-route.js";

const ALLOWED_TOOLS = new Set(["brain_objects", "brain_remember"]);
const BRAIN_TIMEOUT_MS = 20_000;
const ADMIN_URL = process.env.BRAIN_ADMIN_URL ?? "http://brain-mcp:8899/admin/tenants";
const ADMIN_TOKEN = process.env.BRAIN_ADMIN_TOKEN ?? "";
/** Keys fetched from the brain's admin endpoint for organizations not in BRAIN_TENANT_KEYS. */
const fetchedKeys = new Map<string, string>();

/** The organization's brain key: env first, then the brain admin ensure call (creates on demand). */
async function brainKeyFor(org: string): Promise<string | undefined> {
  const fromEnv = tenantKeys()[org];
  if (fromEnv) return fromEnv;
  const cached = fetchedKeys.get(org);
  if (cached) return cached;
  if (!ADMIN_TOKEN) return undefined;
  try {
    const res = await fetch(ADMIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tamam-admin": ADMIN_TOKEN },
      body: JSON.stringify({ org }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { key?: string };
    if (body.key) {
      fetchedKeys.set(org, body.key);
      return body.key;
    }
  } catch {
    // fall through: no key
  }
  return undefined;
}

function tenantKeys(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(process.env.BRAIN_TENANT_KEYS ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [org, key] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key === "string" && key.length > 0) out[org] = key;
    }
    return out;
  } catch {
    return {};
  }
}

export function mountTamamBrainRoute(
  app: Hono,
  deps: {
    prisma: { space: { findUnique: (args: unknown) => Promise<{ organizationId: string } | null> } };
    authenticate: (request: Request) => Promise<Actor | null>;
    env: Parameters<typeof isTrustedOrigin>[1];
  },
): void {
  app.post("/api/tamam/brain", async (c) => {
    const request = c.req.raw;
    if (crossSiteCookieRequest(request, deps.env))
      return c.json({ error: "Request origin is not allowed." }, 403);
    const actor = await deps.authenticate(request);
    if (!actor) return c.json({ error: "Unauthorized" }, 401);
    let body: { tool?: unknown; args?: unknown };
    try {
      body = (await request.json()) as { tool?: unknown; args?: unknown };
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }
    const tool = typeof body.tool === "string" ? body.tool : "";
    if (!ALLOWED_TOOLS.has(tool)) return c.json({ error: "Unknown brain tool" }, 400);
    const args =
      body.args && typeof body.args === "object" && !Array.isArray(body.args)
        ? (body.args as Record<string, unknown>)
        : {};
    const space = await deps.prisma.space.findUnique({
      where: { id: actor.spaceId },
      select: { organizationId: true },
    });
    const org = space?.organizationId;
    const key = org ? await brainKeyFor(org) : undefined;
    if (!org || !key) return c.json({ error: "This organization has no brain yet." }, 403);

    const url = process.env.BRAIN_MCP_URL ?? "http://brain-mcp:8899/mcp";
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "x-tamam-org": org,
          "x-tamam-key": key,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          method: "tools/call",
          params: { name: tool, arguments: args },
          id: 1,
        }),
        signal: AbortSignal.timeout(BRAIN_TIMEOUT_MS),
      });
      if (!res.ok) return c.json({ error: `brain error (${res.status})` }, 502);
      const payload = (await res.json()) as {
        result?: { content?: { text?: string }[] };
        error?: { message?: string };
      };
      if (payload.error) return c.json({ error: payload.error.message ?? "brain error" }, 502);
      return c.json({ text: payload.result?.content?.[0]?.text ?? "null" });
    } catch {
      return c.json({ error: "brain unreachable" }, 502);
    }
  });
}
