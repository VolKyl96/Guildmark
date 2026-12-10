import {
  computeWatchPatrolsForView,
  getTownGraph,
  getTownProfile,
  type AmbientLightState,
  type DistrictId,
  type PlotSpot,
  type TownId,
  type Vec2,
} from "@guildmark/core";
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import { jitter } from "../paint";
import type { BuildingAnchors } from "../sprites/silhouettes";
import type { WorkshopYard } from "../sprites/WorkshopYard";
import { glowSprite } from "./glowTexture";

const WINDOW_AMBER = 0xffb454;
const FORGE_ORANGE = 0xff7a2a;
const LANTERN_AMBER = 0xffc46b;
const VEIL_BLEED_PX = 2400;
const MAX_VEIL_ALPHA = 0.92;

const ALWAYS_LIT = new Set(["plot_magistrat", "plot_cathedral", "plot_guildhall", "plot_customs_quay", "plot_crossroads_inn"]);

interface PlotLights {
  readonly yard: WorkshopYard;
  readonly root: Container;
  readonly windows: Container;
  /** The building the window lights were laid out for. */
  anchors: BuildingAnchors | null;
  readonly forge: Sprite | null;
  readonly phase: number;
}

function alwaysLit(plot: PlotSpot): boolean {
  return plot.kind === "manor" || ALWAYS_LIT.has(plot.id);
}

/** Multiply night veil with additive windows, hearths and lanterns above it. */
export class NightLightLayer extends Container {
  private readonly veil = new Graphics();
  private readonly lights = new Container();
  private readonly plotLights: PlotLights[] = [];
  private readonly lanterns: Sprite[] = [];
  private readonly fireHalos: { readonly district: DistrictId; readonly sprite: Sprite }[] = [];
  private patrolDistrict: DistrictId;
  private districtWatches: readonly DistrictId[] = [];
  private fireDistrict: DistrictId | null = null;
  private readonly lanternRoot = new Container();
  private windowMaskSprite: Sprite | null = null;
  private clock = 0;
  private disposed = false;

  constructor(private readonly glow: Texture, yards: Iterable<WorkshopYard>, private readonly townId: TownId = "kronburg") {
    super();
    this.eventMode = "none";
    this.patrolDistrict = getTownProfile(townId).defaultPatrolDistrict;
    const { width, height } = getTownGraph(townId);
    this.veil
      .rect(-VEIL_BLEED_PX, -VEIL_BLEED_PX, width + 2 * VEIL_BLEED_PX, height + 2 * VEIL_BLEED_PX)
      .fill(0xffffff);
    this.veil.blendMode = "multiply";
    this.addChild(this.veil, this.lights);
    for (const yard of yards) {
      if (alwaysLit(yard.plot) || yard.plot.kind === "workshop") this.addPlotLights(yard);
      const fire = glowSprite(this.glow, FORGE_ORANGE, 260, 180);
      fire.position.set(yard.plot.center.x, yard.plot.center.y);
      fire.blendMode = "add";
      fire.visible = false;
      this.lights.addChild(fire);
      this.fireHalos.push({ district: yard.plot.district, sprite: fire });
    }
    this.lights.addChild(this.lanternRoot);
  }

  applyWindowMask(windowMask: Texture | null): void {
    if (this.disposed) return;
    if (this.windowMaskSprite) {
      this.lights.removeChild(this.windowMaskSprite);
      this.windowMaskSprite.destroy();
      this.windowMaskSprite = null;
    }
    if (!windowMask) return;
    const { width, height } = getTownGraph(this.townId);
    const mask = new Sprite(windowMask);
    mask.width = width;
    mask.height = height;
    mask.blendMode = "add";
    mask.tint = WINDOW_AMBER;
    mask.alpha = 0;
    this.windowMaskSprite = mask;
    this.lights.addChildAt(mask, 0);
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.disposed = true;
    super.destroy(options);
  }

  update(dtSeconds: number, ambient: AmbientLightState, worldMinute: number, carriers: readonly Vec2[]): void {
    this.clock += dtSeconds;
    this.visible = ambient.darkness > 0.005 || ambient.windowGlow > 0.005 || this.fireDistrict !== null;
    if (!this.visible) return;
    this.veil.tint = ambient.tintHex;
    this.veil.alpha = Math.min(MAX_VEIL_ALPHA, ambient.darkness * 1.2);
    this.veil.visible = ambient.darkness > 0.005;
    if (this.windowMaskSprite) {
      this.windowMaskSprite.visible = ambient.windowGlow > 0.005;
      this.windowMaskSprite.alpha = ambient.windowGlow * 0.85;
    }

    this.fireHalos.forEach((h, i) => {
      h.sprite.visible = this.fireDistrict === h.district;
      if (h.sprite.visible) {
        h.sprite.alpha = 0.34 + 0.12 * Math.sin(this.clock * 8 + i * 1.3);
      }
    });

    for (const entry of this.plotLights) {
      const working = entry.yard.isWorking;
      entry.root.visible = alwaysLit(entry.yard.plot) || working;
      if (!entry.root.visible) continue;
      if (entry.anchors !== entry.yard.anchors) this.lightWindows(entry);
      const flicker =
        0.9 + 0.1 * Math.sin(this.clock * 7 + entry.phase) * Math.sin(this.clock * 13 + entry.phase * 2);
      entry.root.alpha = ambient.windowGlow * flicker;
      if (entry.forge) entry.forge.visible = working;
    }

    const positions = ambient.lanternGlow > 0.01 ? [...carriers, ...this.watchPositions(worldMinute)] : [];
    while (this.lanterns.length < positions.length) this.addLantern();
    this.lanterns.forEach((lantern, i) => {
      const at = positions[i];
      lantern.visible = at !== undefined;
      if (!at) return;
      lantern.position.set(at.x, at.y - 10);
      lantern.alpha = ambient.lanternGlow * (0.72 + 0.06 * Math.sin(this.clock * 9 + i * 1.7));
    });
  }

  private addLantern(): void {
    const lantern = glowSprite(this.glow, LANTERN_AMBER, 130, 100);
    lantern.blendMode = "add";
    this.lanterns.push(lantern);
    this.lanternRoot.addChild(lantern);
  }

  /** Public watch levers and revealed fire glow from the latest view; lanterns match Syndicate stealth checks. */
  setWatch(
    patrolDistrict: DistrictId,
    districtWatches: readonly DistrictId[],
    fireDistrict: DistrictId | null = null
  ): void {
    this.patrolDistrict = patrolDistrict;
    this.districtWatches = districtWatches;
    this.fireDistrict = fireDistrict;
  }

  private watchPositions(worldMinute: number): readonly Vec2[] {
    return computeWatchPatrolsForView(worldMinute, this.patrolDistrict, this.districtWatches, this.townId);
  }

  /** Rebuilds the window glow after a yard's building changed shape. */
  private lightWindows(entry: PlotLights): void {
    entry.anchors = entry.yard.anchors;
    for (const old of entry.windows.removeChildren()) old.destroy();
    for (const w of entry.anchors.windows) {
      const halo = glowSprite(this.glow, WINDOW_AMBER, 58, 62);
      halo.position.set(w.x, w.y);
      halo.blendMode = "add";
      halo.alpha = 0.7;
      const panes = new Graphics()
        .rect(-4.5, -6.5, 3.8, 5.8).rect(0.7, -6.5, 3.8, 5.8)
        .rect(-4.5, 0.7, 3.8, 5.8).rect(0.7, 0.7, 3.8, 5.8)
        .fill(0xffd27a);
      panes.position.set(w.x, w.y);
      panes.blendMode = "add";
      entry.windows.addChild(halo, panes);
    }
  }

  private addPlotLights(yard: WorkshopYard): void {
    const root = new Container();
    const windows = new Container();
    root.addChild(windows);
    let forge: Sprite | null = null;
    if (yard.plot.kind === "workshop" || yard.plot.kind === "tavern") {
      const hearth = yard.plot.yardSlots[1];
      forge = glowSprite(this.glow, FORGE_ORANGE, 150, 90);
      forge.position.set(hearth.x, hearth.y - 4);
      forge.blendMode = "add";
      forge.alpha = 0.75;
      root.addChild(forge);
    }
    this.lights.addChild(root);
    this.plotLights.push({ yard, root, windows, anchors: null, forge, phase: jitter(yard.plot.id, 0) * Math.PI * 2 });
  }
}
