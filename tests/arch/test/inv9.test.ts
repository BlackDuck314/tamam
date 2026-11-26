/**
 * INV-9 (repo-layout §2): apps/web/src/registry/generative must not import registry/controls.
 * Proves the dependency-cruiser rule fires on a seeded violation and that the real web app is clean.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { cruise, type ICruiseResult } from "dependency-cruiser";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const seededRoot = fileURLToPath(new URL("../fixtures/seeded-repo/", import.meta.url));
const config = require(`${repoRoot}.dependency-cruiser.cjs`) as { forbidden: unknown[]; options: Record<string, unknown> };

async function cruiseApps(baseDir: string): Promise<ICruiseResult> {
  const { tsConfig: _ts, ...options } = config.options;
  const res = await cruise(["apps"], { ...options, baseDir, validate: true, ruleSet: { forbidden: config.forbidden } } as never);
  return res.output as ICruiseResult;
}

describe("INV-9 registry boundary (dependency-cruiser)", () => {
  it("fires on a seeded generative → controls import", async () => {
    const v = (await cruiseApps(seededRoot)).summary.violations;
    expect(v.map((x) => [x.from, x.rule.name])).toContainEqual([
      "apps/web/src/registry/generative/seeded-violation.ts",
      "inv9-controls-not-from-generative",
    ]);
  });

  it("finds no violations in the real apps/web, and actually cruises the registries", async () => {
    const res = await cruiseApps(repoRoot);
    expect(res.summary.violations).toEqual([]);
    const sources = res.modules.map((m) => m.source);
    expect(sources).toContain("apps/web/src/registry/generative/render.tsx");
    expect(sources).toContain("apps/web/src/registry/controls/components.tsx");
  });
});
