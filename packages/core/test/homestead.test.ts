import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DEFS,
  addCondition,
  applyPlayerCommand,
  createInitialWorld,
  DEFAULT_HOMESTEAD,
  effectiveMaxEnergy,
  ensureHouseSeats,
  hasCondition,
  hiddenRoll,
  homeComfortFactor,
  MINUTES_PER_DAY,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  ROOM_DEFS,
  stepWorld,
  t,
  totalWorldGold,
  viewFor,
  WINTER_CELLAR_COST_GOLD,
  type HomesteadState,
  type RoomId,
  type WorldState,
} from "../src/index";

const ME = PLAYER_DYNASTY_ID;
const S2 = `${ME}:s2`;
const HEAD = "mem_player_head";
const SEASON = 3 * MINUTES_PER_DAY;
const fresh = (seats: 1 | 2 = 1) => createInitialWorld({ secret: 2654435769, playerHouseSeatCount: seats });
const house = (w: WorldState) => w.dynasties.find((d) => d.id === ME)!;
const home = (w: WorldState) => house(w).homestead;
const head = (w: WorldState) => house(w).members.find((x) => x.id === HEAD)!;
const patchHouse = (w: WorldState, change: (d: ReturnType<typeof house>) => ReturnType<typeof house>): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((d) => (d.id === ME ? change(d) : d)),
});
const withHome = (w: WorldState, patch: Partial<HomesteadState>) =>
  patchHouse(w, (d) => ({ ...d, homestead: { ...d.homestead, ...patch } }));
/** Moves gold from the treasury to the house so world gold is unchanged. */
const rich = (w: WorldState, gold = 2000): WorldState => {
  const delta = gold - house(w).gold;
  return patchHouse({ ...w, townTreasuryGold: w.townTreasuryGold - delta }, (d) => ({ ...d, gold }));
};
/** Dispatches, proving gold is conserved. */
function cmd(w: WorldState, command: object, actor: string = ME): WorldState {
  const out = applyPlayerCommand(w, actor, command);
  expect(totalWorldGold(out)).toBe(totalWorldGold(w));
  return out;
}
const build = (w: WorldState, roomId: RoomId, actor: string = ME) => cmd(w, { type: "buildHomeRoom", roomId }, actor);
const upgrade = (w: WorldState) => cmd(w, { type: "upgradeHome" });
const approve = (w: WorldState, voteId: string) => cmd(w, { type: "castHouseVote", voteId, vote: "yes" }, S2);
function run(w: WorldState, minutes: number): WorldState {
  const total = totalWorldGold(w);
  let out = w;
  for (let i = 0; i < minutes; i++) {
    out = stepWorld(out, 1);
    expect(totalWorldGold(out)).toBe(total);
  }
  return out;
}
/** World one minute before `minute`, then stepped onto it. */
const stepOnto = (w: WorldState, minute: number) => run({ ...w, minute: minute - 1 }, 1);

describe("home tiers and rooms", () => {
  it("climbs 1 -> 4, paying the treasury and earning renown", () => {
    let w = rich(fresh());
    expect(home(w)).toEqual(DEFAULT_HOMESTEAD);
    const renown = house(w).renown;
    for (const level of [2, 3, 4]) {
      w = upgrade(w);
      expect(home(w).level).toBe(level);
    }
    expect(house(w)).toMatchObject({ gold: 2000 - 140 - 260 - 420, renown: renown + 6 + 14 + 26 });
    expect(upgrade(w)).toBe(w);
  });

  it("caps slots, tiers and minimum home level", () => {
    let w = rich(fresh());
    expect(build(w, "parlour")).toBe(w);
    w = build(w, "kitchen");
    expect(build(w, "kitchen")).toBe(w); // cottage: tier 1 only
    expect(build(w, "study")).toBe(w); // one slot
    w = upgrade(w);
    w = build(build(w, "study"), "kitchen");
    expect(home(w).rooms).toEqual([{ id: "kitchen", tier: 2 }, { id: "study", tier: 1 }]);
    expect(build(w, "kitchen")).toBe(w);
    expect(build(w, "parlour")).toBe(w);
    w = upgrade(w);
    expect(build(w, "great_hall")).toBe(w);
    w = build(build(upgrade(w), "kitchen"), "great_hall");
    expect(home(w).rooms).toHaveLength(3);
    expect(home(w).rooms[0]).toEqual({ id: "kitchen", tier: 3 });
    expect(build(w, "kitchen")).toBe(w);
    const before = house(w).gold;
    expect(house(build(w, "great_hall")).gold).toBe(before - ROOM_DEFS.great_hall.tierCostsGold[1]);
  });

  it("rejects rival rooms in either order", () => {
    const base = upgrade(upgrade(rich(fresh())));
    for (const [a, b] of [["kitchen", "nursery"], ["study", "chapel"]] as const) {
      for (const [first, second] of [[a, b], [b, a]]) {
        const w = build(base, first);
        expect(w).not.toBe(base);
        expect(build(w, second)).toBe(w);
      }
    }
  });
});

describe("shared house votes", () => {
  it("escrows a 140g upgrade and executes it on majority", () => {
    const proposed = upgrade(rich(fresh(2)));
    expect(home(proposed).level).toBe(1);
    expect(house(proposed).houseVotes[0]).toMatchObject({ escrowGold: 140, action: { kind: "upgradeHome", targetLevel: 2 } });
    expect(viewFor(proposed, ME).dynasties[0].houseVotes?.[0].action).toEqual({ kind: "upgradeHome", targetLevel: 2 });
    const passed = approve(proposed, house(proposed).houseVotes[0].id);
    expect(home(passed).level).toBe(2);
    expect(house(passed)).toMatchObject({ gold: 2000 - 140, houseVotes: [] });
  });

  it("never charges more than the family approved", () => {
    let w = withHome(rich(fresh(2)), { level: 4, rooms: [{ id: "great_hall", tier: 1 }] });
    w = build(build(w, "great_hall"), "great_hall");
    const votes = house(w).houseVotes;
    expect(votes.map((v) => v.escrowGold)).toEqual([100, 100]);
    for (const v of votes) w = approve(w, v.id);
    expect(home(w).rooms).toEqual([{ id: "great_hall", tier: 2 }]);
    expect(house(w)).toMatchObject({ gold: 2000 - 100, houseVotes: [] });
  });

  it("refunds a rival room that passes second", () => {
    let w = withHome(rich(fresh(2)), { level: 4, rooms: [{ id: "kitchen", tier: 2 }, { id: "study", tier: 1 }] });
    w = build(w, "kitchen"); // tier 3 = 120g, goes to a vote
    const voteId = house(w).houseVotes[0].id;
    w = withHome(w, { rooms: [{ id: "nursery", tier: 1 }] });
    w = approve(w, voteId);
    expect(home(w).rooms).toEqual([{ id: "nursery", tier: 1 }]);
    expect(house(w)).toMatchObject({ gold: 2000, houseVotes: [] });
  });
});

describe("upkeep commands", () => {
  it("repairs from the caller's pocket first, else the chest", () => {
    const solo = withHome(fresh(), { homeCondition: 40 });
    const fixed = cmd(solo, { type: "repairHome" });
    expect(home(fixed).homeCondition).toBe(100);
    expect(house(fixed).gold).toBe(house(solo).gold - 24);
    expect(cmd(fixed, { type: "repairHome" })).toBe(fixed);

    const coop = withHome(fresh(2), { homeCondition: 99 });
    const paid = cmd(coop, { type: "repairHome" }, S2);
    expect(house(paid).gold).toBe(house(coop).gold);
    expect(paid.tableSeats.find((s) => s.seatId === S2)!.pocketGold).toBe(20 - 4);
  });

  it("stocks the cellar only in autumn or winter, cherishing everyone", () => {
    const spring = fresh();
    expect(cmd(spring, { type: "stockWinterCellar" })).toBe(spring);
    const autumn = { ...spring, minute: 2 * SEASON + 600 };
    const stocked = cmd(autumn, { type: "stockWinterCellar" });
    expect(home(stocked).winterCellarStocked).toBe(true);
    expect(house(stocked).gold).toBe(house(autumn).gold - WINTER_CELLAR_COST_GOLD);
    expect(house(stocked).members.every((x) => hasCondition(x, "cherished"))).toBe(true);
    expect(cmd(stocked, { type: "stockWinterCellar" })).toBe(stocked);
  });
});

describe("comfort, dawn and seasons", () => {
  it("scales comfort with level, kitchen and wear", () => {
    expect(homeComfortFactor(DEFAULT_HOMESTEAD)).toBe(1);
    expect(homeComfortFactor({ ...DEFAULT_HOMESTEAD, level: 4, rooms: [{ id: "kitchen", tier: 3 }] })).toBeCloseTo(1.39);
    expect(homeComfortFactor({ ...DEFAULT_HOMESTEAD, level: 4, homeCondition: 35 })).toBeCloseTo(0.75);
  });

  it("weakens dawn vigour and breeds winter chill in a worn home; repair and cellar protect", () => {
    const dawn = 3 * SEASON + 360;
    let wornChills = 0;
    let safeChills = 0;
    for (let secret = 1; secret <= 60; secret++) {
      const base = { ...createInitialWorld({ secret }), minute: 3 * SEASON + 300 };
      const worn = stepOnto(withHome(base, { homeCondition: 20 }), dawn);
      const kept = cmd(cmd(withHome(base, { homeCondition: 20 }), { type: "repairHome" }), { type: "stockWinterCellar" });
      const safe = stepOnto(kept, dawn);
      for (const x of house(worn).members) {
        expect(x.maxEnergy).toBe(effectiveMaxEnergy(x, 0.5 + 0.5 * (20 / 70)));
        expect(x.maxEnergy).toBeLessThan(effectiveMaxEnergy(x));
        if (hasCondition(x, "chill")) wornChills++;
      }
      for (const x of house(safe).members) {
        expect(hasCondition(x, "cherished")).toBe(true);
        if (hasCondition(x, "chill")) safeChills++;
      }
      if (hiddenRoll(secret, `home:chill:${ME}:${HEAD}:${dawn}`) < 0.12) {
        expect(hasCondition(head(worn), "chill")).toBe(true);
      }
    }
    expect(wornChills).toBeGreaterThan(safeChills * 3);
  });

  it("heals children in a kept nursery only", () => {
    const child = (w: WorldState) =>
      patchHouse(w, (d) => ({ ...d, members: d.members.map((x) => ({ ...x, health: 40, ageYears: x.id === HEAD ? 10 : x.ageYears })) }));
    const plain = stepOnto(child(fresh()), MINUTES_PER_DAY + 360);
    const nursed = stepOnto(withHome(child(fresh()), { rooms: [{ id: "nursery", tier: 1 }] }), MINUTES_PER_DAY + 360);
    expect(head(nursed).health).toBe(head(plain).health + 4);
  });

  it("decays each season, empties the cellar in spring and pays room renown", () => {
    const w = withHome(fresh(), { level: 4, winterCellarStocked: true, rooms: [{ id: "chapel", tier: 2 }, { id: "great_hall", tier: 1 }] });
    const summer = stepOnto(w, SEASON);
    expect(home(summer)).toMatchObject({ homeCondition: 88, winterCellarStocked: true });
    expect(house(summer).renown).toBe(house(w).renown + 4 + 5);
    expect(home(stepOnto(w, 3 * SEASON)).homeCondition).toBe(82);
    expect(home(stepOnto(w, 4 * SEASON)).winterCellarStocked).toBe(false);
    const worn = withHome(w, { homeCondition: 75 });
    expect(house(stepOnto(worn, SEASON)).renown).toBe(house(w).renown);
  });
});

describe("home activities", () => {
  const at = (w: WorldState, plotId: string) =>
    patchHouse(w, (d) => ({ ...d, pawns: d.pawns.map((p) => ({ ...p, position: plotDoorway(plotId), travel: null })) }));
  const atHome = (w: WorldState) => at(w, house(w).manorPlotId);
  const begin = (w: WorldState, kind: "home_rest" | "family_supper") =>
    cmd(w, { type: "startHeroTask", kind, memberId: HEAD });
  const finish = (w: WorldState, kind: "home_rest" | "family_supper") => run(w, ACTIVITY_DEFS[kind].durationMinutes);
  const tired = (w: WorldState) =>
    patchHouse(w, (d) => ({
      ...d,
      members: d.members.map((x) => ({ ...addCondition(x, "exhausted", w.minute), health: 40, energy: 1 })),
    }));

  it("rests only near the manor and rewards on completion only", () => {
    const away = at(fresh(), "plot_cathedral");
    expect(begin(away, "home_rest")).toBe(away);

    const w = withHome(tired(atHome(fresh())), { rooms: [{ id: "kitchen", tier: 1 }] });
    const busy = begin(w, "home_rest");
    expect(head(busy)).toEqual(head(w));
    const done = finish(busy, "home_rest");
    expect(head(done)).toMatchObject({ health: 56, energy: 3 });
    expect(head(done).conditions.map((c) => c.id)).toEqual(["rested"]);
    // Already rested today: cannot spam home_rest for infinite free energy.
    expect(begin(done, "home_rest")).toBe(done);
  });

  it("keeps a grand home's vigour bonus through rest", () => {
    const grand = withHome(atHome(fresh()), { level: 4, rooms: [{ id: "kitchen", tier: 3 }] });
    const w = patchHouse(grand, (d) => ({ ...d, members: d.members.map((x) => ({ ...x, energy: 8, maxEnergy: 8 })) }));
    const done = finish(begin(w, "home_rest"), "home_rest");
    expect(head(done)).toMatchObject({ energy: 10, maxEnergy: 10 });
  });

  it("escrows supper, refunds on cancel, and feeds the whole family", () => {
    const w = tired(atHome(fresh()));
    const busy = begin(w, "family_supper");
    expect(house(busy).gold).toBe(house(w).gold - 10);
    const cancelled = cmd(busy, { type: "cancelHeroTask", memberId: HEAD });
    expect(house(cancelled).members).toEqual(house(w).members);
    expect(house(cancelled).gold).toBe(house(w).gold);

    const done = finish(busy, "family_supper");
    for (const x of house(done).members) {
      expect(x.health).toBe(48);
      expect(hasCondition(x, "cherished")).toBe(true);
    }
    const parlour = withHome(w, { level: 2, rooms: [{ id: "parlour", tier: 1 }] });
    expect(house(begin(parlour, "family_supper")).gold).toBe(house(w).gold - 6);
  });

  it("boosts trade experience in a kept study", () => {
    const study: Partial<HomesteadState> = { rooms: [{ id: "study", tier: 1 }] };
    const shift = withHome(at(fresh(), "ws_mill_smithy"), study);
    const worked = run(
      cmd(shift, { type: "startHeroTask", kind: "hired_shift", targetWorkshopId: "wk_mill_smithy", memberId: HEAD }),
      ACTIVITY_DEFS.hired_shift.durationMinutes
    );
    expect(head(worked).tradeXp).toBe(head(shift).tradeXp + 42);
    const pupil = patchHouse(withHome(at(rich(fresh()), "plot_guildhall"), study), (d) => ({
      ...d,
      members: d.members.map((x) => ({ ...x, guild: null, guildRank: 0 as const, tradeXp: 0 })),
    }));
    const taught = run(
      cmd(pupil, { type: "startHeroTask", kind: "guild_schooling", targetGuild: "craftsmen", memberId: HEAD }),
      ACTIVITY_DEFS.guild_schooling.durationMinutes
    );
    expect(head(taught).tradeXp).toBe(120);
  });
});

describe("homestead plumbing", () => {
  it("copies the homestead into views, backfills old saves and localizes", () => {
    const w = fresh();
    const seen = viewFor(w, ME).dynasties[0].homestead;
    expect(seen).toEqual(home(w));
    expect(seen.rooms).not.toBe(home(w).rooms);
    const old = { ...w, dynasties: w.dynasties.map(({ homestead: _h, ...d }) => d) } as unknown as WorldState;
    expect(ensureHouseSeats(old)).toEqual(w);
    for (const key of ["home.level.1", "home.level.4", "home.room.great_hall", "deed.home_rest", "deed.family_supper"] as const) {
      expect(t(key, "uk")).not.toBe(t(key, "en"));
    }
  });
});
