/**
 * Deterministic night watch lanterns (Sprint 04 §4). The simulation's stealth checks and the renderer's
 * `NightLightLayer` call the SAME pure function, so what a player sees is exactly what catches operatives.
 */
import { getSampledSplines } from "../nav/pathfinder";
import { polylineLength, slicePolylineByArc } from "../nav/spline";
import type { DistrictId, Vec2 } from "../nav/types";
import { getTownProfile, type TownId } from "../towns/registry";
import type { WorldState } from "../world/types";

export const WATCH_BASE_BEATS = ["sp_sub_north_to_market", "sp_smithy_to_mill", "sp_stone_bridge"] as const;
export const WATCH_PX_PER_GAME_MINUTE = 9;
/** Default Kronburg Captain beats, kept exported for tests. */
export const CAPTAIN_BEATS: Readonly<Partial<Record<DistrictId, string>>> = getTownProfile("kronburg").captainBeats;
/** Default Kronburg stationary lantern posts, kept exported for tests. */
export const DISTRICT_WATCH_POSTS: Readonly<Partial<Record<DistrictId, Vec2>>> = getTownProfile("kronburg").districtWatchPosts;

function beatPosition(townId: TownId, splineId: string, minute: number, phase: number): Vec2 {
  const town = getTownProfile(townId).graph;
  const smp = getSampledSplines(town).get(splineId) ?? getSampledSplines(town).values().next().value!;
  const points = smp.points;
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
  districtWatches: readonly DistrictId[],
  townId: TownId = "kronburg"
): readonly Vec2[] {
  const profile = getTownProfile(townId);
  const captainSpline = profile.captainBeats[patrolDistrict] ?? profile.captainBeats[profile.defaultPatrolDistrict]!;
  const beats = [...profile.watchBaseBeats, captainSpline];
  const posts = districtWatches.flatMap((d) => {
    const at = profile.districtWatchPosts[d];
    return at ? [at] : [];
  });
  return [...beats.map((id, i) => beatPosition(townId, id, minute, i)), ...posts];
}

export function computeWatchLanterns(
  world: Pick<WorldState, "minute" | "magistrat" | "districtWatches"> & Partial<Pick<WorldState, "townId">>
): readonly Vec2[] {
  const townId = world.townId ?? "kronburg";
  const defaultDistrict = getTownProfile(townId).defaultPatrolDistrict;
  return computeWatchPatrolsForView(
    world.minute,
    world.magistrat?.patrolDistrict ?? defaultDistrict,
    world.districtWatches ?? [],
    townId
  );
}
