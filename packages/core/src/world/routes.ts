import { findWalkRoute } from "../nav/pathfinder";
import type { WalkRoute } from "../nav/types";
import { getTownGraph, type TownId } from "../towns/registry";
import { plotDoorway } from "./create";

/**
 * Pure memo of doorway-to-doorway walking routes keyed by `townId:from->to`.
 * Routes depend only on the immutable town `NavGraph`, so caching is deterministic and side-effect free.
 */
const routeCache = new Map<string, WalkRoute>();

export function plotToPlotRoute(fromPlotId: string, toPlotId: string, townId: TownId = "kronburg"): WalkRoute {
  const key = `${townId}:${fromPlotId}->${toPlotId}`;
  const hit = routeCache.get(key);
  if (hit) return hit;
  const route = findWalkRoute(
    getTownGraph(townId),
    plotDoorway(fromPlotId, townId),
    plotDoorway(toPlotId, townId)
  );
  routeCache.set(key, route);
  return route;
}

const districtCache = new Map<string, string>();

export function plotDistrict(plotId: string, townId: TownId = "kronburg"): string | null {
  const key = `${townId}:${plotId}`;
  const hit = districtCache.get(key);
  if (hit) return hit;
  const plot = getTownGraph(townId).plots.find((p) => p.id === plotId);
  if (!plot) return null;
  districtCache.set(key, plot.district);
  return plot.district;
}
