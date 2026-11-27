/**
 * T-ARCH-01 / INV-4 / INV-8: prove the dependency-cruiser rules fire on seeded violations,
 * and that the real workspace is clean.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { cruise, type ICruiseResult, type IViolation } from "dependency-cruiser";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const seededRoot = fileURLToPath(new URL("../fixtures/seeded-repo/", import.meta.url));
const config = require(`${repoRoot}.dependency-cruiser.cjs`) as { forbidden: unknown[]; options: Record<string, unknown> };

async function cruiseResult(baseDir: string, paths: string[], tsConfig: boolean): Promise<ICruiseResult> {
  const { tsConfig: _ts, ...options } = config.options;
  const res = await cruise(paths, { ...options, baseDir, validate: true, ruleSet: { forbidden: config.forbidden } } as never,
    undefined, tsConfig ? { tsConfig: { fileName: `${repoRoot}tsconfig.base.json` } } as never : undefined);
  return res.output as ICruiseResult;
}
const run = async (baseDir: string, paths: string[], tsConfig: boolean): Promise<IViolation[]> =>
  (await cruiseResult(baseDir, paths, tsConfig)).summary.violations;

describe("architecture rules (dependency-cruiser)", () => {
  it("fire on the seeded openai import into core-actor (INV-4)", async () => {
    const v = await run(seededRoot, ["services"], false);
    expect(v).toContainEqual(expect.objectContaining({
      from: "services/core-actor/src/seeded-violation.ts",
      to: "openai",
      rule: expect.objectContaining({ name: "inv4-no-llm-client-in-safety-core", severity: "error" }),
    }));
  });
  it("fire on a safety-core import of the tam runtime port", async () => {
    const v = await run(seededRoot, ["services"], false);
    expect(v.map((x) => [x.from, x.rule.name])).toContainEqual(["services/core-policy/src/seeded-violation.ts", "inv4-no-model-path-in-safety-core"]);
  });
  it("fire on a non-actor import of totul-port/write, and allow the actor (INV-8)", async () => {
    const v = await run(seededRoot, ["services"], false);
    const writeViolations = v.filter((x) => x.rule.name === "inv8-totul-write-only-in-actor").map((x) => x.from);
    expect(writeViolations).toEqual(["services/deck/src/seeded-violation.ts", "services/ingest/src/seeded-violation.ts"]);
  });
  it("keep model clients and gateway internals inside services/model-gateway (S1-06)", async () => {
    const v = (await run(seededRoot, ["services"], false)).map((x) => [x.from, x.to, x.rule.name]);
    expect(v).toContainEqual(["services/brain/src/seeded-violation.ts", "openai", "llm-clients-only-in-gateway"]);
    expect(v).toContainEqual(["services/core-actor/src/seeded-violation.ts", "openai", "llm-clients-only-in-gateway"]);
    expect(v).toContainEqual(["services/brain/src/seeded-violation.ts", "services/model-gateway/src/client.ts", "no-model-path-in-brain"]);
    expect(v).toContainEqual(["services/reader/src/seeded-violation.ts", "services/model-gateway/src/providers.ts", "gateway-client-only-outside-gateway"]);
    // Allowed: the gateway's own client import of a provider SDK, and the Reader's import of the client entry.
    expect(v.filter((x) => x[0] === "services/model-gateway/src/providers.ts")).toEqual([]);
    expect(v).not.toContainEqual(["services/reader/src/seeded-violation.ts", "services/model-gateway/src/client.ts", "gateway-client-only-outside-gateway"]);
  });
  it("keep the Research worker out of private data and actions: no Actor, brain or composer import (E7 trifecta)", async () => {
    const v = (await run(seededRoot, ["services"], false)).filter((x) => x.rule.name === "research-worker-no-private-data-or-actions").map((x) => [x.from, x.to]);
    expect(v).toEqual([
      ["services/research-worker/src/seeded-violation.ts", "services/brain/src/seeded-violation.ts"],
      ["services/research-worker/src/seeded-violation.ts", "services/composer/src/index.ts"],
      ["services/research-worker/src/seeded-violation.ts", "services/core-actor/src/allowed.ts"],
    ]);
  });
  it("keep the deck service free of actions: no Actor, composer or Totul import (E8)", async () => {
    const v = (await run(seededRoot, ["services"], false)).filter((x) => x.rule.name === "deck-no-actions").map((x) => [x.from, x.to]);
    expect(v).toEqual([
      ["services/deck/src/seeded-violation.ts", "packages/totul-port/src/write.ts"],
      ["services/deck/src/seeded-violation.ts", "services/composer/src/index.ts"],
      ["services/deck/src/seeded-violation.ts", "services/core-actor/src/allowed.ts"],
    ]);
  });
  it("forbid test doubles in production entrypoints, and allow them in test code (S1-25)", async () => {
    const v = (await run(seededRoot, ["services"], false)).filter((x) => x.rule.name === "no-fakes-in-prod").map((x) => [x.from, x.to]);
    expect(v).toEqual([
      ["services/api/src/seeded-fakes.ts", "services/composer/src/testing.ts"],
      ["services/api/src/seeded-fakes.ts", "services/tam-runtime/src/testing.ts"],
    ]);
  });
  it("the real api wiring resolves the brain directory, gateway drafter and runtime port, and no double (S1-25)", async () => {
    const res = await cruiseResult(repoRoot, ["services/api/src", "services/composer/src", "services/flow-runtime/src"], true);
    expect(res.summary.violations).toEqual([]);
    const deps = (src: string) => res.modules.find((m) => m.source === src)?.dependencies.map((d) => d.resolved) ?? [];
    expect(deps("services/api/src/sandbox.ts")).toEqual(expect.arrayContaining(["services/composer/src/index.ts", "packages/tam-runtime-port/src/index.ts", "services/brain/src/index.ts"]));
    const all = res.modules.filter((m) => /^services\/(api|composer|flow-runtime)\/src\//.test(m.source)).flatMap((m) => m.dependencies.map((d) => d.resolved));
    expect(all.filter((r) => /\/src\/(testing|fakes)/.test(r))).toEqual([]);
  });
  it("find no violations in the real workspace, while resolving workspace package imports", async () => {
    const res = await cruiseResult(repoRoot, ["services", "packages", "tests", "apps"], true);
    expect(res.summary.violations).toEqual([]);
    // Guard against a vacuous pass: the actor's `@tamam/totul-port/write` import must resolve to the source file
    // the INV-8 rule matches on.
    const actor = res.modules.find((m) => m.source === "services/core-actor/src/index.ts");
    expect(actor?.dependencies.map((d) => d.resolved)).toContain("packages/totul-port/src/write.ts");
  });
});
