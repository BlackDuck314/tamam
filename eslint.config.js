// Flat config shared by every workspace package (each runs `eslint src`).
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "tests/arch/fixtures/**"] },
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    // Belt and braces for INV-4: the dependency-cruiser rule is authoritative.
    files: ["services/core-*/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["openai", "openai/*", "@anthropic-ai/*", "@ai-sdk/*", "ai", "langchain", "@langchain/*", "@letta-ai/*", "@tamam/tam-runtime-port", "@tamam/model-gateway"], message: "INV-4: no LLM client in the safety core." },
          ],
        },
      ],
    },
  },
);
