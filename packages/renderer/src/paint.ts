import { polylineLength, roll, slicePolylineByArc, type Season, type Vec2 } from "@guildmark/core";
import type { Graphics, StrokeStyle } from "pixi.js";

export const INK = 0x2b2018;
export const PARCHMENT = 0xefe4cc;
export const GOLD_LEAF = 0xc9a24a;
export const VERMILION = 0xa8351f;

export interface SeasonPalette {
  readonly ground: number;
  readonly plateau: number;
  readonly meadow: number;
  readonly suburb: number;
  readonly field: number;
  readonly fieldRidge: number;
  readonly foliage: number;
  readonly foliageDeep: number;
  readonly roofSnow: number;
}

export const SEASON_PALETTES: Readonly<Record<Season, SeasonPalette>> = {
  spring: { ground: 0xc8bd92, plateau: 0xc9bea6, meadow: 0x9fae72, suburb: 0xb59b75, field: 0xb6b565, fieldRidge: 0x8a9447, foliage: 0x7f9a55, foliageDeep: 0x57713c, roofSnow: 0 },
  summer: { ground: 0xcab886, plateau: 0xcbbd9f, meadow: 0x96a362, suburb: 0xb89868, field: 0xd2ad52, fieldRidge: 0xa8853a, foliage: 0x647f40, foliageDeep: 0x435a2d, roofSnow: 0 },
  autumn: { ground: 0xc4ab7e, plateau: 0xc2b298, meadow: 0xa8985a, suburb: 0xab8a60, field: 0xbd8c42, fieldRidge: 0x8f642e, foliage: 0xb4722f, foliageDeep: 0x854523, roofSnow: 0 },
  winter: { ground: 0xd5d2c6, plateau: 0xd8d6cd, meadow: 0xc3c8bb, suburb: 0xbcb2a0, field: 0xcfc9b4, fieldRidge: 0xa39c86, foliage: 0x8d9689, foliageDeep: 0x5d675d, roofSnow: 0.55 },
};

/** Stable decorative jitter in [0, 1): the scatter never changes between redraws. */
export function jitter(scope: string, index: number): number {
  return roll(`decor:${scope}:${index}`);
}

export function parseHex(hex: string, fallback: number): number {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex.slice(1), 16) : fallback;
}

export function polyline(g: Graphics, pts: readonly Vec2[], style: StrokeStyle): void {
  if (pts.length < 2) return;
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.stroke(style);
}

export function dashedPolyline(
  g: Graphics,
  pts: readonly Vec2[],
  dash: number,
  gap: number,
  style: StrokeStyle,
  phasePx = 0
): void {
  const total = polylineLength(pts);
  const period = dash + gap;
  for (let at = (phasePx % period) - period; at < total; at += period) {
    const from = Math.max(0, at);
    const to = Math.min(total, at + dash);
    if (to - from > 0.5) polyline(g, slicePolylineByArc(pts, from, to), style);
  }
}

/** Evenly spaced points along a polyline with the local unit tangent. */
export function walkPolyline(
  pts: readonly Vec2[],
  spacing: number,
  visit: (point: Vec2, tangent: Vec2, index: number) => void
): void {
  let carry = spacing / 2;
  let index = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-6) continue;
    const tangent = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    for (; carry <= len; carry += spacing) {
      visit({ x: a.x + tangent.x * carry, y: a.y + tangent.y * carry }, tangent, index++);
    }
    carry -= len;
  }
}
