import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DEFS,
  applyPlayerCommand,
  awardEarnedHeirlooms,
  birthChance,
  chronicleYearOf,
  computeWorkshopMetrics,
  createInitialWorld,
  DAYS_PER_YEAR,
  DEFAULT_POCKET_GOLD,
  deriveCivicRank,
  elderDeathChance,
  hiddenRoll,
  lifecycleScope,
  MENTOR_TRADE_XP,
  MENTOR_TRAIT_CHANCE,
  mentorScope,
  MINUTES_PER_DAY,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  restAtHome,
  stepHomeSeason,
  stepWorld,
  stepYearLifecycle,
  totalWorldGold,
  viewFor,
  withRoom,
  type Dynasty,
  type DynastyMember,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const S1 = PLAYER_DYNASTY_ID;
const S2 = `${PLAYER_DYNASTY_ID}:s2`;

const house = (w: WorldState, id = PLAYER_DYNASTY_ID) => w.dynasties.find((d) => d.id === id)!;
const member = (w: WorldState, id: string, dyn = PLAYER_DYNASTY_ID) => house(w, dyn).members.find((x) => x.id === id);
const seat = (w: WorldState, seatId: string) => w.tableSeats.find((s) => s.seatId === seatId)!;

function patchHouse(w: WorldState, change: (d: Dynasty) => Dynasty, id = PLAYER_DYNASTY_ID): WorldState {
  return { ...w, dynasties: w.dynasties.map((d) => (d.id === id ? change(d) : d)) };
}
function patchMember(w: WorldState, memberId: string, change: (m: DynastyMember) => DynastyMember, id = PLAYER_DYNASTY_ID): WorldState {
  return patchHouse(w, (d) => ({ ...d, members: d.members.map((x) => (x.id === memberId ? change(x) : x)) }), id);
}
/** First secret (scanning upward) for which `ok` holds. */
function findSecret(ok: (secret: number) => boolean): number {
  for (let s = 1; s < 100_000; s++) if (ok(s)) return s;
  throw new Error("no secret found");
}

describe("generational lifecycle", () => {
  it("ages every member by one year at the year boundary inside stepWorld, conserving gold", () => {
    let w = createInitialWorld({ secret: SECRET });
    const total0 = totalWorldGold(w);
    const ages0 = new Map(w.dynasties.flatMap((d) => d.members.map((x) => [x.id, x.ageYears] as const)));
    for (let day = 0; day < DAYS_PER_YEAR; day++) w = stepWorld(w, MINUTES_PER_DAY);
    expect(chronicleYearOf(w.minute)).toBe(chronicleYearOf(createInitialWorld().minute) + 1);
    for (const d of w.dynasties) {
      for (const x of d.members) if (ages0.has(x.id)) expect(x.ageYears).toBe(ages0.get(x.id)! + 1);
    }
    expect(totalWorldGold(w)).toBe(total0);
  });

  it("births a child to a married couple (boosted by the nursery) with inherited parental traits", () => {
    const base = createInitialWorld({ secret: SECRET });
    const year = chronicleYearOf(base.minute);
    const withNursery = patchHouse(base, (d) => ({ ...d, homestead: withRoom({ ...d.homestead, level: 3 }, "nursery", 3) }));
    expect(birthChance(house(withNursery))).toBeCloseTo(0.62);
    // A roll only the nursery can turn into a birth, and a heredity roll that passes a trait.
    const secret = findSecret((s) => {
      const r = hiddenRoll(s, lifecycleScope.birth(PLAYER_DYNASTY_ID, "mem_player_wife", year));
      return r >= 0.38 && r < 0.62 && hiddenRoll(s, lifecycleScope.heredity(PLAYER_DYNASTY_ID, year, 0)) < 0.65;
    });
    const plain = stepYearLifecycle({ ...base, secret });
    expect(house(plain).members.length).toBe(house(base).members.length);

    const born = stepYearLifecycle({ ...withNursery, secret });
    const child = house(born).members.find((x) => x.ageYears === 0)!;
    expect(child.id).toBe(`mem_${PLAYER_DYNASTY_ID}_y${year}_0`);
    expect(child.parentIds).toEqual(["mem_player_wife", "mem_player_head"]);
    expect(child.role).toBe("heir");
    expect(child.traits).toHaveLength(1);
    expect(["golden_hands", "keen_merchant"]).toContain(child.traits[0]);
    expect(house(born).pawns.some((p) => p.memberId === child.id)).toBe(false);
    expect(stepYearLifecycle({ ...withNursery, secret })).toEqual(born);
    expect(totalWorldGold(born)).toBe(totalWorldGold(base));
  });

  it("brings a 15-year-old of age at 16 with a pawn at the manor door and the head's guild", () => {
    const w0 = patchMember(createInitialWorld({ secret: SECRET, playerOrigin: "craftsmen" }), "mem_player_heir", (x) => ({
      ...x,
      ageYears: 15,
      guild: null,
    }));
    const w = stepYearLifecycle(w0);
    const taras = member(w, "mem_player_heir")!;
    expect(taras.ageYears).toBe(16);
    expect(taras.guild).toBe("craftsmen");
    expect(taras.guildRank).toBe(0);
    const pawn = house(w).pawns.find((p) => p.memberId === taras.id)!;
    expect(pawn.position).toEqual(plotDoorway(house(w).manorPlotId));
    expect(pawn.activeTask).toBeNull();
  });

  it("lets an elder head pass: ancestor recorded, escrow refunded, teen heir steps up, crowned and seated", () => {
    let w = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 2 });
    w = patchMember(w, "mem_player_head", (x) => ({ ...x, ageYears: 79 }));
    w = applyPlayerCommand(w, S1, { type: "startHeroTask", kind: "guild_petition" });
    const task = house(w).pawns.find((p) => p.memberId === "mem_player_head")!.activeTask!;
    expect(task.paidFromSeatId).toBe(S1);
    expect(seat(w, S1).pocketGold).toBe(DEFAULT_POCKET_GOLD - task.escrowGold);
    const total0 = totalWorldGold(w);
    const year = chronicleYearOf(w.minute);
    expect(elderDeathChance({ ageYears: 80, traits: [] })).toBe(0.45);
    const secret = findSecret((s) => hiddenRoll(s, lifecycleScope.elder(PLAYER_DYNASTY_ID, "mem_player_head", year)) < 0.45);

    const after = stepYearLifecycle({ ...w, secret });
    const d = house(after);
    expect(totalWorldGold(after)).toBe(total0);
    expect(seat(after, S1).pocketGold).toBe(DEFAULT_POCKET_GOLD);
    expect(d.members.some((x) => x.id === "mem_player_head")).toBe(false);
    expect(d.ancestors).toEqual([
      expect.objectContaining({ id: "mem_player_head", diedAtYear: year, ageAtDeath: 80, wasHead: true }),
    ]);
    expect(member(after, "mem_player_wife")!.spouseMemberId).toBeUndefined();
    // Two human seats need two adults: the 15-year-old heir steps up, takes the ring and the empty chair.
    expect(member(after, "mem_player_heir")).toMatchObject({ ageYears: 16, isHead: true });
    expect(d.members.filter((x) => x.isHead)).toHaveLength(1);
    expect(d.hero.memberId).toBe("mem_player_heir");
    expect(seat(after, S1)).toEqual({ ...seat(w, S1), memberId: "mem_player_heir", pocketGold: DEFAULT_POCKET_GOLD });
    expect(seat(after, S2).memberId).toBe("mem_player_wife");
    for (const s of after.tableSeats.filter((x) => x.dynastyId === d.id)) {
      expect(d.pawns.some((p) => p.memberId === s.memberId)).toBe(true);
    }
    expect(viewFor(after, S1).dynasties.find((x) => x.id === d.id)!.ancestors[0].id).toBe("mem_player_head");
  });

  it("crowns the surviving spouse when no adult heir remains, rebinding a solo seat", () => {
    let w = createInitialWorld({ secret: SECRET });
    w = patchMember(w, "mem_player_head", (x) => ({ ...x, ageYears: 79 }));
    w = patchMember(w, "mem_player_heir", (x) => ({ ...x, ageYears: 9 }));
    const year = chronicleYearOf(w.minute);
    const secret = findSecret((s) => hiddenRoll(s, lifecycleScope.elder(PLAYER_DYNASTY_ID, "mem_player_head", year)) < 0.45);
    const after = stepYearLifecycle({ ...w, secret });
    expect(member(after, "mem_player_wife")!.isHead).toBe(true);
    expect(member(after, "mem_player_heir")!.ageYears).toBe(10);
    expect(house(after).hero.memberId).toBe("mem_player_wife");
    expect(seat(after, S1)).toEqual({ ...seat(w, S1), memberId: "mem_player_wife" });
    expect(totalWorldGold(after)).toBe(totalWorldGold(w));
  });

  it("summons a kinsman when the last adults of a house pass, keeping its seat bound", () => {
    const id = "dyn_goldscale";
    let w = createInitialWorld({ secret: SECRET });
    w = patchHouse(w, (d) => ({ ...d, members: d.members.map((x) => ({ ...x, ageYears: 89 })) }), id);
    const year = chronicleYearOf(w.minute);
    const secret = findSecret((s) =>
      house(w, id).members.every((x) => hiddenRoll(s, lifecycleScope.elder(id, x.id, year)) < 0.45)
    );
    const after = stepYearLifecycle({ ...w, secret });
    const d = house(after, id);
    expect(d.ancestors.map((r) => r.id).sort()).toEqual(["mem_goldscale_head", "mem_goldscale_son"]);
    expect(d.members).toHaveLength(1);
    const kin = d.members[0];
    expect(kin).toMatchObject({ ageYears: 22, isHead: true, guild: "merchants", guildRank: 1 });
    expect(d.pawns.map((p) => p.memberId)).toEqual([kin.id]);
    expect(d.hero.memberId).toBe(kin.id);
    expect(seat(after, id)).toMatchObject({ memberId: kin.id, isHuman: false, pocketGold: 0 });
    expect(totalWorldGold(after)).toBe(totalWorldGold(w));
  });
});

describe("electHouseHead", () => {
  it("crowns at once in a solo house and rejects children, heads and strangers", () => {
    const w = createInitialWorld({ secret: SECRET });
    const crowned = applyPlayerCommand(w, S1, { type: "electHouseHead", memberId: "mem_player_wife" });
    expect(member(crowned, "mem_player_wife")!.isHead).toBe(true);
    expect(member(crowned, "mem_player_head")!.isHead).toBe(false);
    expect(house(crowned).hero.memberId).toBe("mem_player_wife");
    expect(house(crowned).pawns[0].memberId).toBe("mem_player_wife");
    for (const memberId of ["mem_player_heir", "mem_player_head", "mem_bruno_head", "nobody", "__proto__"]) {
      expect(applyPlayerCommand(w, S1, { type: "electHouseHead", memberId })).toBe(w);
    }
  });

  it("goes through a House Vote in a shared house", () => {
    const w = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 2 });
    const proposed = applyPlayerCommand(w, S1, { type: "electHouseHead", memberId: "mem_player_wife" });
    const [vote] = house(proposed).houseVotes;
    expect(vote).toMatchObject({ action: { kind: "electHouseHead", memberId: "mem_player_wife" }, escrowGold: 0 });
    expect(member(proposed, "mem_player_head")!.isHead).toBe(true);
    const passed = applyPlayerCommand(proposed, S2, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    expect(member(passed, "mem_player_wife")!.isHead).toBe(true);
    expect(house(passed).houseVotes).toHaveLength(0);
    expect(totalWorldGold(passed)).toBe(totalWorldGold(w));
  });

  it("transfers open House Vote ballots when a seat rebinds after elder passing (no double voting)", () => {
    let w = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 2 });
    w = patchMember(w, "mem_player_head", (x) => ({ ...x, ageYears: 80 }));
    w = applyPlayerCommand(w, S1, { type: "upgradeHome" });
    const voteId = house(w).houseVotes[0].id;
    const year = chronicleYearOf(w.minute);
    const secret = findSecret((s) => hiddenRoll(s, lifecycleScope.elder(PLAYER_DYNASTY_ID, "mem_player_head", year)) < elderDeathChance({ ageYears: 81, traits: ["golden_hands"] }));
    const after = stepYearLifecycle({ ...w, secret });
    const s1Heir = seat(after, S1).memberId;
    expect(s1Heir).not.toBe("mem_player_head");
    // S1 already voted yes via its predecessor, so S1 cannot pass the vote alone!
    const retryS1 = applyPlayerCommand(after, S1, { type: "castHouseVote", voteId, vote: "yes" });
    expect(house(retryS1).houseVotes).toHaveLength(1);
    // S2 casts the true second vote and passes it.
    const settled = applyPlayerCommand(after, S2, { type: "castHouseVote", voteId, vote: "yes" });
    expect(house(settled).houseVotes).toHaveLength(0);
    expect(house(settled).homestead.level).toBe(2);
    expect(totalWorldGold(settled)).toBe(totalWorldGold(w));
  });
});

describe("mentor_heir and heirlooms", () => {
  it("teaches the oldest youth trade XP and health, passing a mentor trait deterministically", () => {
    const base = createInitialWorld({ secret: SECRET });
    const end = base.minute + ACTIVITY_DEFS.mentor_heir.durationMinutes;
    const secret = findSecret((s) => hiddenRoll(s, mentorScope(PLAYER_DYNASTY_ID, "mem_player_heir", end)) < MENTOR_TRAIT_CHANCE);
    const w0 = patchMember({ ...base, secret }, "mem_player_heir", (x) => ({ ...x, health: 50 }));
    const started = applyPlayerCommand(w0, S1, { type: "startHeroTask", kind: "mentor_heir" });
    expect(house(started).hero.activeTask?.kind).toBe("mentor_heir");
    const done = stepWorld(started, ACTIVITY_DEFS.mentor_heir.durationMinutes);
    const heir0 = member(w0, "mem_player_heir")!;
    const heir = member(done, "mem_player_heir")!;
    expect(heir.tradeXp).toBe(heir0.tradeXp + MENTOR_TRADE_XP);
    expect(heir.health).toBe(56);
    expect(heir.traits).toEqual(["iron_will", "golden_hands"]);
    expect(stepWorld(started, ACTIVITY_DEFS.mentor_heir.durationMinutes)).toEqual(done);
    expect(totalWorldGold(done)).toBe(totalWorldGold(w0));

    // No youth at home, or the mentor away from the manor: no deed.
    const grown = patchMember(base, "mem_player_heir", (x) => ({ ...x, ageYears: 16 }));
    expect(applyPlayerCommand(grown, S1, { type: "startHeroTask", kind: "mentor_heir" })).toBe(grown);
    const away = patchHouse(base, (d) => ({ ...d, pawns: d.pawns.map((p) => ({ ...p, position: plotDoorway("plot_magistrat") })) }));
    expect(applyPlayerCommand(away, S1, { type: "startHeroTask", kind: "mentor_heir" })).toBe(away);
  });

  it("awards earned heirlooms idempotently at dawn and applies their bonuses", () => {
    const w0 = createInitialWorld({ secret: SECRET });
    expect(house(w0, "dyn_bruno").heirlooms).toEqual([]);
    const dawn = stepWorld(w0, MINUTES_PER_DAY);
    expect(house(dawn, "dyn_bruno").heirlooms).toContain("first_master_hammer");
    expect(totalWorldGold(dawn)).toBe(totalWorldGold(w0));

    const grand = patchHouse(w0, (d) => ({ ...d, guildmarkRank: 4, homestead: withRoom({ ...d.homestead, level: 4 }, "kitchen", 3) }));
    const awarded = awardEarnedHeirlooms(grand);
    expect(house(awarded).heirlooms).toEqual(["elder_chain", "guildmark_matrix", "herbal_codex"]);
    expect(awardEarnedHeirlooms(awarded)).toBe(awarded);

    const yard = awarded.workshops.find((w) => w.ownerDynastyId === PLAYER_DYNASTY_ID)!;
    const quality = (w: WorldState) => computeWorkshopMetrics(yard, house(w)).qualityStamp;
    expect(quality(awarded) - quality(grand)).toBe(3);
    const renown = (w: WorldState) => house(stepHomeSeason(w)).renown - house(w).renown;
    expect(renown(awarded) - renown(grand)).toBe(3);
    const wounded = { ...member(w0, "mem_player_head")!, health: 40 };
    const heal = (d: Dynasty) => restAtHome(wounded, d.homestead, w0.minute, d.heirlooms.includes("herbal_codex") ? 4 : 0).health;
    expect(heal(house(awarded)) - heal(house(grand))).toBe(4);
  });

  it("pays the Free Banner bonus for town errands from the treasury, conserving world gold", () => {
    let w = createInitialWorld({ secret: SECRET, playerOrigin: "freeman" });
    w = patchHouse(w, (d) => ({
      ...d,
      servicePoints: 120,
      civicRank: deriveCivicRank(120),
      pawns: d.pawns.map((p) => ({ ...p, position: plotDoorway("plot_magistrat") })),
    }));
    w = { ...w, dynasties: w.dynasties.map((d) => (d.id === PLAYER_DYNASTY_ID ? { ...d, hero: d.pawns[0] } : d)) };
    const banner = awardEarnedHeirlooms(w);
    expect(house(banner).heirlooms).toEqual(["free_banner"]);
    const errand = (x: WorldState) =>
      stepWorld(applyPlayerCommand(x, S1, { type: "startHeroTask", kind: "town_errand" }), ACTIVITY_DEFS.town_errand.durationMinutes);
    const plain = errand(w);
    const proud = errand(banner);
    expect(house(proud).gold - house(plain).gold).toBe(3);
    expect(proud.townTreasuryGold).toBe(plain.townTreasuryGold - 3);
    expect(totalWorldGold(proud)).toBe(totalWorldGold(w));
  });
});
