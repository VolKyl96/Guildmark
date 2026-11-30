import { describe, expect, it } from "vitest";
import {
  ACTIVITY_DEFS,
  ACTIVITY_KINDS,
  addCondition,
  applyPlayerCommand,
  canDynastyOperateKind,
  createInitialWorld,
  deriveCivicRank,
  ensureHouseSeats,
  grantServicePoints,
  isFreeHouse,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  stepWorld,
  t,
  totalWorldGold,
  viewFor,
  type ActivityKind,
  type Dynasty,
  type DynastyMember,
  type HeroTaskKind,
  type WorldState,
} from "../src/index";

const ME = PLAYER_DYNASTY_ID;
const HEAD = "mem_player_head";
const WIFE = "mem_player_wife";
const fresh = () => createInitialWorld({ secret: 2654435769, playerOrigin: "freeman" });
const house = (w: WorldState, id = ME) => w.dynasties.find((d) => d.id === id)!;
const member = (w: WorldState, id = HEAD) => house(w).members.find((x) => x.id === id)!;
const pawn = (w: WorldState, id = HEAD) => house(w).pawns.find((p) => p.memberId === id)!;

/** Steps minute by minute, proving world gold never changes. */
function run(w: WorldState, minutes: number): WorldState {
  const total = totalWorldGold(w);
  let out = w;
  for (let i = 0; i < minutes; i++) {
    out = stepWorld(out, 1);
    expect(totalWorldGold(out)).toBe(total);
  }
  return out;
}

function walk(w: WorldState, plotId: string, memberId = HEAD): WorldState {
  let out = applyPlayerCommand(w, ME, { type: "moveHero", target: plotDoorway(plotId), memberId });
  expect(out).not.toBe(w);
  for (let i = 0; i < 3000 && pawn(out, memberId).travel; i++) out = run(out, 1);
  expect(pawn(out, memberId).travel).toBeNull();
  return out;
}

type Extra = { targetWorkshopId?: string; targetGuild?: string };
const start = (w: WorldState, kind: HeroTaskKind, extra: Extra = {}, memberId = HEAD) =>
  applyPlayerCommand(w, ME, { type: "startHeroTask", kind, memberId, ...extra });

function perform(w: WorldState, kind: ActivityKind, extra: Extra = {}, memberId = HEAD): WorldState {
  const begun = start(w, kind, extra, memberId);
  expect(begun, kind).not.toBe(w);
  expect(totalWorldGold(begun)).toBe(totalWorldGold(w));
  const done = run(begun, ACTIVITY_DEFS[kind].durationMinutes);
  expect(pawn(done, memberId).activeTask).toBeNull();
  return done;
}

/** Teleports the head to a doorway (walking is covered by the progression tests). */
const place = (w: WorldState, plotId: string): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((d) =>
    d.id !== ME ? d : { ...d, pawns: d.pawns.map((p) => (p.memberId === HEAD ? { ...p, position: plotDoorway(plotId) } : p)) }
  ),
});
const patchHead = (w: WorldState, change: (m: DynastyMember) => DynastyMember): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((d) => ({ ...d, members: d.members.map((x) => (x.id === HEAD ? change(x) : x)) })),
});

describe("freeman progression", () => {
  it("earns gold, renown and civic rank 0 -> 2 without any workshop", () => {
    let w = fresh();
    const begin = house(w);
    expect(begin).toMatchObject({ servicePoints: 30, civicRank: 0 });
    expect(isFreeHouse(w, ME)).toBe(true);

    w = walk(w, "ws_mill_smithy");
    const xp = member(w).tradeXp;
    w = perform(w, "hired_shift", { targetWorkshopId: "wk_mill_smithy" });
    expect(member(w).tradeXp).toBe(xp + 35);

    w = perform(walk(w, "plot_east_pasture"), "forage_herbs");
    expect(house(w)).toMatchObject({ servicePoints: 38, civicRank: 0 });

    w = perform(walk(w, "plot_magistrat"), "town_errand");
    expect(house(w)).toMatchObject({ servicePoints: 53, civicRank: 1, renown: begin.renown + 8 + 2 });

    w = walk(w, "plot_magistrat", WIFE);
    for (const kind of ["watch_patrol", "town_errand", "watch_patrol", "watch_patrol"] as const) {
      w = perform(w, kind, {}, WIFE);
    }
    expect(house(w)).toMatchObject({ servicePoints: 122, civicRank: 2, renown: begin.renown + 8 + 16 + 4 + 6 });
    expect(house(w).gold).toBeGreaterThan(begin.gold + 80);
    expect(isFreeHouse(w, ME)).toBe(true);
  });

  it("awards promotion renown only while free", () => {
    const w = fresh();
    expect(house(grantServicePoints(w, ME, 500))).toMatchObject({ civicRank: 3, renown: house(w).renown + 8 + 16 + 28 });
    const yeomen = createInitialWorld({ secret: 1 });
    expect(house(grantServicePoints(yeomen, ME, 500))).toMatchObject({ civicRank: 3, renown: house(yeomen).renown });
    expect([39, 40, 110, 220].map(deriveCivicRank)).toEqual([0, 1, 2, 3]);
  });

  it("unlocks a guild through schooling so the house can found its workshop", () => {
    let w = walk(fresh(), "plot_guildhall");
    expect(canDynastyOperateKind(house(w), "smithy")).toBe(false);
    expect(start(w, "guild_schooling")).toBe(w);
    w = perform(w, "guild_schooling", { targetGuild: "craftsmen" });
    expect(member(w)).toMatchObject({ guild: "craftsmen", guildRank: 1, tradeXp: 100 });
    expect(canDynastyOperateKind(house(w), "smithy")).toBe(true);
    expect(start(w, "guild_schooling", { targetGuild: "craftsmen" })).toBe(w);
    const founded = applyPlayerCommand(w, ME, { type: "foundWorkshop", plotId: "ws_vacant_suburb", kind: "smithy" });
    expect(founded.workshops.find((x) => x.plotId === "ws_vacant_suburb")).toMatchObject({ kind: "smithy", ownerDynastyId: ME });
    expect(isFreeHouse(founded, ME)).toBe(false);
  });
});

describe("activity escrow and eligibility", () => {
  it("refunds everything on mid-activity cancel", () => {
    const cases: readonly [HeroTaskKind, string, Extra][] = [
      ["guild_schooling", "plot_guildhall", { targetGuild: "craftsmen" }],
      ["hired_shift", "ws_mill_smithy", { targetWorkshopId: "wk_mill_smithy" }],
      ["town_errand", "plot_magistrat", {}],
    ];
    const strip = (d: Dynasty) => ({ ...d, pawns: undefined, hero: undefined });
    for (const [kind, plot, extra] of cases) {
      const base = walk(fresh(), plot);
      // The control world lives through the same minutes without the activity.
      const control = run(base, 45);
      const busy = run(start(base, kind, extra), 45);
      expect(pawn(busy).activeTask?.kind).toBe(kind);
      const cancelled = applyPlayerCommand(busy, ME, { type: "cancelHeroTask", memberId: HEAD });
      expect(strip(house(cancelled))).toEqual(strip(house(control)));
      expect(cancelled.townTreasuryGold).toBe(control.townTreasuryGold);
      expect(cancelled.workshops).toEqual(control.workshops);
      expect(totalWorldGold(cancelled)).toBe(totalWorldGold(base));
    }
  });

  it("requires the right place and target", () => {
    // The map corner is far from every activity spot (the player manor is one now: home deeds).
    const start0 = fresh();
    const away: WorldState = {
      ...start0,
      dynasties: start0.dynasties.map((d) => ({ ...d, pawns: d.pawns.map((p) => ({ ...p, position: { x: 0, y: 0 } })) })),
    };
    for (const kind of ACTIVITY_KINDS) expect(start(away, kind), kind).toBe(away);
    const there = place(fresh(), "plot_magistrat");
    expect(start(there, "town_errand", { targetGuild: "yeomen" })).toBe(there);
    expect(start(there, "town_errand", { targetWorkshopId: "wk_mill_smithy" })).toBe(there);
  });

  it("settles the outskirts and social activities while conserving gold", () => {
    const spots: readonly [ActivityKind, string, number][] = [
      ["woodcut_fuel", "plot_ne_mine", 0],
      ["river_fish", "plot_wharf_store", 0],
      ["cathedral_prayer", "plot_cathedral", 2],
      ["tavern_toast", "plot_crossroads_inn", 3],
      ["square_speech", "plot_magistrat", 4],
    ];
    for (const [kind, plot, renown] of spots) {
      const w = place(fresh(), plot);
      const done = perform(w, kind);
      // river_fish: 30 + 6 stays below rank 1; woodcut/toast: 38; speech: 42 promotes (+8).
      expect(house(done).renown - house(w).renown, kind).toBe(renown + (kind === "square_speech" ? 8 : 0));
    }
  });

  it("treats a patient with no energy and consumes a remedy", () => {
    const w = patchHead(place(fresh(), "ws_upper_apothecary"), (x) => ({
      ...addCondition(x, "wounded", 360),
      health: 40,
      energy: 0,
    }));
    const begun = start(w, "visit_physician");
    expect(begun).not.toBe(w);
    const cancelled = applyPlayerCommand(begun, ME, { type: "cancelHeroTask", memberId: HEAD });
    expect(member(cancelled)).toEqual(member(w));
    expect(house(cancelled).gold).toBe(house(w).gold);
    const done = perform(w, "visit_physician");
    expect(member(done)).toMatchObject({ health: 75, conditions: [] });
    expect(done.recentSales.some((s) => s.buyerId === HEAD && s.goldPaid === 14)).toBe(true);
  });

  it("promotes through the guild exam, charging the next rank's fee", () => {
    const w = patchHead(place(fresh(), "plot_guildhall"), (x) => ({ ...x, guild: "yeomen", guildRank: 1, tradeXp: 300 }));
    expect(pawn(start(w, "guild_exam")).activeTask?.escrowGold).toBe(120);
    const done = perform(w, "guild_exam");
    expect(member(done).guildRank).toBe(2);
    expect(house(done).renown).toBe(house(w).renown + 5);
  });

  it("subsidizes a broke owner's wage from the treasury", () => {
    const base = place(fresh(), "ws_mill_smithy");
    const w: WorldState = {
      ...base,
      townTreasuryGold: base.townTreasuryGold + house(base, "dyn_bruno").gold,
      dynasties: base.dynasties.map((d) => (d.id === "dyn_bruno" ? { ...d, gold: 0 } : d)),
      // Empty yards cannot sell or restock, so the owner stays broke.
      workshops: base.workshops.map((x) => (x.ownerDynastyId === "dyn_bruno" ? { ...x, finishedStock: 0, rawStock: 0 } : x)),
    };
    const done = perform(w, "hired_shift", { targetWorkshopId: "wk_mill_smithy" });
    expect(house(done).gold).toBe(house(w).gold + 18);
    expect(house(done, "dyn_bruno").gold).toBe(0);
  });

  it("keeps targetGuild inside the house, localizes deeds, and backfills old saves", () => {
    const busy = start(place(fresh(), "plot_guildhall"), "guild_schooling", { targetGuild: "merchants" });
    const seen = (viewer: string) => viewFor(busy, viewer).dynasties.find((d) => d.id === ME)!;
    expect(seen(ME).pawns[0].activeTask?.targetGuild).toBe("merchants");
    expect(seen("dyn_bruno").pawns[0].activeTask).toBeNull();
    const w = fresh();
    const old = {
      ...w,
      dynasties: w.dynasties.map(({ servicePoints: _s, civicRank: _c, ...d }) => d),
    } as unknown as WorldState;
    expect(ensureHouseSeats(old)).toEqual(w);
    for (const kind of ACTIVITY_KINDS) expect(t(`deed.${kind}`, "uk")).not.toBe(t(`deed.${kind}`, "en"));
  });

  it("lets a shared house pay a Master exam from the house chest", () => {
    const coop = createInitialWorld({ secret: 1, playerOrigin: "freeman", playerHouseSeatCount: 2 });
    const w = patchHead(place(coop, "plot_guildhall"), (x) => ({ ...x, guild: "yeomen", guildRank: 1, tradeXp: 300 }));
    const begun = start(w, "guild_exam");
    expect(pawn(begun).activeTask?.escrowGold).toBe(120);
    expect(house(begun).gold).toBe(house(w).gold - 120);
  });
});
