import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DEFS,
  addCondition,
  applyPlayerCommand,
  CARMINE_CLOTH_BONUS,
  CARMINE_DYE_HONOR,
  caravanDispatchQuote,
  createInitialWorld,
  DISTANT_CITIES,
  explainShopAttraction,
  gainHonor,
  hasCondition,
  MINUTES_PER_DAY,
  OUTSKIRTS_CHOICE_IDS,
  OUTSKIRTS_ENCOUNTER_IDS,
  OUTSKIRTS_ENCOUNTER_TTL_MINUTES,
  OVERSEAS_GOOD_IDS,
  parseWireClientMessage,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  quoteCaravanSpread,
  resolveSignatureWare,
  seasonOf,
  SIGNATURE_WARE_DEFS,
  SPICED_FEAST_HEAL,
  SPICED_FEAST_RENOWN,
  stepWorkshops,
  stepWorld,
  STRATUM_PROFILES,
  THERIAC_BONUS_HEALTH,
  totalWorldGold,
  viewFor,
  type Dynasty,
  type WorldState,
} from "../src/index";

const ME = PLAYER_DYNASTY_ID;
const HEAD = "mem_player_head";
const MERCHANT = "dyn_goldscale";
const TRADING_HOUSE = "wk_market_trading";

const house = (w: WorldState, id = ME) => w.dynasties.find((d) => d.id === id)!;
const patchHouse = (w: WorldState, id: string, p: Partial<Dynasty>): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((d) => (d.id === id ? { ...d, ...p } : d)),
});
const placeHead = (w: WorldState, plotId: string): WorldState =>
  patchHouse(w, ME, {
    pawns: house(w).pawns.map((p) => (p.memberId === HEAD ? { ...p, position: plotDoorway(plotId, w.townId) } : p)),
  });

describe("Overseas caravan return cargo & systemic consumption", () => {
  it("delivers overseas rarities (spices, carmine, mountain_root) on safe caravan arrival and conserves gold", () => {
    expect(OVERSEAS_GOOD_IDS).toEqual(["spices", "carmine", "mountain_root"]);
    for (const cityId of ["sonnvik", "silbergrat", "dreifurt"] as const) {
      let w = patchHouse(createInitialWorld({ secret: 11 }), MERCHANT, { gold: 900, guildmarkRank: 2 });
      const total = totalWorldGold(w);
      w = applyPlayerCommand(w, MERCHANT, {
        type: "dispatchCaravan",
        tradingHouseId: TRADING_HOUSE,
        cityId,
        cargoGood: "ale",
        units: 4,
        armedGuard: true,
      });
      expect(w.caravans).toHaveLength(1);
      for (let i = 0; i < 10 * MINUTES_PER_DAY && w.caravans.length > 0; i++) {
        w = stepWorld(w, 1);
      }
      expect(w.caravans).toHaveLength(0);
      expect(totalWorldGold(w)).toBe(total);
      const city = DISTANT_CITIES[cityId];
      expect(house(w, MERCHANT).merchantStock[city.returnCargo]).toBe(city.returnCargoUnits);
      expect(viewFor(w, MERCHANT).dynasties.find((d) => d.id === MERCHANT)!.merchantStock?.[city.returnCargo]).toBe(
        city.returnCargoUnits
      );
      expect(viewFor(w, ME).dynasties.find((d) => d.id === MERCHANT)!.merchantStock).toBeNull();
    }
  });

  it("consumes spices in family_supper and carmine in weavery batches", () => {
    let base = placeHead(createInitialWorld({ secret: 5 }), "manor_mill_house");
    base = patchHouse(base, ME, {
      members: house(base).members.map((m) => ({ ...m, health: 50 })),
    });
    const plainStart = applyPlayerCommand(base, ME, { type: "startHeroTask", kind: "family_supper", memberId: HEAD });
    const plainDone = stepWorld(plainStart, ACTIVITY_DEFS.family_supper.durationMinutes);

    const spicedBase = patchHouse(base, ME, { merchantStock: { spices: 2 } });
    const spicedStart = applyPlayerCommand(spicedBase, ME, { type: "startHeroTask", kind: "family_supper", memberId: HEAD });
    const spicedDone = stepWorld(spicedStart, ACTIVITY_DEFS.family_supper.durationMinutes);

    expect(house(spicedDone).merchantStock.spices).toBe(1);
    expect(house(spicedDone).renown - house(plainDone).renown).toBe(SPICED_FEAST_RENOWN);
    const headHealth = (w: WorldState) => house(w).members.find((m) => m.id === HEAD)!.health;
    expect(headHealth(spicedDone) - headHealth(plainDone)).toBe(SPICED_FEAST_HEAL);

    // Carmine in a weavery batch yields extra cloth and Guildmark honor
    const weaverWorld = createInitialWorld({ secret: 9 });
    const weavery = weaverWorld.workshops.find((x) => x.kind === "weavery")!;
    const readyYard = (carmine: number): WorldState => ({
      ...patchHouse(weaverWorld, weavery.ownerDynastyId, {
        merchantStock: carmine > 0 ? { carmine } : {},
      }),
      minute: 600,
      workshops: weaverWorld.workshops.map((x) =>
        x.id === weavery.id ? { ...x, rawStock: 4, finishedStock: 0, progressMinutes: 999 } : x
      ),
    });
    const withoutDye = stepWorkshops(readyYard(0));
    const withDye = stepWorkshops(readyYard(1));
    const yardOut = (w: WorldState) => w.workshops.find((x) => x.id === weavery.id)!;
    expect(yardOut(withDye).finishedStock - yardOut(withoutDye).finishedStock).toBe(CARMINE_CLOTH_BONUS);
    expect(house(withDye, weavery.ownerDynastyId).guildmarkHonor).toBe(
      house(withoutDye, weavery.ownerDynastyId).guildmarkHonor + CARMINE_DYE_HONOR
    );
    expect(house(withDye, weavery.ownerDynastyId).merchantStock.carmine).toBeUndefined();
  });

  it("brews Theriac from mountain_root in healMember to cure poison even without stocked remedies", () => {
    let w = createInitialWorld({ secret: 13 });
    // Empty every apothecary so only mountain_root Theriac can lift poison
    w = {
      ...w,
      workshops: w.workshops.map((x) => (x.kind === "apothecary" ? { ...x, finishedStock: 0 } : x)),
    };
    const poisonedHead = addCondition({ ...house(w).members[0], health: 30 }, "poisoned", w.minute);
    const noRoot = patchHouse(w, ME, {
      gold: 200,
      members: [poisonedHead, ...house(w).members.slice(1)],
    });
    const healedPlain = applyPlayerCommand(noRoot, ME, { type: "healMember", memberId: poisonedHead.id });
    expect(hasCondition(house(healedPlain).members[0], "poisoned")).toBe(true);

    const withRoot = patchHouse(noRoot, ME, { merchantStock: { mountain_root: 1 } });
    const total = totalWorldGold(withRoot);
    const healedTheriac = applyPlayerCommand(withRoot, ME, { type: "healMember", memberId: poisonedHead.id });
    expect(totalWorldGold(healedTheriac)).toBe(total);
    expect(hasCondition(house(healedTheriac).members[0], "poisoned")).toBe(false);
    expect(house(healedTheriac).members[0].health - house(healedPlain).members[0].health).toBe(THERIAC_BONUS_HEALTH);
    expect(house(healedTheriac).merchantStock.mountain_root).toBeUndefined();
  });
});

describe("Systemic Guildmark IV–V Signature House Wares", () => {
  it("seals a SignatureWare at Guildmark IV+ with a Guild Master and boosts patrician & export demand", () => {
    const w = createInitialWorld({ secret: 21 });
    const smithHouse = house(w, "dyn_bruno");
    const promoted = gainHonor(
      { ...smithHouse, guildmarkRank: 3, guildmarkHonor: 96 },
      10,
      w.workshops
    );
    expect(promoted.guildmarkRank).toBe(4);
    expect(promoted.signatureWare).toBe("blued_steel");
    expect(resolveSignatureWare(promoted, w.workshops)).toBe("blued_steel");

    const smithy = {
      ...w.workshops.find((x) => x.ownerDynastyId === "dyn_bruno" && x.kind === "smithy")!,
      finishedStock: 4,
      priceGold: STRATUM_PROFILES.patricians.maxPriceGold + SIGNATURE_WARE_DEFS.blued_steel.patricianCeilingBonus,
    };
    const noSig = explainShopAttraction(smithy, { guildmarkRank: 4, renown: 10 }, "patricians", 150);
    const withSig = explainShopAttraction(smithy, promoted, "patricians", 150);
    expect(noSig.visits).toBe(false);
    expect(withSig.visits).toBe(true);

    const baseQuote = quoteCaravanSpread({
      market: w.market,
      season: seasonOf(w.minute),
      cityId: "kaiserstadt",
      cargoGood: "tools",
      units: 6,
      armedGuard: true,
      guildmarkRank: 4,
    });
    const sigQuote = quoteCaravanSpread({
      market: w.market,
      season: seasonOf(w.minute),
      cityId: "kaiserstadt",
      cargoGood: "tools",
      units: 6,
      armedGuard: true,
      guildmarkRank: 4,
      signatureWare: "blued_steel",
    });
    expect(sigQuote.grossRevenueGold).toBeGreaterThan(baseQuote.grossRevenueGold);

    const merchant = patchHouse(w, MERCHANT, {
      guildmarkRank: 4,
      signatureWare: "sovereign_theriac",
    });
    const dispatchQuote = caravanDispatchQuote(merchant, house(merchant, MERCHANT), {
      tradingHouseId: TRADING_HOUSE,
      cityId: "kaiserstadt",
      cargoGood: "remedies",
      units: 4,
      armedGuard: true,
    });
    expect(dispatchQuote).not.toBeNull();
  });
});

describe("Outskirts Encounters: determinism, secrecy, protocol, and gold conservation", () => {
  it("spawns deterministically on outskirts expeditions, hides from rivals, resolves choices, and conserves gold", () => {
    let spawned: WorldState | null = null;
    for (let secret = 1; secret <= 40 && !spawned; secret++) {
      let w = placeHead(createInitialWorld({ secret, playerOrigin: "freeman" }), "plot_east_pasture");
      const total = totalWorldGold(w);
      w = applyPlayerCommand(w, ME, { type: "startHeroTask", kind: "forage_herbs", memberId: HEAD });
      w = stepWorld(w, ACTIVITY_DEFS.forage_herbs.durationMinutes);
      expect(totalWorldGold(w)).toBe(total);
      if (house(w).pendingEncounter) spawned = w;
    }
    expect(spawned).not.toBeNull();
    const w0 = spawned!;
    const enc = house(w0).pendingEncounter!;
    expect(OUTSKIRTS_ENCOUNTER_IDS).toContain(enc.encounterId);

    // Secrecy: visible to own house, masked for rivals and spectators
    expect(viewFor(w0, ME).dynasties.find((d) => d.id === ME)!.ownEncounter).toMatchObject({
      id: enc.id,
      encounterId: enc.encounterId,
    });
    expect(viewFor(w0, MERCHANT).dynasties.find((d) => d.id === ME)!.ownEncounter).toBeNull();
    expect(viewFor(w0, null).dynasties.find((d) => d.id === ME)!.ownEncounter).toBeNull();

    // Hostile payloads rejected
    expect(applyPlayerCommand(w0, MERCHANT, { type: "chooseOutskirtsEncounter", encounterId: enc.id, choice: "careful" })).toBe(w0);
    expect(
      parseWireClientMessage(
        JSON.stringify({ v: 1, seq: 1, command: { type: "chooseOutskirtsEncounter", encounterId: "__proto__", choice: "bold" } })
      ).ok
    ).toBe(false);

    // Every choice resolves deterministically and conserves totalWorldGold
    for (const choice of OUTSKIRTS_CHOICE_IDS) {
      const total = totalWorldGold(w0);
      const a = applyPlayerCommand(w0, ME, { type: "chooseOutskirtsEncounter", encounterId: enc.id, choice });
      const b = applyPlayerCommand(w0, ME, { type: "chooseOutskirtsEncounter", encounterId: enc.id, choice });
      expect(a).not.toBe(w0);
      expect(a).toEqual(b);
      expect(house(a).pendingEncounter).toBeUndefined();
      expect(totalWorldGold(a)).toBe(total);
    }

    // Expiry clears pendingEncounter cleanly with zero gold drift
    const expired = stepWorld(w0, OUTSKIRTS_ENCOUNTER_TTL_MINUTES + 1);
    expect(house(expired).pendingEncounter).toBeUndefined();
    expect(totalWorldGold(expired)).toBe(totalWorldGold(w0));
  });
});
