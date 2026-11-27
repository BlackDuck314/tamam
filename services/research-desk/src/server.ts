/**
 * JSON routes for the research desk (E7). Mounted by services/api under `/v1/research` AFTER S1-08 authentication and
 * the per-endpoint role check; no listener of its own. Every route changes INTERNAL desk state only: no route accepts
 * a recipient, URL to fetch, or anything that could direct an external effect.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { DeskError, type Desk, type DeskUser } from "./desk.js";

const MAX_BODY = 32 * 1024;
const ID = (p: string) => `(${p}_[a-f0-9]{16})`;
const THR = "(thr_[A-Za-z0-9]{1,64})";

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_BODY) { reject(new DeskError(413, "body too large")); req.destroy(); } else chunks.push(d);
    });
    req.on("end", () => {
      try {
        const v: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
        resolve(v as Record<string, unknown>);
      } catch { reject(new DeskError(400, "body must be a JSON object")); }
    });
    req.on("error", reject);
  });
}
const str = (v: unknown) => (typeof v === "string" ? v : "");

export function researchHandler(desk: Desk, user: DeskUser) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const send = (status: number, v: unknown): void => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(v)); };
    try {
      const url = new URL(req.url ?? "/", "http://local");
      const p = url.pathname.replace(/^(\/api)?\/v1\/research/, "") || "/";
      const m = req.method ?? "GET";
      const at = (re: string) => new RegExp(`^${re}$`).exec(p);
      let x: RegExpExecArray | null;
      if (m === "GET" && p === "/files") return send(200, { files: await desk.fileShortcuts() });
      if (m === "POST" && p === "/desks") { const b = await body(req); return send(200, await desk.open(user, { threadId: str(b["threadId"]), topic: str(b["topic"]) })); }
      if (m === "GET" && (x = at(`/desks/${THR}`))) return send(200, await desk.get(user, x[1]!));
      if (m === "POST" && (x = at(`/desks/${THR}/prompts`))) return send(201, await desk.addPrompt(user, x[1]!, str((await body(req))["text"])));
      if (m === "POST" && (x = at(`/desks/${THR}/buckets`))) return send(201, await desk.addBucket(user, x[1]!, str((await body(req))["name"])));
      if (m === "POST" && (x = at(`/prompts/${ID("rpr")}`))) return send(200, await desk.editPrompt(user, x[1]!, str((await body(req))["text"])));
      if (m === "POST" && (x = at(`/prompts/${ID("rpr")}/delete`))) return send(200, await desk.deletePrompt(user, x[1]!));
      if (m === "POST" && (x = at(`/prompts/${ID("rpr")}/run`))) return send(200, await desk.runPrompt(user, x[1]!));
      if (m === "POST" && (x = at(`/buckets/${ID("rbk")}/rename`))) return send(200, await desk.renameBucket(user, x[1]!, str((await body(req))["name"])));
      if (m === "POST" && (x = at(`/buckets/${ID("rbk")}/note`))) return send(200, await desk.draftNote(user, x[1]!));
      if (m === "POST" && (x = at(`/buckets/${ID("rbk")}/files`))) return send(201, await desk.addFile(user, x[1]!, str((await body(req))["path"])));
      if (m === "POST" && (x = at(`/sources/${ID("rsrc")}/pin`))) return send(200, await desk.pin(user, x[1]!, str((await body(req))["bucketId"])));
      if (m === "POST" && (x = at(`/sources/${ID("rsrc")}/unpin`))) return send(200, await desk.unpin(user, x[1]!, str((await body(req))["bucketId"])));
      if (m === "POST" && (x = at(`/sources/${ID("rsrc")}/discard`))) return send(200, await desk.discard(user, x[1]!));
      if (m === "POST" && (x = at(`/sources/${ID("rsrc")}/scope`))) return send(200, await desk.setScope(user, x[1]!, (await body(req))["inScope"] === true));
      return send(404, { error: "not found" });
    } catch (e) {
      if (e instanceof DeskError) return send(e.status, { error: e.message });
      return send(500, { error: "internal" });
    }
  };
}
