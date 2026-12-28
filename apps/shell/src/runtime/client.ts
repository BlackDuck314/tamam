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

/** One streamed event from the runtime seam (incremental, unlike sendToTam). */
export type TamStreamEvent =
  | { type: "token"; text: string }
  | { type: "blocked"; reason: string }
  | { type: "error"; reason: string };

/**
 * Stream a turn from the cell: POST /send and read the NDJSON token lines as they arrive.
 * A cop block (403) is yielded as a `blocked` event with the cop's reason.
 */
export async function* streamTam(
  tamId: string,
  text: string,
  signal?: AbortSignal,
): AsyncGenerator<TamStreamEvent> {
  let res: Response;
  try {
    res = await fetch("/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tamId, text }),
      ...(signal ? { signal } : {}),
    });
  } catch {
    yield { type: "error", reason: "runtime unreachable" };
    return;
  }

  if (res.status === 403) {
    let reason = "blocked by the cop";
    try {
      const j = await res.json();
      if (j?.reason) reason = String(j.reason);
    } catch {
      /* keep the generic reason */
    }
    yield { type: "blocked", reason };
    return;
  }
  if (!res.ok || !res.body) {
    yield { type: "error", reason: `HTTP ${res.status}` };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        const o = JSON.parse(line) as { token?: string; error?: string };
        if (typeof o.token === "string") yield { type: "token", text: o.token };
        else if (o.error) yield { type: "error", reason: String(o.error) };
      } catch {
        /* ignore malformed line */
      }
    }
  }
}
