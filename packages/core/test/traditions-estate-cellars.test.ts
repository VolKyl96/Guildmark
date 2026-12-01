import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DEFS,
  advanceTravel,
  applyPlayerCommand,
  canAdoptTradition,
  chronicleYearOf,
  createInitialWorld,
  DAY_START_MINUTE,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  explainShopAttraction,
  FREE_COMPANY_CONTRACT_IDS,
  GATE_TOLL_GOLD,
  GOOD_DEFS,
  KRONBURG_TOWN,
  LEASE_DAWN_RENT_GOLD,
  MINUTES_PER_DAY,
  payLeaseRents,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  RELOCATE_MANOR_COST_GOLD,
  rollYearTheme,
  SEALED_WORD_TOLL_GOLD,
  seasonIndexOf,
  stepWorld,
  STRATUM_PROFILES,
  supAtHome,
  TRADITION_DEFINITIONS,
  TRADITION_IDS,
  totalWorldGold,
  validateTown,
  viewFor,
  YEAR_THEME_IDS,
  type ActivityKind,
  type Dynasty,
  type DynastyMember,
  type HomesteadState,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const ME = PLAYER_DYNASTY_ID;
const HEAD = "mem_player_head";
const MANOR = "manor_upper_patrician";
const fresh = () => createInitialWorld({ secret: SECRET });
const freeman = () => createInitialWorld({ secret: SECRET, playerOrigin: "freeman" });
const house = (w: WorldState) => w.dynasties.find((d) => d.id === ME)!;
const head = (w: WorldState) => house(w).members.find((x) => x.id === HEAD)!;
const pawn = (w: WorldState) => house(w).pawns.find((p) => p.memberId === HEAD)!;
const patch = (w: WorldState, p: Partial<Dynasty>): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((d) => (d.id === ME ? { ...d, ...p } : d)),
});
const home = (w: WorldState, p: Partial<HomesteadState>) => patch(w, { homestead: { ...house(w).homestead, ...p } });
const patchHead = (w: WorldState, p: Partial<DynastyMember>) =>
  patch(w, { members: house(w).members.map((x) => (x.id === HEAD ? { ...x, ...p } : x)) });
const at = (w: WorldState, plotId: string) =>
  patch(w, { pawns: house(w).pawns.map((p) => (p.memberId === HEAD ? { ...p, position: plotDoorway(plotId) } : p)) });
/** Jumps to one minute before `minute`, then steps across it. */
const cross = (w: WorldState, minute: number) => stepWorld({ ...w, minute: minute - 1 }, 1);
const SEASON = DAYS_PER_SEASON * MINUTES_PER_DAY;
const YEAR = DAYS_PER_YEAR * MINUTES_PER_DAY;

function perform(w: WorldState, kind: ActivityKind): WorldState {
  let out = applyPlayerCommand(w, ME, { type: "startHeroTask", kind, memberId: HEAD });
  expect(out, kind).not.toBe(w);
  for (let i = 0; i < ACTIVITY_DEFS[kind].durationMinutes; i++) out = stepWorld(out, 1);
  expect(pawn(out).activeTask).toBeNull();
  return out;
}

describe("9-node Tradition Tree", () => {
  it("has three branches of three tiers, gated by parent and renown", () => {
    expect(TRADITION_IDS).toHaveLength(9);
    for (const id of TRADITION_IDS) {
      const def = TRADITION_DEFINITIONS[id];
      expect(def.requiredRenown).toBe([10, 22, 38][def.tier - 1]);
      if (def.parent) expect(TRADITION_DEFINITIONS[def.parent]).toMatchObject({ branch: def.branch, tier: def.tier - 1 });
      else expect(def.tier).toBe(1);
    }
    expect(canAdoptTradition({ traditions: [], renown: 10 }, "steel_stamp")).toBe(true);
    expect(canAdoptTradition({ traditions: [], renown: 9 }, "steel_stamp")).toBe(false);
    expect(canAdoptTradition({ traditions: [], renown: 99 }, "master_lineage")).toBe(false);
    expect(canAdoptTradition({ traditions: ["steel_stamp"], renown: 22 }, "master_lineage")).toBe(true);
    expect(canAdoptTradition({ traditions: ["steel_stamp"], renown: 99 }, "steel_stamp")).toBe(false);

    const w = patch(fresh(), { renown: 40 });
    expect(applyPlayerCommand(w, ME, { type: "adoptTradition", traditionId: "civic_pillar" })).toBe(w);
    const adopted = applyPlayerCommand(w, ME, { type: "adoptTradition", traditionId: "warm_hearth" });
    expect(house(adopted).traditions).toContain("warm_hearth");
    expect(house(adopted).gold).toBe(house(w).gold);
  });

  it("puts adoption to a House Vote in a shared house", () => {
    const w = patch(createInitialWorld({ secret: SECRET, playerHouseSeatCount: 3 }), { renown: 40 });
    const proposed = applyPlayerCommand(w, ME, { type: "adoptTradition", traditionId: "warm_hearth" });
    expect(house(proposed).traditions).not.toContain("warm_hearth");
    const vote = house(proposed).houseVotes[0];
    expect(vote).toMatchObject({ action: { kind: "adoptTradition", traditionId: "warm_hearth" }, escrowGold: 0 });
    const passed = applyPlayerCommand(proposed, `${ME}:s2`, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    expect(house(passed).traditions).toContain("warm_hearth");
    expect(house(passed).houseVotes).toEqual([]);
  });

  it("signature_wares lifts the patrician ceiling by 4 only at Guildmark IV+", () => {
    const shop = { ...fresh().workshops[0], finishedStock: 5, priceGold: STRATUM_PROFILES.patricians.maxPriceGold + 4 };
    const score = (guildmarkRank: number, traditions: Dynasty["traditions"]) =>
      explainShopAttraction(shop, { guildmarkRank, renown: 0, traditions }, "patricians", 100);
    expect(score(4, []).dominantReason).toBe("over_budget");
    expect(score(3, ["signature_wares"]).dominantReason).toBe("over_budget");
    expect(score(4, ["signature_wares"]).dominantReason).not.toBe("over_budget");
    const cheap = { ...shop, priceGold: 5 };
    const pull = (traditions: Dynasty["traditions"]) =>
      explainShopAttraction(cheap, { guildmarkRank: 4, renown: 0, traditions }, "patricians", 100).breakdown.guildmark;
    expect(pull(["signature_wares"]) - pull([])).toBeCloseTo(1.2);
  });

  it("sealed_word halves the walking gate toll", () => {
    const paid = (traditions: Dynasty["traditions"]) => {
      let w = patch(fresh(), { traditions });
      // Walk across the Imperial Toll Gate; an idle twin cancels out every other gold flow.
      w = at(w, "manor_mill_house");
      const walking = applyPlayerCommand(w, ME, { type: "moveHero", memberId: HEAD, target: { x: 2300, y: 1450 } });
      let a = walking;
      let idle = w;
      for (let i = 0; i < 600 && pawn(a).travel; i++) {
        a = stepWorld(a, 1);
        idle = stepWorld(idle, 1);
      }
      expect(pawn(a).travel).toBeNull();
      expect(totalWorldGold(a)).toBe(totalWorldGold(w));
      return house(idle).gold - house(a).gold;
    };
    expect(paid([])).toBe(GATE_TOLL_GOLD);
    expect(paid(["sealed_word"])).toBe(SEALED_WORD_TOLL_GOLD);
  });

  it("warm_hearth heals more at home and spares the roof", () => {
    const w = patchHead(at(fresh(), "manor_mill_house"), { health: 40 });
    const warm = patch(w, { traditions: ["warm_hearth"] });
    for (const kind of ["home_rest", "family_supper"] as const) {
      expect(head(perform(warm, kind)).health - head(perform(w, kind)).health, kind).toBe(3);
    }
    expect(supAtHome(head(w), house(w).homestead, w.minute, 3).health - supAtHome(head(w), house(w).homestead, w.minute).health).toBe(3);
    const boundary = SEASON;
    expect(house(cross(warm, boundary)).homestead.homeCondition - house(cross(w, boundary)).homestead.homeCondition).toBe(3);
  });

  it("civic_pillar adds renown to town service", () => {
    const w = at(freeman(), "plot_magistrat");
    const pillar = patch(w, { traditions: ["civic_pillar"] });
    for (const kind of ["town_errand", "watch_patrol"] as const) {
      expect(house(perform(pillar, kind)).renown - house(perform(w, kind)).renown, kind).toBe(2);
    }
  });
});

describe("Homestead yards, manor relocation and lease", () => {
  it("builds yards within home level and slot limits, paying the treasury", () => {
    const w = patch(fresh(), { gold: 800 });
    expect(applyPlayerCommand(w, ME, { type: "buildHomesteadYard", upgradeId: "swift_stable" })).toBe(w);
    const built = applyPlayerCommand(w, ME, { type: "buildHomesteadYard", upgradeId: "watch_kennel" });
    expect(house(built).homestead.yardUpgrades).toEqual(["watch_kennel"]);
    expect(house(built).gold).toBe(800 - 65);
    expect(totalWorldGold(built)).toBe(totalWorldGold(w));
    // Level 1 has a single yard place.
    const full = home(w, { yardUpgrades: ["watch_kennel"] });
    expect(applyPlayerCommand(full, ME, { type: "buildHomesteadYard", upgradeId: "watch_kennel" })).toBe(full);
  });

  it("watch_kennel halves disaster wear and earns renown only while the house is sound", () => {
    const base = fresh();
    const own = base.workshops.find((x) => x.ownerDynastyId === ME)!;
    const district = KRONBURG_TOWN.plots.find((p) => p.id === own.plotId)!.district;
    const burning: WorldState = {
      ...base,
      unrevealedDisaster: { ...base.unrevealedDisaster, kind: "fire", targetDistrict: district, strikeMinute: base.minute + 1, revealed: false },
    };
    const wear = (w: WorldState) => stepWorld(w, 1).workshops.find((x) => x.id === own.id)!.wear - own.wear;
    expect(wear(burning)).toBe(25);
    expect(wear(home(burning, { yardUpgrades: ["watch_kennel"] }))).toBe(12.5);
    expect(wear(home(burning, { yardUpgrades: ["watch_kennel"], homeCondition: 69 }))).toBe(25);
    expect(house(cross(home(base, { yardUpgrades: ["watch_kennel"] }), SEASON)).renown - house(cross(base, SEASON)).renown).toBe(1);
  });

  it("orchard_well wards off the flux and heals at dawn", () => {
    // First summer dawn that would give someone the flux without a well.
    const summerDawn = SEASON + DAY_START_MINUTE;
    const sick = (w: WorldState) => house(w).members.some((x) => x.conditions.some((c) => c.id === "flux"));
    let found = false;
    for (let secret = 1; secret < 200 && !found; secret++) {
      const w = createInitialWorld({ secret });
      if (!sick(cross(w, summerDawn))) continue;
      found = true;
      expect(sick(cross(home(w, { yardUpgrades: ["orchard_well"] }), summerDawn))).toBe(false);
    }
    expect(found).toBe(true);
    const hurt = patchHead(fresh(), { health: 40 });
    const dawn = MINUTES_PER_DAY + DAY_START_MINUTE;
    expect(head(cross(home(hurt, { yardUpgrades: ["orchard_well"] }), dawn)).health - head(cross(hurt, dawn)).health).toBe(2);
  });

  it("heraldic_wall cuts decay by a quarter and adds 2 renown", () => {
    const w = fresh();
    const walled = home(w, { yardUpgrades: ["heraldic_wall"] });
    const [a, b] = [cross(w, SEASON), cross(walled, SEASON)];
    expect(house(a).homestead.homeCondition).toBe(88);
    expect(house(b).homestead.homeCondition).toBe(91);
    expect(house(b).renown - house(a).renown).toBe(2);
  });

  it("swift_stable walks 20% faster", () => {
    const go = (w: WorldState) =>
      applyPlayerCommand(at(w, "manor_mill_house"), ME, { type: "moveHero", memberId: HEAD, target: { x: 2300, y: 1450 } });
    const plain = go(fresh());
    const fast = go(home(fresh(), { yardUpgrades: ["swift_stable"] }));
    const travel = pawn(plain).travel!;
    expect(pawn(stepWorld(plain, 1)).position).toEqual(advanceTravel(travel, 1, undefined, KRONBURG_TOWN.triggers).position);
    // One fast minute covers 1.2 plain minutes of the same route.
    const expected = advanceTravel(travel, 1.2, undefined, KRONBURG_TOWN.triggers).position;
    const got = pawn(stepWorld(fast, 1)).position;
    expect(got.x).toBeCloseTo(expected.x);
    expect(got.y).toBeCloseTo(expected.y);
  });

  it("relocates to the vacant patrician manor and lets the old one for dawn rent", () => {
    expect(validateTown(KRONBURG_TOWN).valid).toBe(true);
    const cmd = { type: "relocateManor", plotId: MANOR } as const;
    const small = patch(at(fresh(), "manor_mill_house"), { gold: 500 });
    expect(applyPlayerCommand(small, ME, cmd)).toBe(small);
    const w = home(small, { level: 2 });
    expect(applyPlayerCommand(w, ME, { ...cmd, plotId: "manor_upper_east" })).toBe(w);
    expect(applyPlayerCommand(w, ME, { ...cmd, plotId: "plot_cathedral" })).toBe(w);

    const moved = applyPlayerCommand(w, ME, cmd);
    expect(house(moved)).toMatchObject({ manorPlotId: MANOR, gold: 500 - RELOCATE_MANOR_COST_GOLD, renown: house(w).renown + 10 });
    expect(house(moved).homestead.leasedPlotIds).toEqual(["manor_mill_house"]);
    expect(pawn(moved).position).toEqual(plotDoorway(MANOR));
    expect(moved.townTreasuryGold).toBe(w.townTreasuryGold + RELOCATE_MANOR_COST_GOLD);
    expect(totalWorldGold(moved)).toBe(totalWorldGold(w));
    expect(applyPlayerCommand(moved, ME, cmd)).toBe(moved);

    const rented = payLeaseRents(moved);
    expect(house(rented).gold - house(moved).gold).toBe(LEASE_DAWN_RENT_GOLD);
    expect(totalWorldGold(rented)).toBe(totalWorldGold(moved));
    const pillar = patch(moved, { traditions: ["civic_pillar"] });
    expect(house(payLeaseRents(pillar)).gold - house(pillar).gold).toBe(LEASE_DAWN_RENT_GOLD + 3);
    const poor = payLeaseRents({ ...moved, townTreasuryGold: 5 });
    expect(poor.townTreasuryGold).toBe(0);
    expect(house(poor).gold - house(moved).gold).toBe(5);
    expect(totalWorldGold(cross(moved, MINUTES_PER_DAY + DAY_START_MINUTE))).toBe(totalWorldGold(moved));
  });
});

describe("Free Seasonal Company", () => {
  const ready = () => patch(freeman(), { servicePoints: 110, civicRank: 2 });
  const send = (w: WorldState, contractId: (typeof FREE_COMPANY_CONTRACT_IDS)[number] = "harvest_drive") =>
    applyPlayerCommand(w, ME, { type: "dispatchFreeCompany", contractId });

  it("requires a free house of civic rank II, marches once per season and conserves gold", () => {
    const low = patch(freeman(), { servicePoints: 40, civicRank: 1 });
    expect(send(low)).toBe(low);
    const owner = patch(fresh(), { servicePoints: 110, civicRank: 2 });
    expect(send(owner)).toBe(owner);

    const w = patchHead(ready(), { energy: 2 });
    const done = send(w);
    expect(house(done).gold - house(w).gold).toBe(48);
    expect(house(done)).toMatchObject({ renown: house(w).renown + 5, servicePoints: 130, lastFreeCompanySeason: 0 });
    expect(head(done).energy).toBe(0);
    expect(head(done).conditions.map((c) => c.id)).toContain("tired");
    expect(done.market.stocks.grain).toBe(w.market.stocks.grain + 4);
    expect(totalWorldGold(done)).toBe(totalWorldGold(w));
    expect(send(done)).toBe(done);

    const autumn = { ...done, minute: 2 * SEASON + DAY_START_MINUTE };
    const again = send(autumn);
    expect(house(again).gold - house(autumn).gold).toBe(60);
    expect(house(again).lastFreeCompanySeason).toBe(seasonIndexOf(autumn.minute));
  });

  it("repairs the town and caps pay at the treasury", () => {
    const worn = (w: WorldState): WorldState => ({ ...w, workshops: w.workshops.map((x, i) => ({ ...x, wear: 20 + i })) });
    const w = worn(ready());
    const district = (plotId: string) => KRONBURG_TOWN.plots.find((p) => p.id === plotId)!.district;

    const dike = send(w, "dike_shoring");
    dike.workshops.forEach((x, i) => expect(w.workshops[i].wear - x.wear).toBe(district(x.plotId) === "mill_valley" ? 8 : 0));
    expect(house(dike).gold - house(w).gold).toBe(52);

    const brigade = send(w, "rebuild_brigade");
    const n = w.workshops.length;
    brigade.workshops.forEach((x, i) => expect(w.workshops[i].wear - x.wear).toBe(i >= n - 2 ? 12 : 0));
    expect(house(brigade).gold - house(w).gold).toBe(56);

    const poor = { ...w, townTreasuryGold: 10 };
    const paid = send(poor, "rebuild_brigade");
    expect(paid.townTreasuryGold).toBe(0);
    expect(totalWorldGold(paid)).toBe(totalWorldGold(poor));
    const pillar = patch(w, { traditions: ["civic_pillar"] });
    expect(house(send(pillar, "dike_shoring")).renown - house(pillar).renown).toBe(8);
  });
});

describe("Aged cellars and Year Themes", () => {
  const lay = (w: WorldState, units: number, targetSeasons: 1 | 2 = 2) =>
    applyPlayerCommand(w, ME, { type: "layDownCellar", goodId: "ale", units, targetSeasons });
  const broach = (w: WorldState) =>
    applyPlayerCommand(w, ME, { type: "broachCellar", batchId: house(w).cellarBatches[0].id });
  /** The player's first yard turned into a brewery holding `stock` ale. */
  const brewing = (stock: number): WorldState => {
    const w = patch(fresh(), { gold: 500 });
    const first = w.workshops.find((x) => x.ownerDynastyId === ME)!.id;
    return { ...w, workshops: w.workshops.map((x) => (x.id === first ? { ...x, kind: "brewery", finishedStock: stock } : x)) };
  };

  it("lays down from the house's own yard first, then buys the rest from the market", () => {
    const w = brewing(3);
    const own = lay(w, 3);
    expect(house(own).gold).toBe(500);
    expect(own.market).toEqual(w.market);
    expect(own.workshops.find((x) => x.kind === "brewery" && x.ownerDynastyId === ME)!.finishedStock).toBe(0);

    const mixed = lay(w, 5);
    expect(mixed.market.stocks.ale).toBe(w.market.stocks.ale - 2);
    expect(house(mixed).gold).toBeLessThan(500);
    expect(totalWorldGold(mixed)).toBe(totalWorldGold(w));

    const dry = { ...w, market: { stocks: { ...w.market.stocks, ale: 1 } } };
    expect(lay(dry, 5)).toBe(dry);
    const broke = patch(w, { gold: 0 });
    expect(lay(broke, 5)).toBe(broke);
    expect(lay(w, 9)).toBe(w);
  });

  it("limits batches to 2, or 3 with cellar_guild", () => {
    const two = lay(lay(brewing(8), 1), 1);
    expect(new Set(house(two).cellarBatches.map((b) => b.id)).size).toBe(2);
    expect(lay(two, 1)).toBe(two);
    expect(house(lay(patch(two, { traditions: ["cellar_guild"] }), 1)).cellarBatches).toHaveLength(3);
  });

  it("matures over seasons without spoiling, stays secret and pays on broaching", () => {
    const laid = lay(brewing(4), 4);
    let w = laid;
    for (let s = 1; s <= 3; s++) w = cross(w, s * SEASON);
    expect(house(w).cellarBatches[0]).toMatchObject({ units: 4, maturedSeasons: 3 });

    expect(viewFor(w, ME).dynasties.find((d) => d.id === ME)!.cellarBatches).toEqual(house(w).cellarBatches);
    for (const viewer of ["dyn_raven", null]) {
      expect(viewFor(w, viewer).dynasties.find((d) => d.id === ME)!.cellarBatches).toBeNull();
    }

    const base = GOOD_DEFS.ale.basePriceGold * 4;
    for (const [world, gold, renown] of [
      [laid, Math.floor(base * 0.9), 0],
      [w, base * 2, 4],
      [patch(w, { traditions: ["cellar_guild"] }), Math.round(base * 2 * 1.15), 4],
    ] as const) {
      const opened = broach(world);
      expect(house(opened).gold - house(world).gold).toBe(gold);
      expect(house(opened).renown - house(world).renown).toBe(renown);
      expect(house(opened).cellarBatches).toEqual([]);
      expect(totalWorldGold(opened)).toBe(totalWorldGold(world));
    }
    const poor = broach({ ...w, townTreasuryGold: 1 });
    expect(poor.townTreasuryGold).toBe(0);
  });

  it("rolls the year theme from the secret and refreshes it each new year", () => {
    let w = fresh();
    expect(w.yearTheme).toBe(rollYearTheme(SECRET, chronicleYearOf(w.minute)));
    expect(viewFor(w, ME).yearTheme).toBe(w.yearTheme);
    for (let year = 1; year <= 4; year++) {
      w = cross(w, year * YEAR);
      expect(w.yearTheme).toBe(rollYearTheme(SECRET, chronicleYearOf(year * YEAR)));
    }
    const seen = new Set(Array.from({ length: 60 }, (_, i) => rollYearTheme(SECRET, 1412 + i)));
    expect(seen.size).toBe(YEAR_THEME_IDS.length);
  });
});
