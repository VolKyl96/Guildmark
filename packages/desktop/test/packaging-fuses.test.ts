import { promises as fsp } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getTownGraph, TOWN_IDS } from "@guildmark/core";
import {
  applyFuseWire,
  FUSE_SENTINEL,
  GUILDMARK_FUSES,
  readFuseWire,
} from "../scripts/fuses.mjs";
import { APP_ORIGIN, initialAppUrl } from "../src/main/appProtocol";
import { parseWebpDimensions, TOWN_ART_PLATES, verifyTownArtAssets } from "../../../tools/art-pipeline/buildTownArt4k.mjs";
import { exportTownBlenderBundle } from "../../../tools/art-pipeline/exportTownToBlender.mjs";
import { ICON_SIZES } from "../../../tools/art-pipeline/generateAppIcon.mjs";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeMockElectronBinary(initialWire = "10110001") {
  const prefix = Buffer.alloc(64, 0x90);
  const sentinel = Buffer.from(FUSE_SENTINEL, "latin1");
  const header = Buffer.from([1, initialWire.length]);
  const wire = Buffer.from(initialWire, "ascii");
  const suffix = Buffer.alloc(64, 0xcc);
  return Buffer.concat([prefix, sentinel, header, wire, suffix]);
}

function makeSyntheticVp8xWebp(width: number, height: number): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

describe("Guildmark Setup electron-builder config, Electron Fuses, and Blender exporter", () => {
  it("ships complete Windows NSIS installer config, PNG/ICO app icons, and protocol association", async () => {
    const yml = await fsp.readFile(path.join(desktopDir, "electron-builder.yml"), "utf8");
    expect(yml).toContain("productName: Guildmark");
    expect(yml).toContain("asar: true");
    expect(yml).toContain("icon: build/icon.ico");
    expect(yml).toContain("from: ../ui/dist");
    expect(yml).toContain("to: ui");
    expect(yml).toContain("- guildmark");
    expect(yml).toContain("afterPack: ./scripts/fuses.mjs");
    expect(yml).toContain("${productName} Setup ${version}.${ext}");

    const iconStat = await fsp.stat(path.join(desktopDir, "build", "icon.svg"));
    expect(iconStat.size).toBeGreaterThan(100);

    const png = await fsp.readFile(path.join(desktopDir, "build", "icon.png"));
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(png.readUInt32BE(16)).toBe(256);
    expect(png.readUInt32BE(20)).toBe(256);

    const ico = await fsp.readFile(path.join(desktopDir, "build", "icon.ico"));
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(ICON_SIZES.length);
    for (let i = 0; i < ICON_SIZES.length; i++) {
      const size = ICON_SIZES[i];
      const base = 6 + i * 16;
      expect(ico[base]).toBe(size >= 256 ? 0 : size);
      expect(ico[base + 1]).toBe(size >= 256 ? 0 : size);
      const imgOffset = ico.readUInt32LE(base + 12);
      expect(ico.subarray(imgOffset, imgOffset + 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    }
  });

  it("hardens Electron FuseV1 bytes (disables RUN_AS_NODE, NODE_OPTIONS, inspect; enables ASAR integrity) and preserves trailing fuses", () => {
    expect(GUILDMARK_FUSES).toEqual({
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
    });

    const before = makeMockElectronBinary("10110001");
    expect(readFuseWire(before)).toEqual({
      runAsNode: true,
      enableCookieEncryption: false,
      enableNodeOptionsEnvironmentVariable: true,
      enableNodeCliInspectArguments: true,
      enableEmbeddedAsarIntegrityValidation: false,
      onlyLoadAppFromAsar: false,
    });

    const after = applyFuseWire(before, GUILDMARK_FUSES);
    expect(readFuseWire(after)).toEqual(GUILDMARK_FUSES);
    // Preserve trailing FuseV1 slots [6..7] untouched inside the 8-byte Electron 35 vector.
    const wirePos = after.indexOf(FUSE_SENTINEL, 0, "latin1") + FUSE_SENTINEL.length + 2;
    expect(after.subarray(wirePos, wirePos + 8).toString("ascii")).toBe("01001101");

    expect(() => readFuseWire(Buffer.from("plain binary without sentinel"))).toThrow(/sentinel missing/);
    expect(() => applyFuseWire(Buffer.concat([before, Buffer.from(FUSE_SENTINEL, "latin1")]))).toThrow(/Duplicate/);
  });

  it("exports matching NavGraph manifests and Blender 5.2 builder scripts (including plazas) for Kronburg and Nebelsteg", async () => {
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "guildmark-blender-"));
    try {
      for (const townId of TOWN_IDS) {
        const graph = getTownGraph(townId);
        const { navPath, scriptPath, manifest } = await exportTownBlenderBundle(graph, tmp);
        const navJson = JSON.parse(await fsp.readFile(navPath, "utf8")) as typeof manifest;
        const py = await fsp.readFile(scriptPath, "utf8");

        expect(navJson.townId).toBe(townId);
        expect(navJson.plots).toHaveLength(graph.plots.length);
        expect(navJson.splines).toHaveLength(graph.splines.length);
        expect(navJson.barriers).toHaveLength(graph.barriers.length);
        expect(py).toContain("Blender 5.2");
        expect(py).toContain("build_plaza_polygon");
        expect(py).toContain("4096");
        expect(py).toContain("2730");
        expect(py).toContain("windows_mask");
        for (const season of ["spring", "summer", "autumn", "winter"]) {
          expect(py).toContain(`"${season}"`);
        }
      }
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  });

  it("validates 4K WebP plate dimensions and resolves CLI launch hashes cleanly", async () => {
    expect(initialAppUrl(["electron", "main.cjs"])).toBe(`${APP_ORIGIN}/index.html`);
    expect(initialAppUrl(["electron", "main.cjs", "--gallery"])).toBe(`${APP_ORIGIN}/index.html#gallery`);
    expect(initialAppUrl(["electron", "main.cjs", "--editor"])).toBe(`${APP_ORIGIN}/index.html#editor`);

    expect(parseWebpDimensions(makeSyntheticVp8xWebp(4096, 2730))).toEqual({ width: 4096, height: 2730 });
    expect(() => parseWebpDimensions(Buffer.from("not-webp"))).toThrow();

    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "guildmark-webp-"));
    try {
      const okBuf = makeSyntheticVp8xWebp(4096, 2730);
      for (const townId of TOWN_IDS) {
        await fsp.mkdir(path.join(tmp, townId), { recursive: true });
        for (const plate of TOWN_ART_PLATES) {
          await fsp.writeFile(path.join(tmp, townId, `${plate}.webp`), okBuf);
        }
      }
      expect(await verifyTownArtAssets(tmp)).toEqual({ ok: true, filesChecked: 10, missing: [], invalid: [] });

      await fsp.writeFile(path.join(tmp, "kronburg", "winter.webp"), makeSyntheticVp8xWebp(1920, 1080));
      await fsp.rm(path.join(tmp, "nebelsteg", "windows_mask.webp"));
      const report = await verifyTownArtAssets(tmp);
      expect(report.ok).toBe(false);
      expect(report.missing).toEqual(["nebelsteg/windows_mask.webp"]);
      expect(report.invalid).toEqual([
        { file: "kronburg/winter.webp", reason: "expected 4096x2730, got 1920x1080" },
      ]);
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true });
    }
  });
});
