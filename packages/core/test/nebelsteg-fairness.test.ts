import { describe, expect, it } from "vitest";
import {
  analyzeTownFairness,
  applyPlayerCommand,
  balanceFailures,
  computeWatchLanterns,
  createInitialWorld,
  districtsForTown,
  getTownGraph,
  NEBELSTEG_TOWN,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  runBalanceScenario,
  stepWorld,
  totalWorldGold,
  validateTown,
  viewFor,
} from "../src/index";

describe("Multi-town registry & river-island city of Nebelsteg", () => {
  it("validates Nebelsteg's 3-island / 4-channel NavGraph with zero errors and 4 yard slots per plot", () => {
    expect(getTownGraph("nebelsteg")).toBe(NEBELSTEG_TOWN);
    const report = validateTown(NEBELSTEG_TOWN);
    expect(report.errors).toEqual([]);
    expect(report.valid).toBe(true);
    expect(NEBELSTEG_TOWN.barriers.filter((b) => b.kind === "brook").length).toBe(4);
    for (const plot of NEBELSTEG_TOWN.plots) {
      expect(plot.yardSlots).toHaveLength(4);
      expect(districtsForTown("nebelsteg")).toContain(plot.district);
    }
    // Craft Spit waterwheels power smithies, weaveries, mills and breweries.
    const spitWheels = NEBELSTEG_TOWN.plots.filter((p) => p.district === "craft_spit" && p.hasWaterwheel);
    expect(spitWheels.length).toBeGreaterThanOrEqual(5);
  });

  it("scores every Nebelsteg manor fairly within the spread bound and heats central island bridges", () => {
    const fairness = analyzeTownFairness(NEBELSTEG_TOWN);
    const manorIds = NEBELSTEG_TOWN.plots.filter((p) => p.kind === "manor").map((p) => p.id);
    expect(manorIds.length).toBeGreaterThanOrEqual(8);
    expect(fairness.manors.map((m) => m.plotId)).toEqual(manorIds);
    expect(fairness.spreadRatio).toBeGreaterThanOrEqual(1);
    expect(fairness.spreadRatio).toBeLessThanOrEqual(1.75);
    for (const bridgeId of ["sp_citadel_spit_bridge", "sp_mill_bridge", "sp_stone_bridge"]) {
      expect(fairness.splineTrips[bridgeId], bridgeId).toBeGreaterThan(0);
      expect(fairness.splineHeat[bridgeId], bridgeId).toBeGreaterThan(0);
    }
  });

  it("places houses, customers, watch patrols, and Syndicate routes on Nebelsteg coordinates without leaking secrets", () => {
    const world = createInitialWorld({ townId: "nebelsteg", secret: 0x91a2b3c4, playerOrigin: "merchants" });
    expect(world.townId).toBe("nebelsteg");
    expect(world.magistrat.patrolDistrict).toBe("harbor_wharves");
    expect(districtsForTown("nebelsteg")).toContain(world.unrevealedDisaster.targetDistrict);

    const view = viewFor(world, PLAYER_DYNASTY_ID);
    expect(view.townId).toBe("nebelsteg");
    expect("secret" in (view as unknown as Record<string, unknown>)).toBe(false);

    const lanterns = computeWatchLanterns(world);
    expect(lanterns.length).toBeGreaterThanOrEqual(4);
    for (const pt of lanterns) {
      expect(pt.x).toBeGreaterThanOrEqual(0);
      expect(pt.x).toBeLessThanOrEqual(NEBELSTEG_TOWN.width);
      expect(pt.y).toBeGreaterThanOrEqual(0);
      expect(pt.y).toBeLessThanOrEqual(NEBELSTEG_TOWN.height);
    }

    const gold0 = totalWorldGold(world);
    const moved = applyPlayerCommand(world, PLAYER_DYNASTY_ID, {
      type: "moveHero",
      target: plotDoorway("plot_cathedral", "nebelsteg"),
    });
    const stepped = stepWorld(moved, 30);
    expect(totalWorldGold(stepped)).toBe(gold0);
  });

  it("runs a 2-year AI chronicle in Nebelsteg deterministically with zero gold drift and healthy guilds", () => {
    const first = runBalanceScenario({ years: 2, playerOrigin: "yeomen", townId: "nebelsteg", drivePlayerWithAi: true, secret: 0x4eb157e9 });
    const second = runBalanceScenario({ years: 2, playerOrigin: "yeomen", townId: "nebelsteg", drivePlayerWithAi: true, secret: 0x4eb157e9 });
    expect(first).toEqual(second);
    expect(balanceFailures(first)).toEqual([]);
  });
});
