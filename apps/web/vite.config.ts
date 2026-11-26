import { defineConfig } from "vite";
import { CSP } from "./src/csp.js";

// No React plugin: esbuild handles TSX (jsx: react-jsx), so neither dev nor build injects an inline
// preamble script, and the strict CSP (no 'unsafe-inline') holds in every mode.
export default defineConfig({
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  server: { headers: { "Content-Security-Policy": CSP }, proxy: { "/api": `http://127.0.0.1:${process.env["TAMAM_COMPOSER_PORT"] ?? "4318"}` } },
  // `/api` is same-origin for the SPA (CSP connect-src 'self'); locally it is proxied to the sandbox composer API
  // (services/composer, S1-12). In production Cloudflare routes /api to the estate host (S1-08).
  preview: { headers: { "Content-Security-Policy": CSP }, proxy: { "/api": `http://127.0.0.1:${process.env["TAMAM_COMPOSER_PORT"] ?? "4318"}` } },
  test: { include: ["test/**/*.test.ts", "test/**/*.test.tsx"], environment: "node" },
} as Parameters<typeof defineConfig>[0]);
