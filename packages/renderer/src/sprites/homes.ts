/** The four family homestead tiers and the wear that shows neglect. */
import { SOUND_HOME_CONDITION, type HomeLevel, type PlotSpot, type Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK } from "../paint";
import { block, chimneyStack, door, gableRoof, outline, PLASTER, SLATE, spire, STONE, THATCH, TILE, TIMBER, timberFrame, windowPane } from "./buildingParts";

interface HomeShell {
  readonly chimney: Vec2;
  /** Main wall and roof extents, for wear patches. */
  readonly w: number;
  readonly eaveY: number;
  readonly rise: number;
}

type HomeDraw = (g: Graphics, x: number, baseY: number, plotW: number, windows: Vec2[], snow: number) => HomeShell;

const cottage: HomeDraw = (g, x, baseY, plotW, windows, snow) => {
  const w = plotW * 0.54;
  const chimney = chimneyStack(g, x + w * 0.3, baseY - 52, 20);
  block(g, x, baseY, w, 28, 0xc4a87c);
  // Wattle weave.
  for (let y = baseY - 22; y < baseY; y += 7) g.moveTo(x - w / 2, y).lineTo(x + w / 2, y);
  for (const k of [-0.5, 0, 0.5]) g.moveTo(x + w * k, baseY - 28).lineTo(x + w * k, baseY);
  g.stroke({ width: 1.4, color: TIMBER, alpha: 0.7 });
  gableRoof(g, x, baseY - 28, w + 6, 30, THATCH, snow);
  windowPane(g, windows, x + w * 0.26, baseY - 14);
  door(g, x - w * 0.18, baseY);
  return { chimney, w, eaveY: baseY - 28, rise: 30 };
};

const timbered: HomeDraw = (g, x, baseY, plotW, windows, snow) => {
  const w = plotW * 0.68;
  const chimney = chimneyStack(g, x + w * 0.3, baseY - 82, 30);
  block(g, x, baseY, w, 24, STONE);
  block(g, x, baseY - 24, w + 6, 30, PLASTER);
  timberFrame(g, x, baseY - 24, w + 6, 30);
  gableRoof(g, x, baseY - 54, w + 6, 36, SLATE, snow);
  for (const dx of [-w * 0.26, w * 0.26]) windowPane(g, windows, x + dx, baseY - 39);
  door(g, x, baseY);
  return { chimney, w, eaveY: baseY - 54, rise: 36 };
};

const townhouse: HomeDraw = (g, x, baseY, plotW, windows, snow) => {
  const w = plotW * 0.66;
  const chimney = chimneyStack(g, x + w * 0.4, baseY - 98, 36);
  block(g, x, baseY, w, 28, STONE);
  block(g, x, baseY - 28, w, 42, PLASTER);
  // Stepped gable.
  for (let i = 0; i < 4; i++) block(g, x, baseY - 70 - i * 10, w - i * (w / 4.4), 10, i % 2 === 0 ? STONE : PLASTER);
  g.circle(x, baseY - 114, 4).fill(GOLD_LEAF).stroke(outline);
  g.moveTo(x, baseY - 118).lineTo(x, baseY - 128).stroke({ width: 2, color: GOLD_LEAF });
  if (snow > 0) g.rect(x - w / 2, baseY - 73, w, 4).fill({ color: 0xf2f1ea, alpha: snow + 0.35 });
  for (const dx of [-w * 0.24, w * 0.24]) {
    windowPane(g, windows, x + dx, baseY - 56);
    windowPane(g, windows, x + dx, baseY - 17);
  }
  door(g, x, baseY);
  return { chimney, w, eaveY: baseY - 70, rise: 36 };
};

const manor: HomeDraw = (g, x, baseY, plotW, windows, snow) => {
  const w = plotW * 0.8;
  const chimney = chimneyStack(g, x + w * 0.2, baseY - 104, 36);
  spire(g, x - w * 0.52, baseY, 24, 86, 36, SLATE);
  windowPane(g, windows, x - w * 0.52, baseY - 66);
  block(g, x + 4, baseY, w, 66, STONE);
  g.rect(x + 4 - w / 2, baseY - 35, w, 4).fill(PLASTER).stroke(outline);
  gableRoof(g, x + 4, baseY - 66, w, 38, TILE, snow);
  windowPane(g, windows, x + 4, baseY - 76);
  for (const dx of [-w * 0.3, -w * 0.1, w * 0.18, w * 0.38]) windowPane(g, windows, x + dx, baseY - 50);
  for (const dx of [-w * 0.24, w * 0.32]) windowPane(g, windows, x + dx, baseY - 16);
  door(g, x + 4, baseY);
  // Courtyard orchard.
  for (const dx of [w * 0.62, w * 0.74]) {
    g.rect(x + dx - 2, baseY - 14, 4, 14).fill(TIMBER);
    g.circle(x + dx, baseY - 20, 11).fill(0x6f8a45).stroke(outline);
    for (const [ax, ay] of [[-4, -22], [5, -17], [1, -26]] as const) g.circle(x + dx + ax, baseY + ay, 1.8).fill(0xb5452f);
  }
  return { chimney, w, eaveY: baseY - 66, rise: 38 };
};

const TIERS: Readonly<Record<HomeLevel, HomeDraw>> = { 1: cottage, 2: timbered, 3: townhouse, 4: manor };

/** Holes in the roof and darkened, sagging beams. */
function drawWear(g: Graphics, x: number, baseY: number, { w, eaveY, rise }: HomeShell): void {
  for (const [dx, k] of [[-0.2, 0.18], [0.12, 0.42], [0.24, 0.12]] as const) {
    const px = x + w * dx;
    const py = eaveY - rise * k;
    g.poly([px - 7, py, px - 1, py - 6, px + 8, py - 2, px + 3, py + 4]).fill({ color: 0x1d140e, alpha: 0.85 });
  }
  g.moveTo(x - w * 0.46, eaveY + 3).lineTo(x - w * 0.24, baseY - 4)
    .moveTo(x + w * 0.44, eaveY + 6).lineTo(x + w * 0.3, baseY - 12)
    .stroke({ width: 3, color: INK, alpha: 0.7 });
}

export function drawHome(
  g: Graphics,
  plot: PlotSpot,
  baseY: number,
  windows: Vec2[],
  snow: number,
  level: HomeLevel,
  condition: number
): Vec2 {
  const shell = TIERS[level](g, plot.center.x, baseY, plot.size.w, windows, snow);
  if (condition < SOUND_HOME_CONDITION) drawWear(g, plot.center.x, baseY, shell);
  return shell.chimney;
}
