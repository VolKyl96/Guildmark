import { Assets, type Texture } from "pixi.js";
import type { Season, TownId } from "@guildmark/core";

export const SEASONS_ORDER: readonly Season[] = ["spring", "summer", "autumn", "winter"];

export interface CrossfadeState {
  readonly from: Season | null;
  readonly to: Season;
  readonly alpha: number;
  readonly durationSec: number;
}

export interface LoadedTownArt {
  readonly seasons: Partial<Record<Season, Texture>>;
  readonly windowMask: Texture | null;
}

export interface ProbeTownArtOptions {
  readonly fetchImpl?: typeof fetch;
  readonly loadTexture?: (url: string) => Promise<Texture>;
}

export function townSeasonCanvasUrl(townId: TownId, season: Season, basePath = "assets/towns"): string {
  const root = basePath.replace(/\/+$/, "");
  return `${root}/${townId}/${season}.webp`;
}

export function townWindowMaskUrl(townId: TownId, basePath = "assets/towns"): string {
  const root = basePath.replace(/\/+$/, "");
  return `${root}/${townId}/windows_mask.webp`;
}

export function beginCrossfade(current: Season | null, next: Season, durationSec = 0.85): CrossfadeState {
  if (current === null || current === next) {
    return { from: null, to: next, alpha: 1, durationSec };
  }
  return { from: current, to: next, alpha: 0, durationSec };
}

export function stepCrossfade(state: CrossfadeState, dtSeconds: number): CrossfadeState {
  if (state.alpha >= 1) return state.from === null ? state : { ...state, from: null, alpha: 1 };
  const step = Math.max(0, dtSeconds) / Math.max(0.001, state.durationSec);
  const alpha = Math.min(1, state.alpha + step);
  return alpha >= 1 ? { ...state, from: null, alpha: 1 } : { ...state, alpha };
}

async function imageUrlExists(url: string, fetchImpl?: typeof fetch): Promise<boolean> {
  if (!fetchImpl && (typeof globalThis.fetch !== "function" || typeof Image === "undefined")) {
    return false;
  }
  const doFetch = fetchImpl ?? globalThis.fetch;
  try {
    const res = await doFetch(url, { method: "HEAD" });
    if (!res.ok) return false;
    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    return contentType.startsWith("image/");
  } catch {
    return false;
  }
}

async function loadOptionalTexture(
  url: string,
  fetchImpl?: typeof fetch,
  loadTexture?: (url: string) => Promise<Texture>
): Promise<Texture | null> {
  if (!(await imageUrlExists(url, fetchImpl))) return null;
  try {
    const load = loadTexture ?? ((target: string) => Assets.load<Texture>(target));
    return await load(url);
  } catch {
    return null;
  }
}

/**
 * Probes for pre-rendered 4K seasonal canvases (`spring/summer/autumn/winter.webp`) and
 * emissive `windows_mask.webp`. Silently returns empty tables when absent so the engraver
 * vector map renders immediately with zero console errors or network noise in headless tests.
 */
export async function probeTownArt(
  townId: TownId,
  basePath = "assets/towns",
  options: ProbeTownArtOptions = {}
): Promise<LoadedTownArt> {
  const { fetchImpl, loadTexture } = options;
  const seasonResults = await Promise.all(
    SEASONS_ORDER.map(async (season) => {
      const tex = await loadOptionalTexture(townSeasonCanvasUrl(townId, season, basePath), fetchImpl, loadTexture);
      return [season, tex] as const;
    })
  );
  const windowMask = await loadOptionalTexture(townWindowMaskUrl(townId, basePath), fetchImpl, loadTexture);

  const seasons: Partial<Record<Season, Texture>> = {};
  for (const [season, tex] of seasonResults) {
    if (tex) seasons[season] = tex;
  }
  return { seasons, windowMask };
}
