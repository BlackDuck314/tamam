import { defineConfig } from "vite";
import { CSP } from "./src/csp.js";

// No React plugin: esbuild handles TSX (jsx: react-jsx), so neither dev nor build injects an inline
// preamble script, and the strict CSP (no 'unsafe-inline') holds in every mode.
export default defineConfig({
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  server: { headers: { "Content-Security-Policy": CSP } },
  preview: { headers: { "Content-Security-Policy": CSP } },
  test: { include: ["test/**/*.test.ts", "test/**/*.test.tsx"], environment: "node" },
} as Parameters<typeof defineConfig>[0]);
