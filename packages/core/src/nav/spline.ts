import type { Vec2 } from "./types";

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distSq(a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

export function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function catmullRomPoint(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/**
 * Evaluates a smooth Catmull-Rom polyline through `controlPoints`.
 * For 2 control points, returns the straight segment `[p0, p1]`.
 */
export function sampleSpline(controlPoints: readonly Vec2[], subdivisionsPerSpan = 8): Vec2[] {
  if (controlPoints.length === 0) return [];
  if (controlPoints.length === 1) return [controlPoints[0]];
  if (controlPoints.length === 2) return [controlPoints[0], controlPoints[1]];

  const out: Vec2[] = [];
  const n = controlPoints.length;
  const steps = Math.max(2, subdivisionsPerSpan);

  for (let i = 0; i < n - 1; i++) {
    const p0 = controlPoints[Math.max(0, i - 1)];
    const p1 = controlPoints[i];
    const p2 = controlPoints[i + 1];
    const p3 = controlPoints[Math.min(n - 1, i + 2)];

    const limit = i === n - 2 ? steps : steps - 1;
    for (let s = 0; s <= limit; s++) {
      const t = s / steps;
      out.push(catmullRomPoint(p0, p1, p2, p3, t));
    }
  }
  return out;
}

export function polylineLength(points: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length - 1; i++) {
    sum += dist(points[i], points[i + 1]);
  }
  return sum;
}

export interface PolylineProjection {
  readonly point: Vec2;
  readonly distanceSq: number;
  readonly segmentIndex: number;
  readonly segmentT: number;
  readonly arcOffsetPx: number;
}

export function projectOntoSegment(
  p: Vec2,
  a: Vec2,
  b: Vec2
): { readonly point: Vec2; readonly t: number; readonly distanceSq: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-9) {
    return { point: a, t: 0, distanceSq: distSq(p, a) };
  }
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const proj = { x: a.x + vx * t, y: a.y + vy * t };
  return { point: proj, t, distanceSq: distSq(p, proj) };
}

export function projectOntoPolyline(p: Vec2, poly: readonly Vec2[]): PolylineProjection {
  if (poly.length === 0) {
    throw new Error("Cannot project onto empty polyline");
  }
  if (poly.length === 1) {
    return {
      point: poly[0],
      distanceSq: distSq(p, poly[0]),
      segmentIndex: 0,
      segmentT: 0,
      arcOffsetPx: 0,
    };
  }

  let best: PolylineProjection | null = null;
  let runningArc = 0;

  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const segLen = dist(a, b);
    const pr = projectOntoSegment(p, a, b);
    if (!best || pr.distanceSq < best.distanceSq) {
      best = {
        point: pr.point,
        distanceSq: pr.distanceSq,
        segmentIndex: i,
        segmentT: pr.t,
        arcOffsetPx: runningArc + segLen * pr.t,
      };
    }
    runningArc += segLen;
  }

  return best!;
}

/**
 * Extracts the exact sub-polyline between two arc offsets along `poly`.
 */
export function slicePolylineByArc(
  poly: readonly Vec2[],
  startArcPx: number,
  endArcPx: number
): Vec2[] {
  if (poly.length < 2) return [...poly];
  const reversed = startArcPx > endArcPx;
  const lo = Math.max(0, Math.min(startArcPx, endArcPx));
  const hi = Math.max(startArcPx, endArcPx);

  const pts: Vec2[] = [];
  let acc = 0;

  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const segLen = dist(a, b);
    const nextAcc = acc + segLen;

    if (segLen > 1e-6 && nextAcc >= lo - 1e-6 && acc <= hi + 1e-6) {
      const t0 = Math.max(0, Math.min(1, (lo - acc) / segLen));
      const t1 = Math.max(0, Math.min(1, (hi - acc) / segLen));
      const pStart = lerpVec2(a, b, t0);
      const pEnd = lerpVec2(a, b, t1);
      if (pts.length === 0 || distSq(pts[pts.length - 1], pStart) > 1e-6) {
        pts.push(pStart);
      }
      if (distSq(pts[pts.length - 1], pEnd) > 1e-6) {
        pts.push(pEnd);
      }
    }
    acc = nextAcc;
  }

  if (pts.length === 0) {
    pts.push(poly[0]);
  }
  return reversed ? pts.reverse() : pts;
}
