/**
 * JSON routes for the automation designer (S1-14). Mounted by services/api under `/v1/flows` AFTER S1-08
 * authentication and the per-endpoint role check; no listener of its own. No route accepts a recipient.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { ApprovalError } from "@tamam/core-approval";
import { FlowStateError, FlowValidationError } from "@tamam/flow-runtime";
import { DesignerError, type Designer, type DesignerUser } from "./designer.js";
import { EditError, parseEdit } from "./edit.js";

const MAX_BODY = 64 * 1024;
const ID = "([a-z0-9_]{1,80})";

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_BODY) { reject(new DesignerError(413, "body too large")); req.destroy(); } else chunks.push(d);
    });
    req.on("end", () => {
      try {
        const v: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
        resolve(v as Record<string, unknown>);
      } catch { reject(new DesignerError(400, "body must be a JSON object")); }
    });
    req.on("error", reject);
  });
}

export interface DesignerHooks {
  sessionId: string;
  /** After activation is bound and verified (the api publishes the Verifier event to the Tam stream). */
  onActivated?(r: { approvalId: string; versionId: string; verified: boolean; threadId: string | null }): void;
}

const THREAD = /^thr_[A-Za-z0-9]{1,64}$/;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

export function designerHandler(designer: Designer, user: DesignerUser, hooks: DesignerHooks) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const send = (status: number, v: unknown): void => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(v)); };
    try {
      const url = new URL(req.url ?? "/", "http://local");
      const p = url.pathname.replace(/^(\/api)?\/v1\/flows/, "") || "/";
      const m = req.method ?? "GET";
      let x: RegExpExecArray | null;
      if (m === "GET" && p === "/palette") return send(200, { items: designer.palette(user), forRole: user.domains.join(", ") });
      if (m === "POST" && p === "/draft") {
        const b = await body(req);
        const text = str(b["text"]) ?? "";
        const r = await designer.draft(user, { text, ...(str(b["courseId"]) ? { courseId: str(b["courseId"])! } : {}), ...(str(b["flowId"]) ? { flowId: str(b["flowId"])! } : {}) });
        return send("refused" in r && r.refused ? 422 : "needsHuman" in r && r.needsHuman ? 422 : 201, r);
      }
      if (m === "POST" && p === "/") {
        const b = await body(req);
        const r = await designer.saveDefinition(user, b["definition"], str(b["flowId"]));
        return send("refused" in r ? 422 : 201, r);
      }
      if (m === "GET" && (x = new RegExp(`^/versions/${ID}$`).exec(p))) return send(200, await designer.get(user, x[1]!));
      if (m === "POST" && (x = new RegExp(`^/versions/${ID}/edit$`).exec(p))) {
        const r = await designer.edit(user, x[1]!, parseEdit((await body(req))["edit"]));
        return send("refused" in r ? 422 : 201, r);
      }
      if (m === "POST" && (x = new RegExp(`^/versions/${ID}/dry-run$`).exec(p))) return send(200, await designer.dryRun(user, x[1]!));
      if (m === "POST" && (x = new RegExp(`^/versions/${ID}/activation$`).exec(p))) {
        const r = await designer.requestActivation(user, x[1]!);
        return send("refused" in r ? 422 : 201, r);
      }
      if (m === "GET" && (x = new RegExp(`^/approvals/${ID}$`).exec(p))) return send(200, await designer.activation(x[1]!));
      if (m === "POST" && (x = new RegExp(`^/approvals/${ID}/approve$`).exec(p))) {
        const b = await body(req);
        const r = await designer.approve(user, x[1]!, hooks.sessionId);
        if (r.activated) hooks.onActivated?.({ approvalId: r.approvalId, versionId: r.versionId, verified: r.verified, threadId: THREAD.test(str(b["threadId"]) ?? "") ? str(b["threadId"])! : null });
        return send(200, r);
      }
      return send(404, { error: "not found" });
    } catch (e) {
      if (e instanceof DesignerError) return send(e.status, { error: e.message });
      if (e instanceof FlowValidationError) return send(422, { error: "invalid_definition", problems: e.problems });
      if (e instanceof EditError) return send(422, { error: "invalid_edit", problems: [e.message] });
      if (e instanceof ApprovalError) return send(409, { error: e.code });
      if (e instanceof FlowStateError) return send(409, { error: e.message });
      return send(500, { error: "internal" });
    }
  };
}
