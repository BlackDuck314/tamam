/**
 * JSON routes for the Presentation editor (E8). Mounted by services/api under `/v1/deck` AFTER S1-08 authentication and
 * the per-endpoint role check; no listener of its own. Every route changes INTERNAL deck state or reads an export: no
 * route accepts a recipient, an address or anything that could direct an external effect.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { DeckError, type Deck, type DeckUser } from "./deck.js";

const MAX_BODY = 32 * 1024;
const ID = (p: string) => `(${p}_[a-f0-9]{16})`;
const THR = "(thr_[A-Za-z0-9]{1,64})";

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_BODY) { reject(new DeckError(413, "body too large")); req.destroy(); } else chunks.push(d);
    });
    req.on("end", () => {
      try {
        const v: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
        resolve(v as Record<string, unknown>);
      } catch { reject(new DeckError(400, "body must be a JSON object")); }
    });
    req.on("error", reject);
  });
}
const str = (v: unknown) => (typeof v === "string" ? v : "");

export function deckHandler(deck: Deck, user: DeckUser) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const send = (status: number, v: unknown): void => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(v)); };
    try {
      const url = new URL(req.url ?? "/", "http://local");
      const p = url.pathname.replace(/^(\/api)?\/v1\/deck/, "") || "/";
      const m = req.method ?? "GET";
      const at = (re: string) => new RegExp(`^${re}$`).exec(p);
      let x: RegExpExecArray | null;
      if (m === "GET" && (x = at(`/decks/${THR}`))) return send(200, await deck.get(user, x[1]!));
      if (m === "POST" && (x = at(`/decks/${THR}/outline`))) return send(200, await deck.generateOutline(user, x[1]!));
      if (m === "POST" && (x = at(`/decks/${THR}/outline/items`))) return send(201, await deck.addOutlineItem(user, x[1]!, str((await body(req))["title"])));
      if (m === "POST" && (x = at(`/decks/${THR}/slides`))) return send(200, await deck.generateSlides(user, x[1]!));
      if (m === "POST" && (x = at(`/decks/${THR}/export`))) return send(201, await deck.exportPdf(user, x[1]!));
      if (m === "POST" && (x = at(`/outline/${ID("doi")}`))) return send(200, await deck.editOutlineItem(user, x[1]!, str((await body(req))["title"])));
      if (m === "POST" && (x = at(`/outline/${ID("doi")}/delete`))) return send(200, await deck.deleteOutlineItem(user, x[1]!));
      if (m === "POST" && (x = at(`/outline/${ID("doi")}/move`))) return send(200, await deck.moveOutlineItem(user, x[1]!, (await body(req))["dir"] === "up" ? "up" : "down"));
      if (m === "POST" && (x = at(`/slides/${ID("dsl")}`))) return send(200, await deck.editSlide(user, x[1]!, await body(req)));
      if (m === "POST" && (x = at(`/slides/${ID("dsl")}/regenerate`))) return send(200, await deck.regenerateSlide(user, x[1]!));
      if (m === "POST" && (x = at(`/slides/${ID("dsl")}/move`))) return send(200, await deck.moveSlide(user, x[1]!, (await body(req))["to"]));
      if (m === "GET" && (x = at(`/exports/${ID("dex")}/file`))) {
        const f = await deck.exportFile(user, x[1]!);
        res.writeHead(200, { "content-type": f.mime, "content-length": String(f.bytes.length), "content-disposition": `attachment; filename="${f.name}"`, "x-content-sha256": f.sha256, "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(f.bytes);
        return;
      }
      return send(404, { error: "not found" });
    } catch (e) {
      if (e instanceof DeckError) return send(e.status, { error: e.message });
      return send(500, { error: "internal" });
    }
  };
}
