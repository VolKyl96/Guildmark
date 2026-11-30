import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand, computeWorkshopMetrics, createInitialWorld, ensureHouseSeats, executeSeasonalOrders,
  explainShopAttraction, getSlotOptionsFor, GOOD_IDS, initialMarket, marketBuyPriceGold, marketSellPriceGold,
  PLAYER_DYNASTY_ID, recordSaleGuildmarkProgress, scoreShop, SEASONS, spoilMerchantStock, stepWorkshops, stepWorld,
  totalWorldGold, viewFor, WORKSHOP_KINDS, type Dynasty, type WorldState,
} from "../src/index";

const DAY = 1440;
const MERCHANT = "dyn_goldscale";
const world = () => createInitialWorld({ secret: 7 });
const house = (w: WorldState, id = PLAYER_DYNASTY_ID) => w.dynasties.find((d) => d.id === id)!;
const yard = (w: WorldState, id: string) => w.workshops.find((x) => x.id === id)!;
const patchHouse = (w: WorldState, id: string, p: Partial<Dynasty>): WorldState => ({
  ...w, dynasties: w.dynasties.map((d) => (d.id === id ? { ...d, ...p } : d)),
});
const patchYard = (w: WorldState, id: string, p: object): WorldState => ({
  ...w, workshops: w.workshops.map((x) => (x.id === id ? { ...x, ...p } : x)),
});
/** 06:00 on the first day of season index 0..3. */
const at = (w: WorldState, season: number): WorldState => ({ ...w, minute: season * 3 * DAY + 360 });

describe("4-slot yard catalog", () => {
  it("gives every kind [2,2,2,1] with a gated Master Module", () => {
    for (const kind of WORKSHOP_KINDS) {
      expect(([0, 1, 2, 3] as const).map((i) => getSlotOptionsFor(kind, i).length)).toEqual([2, 2, 2, 1]);
      expect(getSlotOptionsFor(kind, 3)[0]).toMatchObject({ requiresGuildmarkRank: 3, requiresGuildRank: 2 });
    }
  });

  it("enforces Guildmark rank, Master guild rank and the brook", () => {
    const module = getSlotOptionsFor("bakery", 3)[0];
    expect(module.requiresWaterwheel).toBe(true);
    const cmd = { type: "equipSlot", workshopId: "wk_mill_bakery", slotIndex: 3, optionId: module.id };
    const rich = patchHouse(world(), PLAYER_DYNASTY_ID, { gold: 999 });
    const masters = house(rich).members.map((x) => ({ ...x, guildRank: 2 as const }));
    const tryWith = (w: WorldState) => applyPlayerCommand(w, PLAYER_DYNASTY_ID, cmd);
    const noMark = patchHouse(rich, PLAYER_DYNASTY_ID, { members: masters });
    expect(tryWith(noMark)).toBe(noMark);
    const noMaster = patchHouse(rich, PLAYER_DYNASTY_ID, { guildmarkRank: 3 });
    expect(tryWith(noMaster)).toBe(noMaster);
    const ready = patchHouse(noMark, PLAYER_DYNASTY_ID, { guildmarkRank: 3 });
    expect(yard(tryWith(ready), "wk_mill_bakery").slots[3]).toBe(module.id);
    const dry = patchYard(ready, "wk_mill_bakery", { plotId: "ws_south_farmstead" });
    expect(tryWith(dry)).toBe(dry);
  });

  it("backfills 3-slot saves, market and merchant fields", () => {
    const w = world();
    const old = {
      ...w, market: undefined,
      workshops: w.workshops.map((x) => ({ ...x, slots: x.slots.slice(0, 3) })),
      dynasties: w.dynasties.map(({ guildmarkHonor: _h, seasonalOrders: _o, merchantStock: _s, ...d }) => d),
    } as unknown as WorldState;
    expect(ensureHouseSeats(old)).toEqual(w);
  });
});

describe("town market", () => {
  it("never allows same-season arbitrage at any stock level", () => {
    for (const good of GOOD_IDS) {
      for (const season of SEASONS) {
        let maxBid = 0;
        let minAsk = Infinity;
        for (let n = 0; n <= 50; n++) {
          const market = { stocks: { ...initialMarket().stocks, [good]: n } };
          const ask = marketBuyPriceGold(market, good, season);
          const bid = marketSellPriceGold(market, good, season);
          expect(bid).toBeGreaterThanOrEqual(1);
          expect(ask).toBeGreaterThanOrEqual(bid);
          maxBid = Math.max(maxBid, bid);
          minAsk = Math.min(minAsk, ask);
        }
        expect(maxBid).toBeLessThanOrEqual(minAsk);
      }
    }
    const tools = (n: number) => marketBuyPriceGold({ stocks: { ...initialMarket().stocks, tools: n } }, "tools", "summer");
    expect(tools(0)).toBeGreaterThan(tools(12));
    expect(tools(40)).toBeLessThan(tools(12));
  });

  it("runs seasonal orders: buys low, sells high, conserves gold, shields perishables", () => {
    let w = patchHouse(world(), MERCHANT, { gold: 500 });
    const order = { type: "setSeasonalOrder", goodId: "remedies", buySeason: "summer", sellSeason: "winter", targetUnits: 4 };
    expect(applyPlayerCommand(w, "dyn_bruno", order)).toBe(w);
    expect(applyPlayerCommand(w, MERCHANT, { ...order, sellSeason: "summer" })).toBe(w);
    expect(applyPlayerCommand(w, MERCHANT, { ...order, targetUnits: 21 })).toBe(w);
    const others = ["ore", "wool", "ale", "bread"];
    for (const goodId of others) w = applyPlayerCommand(w, MERCHANT, { ...order, goodId });
    expect(applyPlayerCommand(w, MERCHANT, order)).toBe(w); // 5th order
    for (const goodId of others) w = applyPlayerCommand(w, MERCHANT, { type: "clearSeasonalOrder", goodId });
    w = applyPlayerCommand(w, MERCHANT, order);
    const total = totalWorldGold(w);
    const bought = executeSeasonalOrders(at(w, 1));
    expect(house(bought, MERCHANT).merchantStock.remedies).toBe(4);
    expect(bought.market.stocks.remedies).toBe(w.market.stocks.remedies - 4);
    const spent = 500 - house(bought, MERCHANT).gold;
    const sold = executeSeasonalOrders(at(bought, 3));
    expect(house(sold, MERCHANT).merchantStock.remedies ?? 0).toBe(0);
    expect(house(sold, MERCHANT).gold - house(bought, MERCHANT).gold).toBeGreaterThan(spent);
    expect(totalWorldGold(sold)).toBe(total);

    const spoiled = stepWorld({ ...bought, minute: 6 * DAY - 1 }, 1);
    expect(house(spoiled, MERCHANT).merchantStock.remedies).toBe(2);
    const cellar = getSlotOptionsFor("tavern", 3)[0];
    expect(cellar.spoilageShield).toBe(true);
    const shielded = patchYard(bought, "wk_crossroads_inn", { slots: [null, null, null, cellar.id] });
    expect(house(spoilMerchantStock(shielded), MERCHANT).merchantStock.remedies).toBe(4);

    const broke = executeSeasonalOrders(at({ ...bought, townTreasuryGold: 0 }, 3));
    expect(house(broke, MERCHANT).merchantStock.remedies).toBe(4);
  });

  it("feeds yeomen goods into the market, transfers own same-guild grain free, charges craftsmen", () => {
    let w: WorldState = { ...world(), minute: 600 };
    w = patchYard(w, "wk_mill_bakery", { rawStock: 0 });
    w = patchYard(w, "wk_south_farmstead", { rawStock: 0, finishedStock: 18 });
    w = patchYard(w, "wk_mill_smithy", { rawStock: 0 });
    const out = stepWorkshops(w);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
    // The bakery (earlier in order) takes farm grain first; the farm wholesales what is left over half capacity.
    expect(yard(out, "wk_mill_bakery").rawStock).toBeGreaterThan(0);
    expect(yard(out, "wk_south_farmstead").rawStock).toBeGreaterThan(0);
    expect(yard(out, "wk_south_farmstead").finishedStock).toBeLessThan(16);
    // The bakery paid nothing.
    expect(house(out).gold).toBeGreaterThanOrEqual(house(w).gold);
    // Nothing is duplicated: grain only moves (no batch can finish in one minute from zero progress).
    const grain = (x: WorldState) =>
      yard(x, "wk_mill_bakery").rawStock + yard(x, "wk_mill_brewery").rawStock +
      yard(x, "wk_south_farmstead").finishedStock + x.market.stocks.grain;
    expect(grain(out)).toBe(grain(w));
    expect(out.market.stocks.ore).toBeLessThan(w.market.stocks.ore);
    expect(house(out, "dyn_bruno").gold).toBeLessThan(house(w, "dyn_bruno").gold);

    const farmOnly = { ...w, workshops: [yard(w, "wk_south_farmstead")] };
    const wholesale = stepWorkshops(farmOnly);
    expect(wholesale.market.stocks.grain).toBeGreaterThan(w.market.stocks.grain);
    expect(house(wholesale).gold).toBeGreaterThan(house(w).gold);
    expect(totalWorldGold(wholesale)).toBe(totalWorldGold(farmOnly));
    expect(house(stepWorkshops({ ...farmOnly, townTreasuryGold: 0 })).gold).toBe(house(w).gold);
    const full = { ...farmOnly, market: { stocks: { ...w.market.stocks, grain: 24 } } };
    expect(stepWorkshops(full).townTreasuryGold).toBe(full.townTreasuryGold);
  });
});

describe("Guildmark honor & transparent competition", () => {
  const sale = (d: Dynasty, w: WorldState, patch: object = {}) => {
    const shop = { ...yard(w, "wk_mill_bakery"), policy: "guildmark" as const, wear: 0, ...patch };
    return recordSaleGuildmarkProgress(d, shop, computeWorkshopMetrics(shop, d));
  };

  it("climbs 1 -> 2 -> 3 on master-led sales, falls on worn sales and broken pacts", () => {
    const w = world();
    let d = house(w);
    for (let i = 0; i < 13; i++) d = sale(d, w);
    expect(d).toMatchObject({ guildmarkRank: 2, guildmarkHonor: 4, renown: house(w).renown + 6 });
    for (let i = 0; i < 12; i++) d = sale(d, w);
    expect(d.guildmarkRank).toBe(3);
    expect(sale({ ...d, guildmarkHonor: 20 }, w, { wear: 90 }).guildmarkHonor).toBe(15);
    expect(sale({ ...d, guildmarkHonor: 3 }, w, { wear: 90 })).toMatchObject({ guildmarkRank: 2, guildmarkHonor: 60 });

    const pact = patchHouse(w, PLAYER_DYNASTY_ID, { guildmarkRank: 2, guildmarkHonor: 10 });
    const broke = applyPlayerCommand(pact, PLAYER_DYNASTY_ID, { type: "breakPact", pactId: "pact_iron_supply" });
    expect(house(broke)).toMatchObject({ guildmarkRank: 1, guildmarkHonor: 60 });
  });

  it("keeps honor earned through real street sales", () => {
    const end = stepWorld(world(), 2 * DAY);
    expect(end.dynasties.some((d) => d.guildmarkHonor > 0)).toBe(true);
  });

  it("explains the exact score", () => {
    const w = world();
    const shop = yard(w, "wk_mill_bakery");
    const ex = explainShopAttraction(shop, house(w), "burghers", 300, "winter");
    expect(ex.totalScore).toBe(scoreShop(shop, house(w), "burghers", 300, "winter"));
    expect(Object.values(ex.breakdown).reduce((a, b) => a + b, 0)).toBeCloseTo(ex.totalScore);
    expect(ex.visits).toBe(true);
    expect(explainShopAttraction({ ...shop, finishedStock: 0 }, house(w), "folk", 1).dominantReason).toBe("stock");
    expect(explainShopAttraction({ ...shop, priceGold: 500 }, house(w), "folk", 1).dominantReason).toBe("over_budget");
    expect(explainShopAttraction(shop, house(w), "folk", 90000).dominantReason).toBe("distance");
  });

  it("shows seasonal orders and merchant stock only to their owner", () => {
    const orders = [{ goodId: "ore" as const, buySeason: "summer" as const, sellSeason: "winter" as const, targetUnits: 3 }];
    const w = patchHouse(world(), MERCHANT, { seasonalOrders: orders, merchantStock: { ore: 3 } });
    const mine = viewFor(w, MERCHANT).dynasties.find((d) => d.id === MERCHANT)!;
    expect(mine).toMatchObject({ seasonalOrders: orders, merchantStock: { ore: 3 } });
    for (const viewer of [PLAYER_DYNASTY_ID, null]) {
      const view = viewFor(w, viewer);
      const rival = view.dynasties.find((d) => d.id === MERCHANT)!;
      expect(rival.seasonalOrders).toBeNull();
      expect(rival.merchantStock).toBeNull();
      expect(view.market).toEqual(w.market);
    }
  });
});
