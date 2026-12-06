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
import { exportTownBlenderBundle } from "../../../tools/art-pipeline/exportTownToBlender.mjs";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeMockElectronBinary(initialWire = "10110001") {
  const prefix = Buffer.alloc(64, 0x90);
  const sentinel = Buffer.from(FUSE_SENTINEL, "latin1");
  const header = Buffer.from([1, initialWire.length]);
  const wire = Buffer.from(initialWire, "ascii");
  const suffix = Buffer.alloc(64, 0xcc);
  return Buffer.concat([prefix, sentinel, header, wire, suffix]);
}

describe("Guildmark Setup electron-builder config, Electron Fuses, and Blender exporter", () => {
  it("ships complete Windows NSIS installer config matching UI resources and protocol association", async () => {
    const yml = await fsp.readFile(path.join(desktopDir, "electron-builder.yml"), "utf8");
    expect(yml).toContain("productName: Guildmark");
    expect(yml).toContain("asar: true");
    expect(yml).toContain("from: ../ui/dist");
    expect(yml).toContain("to: ui");
    expect(yml).toContain("- guildmark");
    expect(yml).toContain("afterPack: ./scripts/fuses.mjs");
    expect(yml).toContain("${productName} Setup ${version}.${ext}");

    const iconStat = await fsp.stat(path.join(desktopDir, "build", "icon.svg"));
    expect(iconStat.size).toBeGreaterThan(100);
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

  it("exports matching NavGraph manifests and Blender 5.2 builder scripts for Kronburg and Nebelsteg", async () => {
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
});
