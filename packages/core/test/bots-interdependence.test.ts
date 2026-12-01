import { describe, expect, it } from "vitest";
import {
  balanceFailures,
  canDynastyOperateKind,
  caravanDispatchQuote,
  createInitialWorld,
  getSlotOptionsFor,
  guildOfWorkshop,
  HOLTZ_DYNASTY_ID,
  KRONBURG_TOWN,
  ORIGIN_IDS,
  runBalanceScenario,
  runBotTurn,
  stepDawnTithes,
  stepWorkshops,
  stepWorld,
  totalWorldGold,
  validateTown,
  type WorldState,
} from "../src/index";

const SECRET = 0x1234abcd;
const owner = (w: WorldState, plotId: string) => w.workshops.find((x) => x.plotId === plotId)?.ownerDynastyId;

describe("3-guild starting town", () => {
  it("keeps Kronburg valid and fair with the Holtz estate", () => {
    const report = validateTown(KRONBURG_TOWN);
    expect(report.errors).toEqual([]);
    expect(Object.hasOwn(report.manorMeanMinutes, "manor_outskirts_estate")).toBe(true);
  });

  it("staffs all 3 guilds for every origin with no cross-guild yard", () => {
    for (const playerOrigin of ORIGIN_IDS) {
      const w = createInitialWorld({ secret: SECRET, playerOrigin });
      const guilds = new Set(w.workshops.map((x) => guildOfWorkshop(x.kind)));
      expect(guilds).toEqual(new Set(["yeomen", "craftsmen", "merchants"]));
      for (const ws of w.workshops) {
        expect(canDynastyOperateKind(w.dynasties.find((d) => d.id === ws.ownerDynastyId)!, ws.kind)).toBe(true);
      }
      expect([owner(w, "plot_east_pasture"), owner(w, "plot_ne_mine")]).toEqual([HOLTZ_DYNASTY_ID, HOLTZ_DYNASTY_ID]);
      const bread = playerOrigin === "yeomen" ? "dyn_player" : HOLTZ_DYNASTY_ID;
      expect([owner(w, "ws_mill_bakery"), owner(w, "ws_south_farmstead")]).toEqual([bread, bread]);
    }
  });

  it("lets the terrace weavery unlock its Master Module without a brook", () => {
    expect(getSlotOptionsFor("weavery", 3)[0].requiresWaterwheel).toBeUndefined();
  });

  it("refuses caravan cargo keys that are not goods", () => {
    const w = createInitialWorld({ secret: SECRET });
    const gs = w.dynasties.find((d) => d.id === "dyn_goldscale")!;
    const order = { tradingHouseId: "wk_market_trading", cityId: "sonnvik", units: 2, armedGuard: false } as const;
    expect(caravanDispatchQuote(w, gs, { ...order, cargoGood: "grain" })).not.toBeNull();
    for (const bad of ["__proto__", "toString", "gold"]) {
      expect(caravanDispatchQuote(w, gs, { ...order, cargoGood: bad as "grain" })).toBeNull();
    }
  });
});

describe("closed supply & treasury loops", () => {
  it("tithes rich houses and stall fees into the treasury at dawn, to the coin", () => {
    const w0 = createInitialWorld({ secret: SECRET });
    const w = { ...w0, dynasties: w0.dynasties.map((d) => (d.id === "dyn_bruno" ? { ...d, gold: 1000 } : d)) };
    const out = stepDawnTithes(w);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
    // Bruno: 3 yards x 2g, then 6% of (1000 - 6 - 260).
    expect(out.dynasties.find((d) => d.id === "dyn_bruno")!.gold).toBe(1000 - 6 - Math.floor(734 * 0.06));
    expect(out.townTreasuryGold).toBeGreaterThan(w.townTreasuryGold);
  });

  it("wholesales a full pasture's wool and its herbs by-product, paid by the treasury", () => {
    const w0 = createInitialWorld({ secret: SECRET });
    const pasture = w0.workshops.find((x) => x.kind === "pasture")!;
    const w: WorldState = {
      ...w0,
      minute: 600,
      workshops: [{ ...pasture, finishedStock: pasture.maxFinishedStock }],
      market: { stocks: { ...w0.market.stocks, herbs: 4, wool: 4 } },
    };
    const out = stepWorkshops(w);
    expect(out.market.stocks.herbs).toBeGreaterThan(4);
    expect(out.market.stocks.wool).toBeGreaterThan(4);
    expect(out.townTreasuryGold).toBeLessThan(w.townTreasuryGold);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
  });
});

describe("guild bots", () => {
  it("never decide from the host secret, rival secret bags or the hidden disaster", () => {
    const base = stepWorld(createInitialWorld({ secret: SECRET }), 300);
    const masked = {
      ...base,
      secret: base.secret ^ 0x5a5a5a5a,
      unrevealedDisaster: { ...base.unrevealedDisaster, targetDistrict: "upper_terrace" as const, strikeMinute: 1 },
      dynasties: base.dynasties.map((d) => ({ ...d, secretBag: { smuggledGoods: 9, secretPlotTargetId: "x", nightStamina: 0 } })),
    };
    const publicPart = (w: WorldState) =>
      JSON.stringify({ d: w.dynasties.map(({ secretBag: _s, ...d }) => d), w: w.workshops, c: w.caravans, t: w.townTreasuryGold });
    for (const id of ["dyn_holtz", "dyn_bruno", "dyn_goldscale", "dyn_raven"]) {
      expect(publicPart(runBotTurn(masked, id))).toBe(publicPart(runBotTurn(base, id)));
    }
  });

  it.each(["yeomen", "freeman"] as const)("keep a %s table thriving for 2 years with gold conserved to the coin", (playerOrigin) => {
    const report = runBalanceScenario({ years: 2, playerOrigin, drivePlayerWithAi: true });
    expect(report.totalGold).toBe(report.totalGold0);
    expect(report.goldDriftMinute).toBeNull();
    expect(balanceFailures(report)).toEqual([]);
    // House Erasmus, the freeburgher bot, grows in worth and renown at every table.
    const erasmus = report.houses.find((h) => h.id === "dyn_erasmus")!;
    expect(erasmus.worth).toBeGreaterThan(erasmus.worth0);
    expect(erasmus.renown).toBeGreaterThan(erasmus.renown0);
  });
});
