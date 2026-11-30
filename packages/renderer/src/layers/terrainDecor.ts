import { KRONBURG_TOWN, type Vec2 } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { INK, jitter, polyline, walkPolyline, type SeasonPalette } from "../paint";

function plotCenter(id: string): Vec2 {
  return KRONBURG_TOWN.plots.find((p) => p.id === id)!.center;
}

export function paintTufts(g: Graphics, p: SeasonPalette): void {
  for (let i = 0; i < 420; i++) {
    const x = jitter("tuft-x", i) * KRONBURG_TOWN.width;
    const y = 580 + jitter("tuft-y", i) * (KRONBURG_TOWN.height - 600);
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

/** Terraced grain strips around the southern farmstead. */
export function paintFields(g: Graphics, p: SeasonPalette): void {
  const c = plotCenter("ws_south_farmstead");
  const strips = [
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

/** Fenced grazing ground and sheep by the eastern apiary. */
export function paintPasture(g: Graphics, p: SeasonPalette): void {
  const c = plotCenter("plot_east_pasture");
  g.ellipse(c.x + 40, c.y + 80, 200, 150).fill({ color: p.meadow, alpha: 0.8 });
  const fence = [
    { x: c.x - 90, y: c.y + 90 },
    { x: c.x - 30, y: c.y + 190 },
    { x: c.x + 130, y: c.y + 200 },
    { x: c.x + 215, y: c.y + 90 },
  ];
  polyline(g, fence, { width: 2, color: 0x6d5035 });
  walkPolyline(fence, 22, (pt) => {
    g.rect(pt.x - 1.5, pt.y - 8, 3, 11).fill(0x6d5035);
  });
  for (let i = 0; i < 9; i++) {
    const x = c.x - 40 + jitter("sheep-x", i) * 200;
    const y = c.y + 85 + jitter("sheep-y", i) * 90;
    g.ellipse(x, y, 8, 5.5).fill(0xe8e0cc).stroke({ width: 1, color: INK, alpha: 0.6 });
    g.circle(x + 8, y - 2, 2.8).fill(0x4a3d30);
  }
}

/** Rocky iron crags around the north-eastern adit. */
export function paintCrags(g: Graphics, _p: SeasonPalette): void {
  const c = plotCenter("plot_ne_mine");
  for (let i = 0; i < 26; i++) {
    const x = c.x - 190 + jitter("crag-x", i) * 420;
    const y = c.y - 220 + jitter("crag-y", i) * 190;
    const r = 18 + jitter("crag-r", i) * 34;
    g.poly([x - r, y + r * 0.5, x - r * 0.35, y - r * 0.7, x + r * 0.1, y - r * 0.25, x + r * 0.45, y - r * 0.6, x + r, y + r * 0.5])
      .fill(i % 3 === 0 ? 0x8d7a69 : 0x9b9284)
      .stroke({ width: 1.5, color: INK, alpha: 0.7 });
    g.moveTo(x - r * 0.35, y - r * 0.7).lineTo(x - r * 0.15, y + r * 0.35).stroke({ width: 1, color: INK, alpha: 0.4 });
    if (i % 4 === 0) g.circle(x + r * 0.3, y + r * 0.2, 2.5).fill(0x9a4a2a);
  }
}
