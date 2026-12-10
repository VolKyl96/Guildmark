#!/usr/bin/env node
/**
 * Generates deterministic PNG (256x256) and multi-resolution Windows ICO (256, 64, 32, 16)
 * heraldic application icons matching `packages/desktop/build/icon.svg` using pure Node.
 */
import { promises as fsp } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

export const ICON_SIZES = [256, 64, 32, 16];

const BG_OBS = [0x17, 0x13, 0x10];
const GOLD = [0xc9, 0xa2, 0x4a];
const GOLD_BRIGHT = [0xf0, 0xd5, 0x8a];
const CRIMSON = [0x7a, 0x1f, 0x1a];

const STAR_POLY = [
  [128, 66],
  [146, 112],
  [194, 112],
  [155, 140],
  [170, 186],
  [128, 158],
  [86, 186],
  [101, 140],
  [62, 112],
  [110, 112],
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** Encodes raw RGBA pixels into a standard 32-bit PNG buffer. */
export function encodeRgbaPng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Encodes PNG-compressed icon frames into a Windows `.ico` container. */
export function encodePngIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  const dir = Buffer.alloc(frames.length * 16);
  let offset = header.length + dir.length;
  for (let i = 0; i < frames.length; i++) {
    const { size, png } = frames[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size;
    dir[base + 1] = size >= 256 ? 0 : size;
    dir[base + 2] = 0;
    dir[base + 3] = 0;
    dir.writeUInt16LE(1, base + 4);
    dir.writeUInt16LE(32, base + 6);
    dir.writeUInt32LE(png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += png.length;
  }
  return Buffer.concat([header, dir, ...frames.map((f) => f.png)]);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function sdPolygon(px, py, poly) {
  let minD = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    minD = Math.min(minD, distToSegment(px, py, poly[j][0], poly[j][1], poly[i][0], poly[i][1]));
  }
  return pointInPolygon(px, py, poly) ? -minD : minD;
}

function shieldHalfWidthAtY(y) {
  if (y < 38 || y > 228) return -1;
  if (y <= 132) return 76;
  const u = (y - 132) / (228 - 132);
  // Smooth heraldic shield taper down to (128, 228)
  return 76 * Math.pow(Math.max(0, 1 - u * u), 0.78);
}

const SHIELD_SAMPLE_POLY = (() => {
  const right = [[204, 38], [204, 132]];
  for (let y = 136; y <= 228; y += 4) right.push([128 + shieldHalfWidthAtY(y), y]);
  const left = [];
  for (let y = 224; y >= 132; y -= 4) left.push([128 - shieldHalfWidthAtY(y), y]);
  left.push([52, 38]);
  return [...right, ...left];
})();

function blend(dst, src, alpha) {
  const inv = 1 - alpha;
  return [dst[0] * inv + src[0] * alpha, dst[1] * inv + src[1] * alpha, dst[2] * inv + src[2] * alpha];
}

function sampleSvg256(x, y) {
  const bgDist = sdRoundedBox(x, y, 128, 128, 128, 128, 36);
  if (bgDist > 0.5) return [0, 0, 0, 0];
  let rgb = [...BG_OBS];

  const frameDist = Math.abs(sdRoundedBox(x, y, 128, 128, 118, 118, 28));
  if (frameDist < 2.2) rgb = blend(rgb, GOLD, 0.72 * Math.max(0, Math.min(1, 2.2 - frameDist)));

  const shieldDist = sdPolygon(x, y, SHIELD_SAMPLE_POLY);
  if (shieldDist < 4.5) {
    if (shieldDist <= -3.5) rgb = [...CRIMSON];
    else if (shieldDist <= 4.0) rgb = [...GOLD_BRIGHT];
    else rgb = blend(rgb, GOLD_BRIGHT, Math.max(0, 4.5 - shieldDist));
  }

  const starDist = sdPolygon(x, y, STAR_POLY);
  if (starDist <= 1.8) {
    rgb = starDist <= -1.2 ? [...GOLD] : [...BG_OBS];
  }

  const medDist = Math.hypot(x - 128, y - 128);
  if (medDist <= 15.8) {
    rgb = medDist <= 12.5 ? [...BG_OBS] : [...GOLD_BRIGHT];
  }

  const edgeAlpha = Math.max(0, Math.min(1, 0.5 - bgDist));
  return [rgb[0], rgb[1], rgb[2], edgeAlpha * 255];
}

/** Renders the Guildmark heraldic icon at `size x size` RGBA with 4x4 supersampling. */
export function renderHeraldicIconRgba(size) {
  const out = Buffer.alloc(size * size * 4);
  const sub = 4;
  const invSamples = 1 / (sub * sub);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const ux = ((px + (sx + 0.5) / sub) / size) * 256;
          const uy = ((py + (sy + 0.5) / sub) / size) * 256;
          const [sr, sg, sb, sa] = sampleSvg256(ux, uy);
          r += sr;
          g += sg;
          b += sb;
          a += sa;
        }
      }
      const idx = (py * size + px) * 4;
      out[idx] = Math.round(r * invSamples);
      out[idx + 1] = Math.round(g * invSamples);
      out[idx + 2] = Math.round(b * invSamples);
      out[idx + 3] = Math.round(a * invSamples);
    }
  }
  return out;
}

/** Writes `icon.png` (256x256) and `icon.ico` (256, 64, 32, 16) into `buildDir`. */
export async function writeDesktopAppIcons(buildDir) {
  await fsp.mkdir(buildDir, { recursive: true });
  const frames = ICON_SIZES.map((size) => ({
    size,
    png: encodeRgbaPng(size, size, renderHeraldicIconRgba(size)),
  }));
  const pngPath = path.join(buildDir, "icon.png");
  const icoPath = path.join(buildDir, "icon.ico");
  await Promise.all([fsp.writeFile(pngPath, frames[0].png), fsp.writeFile(icoPath, encodePngIco(frames))]);
  return { pngPath, icoPath, sizes: ICON_SIZES };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
  const buildDir = path.join(root, "packages", "desktop", "build");
  const result = await writeDesktopAppIcons(buildDir);
  console.log(`[art:icon] generated ${path.relative(root, result.pngPath)} & ${path.relative(root, result.icoPath)}`);
}
