/**
 * Tamam cop — MCP server (Streamable HTTP).
 *
 * The censor/auditor as a tool: deterministic local DLP first (offline), then the Jev judge on
 * redacted content, then the broker's verdict (block / ask / quarantine / safe-alternative /
 * allow / benign-note). The hard rule lives in the broker: a credential is a non-overridable block
 * and never leaves for the judge.
 *
 * Run with: TYPESAFE_AIS=... PORT=8897 node src/server.ts
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { z } from "zod";
import { broker } from "./cop/broker.js";
import { scanDlp } from "./cop/dlp.js";
import { createTypeSafeClient } from "./cop/typesafe.js";

const PORT = Number(process.env.PORT ?? 8897);

const server = new McpServer({ name: "tamam-cop", version: "0.0.0" });

server.registerTool(
  "cop_review",
  {
    title: "Cop review",
    description:
      "Review content before a consequential action (external send, credential use, …): local DLP → Jev judge → verdict. Returns an escalation (block, ask, quarantine, safe-alternative, allow, benign-note). A credential is a non-overridable block.",
    inputSchema: {
      content: z.string().describe("The text/arguments that would be sent or acted on"),
      actionClass: z
        .string()
        .optional()
        .describe("action class: external_send | credential_use | read (default external_send)"),
    },
  },
  async ({ content, actionClass }) => {
    const judgeClient = createTypeSafeClient();
    const decision = await broker(judgeClient, {
      content,
      actionClass: actionClass ?? "external_send",
    });
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              escalation: decision.escalation,
              degraded: decision.degraded,
              dlp: decision.dlp.map((f) => ({ rule: f.rule, severity: f.severity })),
              judge: decision.judge,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.registerTool(
  "cop_dlp",
  {
    title: "Cop DLP scan",
    description:
      "Deterministic local DLP only (offline): returns the matched rules (credential / pii) and a redacted copy. Never calls a judge.",
    inputSchema: { content: z.string() },
  },
  async ({ content }) => {
    const findings = scanDlp(content);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              hasCredential: findings.some((f) => f.severity === "credential"),
              findings: findings.map((f) => ({ rule: f.rule, severity: f.severity, hint: f.hint })),
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && /(tamamagents\.ai|localhost|127\.0\.0\.1)$/.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.post("/mcp", async (req, res) => {
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => transport.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.delete("/mcp", async (_req, res) => {
  res.status(200).send();
});

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, name: "tamam-cop" });
});

app.listen(PORT, () => {
  console.log(`tamam-cop MCP listening on :${PORT}`);
});
