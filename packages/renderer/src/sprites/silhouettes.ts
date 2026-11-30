import type { PlotSpot, Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK } from "../paint";

/** World-space anchors a building exposes to smoke, lights and highlights. */
export interface BuildingAnchors {
  readonly baseY: number;
  readonly windows: readonly Vec2[];
  readonly chimney: Vec2 | null;
}

const PLASTER = 0xdfcfab;
const STONE = 0xb4a993;
const TIMBER = 0x4e3622;
const TILE = 0x94452d;
const SLATE = 0x4d5560;
const THATCH = 0xa98a4e;

const outline = { width: 1.5, color: INK } as const;

function block(g: Graphics, x: number, baseY: number, w: number, h: number, color: number): void {
  g.rect(x - w / 2, baseY - h, w, h).fill(color).stroke(outline);
}

function gableRoof(g: Graphics, x: number, eaveY: number, w: number, rise: number, color: number, snow: number): void {
  g.poly([x - w / 2 - 7, eaveY, x, eaveY - rise, x + w / 2 + 7, eaveY]).fill(color).stroke(outline);
  for (const k of [0.3, 0.55, 0.78]) {
    const half = (w / 2 + 7) * (1 - k);
    g.moveTo(x - half, eaveY - rise * k).lineTo(x + half, eaveY - rise * k).stroke({ width: 1, color: INK, alpha: 0.35 });
  }
  if (snow > 0) {
    g.poly([x - w * 0.28, eaveY - rise * 0.5, x, eaveY - rise, x + w * 0.28, eaveY - rise * 0.5]).fill({ color: 0xf2f1ea, alpha: snow + 0.35 });
  }
}

function windowPane(g: Graphics, list: Vec2[], x: number, y: number): void {
  g.rect(x - 5, y - 7, 10, 14).fill(0x3a3128).stroke({ width: 1.5, color: TIMBER });
  g.moveTo(x, y - 7).lineTo(x, y + 7).moveTo(x - 5, y).lineTo(x + 5, y).stroke({ width: 1, color: PLASTER, alpha: 0.7 });
  list.push({ x, y });
}

function door(g: Graphics, x: number, baseY: number): void {
  g.roundRect(x - 7, baseY - 20, 14, 20, 6).fill(TIMBER).stroke(outline);
  g.circle(x + 3, baseY - 9, 1.4).fill(GOLD_LEAF);
}

function timberFrame(g: Graphics, x: number, baseY: number, w: number, h: number): void {
  const left = x - w / 2;
  for (let i = 0; i <= 4; i++) {
    g.moveTo(left + (w * i) / 4, baseY - h).lineTo(left + (w * i) / 4, baseY);
  }
  g.moveTo(left, baseY - h / 2).lineTo(left + w, baseY - h / 2);
  g.moveTo(left, baseY).lineTo(left + w / 4, baseY - h / 2);
  g.moveTo(left + w, baseY).lineTo(left + (w * 3) / 4, baseY - h / 2);
  g.stroke({ width: 2.5, color: TIMBER });
}

function chimneyStack(g: Graphics, x: number, topY: number, h: number): Vec2 {
  g.rect(x - 6, topY, 12, h).fill(0x8b5a45).stroke(outline);
  g.rect(x - 8, topY - 4, 16, 5).fill(STONE).stroke(outline);
  return { x, y: topY - 6 };
}

function spire(g: Graphics, x: number, baseY: number, w: number, h: number, cap: number, color: number): void {
  block(g, x, baseY, w, h, STONE);
  g.poly([x - w / 2 - 3, baseY - h, x, baseY - h - cap, x + w / 2 + 3, baseY - h]).fill(color).stroke(outline);
  g.moveTo(x, baseY - h - cap).lineTo(x, baseY - h - cap - 14).stroke({ width: 2, color: GOLD_LEAF });
}

function civic(g: Graphics, plot: PlotSpot, baseY: number, windows: Vec2[], snow: number): void {
  const x = plot.center.x;
  const w = plot.size.w;
  if (plot.id === "plot_cathedral") {
    block(g, x + 18, baseY, w * 0.68, 66, STONE);
    gableRoof(g, x + 18, baseY - 66, w * 0.68, 52, SLATE, snow);
    spire(g, x - w * 0.32, baseY, 38, 112, 76, SLATE);
    g.moveTo(x - w * 0.32 - 7, baseY - 196).lineTo(x - w * 0.32 + 7, baseY - 196).stroke({ width: 2, color: GOLD_LEAF });
    g.circle(x + 18, baseY - 80, 13).fill(0x3a3128).stroke({ width: 2, color: GOLD_LEAF });
    windows.push({ x: x + 18, y: baseY - 80 }, { x: x - w * 0.32, y: baseY - 82 });
    for (const dx of [-14, 18, 50]) windowPane(g, windows, x + dx, baseY - 36);
    door(g, x - w * 0.32, baseY);
    return;
  }
  if (plot.id === "plot_magistrat") {
    block(g, x, baseY, w * 0.82, 56, PLASTER);
    gableRoof(g, x, baseY - 56, w * 0.82, 34, TILE, snow);
    spire(g, x, baseY - 48, 30, 62, 44, TILE);
    g.circle(x, baseY - 92, 9).fill(PLASTER).stroke(outline);
    g.moveTo(x, baseY - 92).lineTo(x, baseY - 98).moveTo(x, baseY - 92).lineTo(x + 5, baseY - 92).stroke(outline);
    for (const dx of [-46, -23, 23, 46]) windowPane(g, windows, x + dx, baseY - 34);
    door(g, x, baseY);
    return;
  }
  if (plot.id === "plot_wharf_store") {
    for (const [dx, h] of [[-40, 44], [34, 56]] as const) {
      block(g, x + dx, baseY, 62, h, 0x8a6a48);
      gableRoof(g, x + dx, baseY - h, 62, 28, 0x5c4a3a, snow);
      windowPane(g, windows, x + dx, baseY - h + 16);
      door(g, x + dx, baseY);
    }
    return;
  }
  // Guildhall: stepped gable with gilded finials.
  block(g, x, baseY, w * 0.78, 64, PLASTER);
  for (let i = 0; i < 4; i++) {
    const sw = w * 0.78 - i * 26;
    block(g, x, baseY - 64 - i * 13, sw, 13, STONE);
    g.circle(x - sw / 2, baseY - 80 - i * 13, 2.5).fill(GOLD_LEAF);
    g.circle(x + sw / 2, baseY - 80 - i * 13, 2.5).fill(GOLD_LEAF);
  }
  for (const dx of [-34, 0, 34]) windowPane(g, windows, x + dx, baseY - 42);
  door(g, x, baseY);
}

/** Draws the silhouette for a plot into `g` using world coordinates. */
export function drawBuilding(g: Graphics, plot: PlotSpot, roofSnow: number): BuildingAnchors {
  const { x, y } = plot.center;
  const baseY = y + 8;
  const windows: Vec2[] = [];
  let chimney: Vec2 | null = null;
  g.ellipse(x + 8, baseY + 2, plot.size.w * 0.42, 9).fill({ color: INK, alpha: 0.22 });

  switch (plot.kind) {
    case "civic":
      civic(g, plot, baseY, windows, roofSnow);
      break;
    case "manor": {
      const w = plot.size.w * 0.74;
      chimney = chimneyStack(g, x + w * 0.28, baseY - 82, 30);
      block(g, x, baseY, w, 24, STONE);
      block(g, x, baseY - 24, w + 6, 30, PLASTER);
      timberFrame(g, x, baseY - 24, w + 6, 30);
      gableRoof(g, x, baseY - 54, w + 6, 36, SLATE, roofSnow);
      for (const dx of [-w * 0.3, w * 0.3]) {
        windowPane(g, windows, x + dx, baseY - 39);
        windowPane(g, windows, x + dx, baseY - 13);
      }
      door(g, x, baseY);
      break;
    }
    case "tavern": {
      const w = plot.size.w * 0.78;
      chimney = chimneyStack(g, x - w * 0.3, baseY - 86, 32);
      block(g, x, baseY, w, 54, PLASTER);
      timberFrame(g, x, baseY, w, 54);
      gableRoof(g, x, baseY - 54, w, 38, TILE, roofSnow);
      for (const dx of [-34, -12, 12, 34]) windowPane(g, windows, x + dx, baseY - 38);
      door(g, x, baseY);
      // Hanging golden-wain sign.
      g.moveTo(x + w / 2, baseY - 46).lineTo(x + w / 2 + 22, baseY - 46).stroke({ width: 2, color: TIMBER });
      g.roundRect(x + w / 2 + 8, baseY - 44, 20, 16, 3).fill(TIMBER).stroke(outline);
      g.circle(x + w / 2 + 18, baseY - 36, 5).stroke({ width: 2, color: GOLD_LEAF });
      break;
    }
    case "resource": {
      if (plot.id === "plot_ne_mine") {
        g.poly([x - 70, baseY, x - 46, baseY - 52, x - 4, baseY - 74, x + 38, baseY - 56, x + 70, baseY])
          .fill(0x857b6c)
          .stroke(outline);
        g.roundRect(x - 20, baseY - 36, 40, 36, 12).fill(0x17110d);
        g.moveTo(x - 22, baseY).lineTo(x - 22, baseY - 34).lineTo(x + 22, baseY - 34).lineTo(x + 22, baseY).stroke({ width: 5, color: TIMBER });
        windows.push({ x, y: baseY - 16 });
      } else {
        block(g, x - 16, baseY, 76, 34, 0x8a6a48);
        gableRoof(g, x - 16, baseY - 34, 76, 30, THATCH, roofSnow);
        door(g, x - 16, baseY);
        windowPane(g, windows, x + 6, baseY - 20);
        for (const dx of [40, 58]) {
          g.ellipse(x + dx, baseY - 9, 8, 11).fill(THATCH).stroke(outline);
          g.circle(x + dx, baseY - 5, 2).fill(INK);
        }
      }
      break;
    }
    case "workshop": {
      const w = plot.size.w * 0.62;
      chimney = chimneyStack(g, x + w * 0.3, baseY - 84, 34);
      block(g, x, baseY, w, 44, PLASTER);
      timberFrame(g, x, baseY, w, 44);
      gableRoof(g, x, baseY - 44, w, 38, plot.defaultWorkshopType === "farmstead" ? THATCH : TILE, roofSnow);
      for (const dx of [-w * 0.3, w * 0.3]) windowPane(g, windows, x + dx, baseY - 24);
      door(g, x, baseY);
      break;
    }
  }
  return { baseY, windows, chimney };
}
