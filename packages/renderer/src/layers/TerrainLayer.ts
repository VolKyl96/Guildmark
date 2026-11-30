import { KRONBURG_TOWN, type Season, type Vec2 } from "@guildmark/core";
import { Container, Graphics } from "pixi.js";
import { INK, jitter, polyline, SEASON_PALETTES, walkPolyline, type SeasonPalette } from "../paint";
import { paintCrags, paintFields, paintPasture, paintTufts } from "./terrainDecor";

const CLIFF_DROP: Vec2 = { x: 14, y: 20 };

/** Static ground painting; redrawn only when the season changes. */
export class TerrainLayer extends Container {
  private readonly g = new Graphics();
  private season: Season | null = null;

  constructor() {
    super();
    this.eventMode = "none";
    this.addChild(this.g);
    this.setSeason("spring");
  }

  setSeason(season: Season): void {
    if (season === this.season) return;
    this.season = season;
    const p = SEASON_PALETTES[season];
    const g = this.g.clear();
    this.paintBase(g, p);
    paintTufts(g, p);
    paintFields(g, p);
    paintPasture(g, p);
    paintCrags(g, p);
    this.paintPlateau(g, p);
  }

  private paintBase(g: Graphics, p: SeasonPalette): void {
    const { width, height, barriers } = KRONBURG_TOWN;
    g.rect(0, 0, width, height).fill(p.ground);

    // Mill Valley meadow hugging the brook.
    const brook = barriers.find((b) => b.id === "brook_main")!.polyline;
    for (const [spread, alpha] of [[340, 0.35], [250, 0.45], [150, 0.6]] as const) {
      polyline(g, brook, { width: spread, color: p.meadow, alpha, cap: "butt", join: "round" });
    }

    // Fairground suburb and wharfside packed earth with timber embankment planks.
    g.poly([520, 1100, 1120, 975, 1500, 1000, 1830, 1000, 1860, 1260, 1660, 1440, 980, 1470, 620, 1450]).fill({
      color: p.suburb,
      alpha: 0.85,
    });
    for (let i = 0; i < 14; i++) {
      const x = 590 + i * 26;
      g.rect(x, 1426, 22, 34).fill({ color: 0x7a5b3c, alpha: 0.8 }).stroke({ width: 1, color: INK, alpha: 0.5 });
    }

    // Engraver's stipple over the whole sheet.
    for (let i = 0; i < 1400; i++) {
      g.circle(jitter("stipple-x", i) * width, jitter("stipple-y", i) * height, 1.1).fill({ color: INK, alpha: 0.13 });
    }
    g.rect(0, 0, width, height).stroke({ width: 6, color: INK, alpha: 0.6 });
  }

  private paintPlateau(g: Graphics, p: SeasonPalette): void {
    const scarp = KRONBURG_TOWN.barriers.find((b) => b.id === "cliff_scarp")!.polyline;
    const shadow = scarp.map((v) => ({ x: v.x + CLIFF_DROP.x, y: v.y + CLIFF_DROP.y }));
    g.poly([...scarp, ...[...shadow].reverse()]).fill({ color: INK, alpha: 0.3 });

    g.poly([{ x: 40, y: 40 }, ...[...scarp].reverse()]).fill(p.plateau);
    // Rock face band and hachures running downhill.
    polyline(g, scarp, { width: 12, color: 0x8c8171, join: "round" });
    walkPolyline(scarp, 9, (pt, t, i) => {
      let nx = -t.y;
      let ny = t.x;
      if (nx + ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const len = 9 + jitter("hachure", i) * 17;
      g.moveTo(pt.x, pt.y)
        .lineTo(pt.x + nx * len + t.x * 2, pt.y + ny * len + t.y * 2)
        .stroke({ width: 1.3, color: INK, alpha: 0.55 });
    });
    polyline(g, scarp, { width: 2.5, color: INK, alpha: 0.85, join: "round" });
  }
}
