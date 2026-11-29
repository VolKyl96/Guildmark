import { findWalkRoute } from "../nav/pathfinder";
import type { WalkRoute } from "../nav/types";
import { KRONBURG_TOWN } from "../towns/kronburg";
import { plotDoorway } from "./create";

/**
 * Pure memo of doorway-to-doorway walking routes. Routes depend only on the
 * immutable Kronburg NavGraph, so caching is deterministic and side-effect free.
 */
const routeCache = new Map<string, WalkRoute>();

export function plotToPlotRoute(fromPlotId: string, toPlotId: string): WalkRoute {
  const key = `${fromPlotId}->${toPlotId}`;
  const hit = routeCache.get(key);
  if (hit) return hit;
  const route = findWalkRoute(KRONBURG_TOWN, plotDoorway(fromPlotId), plotDoorway(toPlotId));
  routeCache.set(key, route);
  return route;
}

const districtCache = new Map<string, string>();

export function plotDistrict(plotId: string): string | null {
  const hit = districtCache.get(plotId);
  if (hit) return hit;
  const plot = KRONBURG_TOWN.plots.find((p) => p.id === plotId);
  if (!plot) return null;
  districtCache.set(plotId, plot.district);
  return plot.district;
}
