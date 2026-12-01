import { describe, expect, it } from "vitest";
import { analyzeTownFairness, KRONBURG_TOWN } from "../src/index";

describe("Town fairness & street traffic analyzer", () => {
  const report = analyzeTownFairness(KRONBURG_TOWN);

  it("scores every Kronburg manor fairly within the validator's spread bound", () => {
    const manorIds = KRONBURG_TOWN.plots.filter((p) => p.kind === "manor").map((p) => p.id);
    expect(report.manors.map((m) => m.plotId)).toEqual(manorIds);
    for (const m of report.manors) {
      expect(Number.isFinite(m.plazaMeanMinutes) && m.plazaMeanMinutes > 0, m.plotId).toBe(true);
      expect(Number.isFinite(m.civicMeanMinutes)).toBe(true);
      expect(m.fairnessScore).toBeGreaterThanOrEqual(0);
      expect(m.fairnessScore).toBeLessThanOrEqual(100);
    }
    expect(report.spreadRatio).toBeGreaterThanOrEqual(1);
    expect(report.spreadRatio).toBeLessThanOrEqual(1.75);
  });

  it("heats the central bridges and normalizes heat to a peak of 1", () => {
    for (const id of ["sp_mill_bridge", "sp_imperial_bridge"]) {
      expect(report.splineTrips[id], id).toBeGreaterThan(0);
      expect(report.splineHeat[id], id).toBeGreaterThan(0);
      expect(report.splineHeat[id], id).toBeLessThanOrEqual(1);
    }
    expect(Object.keys(report.splineHeat).sort()).toEqual(KRONBURG_TOWN.splines.map((s) => s.id).sort());
    expect(Math.max(...Object.values(report.splineHeat))).toBe(1);
  });

  it("is deterministic and degrades gracefully on an empty town", () => {
    expect(analyzeTownFairness(KRONBURG_TOWN)).toEqual(report);
    const empty = analyzeTownFairness({ ...KRONBURG_TOWN, plots: [], plazas: [] });
    expect(empty.manors).toEqual([]);
    expect(empty.spreadRatio).toBe(1);
    expect(Object.values(empty.splineHeat).every((h) => h === 0)).toBe(true);
  });
});
