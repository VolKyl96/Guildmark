import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: {
    jsx: "automatic",
    jsxImportSource: "preact",
  },
  resolve: {
    alias: {
      "@guildmark/core": path.resolve(rootDir, "packages/core/src/index.ts"),
      "@guildmark/renderer": path.resolve(rootDir, "packages/renderer/src/index.ts"),
      "@guildmark/ui": path.resolve(rootDir, "packages/ui/src/index.ts"),
    },
  },
  test: {
    include: ["packages/*/test/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
