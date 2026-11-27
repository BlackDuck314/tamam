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
      name: "llm-clients-only-in-gateway",
      comment: "§11/§14: provider SDKs and model clients live only in services/model-gateway (never in core-*, brain, policy, Actor, Reader, api).",
      severity: "error",
      from: { pathNot: "^services/model-gateway/" },
      to: { path: LLM_PATH },
    },
    {
      name: "gateway-client-only-outside-gateway",
      comment: "§11/INV-3: outside the gateway, only its credential-free client entry (types + HTTP client) may be imported.",
      severity: "error",
      // Test code (incl. the web E2E global setup) may wire a real in-process gateway against a local fake provider.
      from: { pathNot: "^(services/model-gateway/|services/[^/]+/test/|apps/[^/]+/(test|e2e)/|tests/)" },
      to: { path: "^services/model-gateway/src/", pathNot: "^services/model-gateway/src/(client|schema)\\.ts$" },
    },
    {
      name: "no-model-path-in-brain",
      comment: "INV-8/INV-14: the brain is deterministic; it must not reach a model.",
      severity: "error",
      from: { path: "^services/brain/" },
      to: { path: "^(packages/tam-runtime-port|services/model-gateway|services/tam-runtime|services/reader|services/research-worker)/|(^|node_modules/)@tamam/(tam-runtime-port|model-gateway)(/|$)" },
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
      name: "no-fakes-in-prod",
      comment: "S1-25: production code (services/*/src, packages/*/src, apps/*/src) must not import test doubles (`src/testing*`, `src/fakes*`: FakeRuntime, StubDrafter, fake providers). Only test code may.",
      severity: "error",
      from: { path: "^(services|packages|apps)/[^/]+/src/", pathNot: "^(services|packages|apps)/[^/]+/src/(testing|fakes)(\\.tsx?$|/)" },
      to: { path: "^(services|packages|apps)/[^/]+/src/(testing|fakes)(\\.tsx?$|/)" },
    },
    {
      name: "research-worker-no-private-data-or-actions",
      comment: "E7 trifecta zone (solution-architecture §4/§6): the Research worker has web access but NO private data and NO actions. It must not import the Totul port/sim (read or write), the Actor or any safety-core service, the brain, the composer, flow services, the research desk (which holds private files), the api, the db package or a Postgres client.",
      severity: "error",
      from: { path: "^services/research-worker/" },
      to: {
        path: "^(services/(core-[^/]+|brain|composer|flow-runtime|flow-designer|research-desk|api|tam-runtime)|packages/(totul-port|totul-sim|totul-real|db|audit))/|(^|node_modules/)(pg|@tamam/(core-[^/]+|brain|composer|flow-runtime|flow-designer|research-desk|api|tam-runtime|totul-port|totul-sim|totul-real|db|audit))(/|$)",
      },
    },
    {
      name: "deck-no-actions",
      comment: "E8: the deck service holds internal state only. It must not import the Actor or any safety-core service, the composer, the Totul port/sim (read or write), flow services or the api. Sending a deck is the composer's job behind the fixed approval frame.",
      severity: "error",
      from: { path: "^services/deck/src/" },
      to: {
        path: "^(services/(core-[^/]+|composer|flow-runtime|flow-designer|api|tam-runtime)|packages/(totul-port|totul-sim|totul-real))/|(^|node_modules/)@tamam/(core-[^/]+|composer|flow-runtime|flow-designer|api|tam-runtime|totul-port|totul-sim|totul-real)(/|$)",
      },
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
