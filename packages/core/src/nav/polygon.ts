import { distSq, projectOntoSegment } from "./spline";
import type { Vec2 } from "./types";

/**
 * Ray-casting point-in-polygon check (supports any simple polygon, inclusive of boundary).
 */
export function pointInPolygon(pt: Vec2, polygon: readonly Vec2[]): boolean {
  if (polygon.length < 3) return false;

  // Treat boundary points within 1e-4 px as inside
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (projectOntoSegment(pt, a, b).distanceSq <= 1e-6) {
      return true;
    }
  }

  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonSignedArea(polygon: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function isConvexPolygon(polygon: readonly Vec2[]): boolean {
  if (polygon.length < 3) return false;
  let sign = 0;
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    const c = polygon[(i + 2) % n];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-6) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return sign !== 0;
}

export function closestPointOnPolygon(
  pt: Vec2,
  polygon: readonly Vec2[]
): { readonly point: Vec2; readonly distanceSq: number } {
  if (pointInPolygon(pt, polygon)) {
    return { point: pt, distanceSq: 0 };
  }
  let bestPt = polygon[0];
  let bestDistSq = distSq(pt, polygon[0]);
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const pr = projectOntoSegment(pt, a, b);
    if (pr.distanceSq < bestDistSq) {
      bestDistSq = pr.distanceSq;
      bestPt = pr.point;
    }
  }
  return { point: bestPt, distanceSq: bestDistSq };
}

function orient(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    p.x <= Math.max(a.x, b.x) + 1e-6 &&
    p.x >= Math.min(a.x, b.x) - 1e-6 &&
    p.y <= Math.max(a.y, b.y) + 1e-6 &&
    p.y >= Math.min(a.y, b.y) - 1e-6
  );
}

/**
 * Proper/touching segment-segment intersection test.
 */
export function segmentsIntersect(p1: Vec2, q1: Vec2, p2: Vec2, q2: Vec2): boolean {
  const o1 = orient(p1, q1, p2);
  const o2 = orient(p1, q1, q2);
  const o3 = orient(p2, q2, p1);
  const o4 = orient(p2, q2, q1);

  if ((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) {
    if ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6)) {
      return true;
    }
  }
  if (Math.abs(o1) <= 1e-6 && onSegment(p1, q1, p2)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(p1, q1, q2)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(p2, q2, p1)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(p2, q2, q1)) return true;
  return false;
}

export function segmentIntersectsPolyline(
  a: Vec2,
  b: Vec2,
  polyline: readonly Vec2[]
): boolean {
  for (let i = 0; i < polyline.length - 1; i++) {
    if (segmentsIntersect(a, b, polyline[i], polyline[i + 1])) {
      return true;
    }
  }
  return false;
}
