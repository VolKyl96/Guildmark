import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand, CARAVAN_GATE_TOLL_GOLD, createInitialWorld, DISTANT_CITIES, DISTANT_CITY_IDS, ensureHouseSeats,
  hiddenRoll, MINUTES_PER_DAY, parseWireClientMessage, PLAYER_DYNASTY_ID, quoteCaravanSpread, seasonOf, stepWorld,
  totalWorldGold, viewFor, type Dynasty, type WorldState,
} from "../src/index";

const MERCHANT = "dyn_goldscale";
const HOUSE = "wk_market_trading";
const send = { type: "dispatchCaravan", tradingHouseId: HOUSE, cityId: "sonnvik", cargoGood: "ale", units: 6, armedGuard: true };

const patchHouse = (w: WorldState, id: string, p: Partial<Dynasty>): WorldState => ({
  ...w, dynasties: w.dynasties.map((d) => (d.id === id ? { ...d, ...p } : d)),
});
const house = (w: WorldState, id = MERCHANT) => w.dynasties.find((d) => d.id === id)!;
const world = (secret = 7) => patchHouse(createInitialWorld({ secret }), MERCHANT, { gold: 900, guildmarkRank: 1 });
const dispatch = (w: WorldState, p: object = {}) => applyPlayerCommand(w, MERCHANT, { ...send, ...p });

/** Steps minute by minute until the caravan is home, asserting conservation every minute. */
function roundTrip(w: WorldState) {
  const total = totalWorldGold(w);
  const phases = new Set<string>();
  let tollHeldPastGate = false;
  let ambushed = false;
  let before = w;
  for (let i = 0; i < 12 * MINUTES_PER_DAY && w.caravans.length > 0; i++) {
    before = w;
    w = stepWorld(w, 1);
    expect(totalWorldGold(w)).toBe(total);
    const c = w.caravans[0];
    if (!c) break;
    phases.add(c.phase);
    ambushed ||= c.ambushed;
    if (c.phase !== "departing_to_gate" && c.tollEscrowGold !== 0) tollHeldPastGate = true;
  }
  expect(w.caravans).toEqual([]);
  expect(tollHeldPastGate).toBe(false);
  return { world: w, before, phases, ambushed };
}

describe("caravan spread quote", () => {
  it("adds up outlay and revenue in whole gold", () => {
    const w = world();
    const q = quoteCaravanSpread({
      market: w.market, season: seasonOf(w.minute), cityId: "kaiserstadt", cargoGood: "tools", units: 4, armedGuard: true, guildmarkRank: 2,
    });
    expect(q.freightGold).toBe(12);
    expect(q.gateTollGold).toBe(CARAVAN_GATE_TOLL_GOLD);
    expect(q.guardGold).toBe(26);
    expect(q.totalOutlayGold).toBe(q.cargoCostGold + 12 + 6 + 26);
    expect(q.expectedNetProfitGold).toBe(q.grossRevenueGold - q.totalOutlayGold);
    for (const v of Object.values(q)) expect(Number.isInteger(v)).toBe(true);
    expect(DISTANT_CITY_IDS).toEqual(["sonnvik", "silbergrat", "dreifurt", "kaiserstadt"]);
  });
});

describe("caravan round trip", () => {
  it.each([["sonnvik", "ale"], ["kaiserstadt", "tools"]] as const)("goes to %s with %s and back at a profit", (cityId, cargoGood) => {
    const w0 = patchHouse(world(), MERCHANT, { guildmarkRank: 2 });
    const w = dispatch(w0, { cityId, cargoGood, units: 12 });
    expect(w).not.toBe(w0);
    expect(totalWorldGold(w)).toBe(totalWorldGold(w0));
    const c = w.caravans[0];
    expect(c.tollEscrowGold).toBe(CARAVAN_GATE_TOLL_GOLD);
    expect(c.travel!.route.crossedTriggers).toContain("trig_imperial_gate");
    expect(w.market.stocks[cargoGood]).toBe(Math.max(0, w0.market.stocks[cargoGood] - 12));
    const quote = quoteCaravanSpread({
      market: w0.market, season: seasonOf(w0.minute), cityId, cargoGood, units: 12, armedGuard: true, guildmarkRank: 2,
    });
    expect(house(w).gold).toBe(900 - quote.totalOutlayGold);
    expect(quote.expectedNetProfitGold).toBeGreaterThan(0);

    const done = roundTrip(w);
    expect([...done.phases]).toEqual(["departing_to_gate", "abroad", "returning_from_gate"]);
    // Deltas over the arrival minute isolate the caravan from shop sales.
    expect(house(done.world).gold - house(done.before).gold).toBeGreaterThanOrEqual(quote.grossRevenueGold);
    expect(house(done.world).renown - house(done.before).renown).toBe(DISTANT_CITIES[cityId].renownBonus);
    expect(house(done.world).merchantStock[DISTANT_CITIES[cityId].cheapImport]).toBe(2);
  });

  it("refuses unmet requirements", () => {
    const w = world();
    expect(dispatch(w, { cityId: "kaiserstadt" })).toBe(w); // rank 1 < 2
    expect(applyPlayerCommand(w, "dyn_bruno", send)).toBe(w); // not the owner
    const bruno = { ...w, workshops: w.workshops.map((x) => (x.id === HOUSE ? { ...x, ownerDynastyId: "dyn_bruno" } : x)) };
    expect(applyPlayerCommand(bruno, "dyn_bruno", send)).toBe(bruno); // no merchant in the family
    const poor = patchHouse(w, MERCHANT, { gold: 1 });
    expect(dispatch(poor)).toBe(poor);
    const broke = { ...patchHouse(w, MERCHANT, { guildmarkRank: 2 }), townTreasuryGold: 0 };
    expect(dispatch(broke, { cityId: "kaiserstadt", units: 12, cargoGood: "tools" })).toBe(broke); // town cannot back the payout
    const one = dispatch(w);
    expect(dispatch(one)).toBe(one); // one cart without a Caravan Yard
    const yard: WorldState = {
      ...one,
      workshops: one.workshops.map((x) =>
        x.id === HOUSE ? { ...x, slots: [null, "slot:trading_house:caravan_yard", null, null] } : x
      ),
    };
    const two = dispatch(yard);
    expect(two.caravans.length).toBe(2);
    expect(new Set(two.caravans.map((c) => c.id)).size).toBe(2);
    expect(dispatch(two)).toBe(two);
  });

  it("routes a vote-sized dispatch of a shared house through House Vote", () => {
    const base = createInitialWorld({ secret: 7, playerOrigin: "merchants", playerHouseSeatCount: 2 });
    const shop = base.workshops.find((x) => x.ownerDynastyId === PLAYER_DYNASTY_ID)!;
    const w0 = patchHouse(
      {
        ...base,
        workshops: base.workshops.map((x) => (x.id === shop.id ? { ...x, kind: "trading_house", slots: [null, null, null, null] } : x)),
      },
      PLAYER_DYNASTY_ID, { gold: 900 }
    );
    const total = totalWorldGold(w0);
    const proposed = applyPlayerCommand(w0, PLAYER_DYNASTY_ID, { ...send, tradingHouseId: shop.id, cargoGood: "tools", units: 12 });
    expect(proposed.caravans).toEqual([]);
    const vote = house(proposed, PLAYER_DYNASTY_ID).houseVotes[0];
    expect(vote.action.kind).toBe("dispatchCaravan");
    expect(totalWorldGold(proposed)).toBe(total);
    expect(viewFor(proposed, PLAYER_DYNASTY_ID).dynasties.find((d) => d.isViewer)!.houseVotes![0].action).toEqual(vote.action);
    const passed = applyPlayerCommand(proposed, `${PLAYER_DYNASTY_ID}:s2`, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    expect(passed.caravans.length).toBe(1);
    expect(totalWorldGold(passed)).toBe(total);
  });

  it("backfills saves written before caravans", () => {
    const w = createInitialWorld({ secret: 7 });
    const { caravans: _c, ...old } = w;
    expect(ensureHouseSeats(old as WorldState)).toEqual(w);
  });
});

describe("bandits", () => {
  it("ambush unarmed carts by the hidden roll, returning 65% to the town without leaking a coin", () => {
    const seen = new Set<boolean>();
    for (let secret = 1; secret < 40 && seen.size < 2; secret++) {
      const w = dispatch(patchHouse(world(secret), MERCHANT, { guildmarkRank: 2 }), { cityId: "kaiserstadt", armedGuard: false });
      const c = w.caravans[0];
      const expected = hiddenRoll(secret, `caravan:bandit:${c.id}`) < DISTANT_CITIES.kaiserstadt.banditRisk;
      if (seen.has(expected)) continue;
      const done = roundTrip(w);
      expect(done.ambushed).toBe(expected);
      const kept = expected ? c.payoutEscrowGold - Math.floor(c.payoutEscrowGold * 0.65) : c.payoutEscrowGold;
      expect(done.before.caravans[0].payoutEscrowGold).toBe(kept);
      expect(house(done.world).renown - house(done.before).renown).toBe(expected ? 0 : 6);
      expect(house(done.world).merchantStock[DISTANT_CITIES.kaiserstadt.cheapImport] ?? 0).toBe(expected ? 0 : 2);
      seen.add(expected);
    }
    expect(seen.size).toBe(2);
  });
});

describe("protocol and secrecy", () => {
  it("rejects hostile dispatch payloads locally and on the wire", () => {
    const w = world();
    const bad = [
      { units: 0 }, { units: 99 }, { units: Number.NaN }, { units: Number.POSITIVE_INFINITY }, { units: 1.5 },
      { tradingHouseId: "__proto__" }, { cityId: "__proto__" }, { cityId: "atlantis" }, { cargoGood: "constructor" },
      { armedGuard: "yes" }, { payoutEscrowGold: 5 },
    ];
    for (const patch of bad) {
      expect(dispatch(w, patch)).toBe(w);
      expect(parseWireClientMessage(JSON.stringify({ v: 1, seq: 1, command: { ...send, ...patch } })).ok).toBe(false);
    }
    expect(parseWireClientMessage(JSON.stringify({ v: 1, seq: 1, command: send })).ok).toBe(true);
  });

  it("shows the manifest only to the owner", () => {
    const w = dispatch(world(), { cargoGood: "tools" });
    expect(viewFor(w, MERCHANT).caravans[0].ownManifest).toMatchObject({ cityId: "sonnvik", cargoGood: "tools", units: 6 });
    for (const viewer of ["dyn_bruno", PLAYER_DYNASTY_ID, null]) {
      const view = viewFor(w, viewer);
      expect(view.caravans[0].ownManifest).toBeNull();
      expect(JSON.stringify(view)).not.toContain("sonnvik");
      const json = JSON.stringify(view.caravans);
      for (const key of ["cityId", "cargoGood", "units", "payoutEscrowGold", "tollEscrowGold", "ambushed", "tools"]) {
        expect(json).not.toContain(key);
      }
    }
  });
});
