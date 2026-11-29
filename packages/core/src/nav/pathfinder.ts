import { byId } from "../rng/prng";
import {
  closestPointOnPolygon,
  pointInPolygon,
  segmentIntersectsPolyline,
  segmentsIntersect,
} from "./polygon";
import {
  dist,
  distSq,
  lerpVec2,
  polylineLength,
  projectOntoPolyline,
  sampleSpline,
  slicePolylineByArc,
} from "./spline";
import {
  SURFACE_SPEED_FACTORS,
  type NavGraph,
  type RouteSegment,
  type SurfaceClass,
  type TravelState,
  type Vec2,
  type WalkRoute,
} from "./types";

export const DEFAULT_WALK_SPEED_PX_PER_MIN = 96;

export type SnapLocation =
  | {
      readonly kind: "plaza";
      readonly plazaId: string;
      readonly point: Vec2;
      readonly surface: SurfaceClass;
      readonly distanceSq: number;
    }
  | {
      readonly kind: "spline";
      readonly splineId: string;
      readonly point: Vec2;
      readonly arcOffsetPx: number;
      readonly surface: SurfaceClass;
      readonly distanceSq: number;
    };

interface SampledSpline {
  readonly splineId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly surface: SurfaceClass;
  readonly points: readonly Vec2[];
  readonly lengthPx: number;
}

const splineCache = new WeakMap<NavGraph, Map<string, SampledSpline>>();

export function getSampledSplines(nav: NavGraph): Map<string, SampledSpline> {
  const cached = splineCache.get(nav);
  if (cached) return cached;

  const map = new Map<string, SampledSpline>();
  for (const sp of nav.splines) {
    const pts = sampleSpline(sp.controlPoints, 8);
    map.set(sp.id, {
      splineId: sp.id,
      fromNodeId: sp.fromNodeId,
      toNodeId: sp.toNodeId,
      surface: sp.surface,
      points: pts,
      lengthPx: polylineLength(pts),
    });
  }
  splineCache.set(nav, map);
  return map;
}

export function crossesForbiddenBarrier(
  nav: NavGraph,
  a: Vec2,
  b: Vec2,
  splineId?: string
): boolean {
  for (const barrier of nav.barriers) {
    if (splineId && barrier.allowedSplineIds.includes(splineId)) {
      continue;
    }
    if (segmentIntersectsPolyline(a, b, barrier.polyline)) {
      return true;
    }
  }
  return false;
}

/**
 * Projects any arbitrary world coordinate onto the nearest walkable PlazaZone or WaySpline.
 */
export function snapToWalkable(nav: NavGraph, pt: Vec2): SnapLocation {
  // 1. Inside a PlazaZone -> exact pixel click inside plaza
  for (const plaza of nav.plazas) {
    if (pointInPolygon(pt, plaza.polygon)) {
      return {
        kind: "plaza",
        plazaId: plaza.id,
        point: pt,
        surface: plaza.surface,
        distanceSq: 0,
      };
    }
  }

  let best: SnapLocation | null = null;
  const sampled = getSampledSplines(nav);

  // 2. Closest point on any PlazaZone boundary
  for (const plaza of nav.plazas) {
    const cp = closestPointOnPolygon(pt, plaza.polygon);
    if (!best || cp.distanceSq < best.distanceSq) {
      best = {
        kind: "plaza",
        plazaId: plaza.id,
        point: cp.point,
        surface: plaza.surface,
        distanceSq: cp.distanceSq,
      };
    }
  }

  // 3. Closest point along any sampled WaySpline
  for (const sp of nav.splines) {
    const smp = sampled.get(sp.id)!;
    const pr = projectOntoPolyline(pt, smp.points);
    if (!best || pr.distanceSq < best.distanceSq) {
      best = {
        kind: "spline",
        splineId: sp.id,
        point: pr.point,
        arcOffsetPx: pr.arcOffsetPx,
        surface: sp.surface,
        distanceSq: pr.distanceSq,
      };
    }
  }

  if (!best) {
    throw new Error(`NavGraph '${nav.id}' has no walkable splines or plazas`);
  }
  return best;
}

interface GraphEdge {
  readonly to: string;
  readonly costMinutes: number;
  readonly points: readonly Vec2[];
  readonly surface: SurfaceClass;
  readonly splineId?: string;
}

function edgeMinutes(lengthPx: number, surface: SurfaceClass, baseSpeedPxPerMin: number): number {
  const speed = Math.max(1, baseSpeedPxPerMin * SURFACE_SPEED_FACTORS[surface]);
  return lengthPx / speed;
}

export function findWalkRoute(
  nav: NavGraph,
  fromPt: Vec2,
  targetPt: Vec2,
  baseSpeedPxPerMin = DEFAULT_WALK_SPEED_PX_PER_MIN
): WalkRoute {
  const originSnap = snapToWalkable(nav, fromPt);
  const targetSnap = snapToWalkable(nav, targetPt);
  const sampled = getSampledSplines(nav);

  const nodeMap = new Map<string, Vec2>();
  for (const n of nav.nodes) {
    nodeMap.set(n.id, { x: n.x, y: n.y });
  }

  const adj = new Map<string, GraphEdge[]>();
  const addDirEdge = (
    u: string,
    v: string,
    points: readonly Vec2[],
    surface: SurfaceClass,
    splineId?: string
  ) => {
    const len = polylineLength(points);
    const cost = edgeMinutes(len, surface, baseSpeedPxPerMin);
    let list = adj.get(u);
    if (!list) {
      list = [];
      adj.set(u, list);
    }
    list.push({ to: v, costMinutes: cost, points, surface, splineId });
  };

  // Base WaySplines
  for (const sp of nav.splines) {
    const smp = sampled.get(sp.id)!;
    const u = `node:${sp.fromNodeId}`;
    const v = `node:${sp.toNodeId}`;
    addDirEdge(u, v, smp.points, sp.surface, sp.id);
    addDirEdge(v, u, [...smp.points].reverse(), sp.surface, sp.id);
  }

  // Base PlazaZones (convex chord mesh between entry nodes)
  for (const plaza of nav.plazas) {
    const entries = plaza.entryNodeIds;
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const pA = nodeMap.get(entries[i]);
        const pB = nodeMap.get(entries[j]);
        if (!pA || !pB) continue;
        const u = `node:${entries[i]}`;
        const v = `node:${entries[j]}`;
        addDirEdge(u, v, [pA, pB], plaza.surface);
        addDirEdge(v, u, [pB, pA], plaza.surface);
      }
    }
  }

  const ORIGIN_ID = "__origin__";
  const TARGET_ID = "__target__";

  const attachSnap = (vertexId: string, snap: SnapLocation, outgoing: boolean) => {
    if (snap.kind === "plaza") {
      const plaza = nav.plazas.find((p) => p.id === snap.plazaId)!;
      for (const entryId of plaza.entryNodeIds) {
        const entryPt = nodeMap.get(entryId);
        if (!entryPt) continue;
        const nId = `node:${entryId}`;
        if (outgoing) {
          addDirEdge(vertexId, nId, [snap.point, entryPt], plaza.surface);
        } else {
          addDirEdge(nId, vertexId, [entryPt, snap.point], plaza.surface);
        }
      }
    } else {
      const smp = sampled.get(snap.splineId)!;
      const toStart = slicePolylineByArc(smp.points, snap.arcOffsetPx, 0);
      const toEnd = slicePolylineByArc(smp.points, snap.arcOffsetPx, smp.lengthPx);
      const nFrom = `node:${smp.fromNodeId}`;
      const nTo = `node:${smp.toNodeId}`;

      if (outgoing) {
        addDirEdge(vertexId, nFrom, toStart, smp.surface, smp.splineId);
        addDirEdge(vertexId, nTo, toEnd, smp.surface, smp.splineId);
      } else {
        addDirEdge(nFrom, vertexId, [...toStart].reverse(), smp.surface, smp.splineId);
        addDirEdge(nTo, vertexId, [...toEnd].reverse(), smp.surface, smp.splineId);
      }
    }
  };

  attachSnap(ORIGIN_ID, originSnap, true);
  attachSnap(TARGET_ID, targetSnap, false);

  // Direct intra-plaza or intra-spline shortcut
  if (originSnap.kind === "plaza" && targetSnap.kind === "plaza") {
    if (originSnap.plazaId === targetSnap.plazaId) {
      addDirEdge(
        ORIGIN_ID,
        TARGET_ID,
        [originSnap.point, targetSnap.point],
        originSnap.surface
      );
    }
  } else if (originSnap.kind === "spline" && targetSnap.kind === "spline") {
    if (originSnap.splineId === targetSnap.splineId) {
      const smp = sampled.get(originSnap.splineId)!;
      const sub = slicePolylineByArc(smp.points, originSnap.arcOffsetPx, targetSnap.arcOffsetPx);
      addDirEdge(ORIGIN_ID, TARGET_ID, sub, smp.surface, smp.splineId);
    }
  }

  // Deterministic Dijkstra
  const bestCost = new Map<string, number>();
  const prevEdge = new Map<string, { readonly from: string; readonly edge: GraphEdge }>();
  const visited = new Set<string>();
  bestCost.set(ORIGIN_ID, 0);

  while (true) {
    let cur: string | null = null;
    let curCost = Infinity;
    for (const [id, c] of bestCost.entries()) {
      if (visited.has(id)) continue;
      if (c < curCost || (c === curCost && cur !== null && byId(id, cur) < 0)) {
        cur = id;
        curCost = c;
      }
    }
    if (cur === null || cur === TARGET_ID) break;
    visited.add(cur);

    const edges = adj.get(cur);
    if (!edges) continue;
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      const cand = curCost + edge.costMinutes;
      const prev = bestCost.get(edge.to);
      if (prev === undefined || cand < prev - 1e-9) {
        bestCost.set(edge.to, cand);
        prevEdge.set(edge.to, { from: cur, edge });
      }
    }
  }

  const chain: GraphEdge[] = [];
  if (bestCost.has(TARGET_ID)) {
    let cursor = TARGET_ID;
    while (cursor !== ORIGIN_ID) {
      const step = prevEdge.get(cursor);
      if (!step) break;
      chain.push(step.edge);
      cursor = step.from;
    }
    chain.reverse();
  }

  // Optional tiny doorway step if origin is a nearby courtyard doorway on the same side of barriers
  const segments: RouteSegment[] = [];
  const points: Vec2[] = [];

  const doorwayDist = dist(fromPt, originSnap.point);
  if (
    doorwayDist > 0.5 &&
    doorwayDist <= 28 &&
    !crossesForbiddenBarrier(nav, fromPt, originSnap.point)
  ) {
    points.push(fromPt);
    segments.push({
      from: fromPt,
      to: originSnap.point,
      lengthPx: doorwayDist,
      surface: originSnap.surface,
      speedFactor: SURFACE_SPEED_FACTORS[originSnap.surface],
    });
  } else {
    points.push(originSnap.point);
  }

  for (const edge of chain) {
    for (let i = 0; i < edge.points.length - 1; i++) {
      const a = edge.points[i];
      const b = edge.points[i + 1];
      const len = dist(a, b);
      if (len <= 1e-4) continue;
      if (distSq(points[points.length - 1], a) > 1e-4) {
        const bridgeLen = dist(points[points.length - 1], a);
        segments.push({
          from: points[points.length - 1],
          to: a,
          lengthPx: bridgeLen,
          surface: edge.surface,
          speedFactor: SURFACE_SPEED_FACTORS[edge.surface],
          splineId: edge.splineId,
        });
        points.push(a);
      }
      segments.push({
        from: a,
        to: b,
        lengthPx: len,
        surface: edge.surface,
        speedFactor: SURFACE_SPEED_FACTORS[edge.surface],
        splineId: edge.splineId,
      });
      points.push(b);
    }
  }

  let totalLengthPx = 0;
  let estimatedMinutes = 0;
  const crossedTriggerSet = new Set<string>();

  for (const seg of segments) {
    totalLengthPx += seg.lengthPx;
    estimatedMinutes += seg.lengthPx / Math.max(1, baseSpeedPxPerMin * seg.speedFactor);
    for (const trig of nav.triggers) {
      if (segmentsIntersect(seg.from, seg.to, trig.a, trig.b)) {
        crossedTriggerSet.add(trig.id);
      }
    }
  }

  return {
    origin: fromPt,
    snappedOrigin: originSnap.point,
    requestedTarget: targetPt,
    snappedTarget: targetSnap.point,
    points,
    segments,
    totalLengthPx,
    estimatedMinutes,
    crossedTriggers: [...crossedTriggerSet].sort(byId),
  };
}

export function startTravel(route: WalkRoute): TravelState {
  const startPos = route.points.length > 0 ? route.points[0] : route.snappedOrigin;
  const firstSurf = route.segments.length > 0 ? route.segments[0].surface : "paved";
  return {
    route,
    segIndex: 0,
    segOffsetPx: 0,
    position: startPos,
    currentSurface: firstSurf,
    done: route.segments.length === 0,
    passedTriggers: [],
  };
}

export function advanceTravel(
  travel: TravelState,
  deltaMinutes: number,
  baseSpeedPxPerMin = DEFAULT_WALK_SPEED_PX_PER_MIN,
  triggers: readonly { readonly id: string; readonly a: Vec2; readonly b: Vec2 }[] = []
): TravelState {
  if (travel.done || deltaMinutes <= 0 || travel.route.segments.length === 0) {
    return travel;
  }

  let remMinutes = deltaMinutes;
  let segIndex = travel.segIndex;
  let segOffsetPx = travel.segOffsetPx;
  const passed = new Set<string>(travel.passedTriggers);
  const segs = travel.route.segments;

  while (remMinutes > 1e-9 && segIndex < segs.length) {
    const seg = segs[segIndex];
    const speedPxPerMin = Math.max(1, baseSpeedPxPerMin * seg.speedFactor);
    const remSegPx = Math.max(0, seg.lengthPx - segOffsetPx);
    const timeForSeg = remSegPx / speedPxPerMin;

    const prevT = seg.lengthPx > 1e-6 ? segOffsetPx / seg.lengthPx : 0;
    const prevPt = lerpVec2(seg.from, seg.to, prevT);

    if (remMinutes >= timeForSeg - 1e-9) {
      remMinutes -= timeForSeg;
      for (const trig of triggers) {
        if (segmentsIntersect(prevPt, seg.to, trig.a, trig.b)) {
          passed.add(trig.id);
        }
      }
      segIndex += 1;
      segOffsetPx = 0;
    } else {
      segOffsetPx += remMinutes * speedPxPerMin;
      remMinutes = 0;
      const newT = seg.lengthPx > 1e-6 ? Math.min(1, segOffsetPx / seg.lengthPx) : 1;
      const newPt = lerpVec2(seg.from, seg.to, newT);
      for (const trig of triggers) {
        if (segmentsIntersect(prevPt, newPt, trig.a, trig.b)) {
          passed.add(trig.id);
        }
      }
    }
  }

  if (segIndex >= segs.length) {
    const lastSeg = segs[segs.length - 1];
    return {
      route: travel.route,
      segIndex: segs.length,
      segOffsetPx: 0,
      position: lastSeg.to,
      currentSurface: lastSeg.surface,
      done: true,
      passedTriggers: [...passed].sort(byId),
    };
  }

  const curSeg = segs[segIndex];
  const t = curSeg.lengthPx > 1e-6 ? Math.min(1, segOffsetPx / curSeg.lengthPx) : 0;
  return {
    route: travel.route,
    segIndex,
    segOffsetPx,
    position: lerpVec2(curSeg.from, curSeg.to, t),
    currentSurface: curSeg.surface,
    done: false,
    passedTriggers: [...passed].sort(byId),
  };
}
