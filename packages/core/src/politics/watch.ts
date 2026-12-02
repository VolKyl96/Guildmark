/**
 * Deterministic night watch lanterns (Sprint 04 §4). The simulation's stealth checks and the renderer's
 * `NightLightLayer` call the SAME pure function, so what a player sees is exactly what catches operatives.
 */
import { getSampledSplines } from "../nav/pathfinder";
import { polylineLength, slicePolylineByArc } from "../nav/spline";
import type { DistrictId, Vec2 } from "../nav/types";
import { KRONBURG_TOWN } from "../towns/kronburg";
import type { WorldState } from "../world/types";

export const WATCH_BASE_BEATS = ["sp_sub_north_to_market", "sp_smithy_to_mill", "sp_stone_bridge"] as const;
export const WATCH_PX_PER_GAME_MINUTE = 9;
/** Extra beat walked in the Captain of the Watch's chosen district. */
export const CAPTAIN_BEATS: Readonly<Record<DistrictId, string>> = {
  upper_terrace: "sp_west_climb",
  mill_valley: "sp_mill_to_ne",
  market_suburb: "sp_wharf_alley",
  outskirts: "sp_imperial_gate_road",
};
/** Stationary lantern of a funded neighbourhood watch. */
export const DISTRICT_WATCH_POSTS: Readonly<Record<DistrictId, Vec2>> = {
  upper_terrace: { x: 580, y: 350 },
  mill_valley: { x: 1120, y: 715 },
  market_suburb: { x: 1060, y: 1180 },
  outskirts: { x: 1920, y: 1250 },
};

function beatPosition(splineId: string, minute: number, phase: number): Vec2 {
  const points = getSampledSplines(KRONBURG_TOWN).get(splineId)!.points;
  const length = polylineLength(points);
  // Ping-pong along the beat.
  const travelled = (minute * WATCH_PX_PER_GAME_MINUTE + phase * 137) % (length * 2);
  const arc = travelled <= length ? travelled : length * 2 - travelled;
  const upTo = slicePolylineByArc(points, 0, arc);
  return upTo[upTo.length - 1];
}

/** Lantern positions from public view data (`magistrat.patrolDistrict`, `districtWatches`). */
export function computeWatchPatrolsForView(
  minute: number,
  patrolDistrict: DistrictId,
  districtWatches: readonly DistrictId[]
): readonly Vec2[] {
  const beats = [...WATCH_BASE_BEATS, CAPTAIN_BEATS[patrolDistrict]];
  return [...beats.map((id, i) => beatPosition(id, minute, i)), ...districtWatches.map((d) => DISTRICT_WATCH_POSTS[d])];
}

export function computeWatchLanterns(world: Pick<WorldState, "minute" | "magistrat" | "districtWatches">): readonly Vec2[] {
  return computeWatchPatrolsForView(world.minute, world.magistrat?.patrolDistrict ?? "market_suburb", world.districtWatches ?? []);
}
