import {
  getTownGraph,
  resolveMsg,
  segmentsIntersect,
  type ForbiddenBarrier,
  type Locale,
  type TownId,
  type TravelState,
  type Vec2,
  type WalkRoute,
} from "@guildmark/core";
import { Container, Graphics, Text } from "pixi.js";
import { dashedPolyline, GOLD_LEAF, INK, jitter, PARCHMENT, polyline, VERMILION, walkPolyline } from "../paint";
import { paintGate, paintPlazas, paintStreets } from "./roadPaint";

const CURRENT_REDRAW_SEC = 1 / 15;
const FLOW_PX_PER_SEC = 22;

interface Ripple {
  readonly g: Graphics;
  readonly phase: number;
}

function offsetPolyline(pts: readonly Vec2[], offset: number): Vec2[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x - ((b.y - a.y) / len) * offset, y: p.y + ((b.x - a.x) / len) * offset };
  });
}

/** River/brook channels, plazas, streets, bridges, gates and the hero's route lines. */
export class WaterRoadLayer extends Container {
  private readonly brooks: readonly ForbiddenBarrier[];
  private readonly current = new Graphics();
  private readonly ripples: Ripple[] = [];
  private readonly travelRoute = new Graphics();
  private readonly hoverRoute = new Graphics();
  private readonly gateLabels: { text: Text; index: number }[] = [];
  private flowClock = 0;
  private sinceRedraw = CURRENT_REDRAW_SEC;
  private travelKey = "";

  constructor(locale: Locale, private readonly townId: TownId = "kronburg") {
    super();
    this.eventMode = "none";
    const town = getTownGraph(this.townId);
    this.brooks = town.barriers.filter((b) => b.kind === "brook");

    const water = new Graphics();
    const round = { cap: "round", join: "round" } as const;
    for (const b of this.brooks) {
      polyline(water, b.polyline, { width: 66, color: 0x7d7a55, ...round });
      polyline(water, b.polyline, { width: 54, color: INK, alpha: 0.75, ...round });
      polyline(water, b.polyline, { width: 50, color: 0x3f6469, ...round });
      polyline(water, b.polyline, { width: 26, color: 0x2f4f58, ...round });
      this.paintBanks(water, b);
    }
    this.addChild(water, this.current);
    this.addRipples();

    const roads = new Graphics();
    paintPlazas(roads, town);
    paintStreets(roads, town);
    for (const gate of town.triggers) paintGate(roads, gate);
    this.addChild(roads, this.travelRoute, this.hoverRoute);

    town.triggers.forEach((gate, index) => {
      const text = new Text({
        text: resolveMsg(gate.label, locale),
        style: { fontFamily: "EB Garamond, serif", fontSize: 14, fontStyle: "italic", fill: PARCHMENT, stroke: { color: INK, width: 3 } },
      });
      text.anchor.set(0.5, 0);
      text.position.set((gate.a.x + gate.b.x) / 2, Math.max(gate.a.y, gate.b.y) + 8);
      this.gateLabels.push({ text, index });
      this.addChild(text);
    });
  }

  setLocale(locale: Locale): void {
    const triggers = getTownGraph(this.townId).triggers;
    for (const { text, index } of this.gateLabels) {
      text.text = resolveMsg(triggers[index].label, locale);
    }
  }

  /** Dotted preview of where a click would walk the hero. */
  setHoverRoute(route: WalkRoute | null): void {
    this.hoverRoute.clear();
    if (!route || route.points.length < 2) return;
    dashedPolyline(this.hoverRoute, route.points, 3, 9, { width: 4, color: PARCHMENT, alpha: 0.95, cap: "round" });
    const end = route.snappedTarget;
    this.hoverRoute.circle(end.x, end.y, 8).stroke({ width: 2, color: PARCHMENT });
  }

  /** Remaining path of the viewer's walking hero, trimmed as they advance. */
  setTravelPath(travel: TravelState | null, heroPos: Vec2): void {
    const key = travel && !travel.done ? `${heroPos.x.toFixed(0)}:${heroPos.y.toFixed(0)}:${travel.route.totalLengthPx}` : "";
    if (key === this.travelKey) return;
    this.travelKey = key;
    this.travelRoute.clear();
    if (!travel || travel.done) return;
    const rest = [heroPos, ...travel.route.segments.slice(travel.segIndex).map((s) => s.to)];
    dashedPolyline(this.travelRoute, rest, 11, 7, { width: 3.5, color: VERMILION, alpha: 0.9 });
    const end = rest[rest.length - 1];
    this.travelRoute.circle(end.x, end.y, 7).fill({ color: VERMILION, alpha: 0.5 }).stroke({ width: 2, color: GOLD_LEAF });
  }

  update(dtSeconds: number): void {
    this.flowClock += dtSeconds;
    this.sinceRedraw += dtSeconds;
    for (const r of this.ripples) {
      const k = (this.flowClock * 0.9 + r.phase) % 1;
      r.g.scale.set(0.6 + k * 0.7);
      r.g.alpha = Math.sin(k * Math.PI) * 0.85;
    }
    if (this.sinceRedraw < CURRENT_REDRAW_SEC) return;
    this.sinceRedraw = 0;
    this.current.clear();
    for (const b of this.brooks) {
      for (const [offset, speed] of [[-14, 1], [0, 1.35], [13, 0.8]] as const) {
        const lane = offsetPolyline(b.polyline, offset);
        dashedPolyline(this.current, lane, 20, 46, { width: 1.6, color: 0xa9c9c4, alpha: 0.45 }, this.flowClock * FLOW_PX_PER_SEC * speed);
      }
    }
  }

  private paintBanks(g: Graphics, barrier: ForbiddenBarrier): void {
    walkPolyline(barrier.polyline, 26, (pt, t, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const off = 29 + jitter(`${barrier.id}-bank`, i) * 7;
      const x = pt.x - t.y * off * side;
      const y = pt.y + t.x * off * side;
      if (jitter(`${barrier.id}-kind`, i) < 0.55) {
        for (let r = -1; r <= 1; r++) {
          g.moveTo(x + r * 3, y + 3).lineTo(x + r * 5, y - 9 - jitter("reed", i + r) * 6).stroke({ width: 1.4, color: 0x4f5e2e });
        }
      } else {
        g.ellipse(x, y, 5, 3.5).fill(0x928a78).stroke({ width: 1, color: INK, alpha: 0.55 });
      }
    });
  }

  /** Whitewater where bridge piers and fords break the river channels. */
  private addRipples(): void {
    const town = getTownGraph(this.townId);
    for (const barrier of this.brooks) {
      for (const id of barrier.allowedSplineIds) {
        const sp = town.splines.find((s) => s.id === id);
        if (!sp) continue;
        const hit = this.crossingPoint(sp.controlPoints, barrier.polyline);
        if (!hit) continue;
        const reach = sp.widthPx / 2 + 10;
        for (let i = 0; i < 6; i++) {
          const g = new Graphics()
            .moveTo(-9, 0)
            .quadraticCurveTo(0, -6, 9, 0)
            .stroke({ width: 2, color: 0xe6f0ea, cap: "round" });
          g.position.set(hit.x + (i % 2 === 0 ? -reach : reach) + (jitter(id, i) - 0.5) * 10, hit.y - 18 + i * 7);
          this.addChild(g);
          this.ripples.push({ g, phase: jitter(`${id}-phase`, i) });
        }
      }
    }
  }

  private crossingPoint(path: readonly Vec2[], river: readonly Vec2[]): Vec2 | null {
    for (let i = 0; i < path.length - 1; i++) {
      for (let j = 0; j < river.length - 1; j++) {
        const a = river[j];
        const b = river[j + 1];
        if (!segmentsIntersect(path[i], path[i + 1], a, b)) continue;
        const rx = path[i + 1].x - path[i].x;
        const ry = path[i + 1].y - path[i].y;
        const sx = b.x - a.x;
        const sy = b.y - a.y;
        const u = ((a.x - path[i].x) * sy - (a.y - path[i].y) * sx) / (rx * sy - ry * sx);
        return { x: path[i].x + rx * u, y: path[i].y + ry * u };
      }
    }
    return null;
  }
}
