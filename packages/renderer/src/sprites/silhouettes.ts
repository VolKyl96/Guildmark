import type { HomeLevel, PlotSpot, Vec2, WorkshopKind } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { GOLD_LEAF, INK } from "../paint";
import { block, door, gableRoof, outline, PLASTER, SLATE, spire, STONE, TILE, windowPane } from "./buildingParts";
import { drawGuildHouse } from "./guildHouses";
import { drawHome } from "./homes";

/** How a patrician manor plot is currently held. */
export type ManorOccupancy = "home" | "leased" | "vacant";

/** World-space anchors a building exposes to smoke, lights and highlights. */
export interface BuildingAnchors {
  readonly baseY: number;
  readonly windows: readonly Vec2[];
  readonly chimney: Vec2 | null;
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

/**
 * Draws the silhouette for a plot into `g` using world coordinates. Manors follow the
 * homestead state unless `vacant`;
 * other plots follow `workshopKind`, where `null` leaves the plot unbuilt.
 */
export function drawBuilding(
  g: Graphics,
  plot: PlotSpot,
  roofSnow: number,
  homeLevel: HomeLevel = 1,
  homeCondition = 100,
  workshopKind: WorkshopKind | null = plot.kind === "workshop" ? null : (plot.defaultWorkshopType ?? null),
  occupancy: ManorOccupancy = "home"
): BuildingAnchors {
  const baseY = plot.center.y + 8;
  const windows: Vec2[] = [];
  let chimney: Vec2 | null = null;
  const built = plot.kind === "civic" || (plot.kind === "manor" ? occupancy !== "vacant" : workshopKind !== null);
  if (!built) return { baseY, windows, chimney };
  g.ellipse(plot.center.x + 8, baseY + 2, plot.size.w * 0.42, 9).fill({ color: INK, alpha: 0.22 });
  if (plot.kind === "civic") civic(g, plot, baseY, windows, roofSnow);
  else if (plot.kind === "manor") chimney = drawHome(g, plot, baseY, windows, roofSnow, homeLevel, homeCondition);
  else if (workshopKind !== null) chimney = drawGuildHouse(g, workshopKind, plot, baseY, windows, roofSnow);
  return { baseY, windows, chimney };
}
