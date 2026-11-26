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
    expect(writeViolations).toEqual(["services/ingest/src/seeded-violation.ts"]);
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
  it("find no violations in the real workspace, while resolving workspace package imports", async () => {
    const res = await cruiseResult(repoRoot, ["services", "packages", "tests"], true);
    expect(res.summary.violations).toEqual([]);
    // Guard against a vacuous pass: the actor's `@tamam/totul-port/write` import must resolve to the source file
    // the INV-8 rule matches on.
    const actor = res.modules.find((m) => m.source === "services/core-actor/src/index.ts");
    expect(actor?.dependencies.map((d) => d.resolved)).toContain("packages/totul-port/src/write.ts");
  });
});
