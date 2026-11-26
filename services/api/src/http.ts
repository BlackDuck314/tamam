/**
 * api HTTP surface for S1-08 (node:http): sign-in → session cookie, `GET /v1/me`, approval link page `GET|POST /a/<jwt>`.
 * Every request: session cookie, else the deployment authenticator (Cloudflare Access assertion / OIDC bearer / dev-local)
 * → brain person (confirmed email) → roles from permission sets → per-endpoint role check (`authorise`).
 */
import { createServer, type Server } from "node:http";
import type { Brain } from "@tamam/brain";
import type { TrustedKey } from "@tamam/canonical/seal";
import { ApprovalError } from "@tamam/core-approval";
import { AuthError, type Authenticator, type Mode } from "./auth.js";
import { LinkError, redeemApprovalLink, viewApprovalLink, type LinkCtx } from "./links.js";
import type { Session, SessionCodec } from "./session.js";
import { authorise, resolveUser, type User } from "./users.js";

export interface ApiOptions {
  mode: Mode;
  tenantId: string;
  auth: Authenticator;
  brain: Brain;
  sessions: SessionCodec;
  links: LinkCtx;
  linkKeys: readonly TrustedKey[];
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
        const method = req.method ?? "GET";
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
        const link = /^\/a\/([A-Za-z0-9_.-]+)$/.exec(url.pathname);
        const endpoint = link ? `${method} /a/:token` : `${method} ${url.pathname}`;
        if (!authorise(user, endpoint)) return send(403, { error: "forbidden", endpoint }, h);

        if (endpoint === "GET /v1/me") return send(200, user, h);
        if (endpoint === "GET /a/:token") return send(200, await viewApprovalLink(o.links, o.linkKeys, link![1]!, session), h);
        if (endpoint === "POST /a/:token") {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { decision?: unknown };
          if (body.decision !== "approve" && body.decision !== "deny") return send(400, { error: "decision must be approve or deny" }, h);
          const a = await redeemApprovalLink(o.links, o.linkKeys, link![1]!, session, body.decision);
          return send(200, { approvalId: a.id, state: a.state }, h);
        }
        return send(404, { error: "not_found" }, h);
      } catch (e) {
        if (e instanceof AuthError) return send(401, { error: "sign_in_failed", reason: e.reason });
        if (e instanceof LinkError) return send(e.reason === "wrong_user" || e.reason === "wrong_tenant" ? 403 : 410, { error: "link_rejected", reason: e.reason });
        if (e instanceof ApprovalError) return send(409, { error: e.code });
        return send(500, { error: "internal" });
      }
    })();
  });
}
