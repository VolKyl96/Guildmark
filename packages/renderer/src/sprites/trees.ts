import { getTownGraph, projectOntoPolyline, sampleSpline, type Season, type TownId, type Vec2 } from "@guildmark/core";
import { Graphics } from "pixi.js";
import { INK, jitter, SEASON_PALETTES } from "../paint";

interface Grove {
  readonly center: Vec2;
  readonly spreadX: number;
  readonly spreadY: number;
  readonly count: number;
}

const GROVES: Readonly<Record<TownId, readonly Grove[]>> = {
  kronburg: [
    // Eastern forest beyond the pastures.
    { center: { x: 2280, y: 950 }, spreadX: 100, spreadY: 260, count: 26 },
    { center: { x: 2130, y: 1070 }, spreadX: 150, spreadY: 110, count: 14 },
    { center: { x: 1900, y: 1500 }, spreadX: 340, spreadY: 70, count: 16 },
    // Brookside and terrace landmarks.
    { center: { x: 300, y: 780 }, spreadX: 190, spreadY: 100, count: 12 },
    { center: { x: 1750, y: 380 }, spreadX: 190, spreadY: 100, count: 12 },
    { center: { x: 130, y: 330 }, spreadX: 60, spreadY: 170, count: 5 },
  ],
  nebelsteg: [
    // River-meadow alders & bog pines along the North Bank and Eastern Holm.
    { center: { x: 2270, y: 240 }, spreadX: 90, spreadY: 140, count: 18 },
    { center: { x: 1710, y: 170 }, spreadX: 130, spreadY: 95, count: 12 },
    { center: { x: 2240, y: 700 }, spreadX: 95, spreadY: 180, count: 16 },
    // Harbor copses & west-shore willows.
    { center: { x: 240, y: 1200 }, spreadX: 140, spreadY: 220, count: 18 },
    { center: { x: 1820, y: 1440 }, spreadX: 310, spreadY: 75, count: 14 },
  ],
};

const CLEARANCE_PX = 44;

function isClear(townId: TownId, p: Vec2): boolean {
  const { splines, barriers, plots, width, height } = getTownGraph(townId);
  if (p.x < 24 || p.x > width - 24 || p.y < 48 || p.y > height - 12) return false;
  const lines = [...splines.map((s) => sampleSpline(s.controlPoints, 8)), ...barriers.map((b) => b.polyline)];
  if (lines.some((line) => projectOntoPolyline(p, line).distanceSq < CLEARANCE_PX * CLEARANCE_PX)) return false;
  return !plots.some(
    (plot) => Math.abs(p.x - plot.center.x) < plot.size.w / 2 + 24 && Math.abs(p.y - plot.center.y) < plot.size.h / 2 + 40
  );
}

export interface Tree {
  readonly g: Graphics;
  readonly conifer: boolean;
}

function paintTree(tree: Tree, season: Season, seed: number): void {
  const p = SEASON_PALETTES[season];
  const g = tree.g.clear();
  const outline = { width: 1.2, color: INK, alpha: 0.7 } as const;
  g.ellipse(5, 0, 14, 4).fill({ color: INK, alpha: 0.22 });
  g.rect(-2.5, -14, 5, 14).fill(0x5a3d24);
  if (tree.conifer) {
    for (const [y, half] of [[-10, 14], [-21, 11], [-31, 8]] as const) {
      g.poly([-half, y, 0, y - 18, half, y]).fill(season === "winter" ? p.foliageDeep : 0x4b5f3a).stroke(outline);
    }
    return;
  }
  if (season === "winter") {
    g.moveTo(0, -12).lineTo(-10, -30).moveTo(0, -14).lineTo(11, -31).moveTo(0, -12).lineTo(1, -38)
      .moveTo(-5, -21).lineTo(-13, -22).stroke({ width: 2, color: 0x5a3d24 });
    return;
  }
  const blobs = [[-7, -22, 10], [8, -23, 10], [0, -32, 12]] as const;
  blobs.forEach(([x, y, r], i) => {
    g.circle(x, y, r).fill((seed + i) % 2 === 0 ? p.foliage : p.foliageDeep).stroke(outline);
  });
  if (season === "spring" && seed % 3 === 0) {
    for (const [x, y] of [[-8, -25], [4, -35], [9, -20]] as const) g.circle(x, y, 2).fill(0xf3dede);
  }
}

/** Depth-sorted landmark trees, scattered deterministically and kept off roads and water. */
export function plantTrees(townId: TownId = "kronburg"): Tree[] {
  const trees: Tree[] = [];
  GROVES[townId].forEach((grove, gi) => {
    for (let i = 0; i < grove.count; i++) {
      const scope = `${townId}-tree-${gi}`;
      const pos = {
        x: grove.center.x + (jitter(`${scope}-x`, i) - 0.5) * 2 * grove.spreadX,
        y: grove.center.y + (jitter(`${scope}-y`, i) - 0.5) * 2 * grove.spreadY,
      };
      if (!isClear(townId, pos)) continue;
      const g = new Graphics();
      g.eventMode = "none";
      g.position.set(pos.x, pos.y);
      g.scale.set(0.85 + jitter(`${scope}-s`, i) * 0.45);
      g.zIndex = pos.y;
      trees.push({ g, conifer: gi < 2 && i % 2 === 0 });
    }
  });
  return trees;
}

export function paintTrees(trees: readonly Tree[], season: Season): void {
  trees.forEach((tree, i) => paintTree(tree, season, i));
}
