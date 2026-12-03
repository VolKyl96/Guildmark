import { getTownGraph, type TownId, type Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { INK, jitter, polyline, walkPolyline, type SeasonPalette } from "../paint";

function plotCenter(townId: TownId, id: string): Vec2 {
  const town = getTownGraph(townId);
  return town.plots.find((p) => p.id === id)?.center ?? { x: town.width / 2, y: town.height / 2 };
}

export function paintTufts(g: Graphics, p: SeasonPalette, townId: TownId = "kronburg"): void {
  const town = getTownGraph(townId);
  const yMin = townId === "nebelsteg" ? 60 : 580;
  const ySpan = town.height - yMin - 20;
  for (let i = 0; i < 420; i++) {
    const x = jitter("tuft-x", i) * town.width;
    const y = yMin + jitter("tuft-y", i) * ySpan;
    g.moveTo(x - 4, y)
      .lineTo(x - 1, y - 5)
      .moveTo(x, y)
      .lineTo(x + 1, y - 6)
      .moveTo(x + 4, y)
      .lineTo(x + 2, y - 4)
      .stroke({ width: 1, color: p.foliageDeep, alpha: 0.5 });
  }
}

function dryStoneWall(g: Graphics, pts: readonly Vec2[]): void {
  walkPolyline(pts, 9, (pt, _t, i) => {
    g.ellipse(pt.x, pt.y + (jitter("wall", i) - 0.5) * 3, 5, 3.5)
      .fill(0x9d9383)
      .stroke({ width: 1, color: INK, alpha: 0.55 });
  });
}

/** Grain strips around the town's farmstead. */
export function paintFields(g: Graphics, p: SeasonPalette, townId: TownId = "kronburg"): void {
  const c = plotCenter(townId, "ws_south_farmstead");
  const strips =
    townId === "nebelsteg"
      ? [
          { x: c.x - 310, y: c.y - 135, w: 205, h: 80 },
          { x: c.x - 325, y: c.y - 40, w: 215, h: 80 },
          { x: c.x - 305, y: c.y + 55, w: 205, h: 78 },
          { x: c.x - 75, y: c.y - 145, w: 215, h: 72 },
        ]
      : [
          { x: c.x - 320, y: c.y - 120, w: 210, h: 85 },
          { x: c.x - 335, y: c.y - 20, w: 225, h: 85 },
          { x: c.x - 320, y: c.y + 80, w: 215, h: 85 },
          { x: c.x - 90, y: c.y + 110, w: 235, h: 90 },
          { x: c.x - 90, y: c.y + 212, w: 235, h: 70 },
        ];
  for (const s of strips) {
    g.rect(s.x, s.y, s.w, s.h).fill(p.field);
    for (let y = s.y + 7; y < s.y + s.h - 3; y += 9) {
      g.moveTo(s.x + 5, y).lineTo(s.x + s.w - 5, y + 2).stroke({ width: 2.5, color: p.fieldRidge, alpha: 0.75 });
    }
    dryStoneWall(g, [
      { x: s.x, y: s.y + s.h },
      { x: s.x + s.w, y: s.y + s.h },
      { x: s.x + s.w, y: s.y },
    ]);
  }
}

/** Fenced grazing ground and sheep by the apiary/pastures. */
export function paintPasture(g: Graphics, p: SeasonPalette, townId: TownId = "kronburg"): void {
  const c = plotCenter(townId, "plot_east_pasture");
  const dy = townId === "nebelsteg" ? -75 : 80;
  g.ellipse(c.x + 30, c.y + dy, 190, 110).fill({ color: p.meadow, alpha: 0.8 });
  const fence = [
    { x: c.x - 95, y: c.y + dy - 10 },
    { x: c.x - 35, y: c.y + dy + 65 },
    { x: c.x + 125, y: c.y + dy + 70 },
    { x: c.x + 195, y: c.y + dy - 10 },
  ];
  polyline(g, fence, { width: 2, color: 0x6d5035 });
  walkPolyline(fence, 22, (pt) => {
    g.rect(pt.x - 1.5, pt.y - 8, 3, 11).fill(0x6d5035);
  });
  for (let i = 0; i < 9; i++) {
    const x = c.x - 45 + jitter("sheep-x", i) * 185;
    const y = c.y + dy - 10 + jitter("sheep-y", i) * 60;
    g.ellipse(x, y, 8, 5.5).fill(0xe8e0cc).stroke({ width: 1, color: INK, alpha: 0.6 });
    g.circle(x + 8, y - 2, 2.8).fill(0x4a3d30);
  }
}

/** Rocky iron crags (Kronburg) or peat-bog iron diggings (Nebelsteg) around the mine. */
export function paintCrags(g: Graphics, _p: SeasonPalette, townId: TownId = "kronburg"): void {
  const c = plotCenter(townId, "plot_ne_mine");
  const baseDy = townId === "nebelsteg" ? -115 : -220;
  const spanY = townId === "nebelsteg" ? 130 : 190;
  for (let i = 0; i < 24; i++) {
    const x = c.x - 160 + jitter("crag-x", i) * 360;
    const y = Math.max(36, c.y + baseDy + jitter("crag-y", i) * spanY);
    const r = 16 + jitter("crag-r", i) * 30;
    if (townId === "nebelsteg" && i % 3 === 1) {
      g.ellipse(x, y + 6, r * 0.9, r * 0.42).fill({ color: 0x3b524f, alpha: 0.72 }).stroke({ width: 1, color: INK, alpha: 0.5 });
      continue;
    }
    g.poly([x - r, y + r * 0.5, x - r * 0.35, y - r * 0.7, x + r * 0.1, y - r * 0.25, x + r * 0.45, y - r * 0.6, x + r, y + r * 0.5])
      .fill(townId === "nebelsteg" ? 0x6e5a49 : i % 3 === 0 ? 0x8d7a69 : 0x9b9284)
      .stroke({ width: 1.5, color: INK, alpha: 0.7 });
    g.moveTo(x - r * 0.35, y - r * 0.7).lineTo(x - r * 0.15, y + r * 0.35).stroke({ width: 1, color: INK, alpha: 0.4 });
    if (i % 4 === 0) g.circle(x + r * 0.3, y + r * 0.2, 2.5).fill(0x9a4a2a);
  }
}
