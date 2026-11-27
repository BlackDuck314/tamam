/**
 * S1-14 paraphrase AC harness (≥ 7/10). In CI the drafter runs through the REAL model gateway against its local fake
 * provider answering with the recorded replies, so the whole pipeline (gateway schema repair, drafter compile repair,
 * brain resolution, catalogue validation, save) and the evaluator are exercised. That proves the HARNESS, not the
 * model: the real accuracy is PENDING-REAL. To measure it, point the same test at a live gateway:
 *   TAMAM_FLOW_EVAL_GATEWAY_URL=<gateway base url> TAMAM_FLOW_EVAL_GATEWAY_TOKEN=<caller token> pnpm --filter @tamam/flow-designer test -- eval
 * (the url/token come from the operator's vault; nothing is stored here).
 */
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gatewayClient } from "@tamam/model-gateway/client";
import { PARAPHRASES, PASS_MARK, evaluateDefinition, summarise, type EvalRow } from "../src/index.js";
import { RECORDED, RECORDED_EXPECTED } from "./recorded/paraphrase-replies.js";
import { NOOR, world, type World } from "./world.js";

const LIVE_URL = process.env["TAMAM_FLOW_EVAL_GATEWAY_URL"];
const LIVE = !!LIVE_URL;
let w: World;
beforeAll(async () => {
  w = await world("ten_des_eval", LIVE ? { model: gatewayClient({ baseUrl: LIVE_URL!, serviceToken: process.env["TAMAM_FLOW_EVAL_GATEWAY_TOKEN"] ?? "" }) } : {});
});
afterAll(async () => w?.close());

describe(`flow drafter paraphrase AC (${LIVE ? "LIVE model" : "recorded replies on the gateway's fake provider"})`, () => {
  it("evaluator: the canonical flow passes; a flow without the reminder or with the wrong course fails", async () => {
    const { newJoinerFlow } = await import("@tamam/flow-runtime");
    const good = newJoinerFlow({ course: { version: "crs_secure_agents", site: "https://course.example.test/" } });
    expect(evaluateDefinition(good, { courseId: "crs_secure_agents" })).toEqual({ pass: true, reasons: [] });
    expect(evaluateDefinition(good, { courseId: "crs_other" }).pass).toBe(false);
    const noReminder = { ...good, blocks: good.blocks.filter((b) => !["w1", "c1", "a2"].includes(b.id)) };
    expect(evaluateDefinition(noReminder, { courseId: "crs_secure_agents" }).reasons).toContain("no not-completed reminder in week 3 (day 14..21)");
  });

  it(`10 paraphrases of scene 12 → valid definitions on ≥ ${PASS_MARK}/10`, async () => {
    expect(PARAPHRASES).toHaveLength(10);
    expect(new Set(PARAPHRASES).size).toBe(10);
    const rows: EvalRow[] = [];
    for (const [i, text] of PARAPHRASES.entries()) {
      if (!LIVE) w.model.queue.push(...RECORDED[i]!);
      const r = await w.designer.draft(NOOR, { text });
      if ("version" in r && r.version) {
        const v = evaluateDefinition(r.version.definition, { courseId: "crs_secure_agents" });
        rows.push({ n: i + 1, paraphrase: text, outcome: "draft", ...v });
      } else rows.push({ n: i + 1, paraphrase: text, outcome: "refused" in r && r.refused ? "refused" : "needs_human", pass: false, reasons: "errors" in r ? r.errors : ["refused"] });
    }
    const rep = summarise(rows);
    const out = join(mkdtempSync(join(tmpdir(), "tamam-flow-eval-")), `report-${LIVE ? "live" : "recorded"}.json`); // unique per run: no shared /tmp path (protected_regular / parallel runs)
    writeFileSync(out, JSON.stringify(rep, null, 2));
    console.log(`flow drafter paraphrase eval (${LIVE ? "LIVE" : "recorded"}): ${rep.passed}/${rep.total} (pass mark ${rep.passMark}) → ${out}`);
    for (const r of rows) console.log(`  #${r.n} ${r.pass ? "PASS" : "FAIL"} ${r.outcome}${r.reasons.length ? `: ${r.reasons.join("; ")}` : ""}`);
    expect(rep.ok).toBe(true);
    if (!LIVE) {
      expect(rep.passed).toBe(RECORDED_EXPECTED.passed);
      expect(rows.filter((r) => !r.pass).map((r) => r.n)).toEqual(RECORDED_EXPECTED.failed);
      // The recorded set exercised both repair paths and every reply was consumed.
      expect(w.model.queue).toHaveLength(0);
      const outcomes = await w.q<{ outcome: string; n: number }>("SELECT outcome, count(*)::int AS n FROM rt.llm_calls WHERE role = 'flow_drafter' GROUP BY outcome ORDER BY outcome");
      expect(outcomes).toEqual([{ outcome: "ok", n: 11 }, { outcome: "schema_invalid", n: 1 }]);
    }
  });
});
