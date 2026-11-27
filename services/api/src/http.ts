/**
 * api HTTP surface for S1-08 (node:http): sign-in → session cookie, `GET /v1/me`, approval link page `GET|POST /a/<jwt>`.
 * Every request: session cookie, else the deployment authenticator (Cloudflare Access assertion / OIDC bearer / dev-local)
 * → brain person (confirmed email) → roles from permission sets → per-endpoint role check (`authorise`).
 */
import { createServer, type Server } from "node:http";
import type { Brain } from "@tamam/brain";
import type { TrustedKey } from "@tamam/canonical/seal";
import { ApprovalError } from "@tamam/core-approval";
import { composerHandler } from "@tamam/composer/server";
import type { Composer } from "@tamam/composer";
import type { Designer } from "@tamam/flow-designer";
import { designerHandler } from "@tamam/flow-designer/server";
import type { Deck } from "@tamam/deck";
import { deckHandler } from "@tamam/deck/server";
import type { Desk } from "@tamam/research-desk";
import { researchHandler } from "@tamam/research-desk/server";
import type { TamUser } from "@tamam/tam-runtime-port";
import { AuthError, type Authenticator, type Mode } from "./auth.js";
import { LinkError, redeemApprovalLink, viewApprovalLink, type LinkCtx } from "./links.js";
import type { Session, SessionCodec } from "./session.js";
import { TamInputError, type TamHub } from "./tam.js";
import { authorise, resolveUser, type User } from "./users.js";

export interface ApiOptions {
  mode: Mode;
  tenantId: string;
  auth: Authenticator;
  brain: Brain;
  sessions: SessionCodec;
  links: LinkCtx;
  linkKeys: readonly TrustedKey[];
  /** S1-10: the Tam hub (SSE stream to the dock, turns, propose_action → policy request). */
  tam?: TamHub;
  /** S1-25: the Email-mode composer for a signed-in owner (brain directory, gateway drafter, Actor, Verifier). */
  composerFor?: (user: User) => Composer;
  /** S1-14: the automation designer (drafter, versions, dry run, activation via the standing approval). */
  designer?: Designer;
  /** E7: the research desk (prompts, Research-worker runs, pins, scope, cited notes). Internal state only. */
  research?: Desk;
  /** E8: the presentation editor (outline, slides, citations, stale flags, PDF export). Internal state only. */
  deck?: Deck;
}

const verifiedLabel = (op: string | undefined) => (op === "calendar.create_event" ? "invite created and verified" : "email sent and verified");

async function jsonBody(req: AsyncIterable<unknown>): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 32 * 1024) throw new TamInputError("body too large");
    chunks.push(c as Buffer);
  }
  try {
    const v: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
    return v as Record<string, unknown>;
  } catch {
    throw new TamInputError("body must be a JSON object");
  }
}

export function createApiServer(o: ApiOptions): Server {
  if (o.mode === "pilot" && o.auth.method === "dev_local") throw new AuthError("dev-local auth is refused in pilot mode");
  return createServer((req, res) => {
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
      res.end(JSON.stringify(body));
    };
    void (async () => {
      try {
        const url = new URL(req.url ?? "/", "http://api.invalid");
        // Same-origin SPA calls arrive as /api/... (Cloudflare route / vite proxy); the api's own paths have no prefix.
        const path = url.pathname.replace(/^\/api(?=\/)/, "");
        const method = req.method ?? "GET";
        if (method === "GET" && path === "/health") return send(200, { ok: true });
        let session: Session | null = o.sessions.read(req.headers.cookie);
        let setCookie: string | undefined;
        if (session && session.tenantId !== o.tenantId) session = null;
        if (!session) {
          const id = await o.auth.authenticate(req.headers);
          if (!id) return send(401, { error: "sign_in_required" });
          const u = await resolveUser(o.brain, o.tenantId, id);
          if (!u) return send(403, { error: "unknown_person" });
          const issued = o.sessions.issue({ tenantId: o.tenantId, personId: u.personId, email: id.email, method: id.method });
          session = issued.session;
          setCookie = issued.cookie;
        }
        const user: User | null = await resolveUser(o.brain, o.tenantId, { method: session.method, email: session.email, subject: session.personId, issuer: "session" });
        if (!user || user.personId !== session.personId) return send(403, { error: "unknown_person" });
        const h = setCookie ? { "set-cookie": setCookie } : {};
        const link = /^\/a\/([A-Za-z0-9_.-]+)$/.exec(path);
        const isComposer = /^\/composer\//.test(path);
        const isFlows = /^\/v1\/flows(\/|$)/.test(path);
        const isResearch = /^\/v1\/research\//.test(path);
        const isDeck = /^\/v1\/deck\//.test(path);
        const endpoint = link ? `${method} /a/:token` : isComposer ? "ANY /composer/*" : isFlows ? "ANY /v1/flows/*" : isResearch ? "ANY /v1/research/*" : isDeck ? "ANY /v1/deck/*" : `${method} ${path}`;
        if (!authorise(user, endpoint)) return send(403, { error: "forbidden", endpoint }, h);

        if (endpoint === "GET /v1/me") return send(200, user, h);
        const tamUser: TamUser = { tenantId: o.tenantId, personId: user.personId, displayName: user.displayName };
        if (isComposer) {
          if (!o.composerFor) return send(404, { error: "not_found" }, h);
          for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
          return await composerHandler(o.composerFor(user), {
            sessionId: session.sid,
            onApproved: (r, ctx) => {
              if (r.status === "done" && r.verify === "ok" && r.opId) o.tam?.verified(tamUser, { threadId: ctx.threadId, label: verifiedLabel(r.op), evidenceSeq: r.evidenceSeq ?? null, opId: r.opId });
            },
          })(req, res);
        }
        if (isFlows) {
          if (!o.designer) return send(404, { error: "not_found" }, h);
          for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
          return await designerHandler(o.designer, { personId: user.personId, displayName: user.displayName, domains: user.domains, actionTypes: user.actionTypes }, {
            sessionId: session.sid,
            onActivated: (r) => { if (r.verified) o.tam?.verified(tamUser, { threadId: r.threadId, label: "automation live and verified", evidenceSeq: null, opId: r.approvalId }); },
          })(req, res);
        }
        if (isResearch) {
          if (!o.research) return send(404, { error: "not_found" }, h);
          for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
          return await researchHandler(o.research, { personId: user.personId, displayName: user.displayName })(req, res);
        }
        if (isDeck) {
          if (!o.deck) return send(404, { error: "not_found" }, h);
          for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
          return await deckHandler(o.deck, { personId: user.personId, displayName: user.displayName })(req, res);
        }
        if (o.tam && endpoint === "GET /v1/tam/stream") {
          for (const [k, v] of Object.entries(h)) res.setHeader(k, v);
          return o.tam.subscribe(tamUser, res);
        }
        if (o.tam && endpoint === "POST /v1/tam/messages") { o.tam.message(tamUser, await jsonBody(req)); return send(202, { accepted: true }, h); }
        if (o.tam && endpoint === "POST /v1/tam/focus") { const r = o.tam.focus(tamUser, await jsonBody(req)); return send(202, { accepted: r.accepted }, h); }
        if (o.tam && endpoint === "POST /v1/tam/interrupt") { await o.tam.interrupt(tamUser); return send(202, { accepted: true }, h); }
        if (endpoint === "GET /a/:token") return send(200, await viewApprovalLink(o.links, o.linkKeys, link![1]!, session), h);
        if (endpoint === "POST /a/:token") {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { decision?: unknown };
          if (body.decision !== "approve" && body.decision !== "deny") return send(400, { error: "decision must be approve or deny" }, h);
          const a = await redeemApprovalLink(o.links, o.linkKeys, link![1]!, session, body.decision);
          // A link that seals a flow's standing approval binds and verifies that exact version (S1-14).
          const flow = a.state === "sealed" && o.designer ? await o.designer.afterLinkDecision(a.id) : undefined;
          return send(200, { approvalId: a.id, state: a.state, ...(flow ? { flow } : {}) }, h);
        }
        return send(404, { error: "not_found" }, h);
      } catch (e) {
        if (e instanceof AuthError) return send(401, { error: "sign_in_failed", reason: e.reason });
        if (e instanceof LinkError) return send(e.reason === "wrong_user" || e.reason === "wrong_tenant" ? 403 : 410, { error: "link_rejected", reason: e.reason });
        if (e instanceof ApprovalError) return send(409, { error: e.code });
        if (e instanceof TamInputError) return send(400, { error: e.message });
        return send(500, { error: "internal" });
      }
    })();
  });
}
