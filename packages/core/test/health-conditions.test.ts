import { describe, expect, it } from "vitest";
import {
  addCondition,
  applyPlayerCommand,
  BASE_MAX_ENERGY,
  computeWorkshopMetrics,
  CONDITION_DEFS,
  CONDITION_IDS,
  createInitialWorld,
  effectiveMaxEnergy,
  ensureHouseSeats,
  HERBALIST_FEE_GOLD,
  memberWorkEfficiency,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  scoreShop,
  stepDawnHealth,
  stepWorld,
  totalWorldGold,
  viewFor,
  WINTER_CLINIC_SURCHARGE_GOLD,
  type ConditionId,
  type DynastyMember,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const ME = PLAYER_DYNASTY_ID;
const HEAD = "mem_player_head";
const KID = "mem_player_heir";
const SICK: readonly ConditionId[] = ["fever", "chill", "wounded"];
const CLINIC = "wk_upper_apothecary";
const WINTER_MINUTE = 9 * 1440 + 600;

const fresh = (seats: 1 | 2 = 1) => createInitialWorld({ secret: SECRET, playerHouseSeatCount: seats });
const house = (w: WorldState, id = ME) => w.dynasties.find((d) => d.id === id)!;
const member = (w: WorldState, id = HEAD) => house(w).members.find((x) => x.id === id)!;
const shop = (w: WorldState, id = CLINIC) => w.workshops.find((x) => x.id === id)!;
const has = (w: WorldState, c: ConditionId, id = HEAD) => member(w, id).conditions.some((x) => x.id === c);

function patch(w: WorldState, id: string, change: (m: DynastyMember) => DynastyMember): WorldState {
  return {
    ...w,
    dynasties: w.dynasties.map((d) => ({ ...d, members: d.members.map((x) => (x.id === id ? change(x) : x)) })),
  };
}
const afflict = (w: WorldState, ids: readonly ConditionId[], id = HEAD, health = 50) =>
  patch(w, id, (m) => ({ ...ids.reduce((acc, c) => addCondition(acc, c, w.minute), m), health }));
const setStock = (w: WorldState, finishedStock: number): WorldState => ({
  ...w,
  workshops: w.workshops.map((x) => (x.kind === "apothecary" ? { ...x, finishedStock } : x)),
});

describe("condition model", () => {
  it("starts everyone at 100 / 6 / 6 / [] and clamps derived values", () => {
    for (const d of fresh().dynasties) {
      for (const m of d.members) {
        expect(m).toMatchObject({ health: 100, energy: BASE_MAX_ENERGY, maxEnergy: BASE_MAX_ENERGY, conditions: [] });
      }
    }
    expect(CONDITION_IDS).toHaveLength(11);
    for (const id of CONDITION_IDS) expect(Number.isInteger(CONDITION_DEFS[id].clinicFeeGold)).toBe(true);
    const base = member(fresh());
    expect(memberWorkEfficiency(base)).toBe(1);
    const wrecked = CONDITION_IDS.slice(0, 7).reduce((m, c) => addCondition(m, c, 0), base);
    expect(memberWorkEfficiency(wrecked)).toBe(0.4);
    expect(effectiveMaxEnergy(wrecked)).toBe(1);
    expect(wrecked.maxEnergy).toBe(1);
    expect(wrecked.energy).toBe(1);
    const blessed = (["rested", "cherished", "blessed"] as const).reduce((m, c) => addCondition(m, c, 0), base);
    expect(memberWorkEfficiency(blessed)).toBe(1.25);
    expect(effectiveMaxEnergy(blessed)).toBe(9);
    expect(effectiveMaxEnergy(base, 0.5)).toBe(3);
  });

  it("slows a sick master's batches and speeds a rested one's", () => {
    const w = fresh();
    const yard = w.workshops.find((x) => x.id === member(w).assignedWorkshopId)!;
    const minutes = (world: WorldState) => computeWorkshopMetrics(yard, house(world)).batchMinutes;
    expect(minutes(afflict(w, ["fever"]))).toBeCloseTo(minutes(w) * 2);
    expect(minutes(afflict(w, ["rested"]))).toBeLessThan(minutes(w));
  });

  it("backfills saves without health fields, with or without pawns, and shows them to rivals as copies", () => {
    const w = fresh();
    const stripped: WorldState = {
      ...w,
      dynasties: w.dynasties.map((d) => ({
        ...d,
        members: d.members.map(({ health: _h, energy: _e, maxEnergy: _x, conditions: _c, ...rest }) => rest as DynastyMember),
      })),
    };
    expect(ensureHouseSeats(stripped)).toEqual(w);
    const { tableSeats: _s, ...legacy } = stripped;
    const sprint01 = {
      ...legacy,
      dynasties: legacy.dynasties.map(({ pawns: _p, houseVotes: _v, ...d }) => d),
    } as unknown as WorldState;
    expect(member(ensureHouseSeats(sprint01))).toMatchObject({ health: 100, energy: 6, maxEnergy: 6, conditions: [] });

    const sick = afflict(w, ["fever"]);
    const seen = viewFor(sick, "dyn_bruno").dynasties.find((d) => d.id === ME)!.members.find((m) => m.id === HEAD)!;
    expect(seen).toEqual(member(sick));
    expect(seen.conditions[0]).not.toBe(member(sick).conditions[0]);
  });
});

describe("healMember", () => {
  it("consumes one remedy and pays the apothecary owner, with the winter surcharge", () => {
    for (const minute of [600, WINTER_MINUTE]) {
      const w = afflict({ ...setStock(fresh(), 5), minute }, SICK);
      const surcharge = minute === WINTER_MINUTE ? WINTER_CLINIC_SURCHARGE_GOLD : 0;
      const cost = shop(w).priceGold + surcharge;
      const out = applyPlayerCommand(w, ME, { type: "healMember", workshopId: CLINIC });
      expect(shop(out).finishedStock).toBe(4);
      expect(house(out).gold).toBe(house(w).gold - cost);
      expect(house(out, "dyn_raven").gold).toBe(house(w, "dyn_raven").gold + cost);
      expect(member(out)).toMatchObject({ health: 80, conditions: [] });
      expect(out.recentSales.at(-1)).toMatchObject({ workshopId: CLINIC, buyerId: HEAD, goldPaid: cost });
      expect(totalWorldGold(out)).toBe(totalWorldGold(w));
    }
  });

  it("falls back to the town herbalist when no shelf is stocked, and heals a child without a pawn", () => {
    const w = afflict(setStock(fresh(), 0), SICK, KID, 90);
    const out = applyPlayerCommand(w, ME, { type: "healMember", memberId: KID });
    expect(out.townTreasuryGold).toBe(w.townTreasuryGold + HERBALIST_FEE_GOLD);
    expect(member(out, KID)).toMatchObject({ health: 100, conditions: [] });
    expect(out.recentSales).toBe(w.recentSales);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
  });

  it("clears fatigue too, so a paid visit never leaves the same patient to pay again", () => {
    const w = afflict(setStock(fresh(), 5), ["tired", "exhausted"], HEAD, 100);
    const out = applyPlayerCommand(w, ME, { type: "healMember" });
    expect(member(out).conditions).toEqual([]);
    expect(applyPlayerCommand(out, ME, { type: "healMember" })).toBe(out);
  });

  it("spends the seat pocket when it covers the fee", () => {
    const w = afflict(setStock(fresh(2), 0), SICK);
    const out = applyPlayerCommand(w, ME, { type: "healMember" });
    expect(out.tableSeats[0].pocketGold).toBe(w.tableSeats[0].pocketGold - HERBALIST_FEE_GOLD);
    expect(house(out).gold).toBe(house(w).gold);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
  });

  it("rejects healthy, foreign, unaffordable, wrong-shop and vote-sized chest requests", () => {
    const sick = afflict(setStock(fresh(), 5), SICK);
    const heal = (w: WorldState, extra: object = {}) => applyPlayerCommand(w, ME, { type: "healMember", ...extra });
    const healthy = fresh();
    expect(heal(healthy)).toBe(healthy);
    expect(heal(sick, { memberId: "mem_bruno_head" })).toBe(sick);
    expect(heal(sick, { memberId: "__proto__" })).toBe(sick);
    expect(heal(sick, { workshopId: "wk_mill_smithy" })).toBe(sick);
    const broke = { ...sick, dynasties: sick.dynasties.map((d) => (d.id === ME ? { ...d, gold: 0 } : d)) };
    expect(heal(broke)).toBe(broke);
    // A named empty shelf does not open the herbalist while another shop has stock.
    const second = { ...shop(sick), id: "wk_second", finishedStock: 0 };
    const two = { ...sick, workshops: [...sick.workshops, second] };
    expect(heal(two, { workshopId: "wk_second" })).toBe(two);
    const coop = afflict(setStock(fresh(2), 5), SICK);
    const gouge = { ...coop, workshops: coop.workshops.map((x) => (x.id === CLINIC ? { ...x, priceGold: 150 } : x)) };
    expect(heal(gouge)).toBe(gouge);
  });
});

describe("homeRest", () => {
  it("clears fatigue, gives +10 health once per day, and conserves gold", () => {
    const w = afflict(fresh(), ["tired", "exhausted"]);
    const out = applyPlayerCommand(w, ME, { type: "homeRest" });
    expect(member(out).health).toBe(60);
    expect(member(out).conditions.map((c) => c.id)).toEqual(["rested"]);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
    expect(applyPlayerCommand(out, ME, { type: "homeRest" })).toBe(out);
  });

  it("requires the pawn at the manor door and respects another partner's pawn", () => {
    const w = afflict(fresh(), ["tired"]);
    const away: WorldState = {
      ...w,
      dynasties: w.dynasties.map((d) =>
        d.id === ME ? { ...d, pawns: d.pawns.map((p) => ({ ...p, position: plotDoorway("plot_cathedral") })) } : d
      ),
    };
    expect(applyPlayerCommand(away, ME, { type: "homeRest" })).toBe(away);
    const coop = afflict(fresh(2), ["tired"]);
    expect(applyPlayerCommand(coop, `${ME}:s2`, { type: "homeRest", memberId: HEAD })).toBe(coop);
  });

  it("works after the pawn walks away and back home", () => {
    const door = plotDoorway(house(fresh()).manorPlotId);
    const walk = (w0: WorldState, target: { x: number; y: number }) => {
      let w = applyPlayerCommand(w0, ME, { type: "moveHero", target });
      expect(w).not.toBe(w0);
      for (let i = 0; i < 600 && house(w).hero.travel; i++) w = stepWorld(w, 1);
      expect(house(w).hero.travel).toBeNull();
      return w;
    };
    const w = afflict(walk(walk(fresh(), plotDoorway("plot_cathedral")), door), ["tired"]);
    expect(has(applyPlayerCommand(w, ME, { type: "homeRest" }), "rested")).toBe(true);
  });

  it("cures fever, chill and wounds at home over a few rests and dawns", () => {
    let w = afflict(fresh(), SICK);
    const total = totalWorldGold(w);
    for (let day = 0; day < 40 && SICK.some((c) => has(w, c)); day++) {
      w = applyPlayerCommand(w, ME, { type: "homeRest" });
      w = stepWorld(w, 1440);
    }
    expect(SICK.filter((c) => has(w, c))).toEqual([]);
    expect(totalWorldGold(w)).toBe(total);
  });
});

describe("energy on personal deeds", () => {
  const start = (w: WorldState) => applyPlayerCommand(w, ME, { type: "startHeroTask", kind: "guild_petition" });
  const cancel = (w: WorldState) => applyPlayerCommand(w, ME, { type: "cancelHeroTask" });

  it("spends 1 energy, and cancelling refunds it cleanly", () => {
    const w = fresh();
    const busy = start(w);
    expect(member(busy).energy).toBe(5);
    expect(totalWorldGold(busy)).toBe(totalWorldGold(w));
    expect(cancel(busy)).toEqual(w);
  });

  it("makes the last point tiring until dawn, undone by cancel, and refuses at zero", () => {
    const w = patch(fresh(), HEAD, (m) => ({ ...m, energy: 1 }));
    const busy = start(w);
    expect(member(busy).energy).toBe(0);
    expect(member(busy).conditions).toEqual([{ id: "tired", appliedAtMinute: w.minute, expiresAtMinute: 1800 }]);
    expect(has(cancel(busy), "tired")).toBe(false);
    expect(member(cancel(busy)).energy).toBe(1);
    const spent = patch(w, HEAD, (m) => ({ ...m, energy: 0 }));
    expect(start(spent)).toBe(spent);
  });
});

describe("dawn health cycle", () => {
  it("expires, damages, heals, clamps and refills", () => {
    const w = { ...fresh(), minute: 1800 };
    const expired = patch(w, HEAD, (m) => ({ ...addCondition(m, "tired", 600, 1200), energy: 0, health: 50 }));
    expect(member(stepDawnHealth(expired))).toMatchObject({ health: 55, energy: 6, maxEnergy: 6, conditions: [] });
    const dying = stepDawnHealth(afflict(w, ["fever", "wounded"], HEAD, 3));
    expect(member(dying).health).toBe(1);
    expect(member(dying).energy).toBe(effectiveMaxEnergy(member(dying)));
    expect(member(stepDawnHealth(w, () => 0.5)).energy).toBe(3);
  });

  it("is deterministic for a secret, runs at 06:00 inside stepWorld, and conserves gold for 12 days", () => {
    const run = () => {
      let w = afflict(fresh(), ["fever"]);
      const total = totalWorldGold(w);
      for (let day = 0; day < 12; day++) {
        w = stepWorld(w, 1440);
        expect(totalWorldGold(w)).toBe(total);
      }
      return w.dynasties.map((d) => d.members);
    };
    const first = run();
    expect(run()).toEqual(first);
    expect(first[0][0].health).not.toBe(50);
  });

  it("gives iron_will, rested and cherished fewer illnesses across seeded trials", () => {
    const cases = (change: (m: DynastyMember) => DynastyMember) => {
      let n = 0;
      for (let secret = 1; secret <= 400; secret++) {
        for (const minute of [1800, 4 * 1440 + 360, 7 * 1440 + 360, 10 * 1440 + 360]) {
          const w = patch({ ...fresh(), secret, minute }, HEAD, change);
          if (member(stepDawnHealth(w)).conditions.some((c) => CONDITION_DEFS[c.id].category === "illness")) n++;
        }
      }
      return n;
    };
    const plain = cases((m) => ({ ...m, traits: [] }));
    expect(plain).toBeGreaterThan(30);
    expect(cases((m) => ({ ...m, traits: ["iron_will"] }))).toBeLessThan(plain * 0.75);
    expect(cases((m) => addCondition({ ...m, traits: [] }, "cherished", 0))).toBeLessThan(plain * 0.75);
  });
});

describe("winter apothecary", () => {
  it("adds 1.5 attraction in winter to the apothecary only", () => {
    const w = setStock(fresh(), 5);
    const owner = house(w, "dyn_raven");
    const s = shop(w);
    expect(scoreShop(s, owner, "patricians", 100, "winter") - scoreShop(s, owner, "patricians", 100, "summer")).toBeCloseTo(1.5);
    const other = { ...s, kind: "smithy" as const };
    expect(scoreShop(other, owner, "patricians", 100, "winter")).toBe(scoreShop(other, owner, "patricians", 100));
  });
});
