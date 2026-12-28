import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 4318,
    strictPort: true,
    proxy: {
      // Forward /send to the cell's tamam-api device (the browser never holds the WS token).
      "/send": { target: "http://127.0.0.1:8284", changeOrigin: true },
      "/tams": { target: "http://127.0.0.1:8284", changeOrigin: true },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
