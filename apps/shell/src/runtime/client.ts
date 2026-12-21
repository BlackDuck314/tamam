/**
 * The runtime client: talks to the tamam-api device (the cell's browser-safe seam).
 * Every prompt goes through the cop there; a block returns {blocked, reason}, a clean prompt
 * streams the Tam's reply as NDJSON {"token": ...} lines.
 *
 * The Vite dev server proxies /send → the api, so the browser uses a same-origin relative URL
 * and never holds the App Server WS token directly.
 */

export interface TamReply {
  ok: boolean;
  /** the joined Tam reply (token stream) */
  text: string;
  /** set when the cop blocked the prompt */
  blocked?: boolean;
  reason?: string;
}

export async function sendToTam(tamId: string, text: string): Promise<TamReply> {
  let res: Response;
  try {
    res = await fetch("/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tamId, text }),
    });
  } catch {
    return { ok: false, text: "", reason: "runtime unreachable" };
  }

  if (!res.ok || res.status === 403) {
    // The cop blocked it. Try to read the JSON reason.
    let reason = `blocked (HTTP ${res.status})`;
    try {
      const j = await res.json();
      if (j?.reason) reason = j.reason;
    } catch {
      /* non-JSON body; keep the status reason */
    }
    return { ok: false, text: "", blocked: true, reason };
  }

  // NDJSON token stream.
  const body = await res.text();
  const tokens: string[] = [];
  for (const line of body.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    try {
      const o = JSON.parse(t);
      if (o?.token) tokens.push(o.token);
      if (o?.error) return { ok: false, text: tokens.join(""), reason: o.error };
    } catch {
      /* ignore malformed line */
    }
  }
  return { ok: true, text: tokens.join("") };
}
