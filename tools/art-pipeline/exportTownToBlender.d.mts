import type { NavGraph, Season } from "@guildmark/core";

export const BLENDER_TARGET_VERSION: string;
export const CANVAS_RENDER_WIDTH: number;
export const CANVAS_RENDER_HEIGHT: number;
export const SEASON_NAMES: readonly Season[];

export interface TownNavManifest {
  readonly townId: string;
  readonly name: NavGraph["name"];
  readonly blenderTarget: string;
  readonly worldWidthPx: number;
  readonly worldHeightPx: number;
  readonly renderWidthPx: number;
  readonly renderHeightPx: number;
  readonly seasons: readonly Season[];
  readonly plazas: readonly unknown[];
  readonly splines: readonly unknown[];
  readonly barriers: readonly unknown[];
  readonly plots: readonly unknown[];
}

export function serializeTownNavManifest(graph: NavGraph): TownNavManifest;
export function generateBlenderPythonScript(townId: string): string;
export function exportTownBlenderBundle(
  graph: NavGraph,
  outDir: string
): Promise<{
  readonly navPath: string;
  readonly scriptPath: string;
  readonly manifest: TownNavManifest;
}>;
