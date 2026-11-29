import {
  crossesForbiddenBarrier,
  findWalkRoute,
  getSampledSplines,
  snapToWalkable,
} from "../nav/pathfinder";
import { isConvexPolygon, pointInPolygon, polygonSignedArea } from "../nav/polygon";
import { dist } from "../nav/spline";
import type { NavGraph, PlotSpot } from "../nav/types";

export interface TownValidationReport {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly manorMeanMinutes: Readonly<Record<string, number>>;
}

function plotsOverlap(a: PlotSpot, b: PlotSpot): boolean {
  const ax0 = a.center.x - a.size.w * 0.5;
  const ax1 = a.center.x + a.size.w * 0.5;
  const ay0 = a.center.y - a.size.h * 0.5;
  const ay1 = a.center.y + a.size.h * 0.5;

  const bx0 = b.center.x - b.size.w * 0.5;
  const bx1 = b.center.x + b.size.w * 0.5;
  const by0 = b.center.y - b.size.h * 0.5;
  const by1 = b.center.y + b.size.h * 0.5;

  return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0;
}

export function validateTown(town: NavGraph): TownValidationReport {
  const errors: string[] = [];

  if (town.width <= 0 || town.height <= 0) {
    errors.push("Town dimensions must be positive.");
  }

  // 1. Validate plazas (convexity, area, entry nodes inside/on boundary, barrier-free)
  for (const plaza of town.plazas) {
    if (!isConvexPolygon(plaza.polygon) || Math.abs(polygonSignedArea(plaza.polygon)) < 100) {
      errors.push(`Plaza '${plaza.id}' must be a convex polygon with non-trivial area.`);
    }
    for (const entryId of plaza.entryNodeIds) {
      const n = town.nodes.find((x) => x.id === entryId);
      if (!n) {
        errors.push(`Plaza '${plaza.id}' references missing entry node '${entryId}'.`);
        continue;
      }
      if (!pointInPolygon(n, plaza.polygon)) {
        errors.push(`Plaza '${plaza.id}' entry node '${entryId}' lies outside polygon.`);
      }
    }
    for (let i = 0; i < plaza.polygon.length; i++) {
      const a = plaza.polygon[i];
      const b = plaza.polygon[(i + 1) % plaza.polygon.length];
      if (crossesForbiddenBarrier(town, a, b)) {
        errors.push(`Plaza '${plaza.id}' intersects a forbidden cliff/brook barrier.`);
      }
    }
  }

  // 2. Validate splines against forbidden barriers
  const sampled = getSampledSplines(town);
  for (const sp of town.splines) {
    const smp = sampled.get(sp.id)!;
    for (let i = 0; i < smp.points.length - 1; i++) {
      if (crossesForbiddenBarrier(town, smp.points[i], smp.points[i + 1], sp.id)) {
        errors.push(`Spline '${sp.id}' illegally crosses a cliff/brook barrier.`);
        break;
      }
    }
  }

  // 3. Validate plots: bounds, non-overlap, doorway proximity
  for (let i = 0; i < town.plots.length; i++) {
    const p = town.plots[i];
    const snap = snapToWalkable(town, p.doorway);
    if (Math.sqrt(snap.distanceSq) > 28) {
      errors.push(
        `Plot '${p.id}' doorway is too far (${Math.sqrt(snap.distanceSq).toFixed(1)}px) from walkable network.`
      );
    }
    if (crossesForbiddenBarrier(town, p.doorway, snap.point)) {
      errors.push(`Plot '${p.id}' doorway crosses a barrier to reach its street.`);
    }
    for (let j = i + 1; j < town.plots.length; j++) {
      if (plotsOverlap(p, town.plots[j])) {
        errors.push(`Plots '${p.id}' and '${town.plots[j].id}' overlap.`);
      }
    }
  }

  // 4. Full connectivity & walking fairness from all manors
  const manors = town.plots.filter((p) => p.kind === "manor");
  const manorMeanMinutes: Record<string, number> = {};

  for (const manor of manors) {
    let sumHubMinutes = 0;
    for (const targetPlot of town.plots) {
      if (targetPlot.id === manor.id) continue;
      const route = findWalkRoute(town, manor.doorway, targetPlot.doorway);
      const endPt = route.points[route.points.length - 1];
      if (dist(endPt, route.snappedTarget) > 1.5) {
        errors.push(`Plot '${targetPlot.id}' is unreachable from manor '${manor.id}'.`);
      }
    }
    for (const plaza of town.plazas) {
      const cx = plaza.polygon.reduce((s, v) => s + v.x, 0) / plaza.polygon.length;
      const cy = plaza.polygon.reduce((s, v) => s + v.y, 0) / plaza.polygon.length;
      const r = findWalkRoute(town, manor.doorway, { x: cx, y: cy });
      sumHubMinutes += r.estimatedMinutes;
    }
    manorMeanMinutes[manor.id] =
      town.plazas.length > 0 ? sumHubMinutes / town.plazas.length : 0;
  }

  const means = Object.values(manorMeanMinutes);
  if (means.length >= 2) {
    const minMean = Math.min(...means);
    const maxMean = Math.max(...means);
    if (minMean > 0 && maxMean / minMean > 1.75) {
      errors.push(
        `Manor travel fairness out of bounds: min=${minMean.toFixed(2)}m, max=${maxMean.toFixed(2)}m.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    manorMeanMinutes,
  };
}
