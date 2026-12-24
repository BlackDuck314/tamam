// tamam-api — the runtime device the shell calls. HTTP surface only: the browser can't hold the
// App Server WS token, so this device owns the WS + capability token, runs the cop in front, and
// streams Tam tokens back to the shell.
//
// Secrets/ids come from the shared /run/tamam volume (written by letta-init.sh), never the image.
//   /run/tamam/ws-token  — the capability token (client presents it)
//   /run/tamam/agents    — cos=<id>, ld=<id>
//   TYPESAFE_AIS env     — the Jev key (vault-injected)
import { readFileSync, existsSync } from "node:fs";
import http from "node:http";
import { createAppServerClient } from "@letta-ai/letta-code/app-server-client";
import { AppServerTam } from "./appserver.ts";
import { broker } from "./cop/broker.ts";
import { createTypeSafeClient } from "./cop/typesafe.ts";

const LEtta_URL = process.env.TAMAM_LEtta_URL || "ws://tamam-letta:8283/ws";
const WS_TOKEN = () => existsSync("/run/tamam/ws-token") ? readFileSync("/run/tamam/ws-token", "utf8").trim() : (process.env.TAMAM_WS_TOKEN || "");
const AGENTS = () => {
  const m = {};
  if (existsSync("/run/tamam/agents")) {
    for (const line of readFileSync("/run/tamam/agents", "utf8").split("\n")) {
      const [k, v] = line.split("=");
      if (k && v) m[k.trim()] = v.trim();
    }
  }
  return m;
};

const judge = createTypeSafeClient({ key: process.env.TYPESAFE_AIS || "" });

const server = http.createServer(async (req, res) => {
  if (req.url === "/tams") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ tams: Object.keys(AGENTS()) }));
  }
  if (req.url === "/healthz") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ ok: true, letta: LEtta_URL, tams: Object.keys(AGENTS()) }));
  }

  if (req.url === "/send" && req.method === "POST") {
    let body = "";
    for await (const c of req) body += c;
    const { tamId, text } = JSON.parse(body || "{}");
    const agentId = AGENTS()[tamId];
    res.setHeader("content-type", "application/x-ndjson");
    if (!agentId) { res.statusCode = 404; return res.end(JSON.stringify({ error: "unknown tam" }) + "\n"); }

    // The cop runs in front — every prompt passes the same decision layer.
    const decision = await broker(judge, { content: text ?? "", actionClass: "read" });
    if (decision.escalation.kind === "block") {
      res.statusCode = 403;
      return res.end(JSON.stringify({ error: "blocked", reason: decision.escalation.reason }) + "\n");
    }

    const client = createAppServerClient({ url: LEtta_URL, authToken: WS_TOKEN() });
    await client.connect?.().catch(() => {});
    const tam = new AppServerTam({ client, agentId });
    let finished = false;
    let guard;
    let unsub = () => {};
    const finish = () => {
      if (finished) return;
      finished = true;
      if (guard) clearTimeout(guard);
      unsub();
      client.close?.();
      res.end();
    };
    unsub = tam.onEvent((e) => {
      if (e.type === "token") res.write(JSON.stringify({ token: e.text }) + "\n");
      else if (e.type === "error") res.write(JSON.stringify({ error: e.detail }) + "\n");
      else if (e.type === "turn_end") finish(); // turn_finished from the App Server → close now
    });
    guard = setTimeout(finish, 60000);
    const run = await tam.start().catch((e) => { res.write(JSON.stringify({ error: String(e?.message || e) }) + "\n"); return null; });
    if (!run) { finish(); return; }
    await tam.send(run, text);
    return;
  }

  res.setHeader("content-type", "application/json");
  res.statusCode = 404;
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(8284, () => console.log("tamam-api listening on 8284"));
