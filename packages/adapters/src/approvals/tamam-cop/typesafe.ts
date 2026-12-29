/**
 * The real SystemOne HTTP client for the Jev judge. Endpoint + payload shape mirror the estate's
 * typesafe.systemone (https://api.typesafe.ai/v1/systemone, Bearer key, {state, model, questions}).
 * The key is read from TYPESAFE_AIS at CALL time (injected by the cell's vault); never hardcoded.
 * Local proof loads the key from the estate vault mirror file.
 */
import type { SystemOneClient } from "./judge.js";

export const TYPESAFE_ENDPOINT = "https://api.typesafe.ai/v1/systemone";
export const DEFAULT_MODEL = "jev-1.13.0"; // the estate's pinned judge model

const NoulQuestion = (q: string) => ({
  type: "noul",
  instructions: q,
  criteria: { true: "yes", false: "no" },
});

export function createTypeSafeClient(opts: { key?: string; fetchImpl?: typeof fetch } = {}): SystemOneClient {
  const key = () =>
    opts.key ?? process.env.TYPESAFE_AIS ?? process.env.TYPESAFE_API_KEY ?? "";
  const f = opts.fetchImpl ?? fetch;
  return {
    async systemone(content: string, questions: Record<string, string>) {
      if (!key()) throw new Error("no TYPESAFE_AIS key");
      const qs: Record<string, unknown> = {};
      for (const [id, q] of Object.entries(questions)) qs[id] = NoulQuestion(q);
      const r = await f(TYPESAFE_ENDPOINT, {
        method: "POST",
        headers: { "Authorization": `Bearer ${key()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ state: content, model: DEFAULT_MODEL, questions: qs }),
      });
      if (!r.ok) throw new Error(`typesafe http ${r.status}`);
      const json = (await r.json()) as { answers?: Record<string, { noul?: number | string }> };
      // normalise answers → { answers: { id: { noul: number } } }
      const answers: Record<string, { noul: number }> = {};
      for (const [id, a] of Object.entries(json.answers ?? {})) {
        const n = Number(a?.noul);
        if (Number.isFinite(n)) answers[id] = { noul: n };
      }
      return { answers };
    },
  };
}
