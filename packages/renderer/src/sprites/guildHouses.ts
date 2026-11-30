/** One recognizable silhouette per enterprise kind. */
import type { PlotSpot, Vec2, WorkshopKind } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK } from "../paint";
import { block, chimneyStack, door, gableRoof, outline, PLASTER, SLATE, STONE, THATCH, TILE, TIMBER, timberFrame, windowPane } from "./buildingParts";

type HouseDraw = (g: Graphics, x: number, baseY: number, plotW: number, windows: Vec2[], snow: number) => Vec2 | null;

/** Plastered, timber-framed craft house shared by several trades. */
function craftHouse(g: Graphics, x: number, baseY: number, w: number, roof: number, windows: Vec2[], snow: number): Vec2 {
  const chimney = chimneyStack(g, x + w * 0.3, baseY - 84, 34);
  block(g, x, baseY, w, 44, PLASTER);
  timberFrame(g, x, baseY, w, 44);
  gableRoof(g, x, baseY - 44, w, 38, roof, snow);
  for (const dx of [-w * 0.3, w * 0.3]) windowPane(g, windows, x + dx, baseY - 24);
  door(g, x, baseY);
  return chimney;
}

function barrel(g: Graphics, x: number, baseY: number, r: number): void {
  g.roundRect(x - r, baseY - r * 2.4, r * 2, r * 2.4, r * 0.7).fill(0x8f5f2c).stroke(outline);
  g.moveTo(x - r, baseY - r * 1.7).lineTo(x + r, baseY - r * 1.7).moveTo(x - r, baseY - r * 0.7).lineTo(x + r, baseY - r * 0.7).stroke(outline);
}

const HOUSES: Readonly<Record<WorkshopKind, HouseDraw>> = {
  bakery: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.58;
    const chimney = craftHouse(g, x, baseY, w, TILE, windows, snow);
    // Domed brick oven annex.
    g.roundRect(x - w / 2 - 26, baseY - 28, 28, 28, 13).fill(0xa8603f).stroke(outline);
    g.roundRect(x - w / 2 - 18, baseY - 14, 12, 14, 5).fill(0xff9a3c).stroke(outline);
    return chimney;
  },
  smithy: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.62;
    const chimney = chimneyStack(g, x - w * 0.28, baseY - 96, 52);
    block(g, x, baseY, w, 40, STONE);
    gableRoof(g, x, baseY - 40, w, 30, SLATE, snow);
    g.roundRect(x - w * 0.4, baseY - 30, w * 0.38, 30, 10).fill(0x1d140e).stroke(outline);
    g.ellipse(x - w * 0.21, baseY - 8, 9, 5).fill(0xff7a2a);
    g.poly([x - w * 0.05, baseY - 12, x + 12, baseY - 12, x + 7, baseY - 8, x + 7, baseY, x + 1, baseY, x + 1, baseY - 8]).fill(0x4a4e55).stroke(outline);
    windowPane(g, windows, x + w * 0.32, baseY - 22);
    return chimney;
  },
  brewery: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.56;
    const chimney = craftHouse(g, x, baseY, w, 0x7a5a2c, windows, snow);
    barrel(g, x - w / 2 - 14, baseY, 12);
    barrel(g, x + w / 2 + 11, baseY, 8);
    return chimney;
  },
  weavery: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.56;
    const chimney = craftHouse(g, x, baseY, w, 0x7a3d62, windows, snow);
    // Dyed cloth drying on a line.
    const left = x - w / 2 - 34;
    g.moveTo(left, baseY).lineTo(left, baseY - 38).lineTo(x - w / 2, baseY - 38).stroke({ width: 2, color: TIMBER });
    [0x8e3350, 0x33518e, 0xc9a24a].forEach((c, i) => g.rect(left + 3 + i * 10, baseY - 37, 8, 24).fill(c).stroke(outline));
    return chimney;
  },
  trading_house: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.6;
    const chimney = chimneyStack(g, x - w * 0.34, baseY - 98, 34);
    block(g, x, baseY, w, 28, STONE);
    block(g, x, baseY - 28, w, 36, PLASTER);
    timberFrame(g, x, baseY - 28, w, 36);
    gableRoof(g, x, baseY - 64, w, 34, 0x2f5d6b, snow);
    for (const dx of [-w * 0.3, 0, w * 0.3]) windowPane(g, windows, x + dx, baseY - 46);
    door(g, x, baseY);
    // Loading hoist with a hanging bale.
    g.moveTo(x + w / 2, baseY - 60).lineTo(x + w / 2 + 22, baseY - 60).lineTo(x + w / 2 + 22, baseY - 34).stroke({ width: 2.5, color: TIMBER });
    g.rect(x + w / 2 + 14, baseY - 34, 16, 13).fill(0xa9814f).stroke(outline);
    return chimney;
  },
  farmstead: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.68;
    const chimney = chimneyStack(g, x + w * 0.34, baseY - 70, 30);
    block(g, x, baseY, w, 34, 0x8a6a48);
    gableRoof(g, x, baseY - 34, w, 40, THATCH, snow);
    g.rect(x - 15, baseY - 28, 30, 28).fill(TIMBER).stroke(outline);
    g.moveTo(x - 15, baseY - 28).lineTo(x + 15, baseY).moveTo(x + 15, baseY - 28).lineTo(x - 15, baseY).stroke({ width: 2, color: THATCH });
    windowPane(g, windows, x + w * 0.32, baseY - 18);
    for (const dx of [-w / 2 - 12, -w / 2 - 26]) {
      g.poly([x + dx - 8, baseY, x + dx - 2, baseY - 14, x + dx - 7, baseY - 22, x + dx + 7, baseY - 22, x + dx + 2, baseY - 14, x + dx + 8, baseY]).fill(0xd6b45c).stroke(outline);
    }
    return chimney;
  },
  pasture: (g, x, baseY, _plotW, windows, snow) => {
    // Thatched fold and skep beehives.
    block(g, x - 16, baseY, 76, 34, 0x8a6a48);
    gableRoof(g, x - 16, baseY - 34, 76, 30, THATCH, snow);
    door(g, x - 16, baseY);
    windowPane(g, windows, x + 6, baseY - 20);
    for (const dx of [38, 56]) {
      g.roundRect(x + dx - 8, baseY - 22, 16, 22, 8).fill(THATCH).stroke(outline);
      for (const y of [-15, -9]) g.moveTo(x + dx - 8, baseY + y).lineTo(x + dx + 8, baseY + y).stroke({ width: 1, color: INK, alpha: 0.5 });
      g.circle(x + dx, baseY - 4, 2).fill(INK);
    }
    return null;
  },
  mine: (g, x, baseY, plotW, windows, _snow) => {
    const half = plotW * 0.48;
    g.poly([x - half, baseY, x - half * 0.66, baseY - 52, x - 4, baseY - 74, x + half * 0.54, baseY - 56, x + half, baseY])
      .fill(0x857b6c)
      .stroke(outline);
    g.roundRect(x - 20, baseY - 36, 40, 36, 12).fill(0x17110d);
    g.moveTo(x - 22, baseY).lineTo(x - 22, baseY - 34).lineTo(x + 22, baseY - 34).lineTo(x + 22, baseY).stroke({ width: 5, color: TIMBER });
    // Ore cart on its rails.
    g.moveTo(x + 14, baseY + 3).lineTo(x + 56, baseY + 3).stroke({ width: 2, color: INK });
    g.poly([x + 28, baseY - 14, x + 50, baseY - 14, x + 46, baseY - 3, x + 32, baseY - 3]).fill(TIMBER).stroke(outline);
    g.poly([x + 30, baseY - 14, x + 36, baseY - 21, x + 42, baseY - 17, x + 48, baseY - 14]).fill(0x6b5a4c).stroke(outline);
    for (const dx of [34, 44]) g.circle(x + dx, baseY, 3.5).fill(INK);
    windows.push({ x, y: baseY - 16 });
    return null;
  },
  tavern: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.78;
    const chimney = chimneyStack(g, x - w * 0.3, baseY - 86, 32);
    block(g, x, baseY, w, 54, PLASTER);
    timberFrame(g, x, baseY, w, 54);
    gableRoof(g, x, baseY - 54, w, 38, TILE, snow);
    for (const k of [-0.34, -0.14, 0.14, 0.34]) windowPane(g, windows, x + w * k, baseY - 38);
    door(g, x, baseY);
    // Hanging golden-wain sign.
    g.moveTo(x + w / 2, baseY - 46).lineTo(x + w / 2 + 22, baseY - 46).stroke({ width: 2, color: TIMBER });
    g.roundRect(x + w / 2 + 8, baseY - 44, 20, 16, 3).fill(TIMBER).stroke(outline);
    g.circle(x + w / 2 + 18, baseY - 36, 5).stroke({ width: 2, color: GOLD_LEAF });
    return chimney;
  },
  apothecary: (g, x, baseY, plotW, windows, snow) => {
    const w = plotW * 0.54;
    const chimney = chimneyStack(g, x - w * 0.3, baseY - 92, 40);
    block(g, x, baseY, w, 46, PLASTER);
    timberFrame(g, x, baseY, w, 46);
    gableRoof(g, x, baseY - 46, w, 46, 0x3f6b48, snow);
    for (const dx of [-w * 0.3, w * 0.3]) windowPane(g, windows, x + dx, baseY - 28);
    door(g, x, baseY);
    // Drying herb bunches under the eaves.
    for (const dx of [-14, 0, 14]) g.poly([x + dx, baseY - 45, x + dx - 4, baseY - 34, x + dx + 4, baseY - 34]).fill(0x6f8a45).stroke(outline);
    // Hanging mortar-and-pestle sign.
    const sx = x + w / 2 + 18;
    g.moveTo(x + w / 2, baseY - 46).lineTo(sx + 8, baseY - 46).stroke({ width: 2, color: TIMBER });
    g.moveTo(sx + 2, baseY - 34).lineTo(sx + 11, baseY - 45).stroke({ width: 3, color: GOLD_LEAF });
    g.poly([sx - 10, baseY - 36, sx + 10, baseY - 36, sx + 5, baseY - 24, sx - 5, baseY - 24]).fill(GOLD_LEAF).stroke(outline);
    return chimney;
  },
};

export function drawGuildHouse(
  g: Graphics,
  kind: WorkshopKind,
  plot: PlotSpot,
  baseY: number,
  windows: Vec2[],
  snow: number
): Vec2 | null {
  return HOUSES[kind](g, plot.center.x, baseY, plot.size.w, windows, snow);
}
