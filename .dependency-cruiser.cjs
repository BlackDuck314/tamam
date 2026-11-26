/**
 * Architecture rules (repo-layout.md §2), enforced in the CI `lint` stage.
 * Paths are relative to the cruise base dir (the repo root in CI).
 * Proven by tests/arch: a seeded violation must make each rule fire.
 */
const SAFETY_CORE = "^services/core-[^/]+/";

// Model / LLM clients and anything that can reach a model (INV-3/4/8, T-ARCH-01).
const LLM_CLIENTS = [
  "openai", "@anthropic-ai/", "@ai-sdk/", "ai", "langchain", "@langchain/", "@letta-ai/",
  "groq-sdk", "@mistralai/", "ollama", "cohere-ai", "@google/generative-ai", "@google/genai",
  "together-ai", "@huggingface/inference", "replicate",
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
// Matches both the unresolved module name and its node_modules location.
const LLM_PATH = `(^|node_modules/)(${LLM_CLIENTS.map((n) => (n.endsWith("/") ? esc(n) : `${esc(n)}(/|$)`)).join("|")})`;

module.exports = {
  forbidden: [
    {
      name: "inv4-no-llm-client-in-safety-core",
      comment: "INV-4/INV-8 (T-ARCH-01): services/core-* must not import any model/LLM client.",
      severity: "error",
      from: { path: SAFETY_CORE },
      to: { path: LLM_PATH },
    },
    {
      name: "inv4-no-model-path-in-safety-core",
      comment: "INV-4: safety core must not reach models through workspace packages (gateway, runtime port, tam runtime, reader).",
      severity: "error",
      from: { path: SAFETY_CORE },
      to: {
        path: "^(packages/tam-runtime-port|services/model-gateway|services/tam-runtime|services/reader|services/research-worker)/|(^|node_modules/)@tamam/(tam-runtime-port|model-gateway)(/|$)",
      },
    },
    {
      name: "inv8-totul-write-only-in-actor",
      comment: "@tamam/totul-port/write is importable only by services/core-actor and packages/totul-sim (repo-layout §2).",
      severity: "error",
      from: { pathNot: "^(services/core-actor|packages/totul-sim|packages/totul-port)/" },
      to: { path: "^packages/totul-port/src/(write|adapter)(/|\\.ts$)" },
    },
    {
      name: "inv9-controls-not-from-generative",
      comment: "INV-9: generative registry/renderers must not import control components.",
      severity: "error",
      from: { path: "^apps/web/src/registry/generative/" },
      to: { path: "^apps/web/src/registry/controls/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(node_modules|dist|coverage)/|^tests/arch/fixtures/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.base.json" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "types", "default"], extensions: [".ts", ".js"] },
    preserveSymlinks: false,
  },
};
