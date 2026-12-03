import { KRONBURG_TOWN, sampleSpline, type NavGraph, type TriggerGate, type Vec2, type WaySpline } from "@guildmark/core";
import type { Graphics } from "pixi.js";
import { INK, jitter, dashedPolyline, polyline, walkPolyline } from "../paint";

const STONE = 0xb7ab94;
const STONE_DARK = 0x6f6454;
const EARTH = 0x9a7c56;

export function paintPlazas(g: Graphics, town: NavGraph = KRONBURG_TOWN): void {
  for (const plaza of town.plazas) {
    const poly = [...plaza.polygon];
    g.poly(poly).fill(STONE);
    // Radiating paving joints.
    const cx = poly.reduce((s, v) => s + v.x, 0) / poly.length;
    const cy = poly.reduce((s, v) => s + v.y, 0) / poly.length;
    for (const k of [0.3, 0.55, 0.78]) {
      g.poly(poly.map((v) => ({ x: cx + (v.x - cx) * k, y: cy + (v.y - cy) * k })))
        .stroke({ width: 1, color: STONE_DARK, alpha: 0.5 });
    }
    for (const v of poly) {
      g.moveTo(cx, cy).lineTo(v.x, v.y).stroke({ width: 1, color: STONE_DARK, alpha: 0.35 });
    }
    g.poly(poly).stroke({ width: 4, color: STONE_DARK, join: "round" });
    g.poly(poly).stroke({ width: 1, color: INK, alpha: 0.7 });
  }
}

function crossTicks(g: Graphics, pts: readonly Vec2[], spacing: number, half: number, width: number, color: number): void {
  walkPolyline(pts, spacing, (pt, t) => {
    g.moveTo(pt.x + t.y * half, pt.y - t.x * half)
      .lineTo(pt.x - t.y * half, pt.y + t.x * half)
      .stroke({ width, color, alpha: 0.8 });
  });
}

function sideRails(g: Graphics, pts: readonly Vec2[], half: number): void {
  for (const side of [-1, 1]) {
    const rail = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: p.x - ((b.y - a.y) / len) * half * side, y: p.y + ((b.x - a.x) / len) * half * side };
    });
    polyline(g, rail, { width: 6, color: STONE_DARK });
    walkPolyline(rail, 14, (pt) => {
      g.rect(pt.x - 3, pt.y - 3, 6, 6).fill(STONE).stroke({ width: 1, color: INK, alpha: 0.6 });
    });
  }
}

function paintSpline(g: Graphics, sp: WaySpline, pts: readonly Vec2[]): void {
  const w = sp.widthPx;
  const round = { cap: "round", join: "round" } as const;
  switch (sp.surface) {
    case "paved":
      polyline(g, pts, { width: w + 4, color: STONE_DARK, ...round });
      polyline(g, pts, { width: w, color: STONE, ...round });
      crossTicks(g, pts, 13, w * 0.4, 1, STONE_DARK);
      break;
    case "cobble_climb":
      polyline(g, pts, { width: w + 5, color: INK, alpha: 0.7, ...round });
      polyline(g, pts, { width: w, color: 0xa89a82, ...round });
      crossTicks(g, pts, 10, w * 0.5, 3, STONE_DARK);
      break;
    case "lane":
      polyline(g, pts, { width: w + 3, color: 0x6d5538, alpha: 0.7, ...round });
      polyline(g, pts, { width: w, color: EARTH, ...round });
      dashedPolyline(g, pts, 5, 9, { width: 2, color: 0x6d5538, alpha: 0.7 });
      break;
    case "trail":
      polyline(g, pts, { width: w * 0.8, color: EARTH, alpha: 0.65, ...round });
      dashedPolyline(g, pts, 10, 8, { width: 1.5, color: INK, alpha: 0.35 });
      break;
    case "ford":
      polyline(g, pts, { width: w * 0.6, color: EARTH, alpha: 0.35, ...round });
      walkPolyline(pts, 15, (pt, _t, i) => {
        g.ellipse(pt.x + (jitter("ford", i) - 0.5) * 8, pt.y, 7, 5)
          .fill(0xa59c8a)
          .stroke({ width: 1.2, color: INK, alpha: 0.7 });
      });
      break;
  }
}

export function paintStreets(g: Graphics, town: NavGraph = KRONBURG_TOWN): void {
  // Bridges last so decks sit above any road they meet.
  const ordered = [...town.splines].sort((a, b) => Number(!!a.isBridge) - Number(!!b.isBridge));
  for (const sp of ordered) {
    const pts = sampleSpline(sp.controlPoints, 8);
    if (!sp.isBridge) {
      paintSpline(g, sp, pts);
      continue;
    }
    const timber = sp.id === "sp_mill_bridge";
    const shadow = pts.map((p) => ({ x: p.x + 8, y: p.y + 6 }));
    polyline(g, shadow, { width: sp.widthPx + 8, color: INK, alpha: 0.25 });
    polyline(g, pts, { width: sp.widthPx + 4, color: timber ? 0x8a6540 : STONE });
    crossTicks(g, pts, timber ? 9 : 16, sp.widthPx * 0.5, 1.2, timber ? 0x4e351f : STONE_DARK);
    sideRails(g, pts, sp.widthPx / 2 + 3);
  }
}

/** Toll arch and alley archway standing across their trigger lines. */
export function paintGate(g: Graphics, gate: TriggerGate): void {
  const toll = gate.type === "gate_toll";
  const rise = toll ? 58 : 36;
  const w = toll ? 24 : 13;
  const body = toll ? STONE : 0x7d6a52;
  g.moveTo(gate.a.x, gate.a.y).lineTo(gate.b.x, gate.b.y).stroke({ width: 3, color: INK, alpha: 0.2 });
  for (const foot of [gate.a, gate.b]) {
    g.rect(foot.x - w / 2, foot.y - rise, w, rise).fill(body).stroke({ width: 1.5, color: INK });
    g.poly([foot.x - w / 2 - 3, foot.y - rise, foot.x, foot.y - rise - w, foot.x + w / 2 + 3, foot.y - rise])
      .fill(toll ? 0x8e3b2a : 0x4c4038)
      .stroke({ width: 1.5, color: INK });
    g.rect(foot.x - 2, foot.y - rise * 0.65, 4, 9).fill(INK);
  }
  const top = (p: Vec2): Vec2 => ({ x: p.x, y: p.y - rise * 0.8 });
  const a = top(gate.a);
  const b = top(gate.b);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - rise * 0.55 };
  g.moveTo(a.x, a.y).quadraticCurveTo(mid.x, mid.y, b.x, b.y).stroke({ width: toll ? 12 : 7, color: body });
  g.moveTo(a.x, a.y).quadraticCurveTo(mid.x, mid.y, b.x, b.y).stroke({ width: 1.5, color: INK });
}
