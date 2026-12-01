import { findWalkRoute } from "../nav/pathfinder";
import type { NavGraph, Vec2 } from "../nav/types";

export interface ManorFairness {
  readonly plotId: string;
  readonly plazaMeanMinutes: number;
  readonly civicMeanMinutes: number;
  /** 0..100: 100 when equal to the town's mean manor travel time, lower as deviation grows. */
  readonly fairnessScore: number;
}

export interface TownFairnessReport {
  readonly manors: readonly ManorFairness[];
  /** Max / min `plazaMeanMinutes` across manors (`1` when `< 2` manors). */
  readonly spreadRatio: number;
  /** Normalized `0..1` traffic intensity per `spline.id` across all plot-to-plot shortest paths. */
  readonly splineHeat: Readonly<Record<string, number>>;
  /** Raw traversal count per `spline.id`. */
  readonly splineTrips: Readonly<Record<string, number>>;
}

const mean = (values: readonly number[]): number =>
  values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : 0;

const centroid = (polygon: readonly Vec2[]): Vec2 => ({
  x: mean(polygon.map((v) => v.x)),
  y: mean(polygon.map((v) => v.y)),
});

/** Pure walking-fairness and street-traffic analysis of a town graph (same metric as `validateTown`). */
export function analyzeTownFairness(town: NavGraph): TownFairnessReport {
  const civics = town.plots.filter((p) => p.kind === "civic");
  const hubs = town.plazas.map((pl) => centroid(pl.polygon));
  const minutes = (from: Vec2, to: Vec2) => findWalkRoute(town, from, to).estimatedMinutes;

  const raw = town.plots
    .filter((p) => p.kind === "manor")
    .map((manor) => ({
      plotId: manor.id,
      plazaMeanMinutes: mean(hubs.map((hub) => minutes(manor.doorway, hub))),
      civicMeanMinutes: mean(civics.map((c) => minutes(manor.doorway, c.doorway))),
    }));

  const avgPlazaMean = mean(raw.map((m) => m.plazaMeanMinutes));
  const manors: ManorFairness[] = raw.map((m) => ({
    ...m,
    fairnessScore: Math.round(
      Math.max(0, Math.min(100, 100 * (1 - Math.abs(m.plazaMeanMinutes - avgPlazaMean) / Math.max(1, avgPlazaMean))))
    ),
  }));

  const plazaMeans = manors.map((m) => m.plazaMeanMinutes);
  const minMean = Math.min(...plazaMeans);
  const spreadRatio = manors.length >= 2 && minMean > 0 ? Math.max(...plazaMeans) / minMean : 1;

  const splineTrips: Record<string, number> = {};
  for (const sp of town.splines) splineTrips[sp.id] = 0;
  for (const a of town.plots) {
    if (a.kind !== "manor" && a.kind !== "civic") continue;
    for (const b of town.plots) {
      if (b.id === a.id) continue;
      const used = new Set<string>();
      for (const seg of findWalkRoute(town, a.doorway, b.doorway).segments) {
        if (seg.splineId !== undefined) used.add(seg.splineId);
      }
      for (const id of used) {
        if (Object.hasOwn(splineTrips, id)) splineTrips[id] += 1;
      }
    }
  }

  const maxTrips = Math.max(0, ...Object.values(splineTrips));
  const splineHeat: Record<string, number> = {};
  for (const sp of town.splines) splineHeat[sp.id] = maxTrips > 0 ? splineTrips[sp.id] / maxTrips : 0;

  return { manors, spreadRatio, splineHeat, splineTrips };
}
