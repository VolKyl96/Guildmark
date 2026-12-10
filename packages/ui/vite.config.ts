import { defineConfig } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { townArtVitePlugin } from "./townArtPlugin";

const uiDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  plugins: [townArtVitePlugin(path.resolve(uiDir, "../.."))],
  esbuild: {
    jsx: "automatic",
    jsxImportSource: "preact",
  },
  resolve: {
    alias: {
      "@guildmark/core": path.resolve(uiDir, "../core/src/index.ts"),
      "@guildmark/renderer": path.resolve(uiDir, "../renderer/src/index.ts"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
});
