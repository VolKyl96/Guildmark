#!/usr/bin/env node
/**
 * Electron Fuses hardening utility for Guildmark Setup packaging.
 * Supports pure Buffer wire patching (zero external deps offline) and optional @electron/fuses.
 */
import { promises as fsp } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FUSE_SENTINEL = "dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX";

export const FUSE_WIRE_INDICES = {
  runAsNode: 0,
  enableCookieEncryption: 1,
  enableNodeOptionsEnvironmentVariable: 2,
  enableNodeCliInspectArguments: 3,
  enableEmbeddedAsarIntegrityValidation: 4,
  onlyLoadAppFromAsar: 5,
};

export const GUILDMARK_FUSES = {
  runAsNode: false,
  enableCookieEncryption: true,
  enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false,
  enableEmbeddedAsarIntegrityValidation: true,
  onlyLoadAppFromAsar: true,
};

const MIN_WIRE_LENGTH = 6;
const BYTE_DISABLED = 0x30; // ASCII '0'
const BYTE_ENABLED = 0x31; // ASCII '1'

function locateWireHeader(buf) {
  const idx = buf.indexOf(FUSE_SENTINEL, 0, "latin1");
  if (idx < 0) throw new Error("Electron FuseV1 sentinel missing from binary");
  if (buf.indexOf(FUSE_SENTINEL, idx + FUSE_SENTINEL.length, "latin1") >= 0) {
    throw new Error("Duplicate Electron FuseV1 sentinel found in binary");
  }
  const versionOffset = idx + FUSE_SENTINEL.length;
  if (versionOffset + 2 >= buf.length) throw new Error("Truncated Electron FuseV1 header");
  const version = buf[versionOffset];
  const wireLength = buf[versionOffset + 1];
  if (version !== 1) throw new Error(`Unsupported Electron fuse schema version: ${version}`);
  if (wireLength < MIN_WIRE_LENGTH || versionOffset + 2 + wireLength > buf.length) {
    throw new Error(`Invalid Electron fuse wire length: ${wireLength}`);
  }
  return { wireOffset: versionOffset + 2, wireLength };
}

/** Reads the security fuses vector out of an Electron binary buffer. */
export function readFuseWire(binaryBuffer) {
  const { wireOffset } = locateWireHeader(binaryBuffer);
  const out = {};
  for (const [key, slot] of Object.entries(FUSE_WIRE_INDICES)) {
    const val = binaryBuffer[wireOffset + slot];
    if (val !== BYTE_DISABLED && val !== BYTE_ENABLED) {
      throw new Error(`Unexpected fuse byte at slot ${slot}: ${val}`);
    }
    out[key] = val === BYTE_ENABLED;
  }
  return out;
}

/** Returns a copy of `binaryBuffer` with `policy` applied to Electron's FuseV1 wire slots. */
export function applyFuseWire(binaryBuffer, policy = GUILDMARK_FUSES) {
  const patched = Buffer.from(binaryBuffer);
  const { wireOffset } = locateWireHeader(patched);
  for (const [key, slot] of Object.entries(FUSE_WIRE_INDICES)) {
    patched[wireOffset + slot] = policy[key] ? BYTE_ENABLED : BYTE_DISABLED;
  }
  return patched;
}

function resolvePackagedExecutable(context) {
  const productFilename = context.packager?.appInfo?.productFilename ?? "Guildmark";
  if (context.electronPlatformName === "win32") return path.join(context.appOutDir, `${productFilename}.exe`);
  if (context.electronPlatformName === "darwin") {
    return path.join(context.appOutDir, `${productFilename}.app`, "Contents", "MacOS", productFilename);
  }
  return path.join(context.appOutDir, productFilename.toLowerCase());
}

/** electron-builder `afterPack` hook: locks down Electron runtime fuses before signing/installer creation. */
export default async function afterPack(context) {
  const binaryPath = resolvePackagedExecutable(context);
  const raw = await fsp.readFile(binaryPath);
  const hardened = applyFuseWire(raw, GUILDMARK_FUSES);
  await fsp.writeFile(binaryPath, hardened);
  const applied = readFuseWire(hardened);
  console.log("[guildmark:fuses] locked down", binaryPath, applied);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--verify-config")) {
    const desktopDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
    const builderYml = await fsp.readFile(path.join(desktopDir, "electron-builder.yml"), "utf8");
    if (!builderYml.includes("asar: true") || !builderYml.includes("afterPack: ./scripts/fuses.mjs")) {
      throw new Error("electron-builder.yml is missing required ASAR or afterPack fuses configuration");
    }
    console.log("[guildmark:fuses] config verified:", JSON.stringify(GUILDMARK_FUSES));
  }
}
