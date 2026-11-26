import type { Json } from "@tamam/canonical";
import { canonicalize } from "@tamam/canonical";
import type { AuditEnv, AuditEvent } from "./chain.js";

export const CSV_COLUMNS = [
  "tenant_id", "seq", "ts", "correlation", "component", "event_type", "actor_identity", "payload",
  "body_sha256", "sim", "env", "prev_hash", "hash",
] as const;

/** JSON export: an array of events (verifiable offline with verifyEvents). */
export function toJson(events: readonly AuditEvent[]): string {
  return JSON.stringify(events, null, 2);
}

export function fromJson(text: string): AuditEvent[] {
  return JSON.parse(text) as AuditEvent[];
}

const cell = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** RFC 4180 CSV export; JSON columns are JCS strings so a CSV export verifies like the JSON one. */
export function toCsv(events: readonly AuditEvent[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const e of events) {
    lines.push([
      e.tenantId, String(e.seq), e.ts, canonicalize(e.correlation), e.component, e.eventType, e.actorIdentity,
      canonicalize(e.payload), e.bodySha256 ?? "", String(e.sim), e.env, e.prevHash, e.hash,
    ].map(cell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\r" && text[i + 1] === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function fromCsv(text: string): AuditEvent[] {
  const [header, ...rows] = parseCsvRows(text);
  if (header?.join(",") !== CSV_COLUMNS.join(",")) throw new Error("unexpected CSV header");
  return rows.map((r) => {
    const [tenantId, seq, ts, correlation, component, eventType, actorIdentity, payload, body, sim, env, prevHash, hash] = r as [string, ...string[]];
    return {
      tenantId, seq: Number(seq), ts: ts!, correlation: JSON.parse(correlation!) as { [k: string]: Json },
      component: component!, eventType: eventType!, actorIdentity: actorIdentity!, payload: JSON.parse(payload!) as Json,
      bodySha256: body ? body : null, sim: sim === "true", env: env as AuditEnv, prevHash: prevHash!, hash: hash!,
    };
  });
}
