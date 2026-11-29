import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const shared = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  sourcemap: true,
  external: ["electron"],
  alias: {
    "@guildmark/core": path.resolve(desktopDir, "../core/src/index.ts"),
  },
};

await Promise.all([
  build({
    ...shared,
    entryPoints: [path.resolve(desktopDir, "src/main/main.ts")],
    outfile: path.resolve(desktopDir, "dist/main.cjs"),
  }),
  build({
    ...shared,
    entryPoints: [path.resolve(desktopDir, "src/preload/preload.ts")],
    outfile: path.resolve(desktopDir, "dist/preload.cjs"),
  }),
  build({
    ...shared,
    entryPoints: [path.resolve(desktopDir, "src/host/hostProcess.ts")],
    outfile: path.resolve(desktopDir, "dist/host.cjs"),
  }),
]);
