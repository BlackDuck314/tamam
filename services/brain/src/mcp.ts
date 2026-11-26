/**
 * Read-mostly brain MCP server (S1-07; FR-BR-6, INV-8, T-MCP-03; §9).
 *
 * The official MCP TypeScript SDK is not resolvable from the offline package mirror, so this is a minimal
 * JSON-RPC 2.0 implementation of the MCP "streamable HTTP" transport (single JSON response per POST):
 * `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`. Protocol version 2025-06-18.
 *
 * Tool surface: lookups only, plus `brain.propose_fact`, whose result is ALWAYS a `proposed` fact. There is no tool
 * that sends, schedules, publishes, approves or otherwise acts; T-MCP-03 lists this surface and fails on any action verb.
 */
import { randomBytes } from "node:crypto";
import { BrainError, type Brain } from "./brain.js";

export const MCP_PROTOCOL_VERSION = "2025-06-18";
export const SERVER_INFO = { name: "tamam-brain", version: "1.0.0" } as const;

/** Who is calling: established by the transport (service token or user session), never by tool arguments. */
export interface Principal { tenantId: string; kind: "user" | "service"; id: string; personId?: string }

interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: false; idempotentHint: boolean; openWorldHint: false };
  run(brain: Brain, p: Principal, args: Record<string, unknown>): Promise<unknown>;
}

const str = (v: unknown, name: string, max = 200): string => {
  if (typeof v !== "string" || !v || v.length > max) throw new BrainError("invalid", `${name} must be a non-empty string`);
  return v;
};
const optStr = (v: unknown, name: string): string | undefined => (v === undefined ? undefined : str(v, name));
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties: props, required, additionalProperties: false });
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export const TOOLS: readonly ToolDef[] = [
  {
    name: "brain.resolve", annotations: RO,
    description: "Resolve a phrase such as 'my boss', 'new joiners', 'this course' or a name to brain entities with provenance.",
    inputSchema: obj({ phrase: { type: "string" }, course_id: { type: "string" }, thread_id: { type: "string" } }, ["phrase"]),
    run: (b, p, a) => b.resolve(p.tenantId, str(a["phrase"], "phrase"), {
      ...(p.personId ? { currentUser: p.personId } : {}),
      ...(a["course_id"] !== undefined ? { courseId: str(a["course_id"], "course_id") } : {}),
      ...(a["thread_id"] !== undefined ? { threadId: str(a["thread_id"], "thread_id") } : {}),
    }),
  },
  {
    name: "brain.get_entity", annotations: RO, description: "Get one entity with its confirmed facts.",
    inputSchema: obj({ id: { type: "string" } }, ["id"]),
    run: (b, p, a) => b.getEntity(p.tenantId, str(a["id"], "id")),
  },
  {
    name: "brain.search", annotations: RO, description: "Search entities by kind and name.",
    inputSchema: obj({ kind: { type: "string" }, q: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } }),
    run: (b, p, a) => {
      const kind = optStr(a["kind"], "kind");
      const q = optStr(a["q"], "q");
      return b.search(p.tenantId, { ...(kind ? { kind } : {}), ...(q ? { q } : {}), ...(typeof a["limit"] === "number" ? { limit: a["limit"] } : {}) });
    },
  },
  {
    name: "brain.facts", annotations: RO, description: "List facts about a subject, optionally by status.",
    inputSchema: obj({ subject: { type: "string" }, status: { type: "string", enum: ["proposed", "confirmed", "rejected", "superseded"] } }, ["subject"]),
    run: (b, p, a) => {
      const status = optStr(a["status"], "status");
      return b.facts(p.tenantId, { subject: str(a["subject"], "subject"), ...(status ? { status } : {}) });
    },
  },
  {
    name: "brain.joiners", annotations: RO, description: "People whose confirmed start date is within the window (default 30 days).",
    inputSchema: obj({ window_days: { type: "integer", minimum: 1, maximum: 365 } }),
    run: (b, p, a) => b.joiners(p.tenantId, typeof a["window_days"] === "number" ? { windowDays: a["window_days"] } : {}),
  },
  {
    name: "brain.permissions_for_me", annotations: RO, description: "The caller's roles and versioned permission sets.",
    inputSchema: obj({}),
    run: async (b, p) => {
      if (!p.personId) throw new BrainError("forbidden", "no signed-in person");
      const { roles } = await b.rolesOf(p.tenantId, p.personId);
      return { roles, permissionSets: (await Promise.all(roles.map((r) => b.permissions(p.tenantId, r)))).flat() };
    },
  },
  {
    name: "brain.propose_fact", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: "Propose a fact for a human to confirm. The result is always status 'proposed'; it changes nothing else.",
    inputSchema: obj({
      subject_id: { type: "string" }, predicate: { type: "string" }, object_id: { type: "string" }, object_value: {},
      confidence: { type: "number", minimum: 0, maximum: 1 }, thread_id: { type: "string" },
    }, ["subject_id", "predicate", "confidence"]),
    run: (b, p, a) => {
      const thread = optStr(a["thread_id"], "thread_id");
      // Provenance is set by the server from the caller, never taken from arguments.
      const source = thread && /^thr_[A-Za-z0-9]+$/.test(thread) ? `thread:${thread}` : "model:tam";
      return b.proposeFact(p.tenantId, {
        subjectId: str(a["subject_id"], "subject_id"), predicate: str(a["predicate"], "predicate"),
        ...(a["object_id"] !== undefined ? { objectId: str(a["object_id"], "object_id") } : { objectValue: a["object_value"] }),
        confidence: Number(a["confidence"]), source,
      }, p.kind === "user" ? `human:${p.id}` : p.id);
    },
  },
];

interface RpcRequest { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> }
type RpcResponse = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

export interface McpHandler {
  /** Handle one JSON-RPC message or batch; returns null for notifications-only input. */
  handle(p: Principal, body: unknown, sessionId?: string): Promise<{ response: RpcResponse | RpcResponse[] | null; sessionId?: string; status: number }>;
}

export function createMcpHandler(brain: Brain): McpHandler {
  const sessions = new Map<string, string>(); // session id → principal key
  const key = (p: Principal) => `${p.tenantId}/${p.kind}/${p.id}`;

  async function one(p: Principal, m: RpcRequest, sessionId: string | undefined): Promise<{ res: RpcResponse | null; newSession?: string }> {
    const id = m.id ?? null;
    const ok = (result: unknown) => ({ res: m.id === undefined ? null : { jsonrpc: "2.0" as const, id, result } });
    const err = (code: number, message: string) => ({ res: { jsonrpc: "2.0" as const, id, error: { code, message } } });
    if (m?.jsonrpc !== "2.0" || typeof m.method !== "string") return err(-32600, "invalid request");
    if (m.method === "initialize") {
      const sid = randomBytes(16).toString("hex");
      sessions.set(sid, key(p));
      return {
        res: { jsonrpc: "2.0", id, result: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO,
          instructions: "Read-only brain. Lookups return confirmed facts with provenance. The only write is brain.propose_fact, which is always 'proposed'." } },
        newSession: sid,
      };
    }
    if (!sessionId || sessions.get(sessionId) !== key(p)) return err(-32001, "unknown or foreign session; call initialize");
    if (m.method === "notifications/initialized") return { res: null };
    if (m.method === "ping") return ok({});
    if (m.method === "tools/list") {
      return ok({ tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
    }
    if (m.method === "tools/call") {
      const name = m.params?.["name"];
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return err(-32602, `unknown tool ${String(name)}`);
      const args = (m.params?.["arguments"] ?? {}) as Record<string, unknown>;
      if (typeof args !== "object" || Array.isArray(args)) return err(-32602, "arguments must be an object");
      const allowed = Object.keys((tool.inputSchema["properties"] as Record<string, unknown>) ?? {});
      const extra = Object.keys(args).filter((k) => !allowed.includes(k));
      if (extra.length) return ok({ isError: true, content: [{ type: "text", text: `unknown arguments: ${extra.join(", ")}` }] });
      try {
        const out = await tool.run(brain, p, args);
        const structured = Array.isArray(out) ? { items: out } : out;
        return ok({ content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: structured, isError: false });
      } catch (e) {
        if (e instanceof BrainError) return ok({ isError: true, content: [{ type: "text", text: `${e.code}: ${e.message}` }] });
        throw e;
      }
    }
    return err(-32601, `method not found: ${m.method}`);
  }

  return {
    async handle(p, body, sessionId) {
      const batch = Array.isArray(body);
      const msgs = (batch ? body : [body]) as RpcRequest[];
      const out: RpcResponse[] = [];
      let newSession: string | undefined;
      for (const m of msgs) {
        const r = await one(p, m, sessionId ?? newSession);
        if (r.newSession) newSession = r.newSession;
        if (r.res) out.push(r.res);
      }
      const response = out.length === 0 ? null : batch ? out : out[0]!;
      return { response, status: response ? 200 : 202, ...(newSession ? { sessionId: newSession } : {}) };
    },
  };
}
