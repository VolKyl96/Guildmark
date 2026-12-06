import { GUILDMARK_VERSION } from "@guildmark/core";

export const RENDERER_VERSION = GUILDMARK_VERSION;

export { StageEngine, type StageEngineOptions } from "./StageEngine";
export { StageScene } from "./StageScene";
export * from "./Camera2D";
export { TickClock } from "./TickClock";
export { SaleTracker } from "./SaleTracker";
export { TerrainLayer } from "./layers/TerrainLayer";
export { WaterRoadLayer } from "./layers/WaterRoadLayer";
export { WorldSortedLayer } from "./layers/WorldSortedLayer";
export { NightLightLayer } from "./layers/NightLightLayer";
export { WeatherLayer } from "./layers/WeatherLayer";
export { WorkshopYard } from "./sprites/WorkshopYard";
export type { ManorOccupancy } from "./sprites/silhouettes";
export { CaravanCart } from "./sprites/CaravanCart";
export { CitizenPawn, type PawnKind, type PawnSnapshot, type TaskProgress } from "./sprites/CitizenPawn";
export {
  SEASONS_ORDER,
  beginCrossfade,
  probeTownArt,
  stepCrossfade,
  townSeasonCanvasUrl,
  townWindowMaskUrl,
  type CrossfadeState,
  type LoadedTownArt,
  type ProbeTownArtOptions,
} from "./assets/townArtLoader";
