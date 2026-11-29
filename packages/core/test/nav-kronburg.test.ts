import { describe, expect, it } from "vitest";
import {
  advanceTravel,
  crossesForbiddenBarrier,
  dist,
  findWalkRoute,
  KRONBURG_TOWN,
  roll,
  startTravel,
  validateTown,
} from "../src/index";

describe("Kronburg-on-Brook NavGraph & continuous pathfinder", () => {
  it("passes full town geometry, connectivity, non-overlap, and fairness validation", () => {
    const report = validateTown(KRONBURG_TOWN);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
    expect(Object.keys(report.manorMeanMinutes).length).toBeGreaterThanOrEqual(4);
  });

  it("reaches every plaza and plot from every starting manor without crossing cliffs or brook illegally", () => {
    const manors = KRONBURG_TOWN.plots.filter((p) => p.kind === "manor");
    expect(manors.length).toBeGreaterThanOrEqual(4);

    for (const manor of manors) {
      for (const plot of KRONBURG_TOWN.plots) {
        const route = findWalkRoute(KRONBURG_TOWN, manor.doorway, plot.doorway);
        expect(route.points.length).toBeGreaterThanOrEqual(1);
        expect(dist(route.points[route.points.length - 1], route.snappedTarget)).toBeLessThan(1);

        for (const seg of route.segments) {
          expect(
            crossesForbiddenBarrier(KRONBURG_TOWN, seg.from, seg.to, seg.splineId)
          ).toBe(false);
        }
      }
    }
  });

  it("handles 200 arbitrary free-click points across cliffs, river, and plazas without illegal crossings", () => {
    for (let i = 0; i < 200; i++) {
      const from = {
        x: roll(`from:x:${i}`) * KRONBURG_TOWN.width,
        y: roll(`from:y:${i}`) * KRONBURG_TOWN.height,
      };
      const target = {
        x: roll(`to:x:${i}`) * KRONBURG_TOWN.width,
        y: roll(`to:y:${i}`) * KRONBURG_TOWN.height,
      };
      const route = findWalkRoute(KRONBURG_TOWN, from, target);
      expect(Number.isFinite(route.estimatedMinutes)).toBe(true);
      expect(route.estimatedMinutes).toBeGreaterThanOrEqual(0);

      for (const seg of route.segments) {
        expect(
          crossesForbiddenBarrier(KRONBURG_TOWN, seg.from, seg.to, seg.splineId)
        ).toBe(false);
      }
    }
  });

  it("records gate_toll trigger on Imperial Highway and advances travel smoothly", () => {
    const tradingDoor = KRONBURG_TOWN.plots.find((p) => p.id === "ws_market_trading")!.doorway;
    const imperialRoadEnd = { x: 2240, y: 1340 };

    const route = findWalkRoute(KRONBURG_TOWN, tradingDoor, imperialRoadEnd);
    expect(route.crossedTriggers).toContain("trig_imperial_gate");
    expect(route.estimatedMinutes).toBeGreaterThan(2);

    let travel = startTravel(route);
    expect(travel.done).toBe(false);

    let steps = 0;
    while (!travel.done && steps < 100) {
      travel = advanceTravel(travel, 0.5, undefined, KRONBURG_TOWN.triggers);
      steps += 1;
    }

    expect(travel.done).toBe(true);
    expect(dist(travel.position, route.snappedTarget)).toBeLessThan(1e-3);
    expect(travel.passedTriggers).toContain("trig_imperial_gate");
  });
});
