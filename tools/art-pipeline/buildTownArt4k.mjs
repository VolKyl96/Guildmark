#!/usr/bin/env node
/**
 * End-to-end 4K Town Art Pipeline & WebP Plate Verifier (`pnpm art:build-4k` / `pnpm art:verify`).
 *
 * Orchestrates:
 *   1. Exporting Kronburg & Nebelsteg NavGraph bundles for Blender 5.2
 *   2. Rendering seasonal plates + `windows_mask` in Blender headless
 *   3. Optional RealESRGAN upscaling (`realesrgan-ncnn-vulkan`)
 *   4. Lossless/high-quality WebP conversion into `assets/towns/<townId>/*.webp`
 *   5. Binary WebP dimension verification (`4096x2730` across all 10 plates)
 */
import { spawnSync } from "node:child_process";
import { existsSync, promises as fsp } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CANVAS_RENDER_HEIGHT,
  CANVAS_RENDER_WIDTH,
  exportTownBlenderBundle,
  SEASON_NAMES,
} from "./exportTownToBlender.mjs";

export const TOWN_ART_PLATES = [...SEASON_NAMES, "windows_mask"];

/** Reads WebP container (`VP8 `, `VP8L`, or `VP8X`) pixel dimensions from binary header bytes. */
export function parseWebpDimensions(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 30) {
    throw new Error(`WebP buffer too small (${buf.length} bytes)`);
  }
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    throw new Error("Invalid WebP RIFF/WEBP container header");
  }
  const chunk = buf.toString("ascii", 12, 16);
  let width = 0;
  let height = 0;
  if (chunk === "VP8 ") {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) {
      throw new Error("Invalid VP8 keyframe signature");
    }
    width = buf.readUInt16LE(26) & 0x3fff;
    height = buf.readUInt16LE(28) & 0x3fff;
  } else if (chunk === "VP8L") {
    if (buf[20] !== 0x2f) {
      throw new Error("Invalid VP8L signature");
    }
    const bits = buf.readUInt32LE(21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  } else if (chunk === "VP8X") {
    width = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
    height = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
  } else {
    throw new Error(`Unsupported WebP chunk type: ${chunk}`);
  }
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid WebP dimensions: ${width}x${height}`);
  }
  return { width, height };
}

/** Verifies every expected `<townId>/<plate>.webp` plate exists and matches 4K dimensions. */
export async function verifyTownArtAssets(assetsTownsDir, options = {}) {
  const townIds = options.townIds ?? ["kronburg", "nebelsteg"];
  const plates = options.plates ?? TOWN_ART_PLATES;
  const expectedWidth = options.expectedWidth ?? CANVAS_RENDER_WIDTH;
  const expectedHeight = options.expectedHeight ?? CANVAS_RENDER_HEIGHT;

  const missing = [];
  const invalid = [];
  for (const townId of townIds) {
    for (const plate of plates) {
      const rel = `${townId}/${plate}.webp`;
      const full = path.join(assetsTownsDir, townId, `${plate}.webp`);
      try {
        const st = await fsp.stat(full);
        if (!st.isFile()) {
          missing.push(rel);
          continue;
        }
        const buf = await fsp.readFile(full);
        const { width, height } = parseWebpDimensions(buf);
        if (width !== expectedWidth || height !== expectedHeight) {
          invalid.push({ file: rel, reason: `expected ${expectedWidth}x${expectedHeight}, got ${width}x${height}` });
        }
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
          missing.push(rel);
        } else {
          invalid.push({ file: rel, reason: error instanceof Error ? error.message : String(error) });
        }
      }
    }
  }
  return {
    ok: missing.length === 0 && invalid.length === 0,
    filesChecked: townIds.length * plates.length,
    missing,
    invalid,
  };
}

function commandExists(bin) {
  const probe = spawnSync(bin, ["--version"], { stdio: "ignore" });
  if (!probe.error) return true;
  const helpProbe = spawnSync(bin, ["-h"], { stdio: "ignore" });
  return !helpProbe.error;
}

function resolveExecutable(explicit, envVar, candidates) {
  const list = [explicit, process.env[envVar], ...candidates].filter(Boolean);
  for (const candidate of list) {
    if (candidate.includes("/") || candidate.includes("\\")) {
      if (existsSync(candidate)) return candidate;
    } else if (commandExists(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runChecked(bin, args, cwd) {
  const res = spawnSync(bin, args, { cwd, stdio: "inherit" });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`${bin} exited with code ${res.status}`);
}

function convertPngToWebp(srcPng, dstWebp, blenderBin) {
  if (commandExists("cwebp")) {
    runChecked("cwebp", ["-q", "90", "-resize", String(CANVAS_RENDER_WIDTH), String(CANVAS_RENDER_HEIGHT), srcPng, "-o", dstWebp]);
    return;
  }
  if (commandExists("ffmpeg")) {
    runChecked("ffmpeg", [
      "-y",
      "-i",
      srcPng,
      "-vf",
      `scale=${CANVAS_RENDER_WIDTH}:${CANVAS_RENDER_HEIGHT}`,
      "-c:v",
      "libwebp",
      "-quality",
      "90",
      dstWebp,
    ]);
    return;
  }
  if (blenderBin) {
    const pyExpr = [
      "import bpy",
      `img = bpy.data.images.load(${JSON.stringify(srcPng)})`,
      `img.scale(${CANVAS_RENDER_WIDTH}, ${CANVAS_RENDER_HEIGHT})`,
      "scene = bpy.context.scene",
      "scene.render.image_settings.file_format = 'WEBP'",
      "scene.render.image_settings.quality = 90",
      `img.save_render(${JSON.stringify(dstWebp)}, scene=scene)`,
    ].join("; ");
    runChecked(blenderBin, ["-b", "--python-expr", pyExpr]);
    return;
  }
  throw new Error("No WebP encoder available (install cwebp, ffmpeg, or Blender 5.2)");
}

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

async function runCli() {
  const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
  const outAssetsDir = path.resolve(root, argValue("--out") ?? "assets/towns");

  if (process.argv.includes("--verify")) {
    const report = await verifyTownArtAssets(outAssetsDir);
    if (report.ok) {
      console.log(`[art:verify] OK (${report.filesChecked} WebP plates verified at ${CANVAS_RENDER_WIDTH}x${CANVAS_RENDER_HEIGHT})`);
      process.exit(0);
    }
    console.error(`[art:verify] Incomplete 4K art set in ${path.relative(root, outAssetsDir)}:`);
    for (const m of report.missing) console.error(`  missing: ${m}`);
    for (const bad of report.invalid) console.error(`  invalid: ${bad.file} (${bad.reason})`);
    process.exit(1);
  }

  const blenderBin = resolveExecutable(argValue("--blender"), "BLENDER_BIN", [
    "blender",
    "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe",
    "C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe",
    "/Applications/Blender.app/Contents/MacOS/Blender",
  ]);
  if (!blenderBin) {
    console.error("[art:build-4k] Blender 5.2 executable not found. Pass --blender <path> or set BLENDER_BIN.");
    process.exit(1);
  }

  const esrganBin = process.argv.includes("--skip-upscale")
    ? null
    : resolveExecutable(argValue("--realesrgan"), "REALESRGAN_BIN", [
        "realesrgan-ncnn-vulkan",
        "C:\\Tools\\realesrgan\\realesrgan-ncnn-vulkan.exe",
      ]);

  const blenderDir = path.join(root, "build", "blender");
  const { createViteServer } = await import("vitest/node");
  const vite = await createViteServer({
    root,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  let townIds = ["kronburg", "nebelsteg"];
  try {
    const core = await vite.ssrLoadModule("/packages/core/src/index.ts");
    townIds = [...core.TOWN_IDS];
    for (const townId of townIds) {
      await exportTownBlenderBundle(core.getTownGraph(townId), blenderDir);
    }
  } finally {
    await vite.close();
  }

  for (const townId of townIds) {
    const scriptPath = path.join(blenderDir, `build_${townId}_blender52.py`);
    console.log(`[art:build-4k] Rendering ${townId} via ${blenderBin}...`);
    runChecked(blenderBin, ["-b", "-P", scriptPath, "--", "--render"], blenderDir);

    const rawDir = path.join(blenderDir, `${townId}_renders`);
    const targetTownDir = path.join(outAssetsDir, townId);
    await fsp.mkdir(targetTownDir, { recursive: true });

    for (const plate of TOWN_ART_PLATES) {
      const rawPng = path.join(rawDir, `${plate}.png`);
      let sourcePng = rawPng;
      if (esrganBin && plate !== "windows_mask") {
        const upPng = path.join(rawDir, `${plate}_upscaled.png`);
        runChecked(esrganBin, ["-i", rawPng, "-o", upPng, "-n", "realesrgan-x4plus"], blenderDir);
        sourcePng = upPng;
      }
      convertPngToWebp(sourcePng, path.join(targetTownDir, `${plate}.webp`), blenderBin);
    }
  }

  const report = await verifyTownArtAssets(outAssetsDir, { townIds });
  if (!report.ok) {
    console.error("[art:build-4k] Verification failed:", report);
    process.exit(1);
  }
  console.log(`[art:build-4k] Done — ${report.filesChecked} 4K plates ready in ${path.relative(root, outAssetsDir)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli();
}
