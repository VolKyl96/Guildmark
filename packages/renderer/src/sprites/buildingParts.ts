/** Shared architectural primitives, in world coordinates. */
import type { Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK } from "../paint";

export const PLASTER = 0xdfcfab;
export const STONE = 0xb4a993;
export const TIMBER = 0x4e3622;
export const TILE = 0x94452d;
export const SLATE = 0x4d5560;
export const THATCH = 0xa98a4e;

export const outline = { width: 1.5, color: INK } as const;

export function block(g: Graphics, x: number, baseY: number, w: number, h: number, color: number): void {
  g.rect(x - w / 2, baseY - h, w, h).fill(color).stroke(outline);
}

export function gableRoof(g: Graphics, x: number, eaveY: number, w: number, rise: number, color: number, snow: number): void {
  g.poly([x - w / 2 - 7, eaveY, x, eaveY - rise, x + w / 2 + 7, eaveY]).fill(color).stroke(outline);
  for (const k of [0.3, 0.55, 0.78]) {
    const half = (w / 2 + 7) * (1 - k);
    g.moveTo(x - half, eaveY - rise * k).lineTo(x + half, eaveY - rise * k).stroke({ width: 1, color: INK, alpha: 0.35 });
  }
  if (snow > 0) {
    g.poly([x - w * 0.28, eaveY - rise * 0.5, x, eaveY - rise, x + w * 0.28, eaveY - rise * 0.5]).fill({ color: 0xf2f1ea, alpha: snow + 0.35 });
  }
}

export function windowPane(g: Graphics, list: Vec2[], x: number, y: number): void {
  g.rect(x - 5, y - 7, 10, 14).fill(0x3a3128).stroke({ width: 1.5, color: TIMBER });
  g.moveTo(x, y - 7).lineTo(x, y + 7).moveTo(x - 5, y).lineTo(x + 5, y).stroke({ width: 1, color: PLASTER, alpha: 0.7 });
  list.push({ x, y });
}

export function door(g: Graphics, x: number, baseY: number): void {
  g.roundRect(x - 7, baseY - 20, 14, 20, 6).fill(TIMBER).stroke(outline);
  g.circle(x + 3, baseY - 9, 1.4).fill(GOLD_LEAF);
}

export function timberFrame(g: Graphics, x: number, baseY: number, w: number, h: number): void {
  const left = x - w / 2;
  for (let i = 0; i <= 4; i++) {
    g.moveTo(left + (w * i) / 4, baseY - h).lineTo(left + (w * i) / 4, baseY);
  }
  g.moveTo(left, baseY - h / 2).lineTo(left + w, baseY - h / 2);
  g.moveTo(left, baseY).lineTo(left + w / 4, baseY - h / 2);
  g.moveTo(left + w, baseY).lineTo(left + (w * 3) / 4, baseY - h / 2);
  g.stroke({ width: 2.5, color: TIMBER });
}

export function chimneyStack(g: Graphics, x: number, topY: number, h: number): Vec2 {
  g.rect(x - 6, topY, 12, h).fill(0x8b5a45).stroke(outline);
  g.rect(x - 8, topY - 4, 16, 5).fill(STONE).stroke(outline);
  return { x, y: topY - 6 };
}

export function spire(g: Graphics, x: number, baseY: number, w: number, h: number, cap: number, color: number): void {
  block(g, x, baseY, w, h, STONE);
  g.poly([x - w / 2 - 3, baseY - h, x, baseY - h - cap, x + w / 2 + 3, baseY - h]).fill(color).stroke(outline);
  g.moveTo(x, baseY - h - cap).lineTo(x, baseY - h - cap - 14).stroke({ width: 2, color: GOLD_LEAF });
}
