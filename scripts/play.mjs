#!/usr/bin/env node
/**
 * Builds Guildmark when stale, then launches the Electron desktop app.
 *
 *   --quick      jump straight into the newest (or a new) chronicle
 *   --rebuild    force a full `pnpm build`
 *   --wait       stay in the foreground (the default)
 *   --detached   start the game and exit immediately
 */
import { spawn, spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const flags = new Set(process.argv.slice(2));
const detached = flags.has("--detached") && !flags.has("--wait");

const SOURCES = [
  "assets/towns",
  "packages/core/src",
  "packages/renderer/src",
  "packages/ui/src",
  "packages/ui/index.html",
  "packages/desktop/src",
  "packages/desktop/scripts",
];
const ARTIFACTS = [
  "packages/ui/dist/index.html",
  "packages/desktop/dist/main.cjs",
  "packages/desktop/dist/preload.cjs",
  "packages/desktop/dist/host.cjs",
];

/** `null` when the path does not exist. */
function statOf(file) {
  return statSync(file, { throwIfNoEntry: false }) ?? null;
}

function newestMtime(target) {
  const stat = statOf(target);
  if (!stat) return 0;
  if (!stat.isDirectory()) return stat.mtimeMs;
  return readdirSync(target).reduce((newest, name) => Math.max(newest, newestMtime(path.join(target, name))), 0);
}

function needsBuild() {
  const built = ARTIFACTS.map((file) => statOf(path.join(root, file)));
  if (built.some((stat) => stat === null)) return true;
  const oldestArtifact = Math.min(...built.map((stat) => stat.mtimeMs));
  return SOURCES.some((source) => newestMtime(path.join(root, source)) > oldestArtifact);
}

function build() {
  const options = { cwd: root, stdio: "inherit" };
  // With a shell the command is one string: separate args are deprecated (DEP0190).
  const result =
    process.platform === "win32"
      ? spawnSync("pnpm build", { ...options, shell: true })
      : spawnSync("pnpm", ["build"], options);
  if (result.error) console.error("[guildmark] cannot run pnpm:", result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

/** The `electron` package of the desktop workspace exports the binary path. */
function electronBinary() {
  const desktopPkgPath = createRequire(import.meta.url).resolve("../packages/desktop/package.json");
  return createRequire(desktopPkgPath)("electron");
}

function launch() {
  const forwardFlags = ["--quick", "--gallery", "--editor"].filter((f) => flags.has(f));
  const args = [path.join(root, "packages/desktop/dist/main.cjs"), ...forwardFlags];
  // Some editor terminals set this, which would make Electron behave as plain Node.
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronBinary(), args, {
    cwd: root,
    env,
    ...(detached ? { detached: true, stdio: "ignore", windowsHide: false } : { stdio: "inherit" }),
  });
  child.on("error", (error) => {
    console.error("[guildmark] cannot start Electron:", error.message);
    process.exit(1);
  });
  if (detached) child.once("spawn", () => child.unref());
  else child.on("exit", (code) => process.exit(code ?? 1));
}

if (flags.has("--rebuild") || needsBuild()) build();
launch();
