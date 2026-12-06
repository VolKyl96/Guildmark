import { getTownGraph, type Season, type TownId, type Vec2 } from "@guildmark/core";
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import {
  beginCrossfade,
  probeTownArt,
  stepCrossfade,
  type CrossfadeState,
  type LoadedTownArt,
} from "../assets/townArtLoader";
import { INK, jitter, polyline, SEASON_PALETTES, walkPolyline, type SeasonPalette } from "../paint";
import { paintCrags, paintFields, paintPasture, paintTufts } from "./terrainDecor";

const CLIFF_DROP: Vec2 = { x: 14, y: 20 };

/** Static engraver ground layered smoothly beneath optional 4K seasonal artwork canvases. */
export class TerrainLayer extends Container {
  private readonly g = new Graphics();
  private readonly canvasRoot = new Container();
  private prevSprite: Sprite | null = null;
  private currSprite: Sprite | null = null;
  private art: LoadedTownArt | null = null;
  private crossfade: CrossfadeState = beginCrossfade(null, "spring");
  private season: Season | null = null;
  private disposed = false;

  constructor(private readonly townId: TownId = "kronburg") {
    super();
    this.eventMode = "none";
    this.addChild(this.g, this.canvasRoot);
    this.setSeason("spring");
    void probeTownArt(this.townId).then((loaded) => {
      if (this.disposed) return;
      this.art = loaded;
      if (this.season) this.refreshCanvasSprites(this.crossfade.from, this.season, 1);
    });
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.disposed = true;
    super.destroy(options);
  }

  setSeason(season: Season): void {
    if (season === this.season) return;
    const prev = this.season;
    this.season = season;
    this.crossfade = beginCrossfade(prev, season);

    const p = SEASON_PALETTES[season];
    const g = this.g.clear();
    this.paintBase(g, p);
    paintTufts(g, p, this.townId);
    paintFields(g, p, this.townId);
    paintPasture(g, p, this.townId);
    paintCrags(g, p, this.townId);
    if (this.townId === "nebelsteg") this.paintNebelstegIslands(g, p);
    else this.paintPlateau(g, p);

    this.refreshCanvasSprites(prev, season, this.crossfade.alpha);
  }

  update(dtSeconds: number): void {
    if (this.crossfade.alpha >= 1) return;
    this.crossfade = stepCrossfade(this.crossfade, dtSeconds);
    this.syncCrossfadeAlphas();
  }

  private refreshCanvasSprites(prev: Season | null, next: Season, alpha: number): void {
    const nextTex: Texture | undefined = this.art?.seasons[next];
    if (!nextTex) {
      if (this.prevSprite) this.prevSprite.visible = false;
      if (this.currSprite) this.currSprite.visible = false;
      this.g.visible = true;
      return;
    }
    const { width, height } = getTownGraph(this.townId);
    const prevTex = prev ? this.art?.seasons[prev] : undefined;
    if (prevTex && alpha < 1) {
      this.prevSprite ??= this.makeSizedSprite(prevTex, width, height);
      this.prevSprite.texture = prevTex;
      this.prevSprite.visible = true;
    } else if (this.prevSprite) {
      this.prevSprite.visible = false;
    }
    this.currSprite ??= this.makeSizedSprite(nextTex, width, height);
    this.currSprite.texture = nextTex;
    this.currSprite.visible = true;
    this.syncCrossfadeAlphas();
  }

  private makeSizedSprite(texture: Texture, width: number, height: number): Sprite {
    const sprite = new Sprite(texture);
    sprite.width = width;
    sprite.height = height;
    this.canvasRoot.addChild(sprite);
    return sprite;
  }

  private syncCrossfadeAlphas(): void {
    if (!this.currSprite || !this.currSprite.visible) {
      this.g.visible = true;
      return;
    }
    const a = this.crossfade.alpha;
    this.currSprite.alpha = a;
    if (this.prevSprite && this.prevSprite.visible) {
      this.prevSprite.alpha = 1 - a;
      if (a >= 1) this.prevSprite.visible = false;
    }
    this.g.visible = a < 1 && !this.prevSprite?.visible;
  }

  private paintBase(g: Graphics, p: SeasonPalette): void {
    const { width, height, barriers } = getTownGraph(this.townId);
    g.rect(0, 0, width, height).fill(p.ground);

    for (const brook of barriers.filter((b) => b.kind === "brook")) {
      for (const [spread, alpha] of [[280, 0.32], [200, 0.44], [125, 0.58]] as const) {
        polyline(g, brook.polyline, { width: spread, color: p.meadow, alpha, cap: "butt", join: "round" });
      }
    }

    if (this.townId === "kronburg") {
      // Fairground suburb and wharfside packed earth with timber embankment planks.
      g.poly([520, 1100, 1120, 975, 1500, 1000, 1830, 1000, 1860, 1260, 1660, 1440, 980, 1470, 620, 1450]).fill({
        color: p.suburb,
        alpha: 0.85,
      });
      for (let i = 0; i < 14; i++) {
        const x = 590 + i * 26;
        g.rect(x, 1426, 22, 34).fill({ color: 0x7a5b3c, alpha: 0.8 }).stroke({ width: 1, color: INK, alpha: 0.5 });
      }
    } else {
      // Nebelsteg southern harbor wharves & timber docks along the Misty Ford channel.
      g.poly([420, 1000, 1960, 1000, 2040, 1340, 1680, 1460, 440, 1450]).fill({ color: p.suburb, alpha: 0.85 });
      for (const x of [480, 660, 980, 1420, 1680]) {
        g.rect(x, 972, 28, 44).fill({ color: 0x7a5b3c, alpha: 0.88 }).stroke({ width: 1.2, color: INK, alpha: 0.65 });
      }
    }

    // Engraver's stipple over the whole sheet.
    for (let i = 0; i < 1400; i++) {
      g.circle(jitter("stipple-x", i) * width, jitter("stipple-y", i) * height, 1.1).fill({ color: INK, alpha: 0.13 });
    }
    g.rect(0, 0, width, height).stroke({ width: 6, color: INK, alpha: 0.6 });
  }

  /** Stone-quayed Merchant Island, timber-banked Craft Spit, and Eastern Holm in Nebelsteg. */
  private paintNebelstegIslands(g: Graphics, p: SeasonPalette): void {
    // Merchant Island (West Island) dressed-stone embankment.
    g.roundRect(140, 465, 725, 435, 34)
      .fill({ color: p.plateau, alpha: 0.92 })
      .stroke({ width: 5, color: 0x7f7566, alpha: 0.9 });
    g.roundRect(144, 469, 717, 427, 32).stroke({ width: 1.4, color: INK, alpha: 0.65 });

    // Craft Spit (Middle Island) millrace embankment.
    g.roundRect(950, 468, 615, 430, 30)
      .fill({ color: p.suburb, alpha: 0.86 })
      .stroke({ width: 4, color: 0x6f563b, alpha: 0.85 });

    // Eastern Holm (3rd Island).
    g.roundRect(1660, 472, 480, 422, 32)
      .fill({ color: p.meadow, alpha: 0.78 })
      .stroke({ width: 3.5, color: 0x7a6b57, alpha: 0.8 });
  }

  private paintPlateau(g: Graphics, p: SeasonPalette): void {
    const cliff = getTownGraph(this.townId).barriers.find((b) => b.kind === "cliff");
    if (!cliff) return;
    const scarp = cliff.polyline;
    const shadow = scarp.map((v) => ({ x: v.x + CLIFF_DROP.x, y: v.y + CLIFF_DROP.y }));
    g.poly([...scarp, ...[...shadow].reverse()]).fill({ color: INK, alpha: 0.3 });

    g.poly([{ x: 40, y: 40 }, ...[...scarp].reverse()]).fill(p.plateau);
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
