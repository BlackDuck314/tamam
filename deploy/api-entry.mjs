// tamam-api — the runtime device the shell calls. HTTP surface only: the browser can't hold the
// App Server WS token, so this device owns the WS + capability token, runs the cop in front, and
// streams Tam tokens back to the shell over SSE/JSON.
//
// POST /send  { tamId, tenant, text }  →  streams the Tam's reply (JSON lines)
// GET  /tams                             →  the roster
// The cop runs here: every /send passes broker() (dlp → judge) before the Tam is asked.
import http from "node:http";
import { createAppServerClient } from "@letta-ai/letta-code/dist/app-server-client.js";
import { AppServerTam } from "./appserver.js";
import { broker } from "@tamam/cop";
import { createTypeSafeClient } from "@tamam/cop";

const LEtta_URL = process.env.TAMAM_LEtta_URL || "ws://127.0.0.1:8283/ws";
const WS_TOKEN = process.env.TAMAM_WS_TOKEN || "";

// The cell's agent ids (created in the cell's own backend). Config is the id→name map.
const TAMS = {
  cos: process.env.TAMAM_COS_AGENT || "",
  ld: process.env.TAMAM_LD_AGENT || "",
};

const judge = createTypeSafeClient({ key: process.env.TYPESAFE_AIS });

const server = http.createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  if (req.url === "/tams") return res.end(JSON.stringify({ tams: Object.keys(TAMS) }));

  if (req.url === "/send" && req.method === "POST") {
    let body = "";
    for await (const c of req) body += c;
    const { tamId, tenant, text } = JSON.parse(body || "{}");
    const agentId = TAMS[tamId];
    if (!agentId) { res.statusCode = 404; return res.end(JSON.stringify({ error: "unknown tam" })); }

    // The cop runs in front — same decision layer every prompt passes.
    const decision = await broker(judge, { content: text, actionClass: "read" });
    if (decision.escalation.kind === "block") {
      res.statusCode = 403;
      return res.end(JSON.stringify({ error: "blocked", reason: (decision.escalation as any).reason }));
    }

    // Stream the Tam reply as JSON lines.
    res.setHeader("content-type", "application/x-ndjson");
    const client = createAppServerClient({ url: LEtta_URL, authToken: WS_TOKEN });
    await client.connect?.().catch(() => {});
    const tam = new AppServerTam({ client, agentId });
    const unsub = tam.onEvent((e) => {
      if (e.type === "token") res.write(JSON.stringify({ token: e.text }) + "\n");
      else if (e.type === "error") res.write(JSON.stringify({ error: e.detail }) + "\n");
    });
    const run = await tam.start().catch((e) => { res.write(JSON.stringify({ error: String(e?.message || e) })); return null; });
    if (run) await tam.send(run, text);
    // Let it stream for a bounded window, then end.
    setTimeout(() => { unsub(); client.close?.(); res.end(); }, 30000);
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(8284, () => console.log("tamam-api listening on 8284"));
