import { minuteOfDay, seasonOf, type AmbientLightState, type Locale, type PlayerWorldView, type TownId } from "@guildmark/core";
import { Container, type Texture } from "pixi.js";
import { probeTownArt, type LoadedTownArt } from "./assets/townArtLoader";
import { createGlowTexture } from "./layers/glowTexture";
import { NightLightLayer } from "./layers/NightLightLayer";
import { TerrainLayer } from "./layers/TerrainLayer";
import { WaterRoadLayer } from "./layers/WaterRoadLayer";
import { WeatherLayer } from "./layers/WeatherLayer";
import { WorldSortedLayer } from "./layers/WorldSortedLayer";

/** The world container the camera transforms: owns layer order and per-frame fan-out. */
export class StageScene extends Container {
  readonly terrain: TerrainLayer;
  readonly roads: WaterRoadLayer;
  readonly sorted: WorldSortedLayer;
  readonly weather: WeatherLayer;
  readonly night: NightLightLayer;
  private readonly glow: Texture = createGlowTexture();
  private disposed = false;

  constructor(
    locale: Locale,
    onPlotPress: (plotId: string) => void,
    readonly townId: TownId = "kronburg",
    loadArt: (id: TownId) => Promise<LoadedTownArt> = (id) => probeTownArt(id)
  ) {
    super();
    this.terrain = new TerrainLayer(townId);
    this.roads = new WaterRoadLayer(locale, townId);
    this.sorted = new WorldSortedLayer(locale, onPlotPress, townId);
    this.weather = new WeatherLayer(this.glow, townId);
    this.night = new NightLightLayer(this.glow, this.sorted.yards.values(), townId);
    // Bottom to top. Coins, status badges and selection stay readable above the night.
    this.addChild(
      this.terrain,
      this.roads,
      this.sorted,
      this.weather,
      this.night,
      this.weather.particles,
      this.sorted.overlay
    );
    void loadArt(townId).then((art) => {
      if (this.disposed) return;
      this.terrain.applyTownArt(art);
      this.night.applyWindowMask(art.windowMask);
    });
  }

  applyView(view: PlayerWorldView): void {
    const season = seasonOf(view.minute);
    this.terrain.setSeason(season);
    this.sorted.setSeason(season);
    this.weather.setSeason(season);
    this.sorted.sync(view);
    const fireDistrict = view.revealedDisaster?.kind === "fire" ? view.revealedDisaster.targetDistrict : null;
    this.night.setWatch(view.magistrat.patrolDistrict, view.districtWatches, fireDistrict);
  }

  setLocale(locale: Locale): void {
    this.roads.setLocale(locale);
    this.sorted.setLocale(locale);
  }

  update(dtSeconds: number, leadMinutes: number, worldMinute: number, ambient: AmbientLightState): void {
    this.terrain.update(dtSeconds);
    this.roads.update(dtSeconds);
    this.sorted.update(dtSeconds, leadMinutes, worldMinute);
    this.weather.update(dtSeconds, ambient, minuteOfDay(worldMinute));
    // lanternPositions() merges carriers every frame; skip it while lanterns are unlit.
    this.night.update(dtSeconds, ambient, worldMinute, ambient.lanternGlow > 0.01 ? this.sorted.lanternPositions() : []);
  }

  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    this.disposed = true;
    super.destroy(options);
  }

  /** The shared gradient is not owned by any one sprite, so destroy it explicitly. */
  disposeTextures(): void {
    this.disposed = true;
    this.glow.destroy(true);
  }
}
