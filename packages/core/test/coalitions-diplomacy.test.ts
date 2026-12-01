import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand,
  archetypeFor,
  balanceFailures,
  botMarriageAnswer,
  createInitialWorld,
  ensureHouseSeats,
  ERASMUS_DYNASTY_ID,
  electAlderman,
  FOUND_WORKSHOP_COST_GOLD,
  guildVotingWeight,
  KRONBURG_TOWN,
  makeWorkshop,
  m,
  MAX_DIPLOMACY_MEMORIES,
  MINUTES_PER_DAY,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  recordDiplomacy,
  runBalanceScenario,
  runBotTurn,
  stepWorld,
  totalWorldGold,
  trustBetween,
  validateTown,
  viewFor,
  workshopFoundingCost,
  type DiplomacyMemoryKind,
  type DynastyMember,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const P = PLAYER_DYNASTY_ID;
const HEIR = "mem_player_heir";
const GRETA = "mem_bruno_daughter";
const dyn = (w: WorldState, id: string) => w.dynasties.find((d) => d.id === id)!;
const kinds = (w: WorldState, a: string, b: string): DiplomacyMemoryKind[] =>
  w.relations.find((r) => r.houseAId === (a < b ? a : b) && r.houseBId === (a < b ? b : a))?.memories.map((x) => x.kind) ?? [];
const patchMember = (w: WorldState, d: string, id: string, patch: Partial<DynastyMember>): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((x) => (x.id !== d ? x : { ...x, members: x.members.map((mem) => (mem.id === id ? { ...mem, ...patch } : mem)) })),
});
const proposeGreta = (dowryGold: number) =>
  ({ type: "proposeMarriage", targetDynastyId: "dyn_bruno", proposerMemberId: HEIR, targetMemberId: GRETA, receivingDynastyId: P, dowryGold }) as const;
const solo = () => patchMember(createInitialWorld({ secret: SECRET }), P, HEIR, { ageYears: 18 });

describe("House Erasmus, the fifth rival", () => {
  it("sits in its own valid manor as a freeburgher bot, with pacts and Aldermen seeded", () => {
    const w = createInitialWorld({ secret: SECRET });
    expect(validateTown(KRONBURG_TOWN).valid).toBe(true);
    const e = dyn(w, ERASMUS_DYNASTY_ID);
    expect(e).toMatchObject({ origin: "freeman", manorPlotId: "manor_suburb_tribune", isBot: true, traditions: ["fair_measure"] });
    expect(e.members.map((x) => x.id)).toEqual(["mem_erasmus_head", "mem_erasmus_niece"]);
    expect(e.pawns[0].position).toEqual(plotDoorway("manor_suburb_tribune"));
    expect(archetypeFor(e).id).toBe("freeburgher");
    expect(trustBetween(w, P, "dyn_bruno")).toBe(20);
    expect(trustBetween(w, "dyn_bruno", "dyn_goldscale")).toBe(20);
    expect(trustBetween(w, P, ERASMUS_DYNASTY_ID)).toBe(0);
    expect([w.coalitions.yeomen, w.coalitions.craftsmen, w.coalitions.merchants].map((c) => [c.aldermanDynastyId, c.statute])).toEqual([
      ["dyn_holtz", "open_craft"],
      ["dyn_bruno", "open_craft"],
      ["dyn_goldscale", "open_craft"],
    ]);
  });

  it("backfills older saves and shows relations and coalitions to every viewer", () => {
    const w = createInitialWorld({ secret: SECRET });
    const { relations: _r, coalitions: _c, ...legacy } = w;
    const up = ensureHouseSeats(legacy as WorldState);
    expect(up.relations).toEqual([]);
    expect(up.coalitions.merchants.aldermanDynastyId).toBe("dyn_goldscale");
    const voted = applyPlayerCommand(w, "dyn_goldscale", { type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_raven" });
    const v = viewFor(voted, null);
    expect(v.relations).toEqual(voted.relations);
    expect(v.coalitions.merchants).toEqual(voted.coalitions.merchants);
    expect(JSON.stringify(v)).not.toContain(String(w.secret));
  });

  it.each(["yeomen", "freeman"] as const)("keeps a %s table and House Erasmus thriving for 2 years, gold conserved to the coin", (playerOrigin) => {
    const report = runBalanceScenario({ years: 2, playerOrigin, drivePlayerWithAi: true });
    expect(report.totalGold).toBe(report.totalGold0);
    expect(report.goldDriftMinute).toBeNull();
    expect(balanceFailures(report)).toEqual([]);
    const erasmus = report.houses.find((h) => h.id === ERASMUS_DYNASTY_ID)!;
    expect(erasmus.worth).toBeGreaterThan(erasmus.worth0);
    expect(erasmus.renown).toBeGreaterThan(erasmus.renown0);
  });
});

describe("Diplomatic memory", () => {
  it("keeps one canonical pair, clamps trust and caps memories", () => {
    let w = createInitialWorld({ secret: SECRET });
    expect(recordDiplomacy(w, P, P, "hired_help", 6)).toBe(w);
    for (let i = 0; i < 12; i++) w = recordDiplomacy(w, "dyn_raven", "dyn_holtz", "price_undercut", -15);
    const r = w.relations.filter((x) => x.houseAId === "dyn_holtz" && x.houseBId === "dyn_raven");
    expect(r).toHaveLength(1);
    expect(r[0].trust).toBe(-100);
    expect(r[0].memories).toHaveLength(MAX_DIPLOMACY_MEMORIES);
  });

  it("remembers hired help between the worker house and the workshop owner", () => {
    const fresh = createInitialWorld({ secret: SECRET, playerOrigin: "freeman" });
    const w = {
      ...fresh,
      dynasties: fresh.dynasties.map((d) =>
        d.id !== P ? d : { ...d, pawns: d.pawns.map((p, i) => (i === 0 ? { ...p, position: plotDoorway("ws_mill_smithy") } : p)) }
      ),
    };
    const head = dyn(w, P).pawns[0].memberId;
    const begun = applyPlayerCommand(w, P, { type: "startHeroTask", kind: "hired_shift", memberId: head, targetWorkshopId: "wk_mill_smithy" });
    expect(begun).not.toBe(w);
    const done = stepWorld(begun, 120);
    expect(kinds(done, P, "dyn_bruno")).toContain("hired_help");
    expect(totalWorldGold(done)).toBe(totalWorldGold(w));
  });

  it("binds houses by marriage and fostering, and sours them over a broken pact", () => {
    let w = solo();
    w = applyPlayerCommand(w, P, proposeGreta(30));
    w = applyPlayerCommand(w, "dyn_bruno", { type: "respondMarriage", proposalId: w.marriageProposals[0].id, accept: true });
    expect(trustBetween(w, P, "dyn_bruno")).toBe(20 + 25);
    expect(kinds(w, P, "dyn_bruno")).toEqual(["sealed_pact", "marriage_bond"]);

    const fostered = applyPlayerCommand(createInitialWorld({ secret: SECRET }), P, { type: "fosterApprentice", memberId: HEIR, mentorDynastyId: "dyn_bruno" });
    expect(trustBetween(fostered, P, "dyn_bruno")).toBe(20 + 12);

    const broken = applyPlayerCommand(createInitialWorld({ secret: SECRET }), P, { type: "breakPact", pactId: "pact_iron_supply" });
    expect(trustBetween(broken, P, "dyn_bruno")).toBe(20 - 35);
    expect(kinds(broken, P, "dyn_bruno")).toContain("broken_pact");
  });

  it("resents price dumping against a same-craft rival at most once a day", () => {
    const w0 = createInitialWorld({ secret: SECRET });
    const holtz = dyn(w0, "dyn_holtz");
    const rival = { ...makeWorkshop("ws_vacant_valley", "bakery", holtz, m("Пекарня", "Bakery"), "standard", w0.minute), priceGold: 20 };
    let w: WorldState = { ...w0, workshops: [...w0.workshops, rival] };
    const mine = w.workshops.find((x) => x.ownerDynastyId === P && x.kind === "bakery")!;
    const price = (gold: number) => applyPlayerCommand(w, P, { type: "setPrice", workshopId: mine.id, priceGold: gold });
    w = { ...w, workshops: w.workshops.map((x) => (x.id === mine.id ? { ...x, priceGold: 18 } : x)) };

    w = price(16);
    expect(kinds(w, P, "dyn_holtz")).toEqual([]);
    w = price(15);
    expect(trustBetween(w, P, "dyn_holtz")).toBe(-8);
    w = price(14);
    expect(trustBetween(w, P, "dyn_holtz")).toBe(-8);
    w = { ...w, minute: w.minute + MINUTES_PER_DAY };
    w = price(13);
    expect(trustBetween(w, P, "dyn_holtz")).toBe(-16);
    expect(kinds(w, P, "dyn_holtz")).toEqual(["price_undercut", "price_undercut"]);
  });

  it("lets bots hold a grudge or grant a friend's discount on marriage charters", () => {
    const open = (w: WorldState, dowry: number) => {
      const out = applyPlayerCommand(w, P, proposeGreta(dowry));
      return [out, out.marriageProposals[0].id] as const;
    };
    const [plain, id0] = open(solo(), 20);
    expect(botMarriageAnswer(plain, "dyn_bruno", id0)).toBe(false);
    const [friend, id1] = open(recordDiplomacy(solo(), P, "dyn_bruno", "hired_help", 10), 20);
    expect(botMarriageAnswer(friend, "dyn_bruno", id1)).toBe(true);

    const grudge = recordDiplomacy(solo(), P, "dyn_bruno", "broken_pact", -45);
    const [g60, id2] = open(grudge, 60);
    expect(botMarriageAnswer(g60, "dyn_bruno", id2)).toBe(false);
    const [g140, id3] = open(grudge, 140);
    expect(botMarriageAnswer(g140, "dyn_bruno", id3)).toBe(true);
  });
});

describe("Guild coalitions", () => {
  it("weighs guild votes by adult ranks plus a Guildmark III bonus", () => {
    const w = createInitialWorld({ secret: SECRET });
    expect(guildVotingWeight(dyn(w, "dyn_bruno"), "craftsmen")).toBe(2 + 1 + 1);
    expect(guildVotingWeight(dyn(w, "dyn_holtz"), "yeomen")).toBe(2 + 1);
    expect(guildVotingWeight(dyn(w, "dyn_bruno"), "yeomen")).toBe(0);
    expect(guildVotingWeight(dyn(w, ERASMUS_DYNASTY_ID), "merchants")).toBe(0);
  });

  it("elects by weighted plurality and flips when an ally backs a guildmate", () => {
    let w = createInitialWorld({ secret: SECRET });
    // Goldscale and Raven tie on weight; Goldscale's renown wins.
    expect(electAlderman(w, "merchants", {})).toBe("dyn_goldscale");
    const total = totalWorldGold(w);
    w = applyPlayerCommand(w, "dyn_goldscale", { type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_raven" });
    expect(w.coalitions.merchants).toMatchObject({ aldermanDynastyId: "dyn_raven", votes: { dyn_goldscale: "dyn_raven" } });
    expect(trustBetween(w, "dyn_goldscale", "dyn_raven")).toBe(8);
    expect(totalWorldGold(w)).toBe(total);
    // Same vote again changes nothing; switching back and forth the same day earns no second memory.
    expect(applyPlayerCommand(w, "dyn_goldscale", { type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_raven" })).toBe(w);
    w = applyPlayerCommand(w, "dyn_goldscale", { type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_goldscale" });
    expect(w.coalitions.merchants.aldermanDynastyId).toBe("dyn_goldscale");
    w = applyPlayerCommand(w, "dyn_goldscale", { type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_raven" });
    expect(kinds(w, "dyn_goldscale", "dyn_raven")).toEqual(["coalition_support"]);

    // Outsiders, weightless candidates and forbidden keys are refused.
    for (const [actor, candidateDynastyId] of [[P, "dyn_raven"], ["dyn_raven", ERASMUS_DYNASTY_ID], ["dyn_raven", "__proto__"], ["dyn_raven", "dyn_nobody"]]) {
      expect(applyPlayerCommand(w, actor, { type: "castGuildVote", guildId: "merchants", candidateDynastyId })).toBe(w);
    }
  });

  it("lets only the sitting Alderman enact a statute, and bots enact their own", () => {
    const w = createInitialWorld({ secret: SECRET });
    const cmd = { type: "enactGuildStatute", guildId: "merchants", statute: "joint_supply" } as const;
    expect(applyPlayerCommand(w, "dyn_raven", cmd)).toBe(w);
    expect(applyPlayerCommand(w, "dyn_goldscale", cmd).coalitions.merchants.statute).toBe("joint_supply");
    expect(applyPlayerCommand(w, "dyn_goldscale", { ...cmd, statute: "bogus" })).toBe(w);
    expect(runBotTurn(w, "dyn_goldscale").coalitions.merchants.statute).toBe("competitor_quota");
    expect(runBotTurn(w, "dyn_bruno").coalitions.craftsmen.statute).toBe("hallmark_feast");
  });

  it("doubles the founding fee of a duplicate craft for non-Aldermen under a competitor quota", () => {
    const base = createInitialWorld({ secret: SECRET });
    const w = applyPlayerCommand(base, "dyn_goldscale", { type: "enactGuildStatute", guildId: "merchants", statute: "competitor_quota" });
    const [raven, gs] = [dyn(w, "dyn_raven"), dyn(w, "dyn_goldscale")];
    expect(workshopFoundingCost(base, raven, "tavern")).toBe(FOUND_WORKSHOP_COST_GOLD);
    expect(workshopFoundingCost(w, raven, "tavern")).toBe(FOUND_WORKSHOP_COST_GOLD * 2);
    expect(workshopFoundingCost(w, gs, "tavern")).toBe(FOUND_WORKSHOP_COST_GOLD);
    expect(workshopFoundingCost({ ...w, workshops: [] }, raven, "tavern")).toBe(FOUND_WORKSHOP_COST_GOLD);

    const found = { type: "foundWorkshop", plotId: "ws_vacant_valley", kind: "tavern" } as const;
    const rich = { ...w, dynasties: w.dynasties.map((d) => (d.id === "dyn_raven" ? { ...d, gold: 300 } : d)) };
    const byRaven = applyPlayerCommand(rich, "dyn_raven", found);
    expect(dyn(byRaven, "dyn_raven").gold).toBe(300 - 240);
    expect(byRaven.townTreasuryGold).toBe(rich.townTreasuryGold + 240);
    const byAlderman = applyPlayerCommand(w, "dyn_goldscale", found);
    expect(dyn(byAlderman, "dyn_goldscale").gold).toBe(gs.gold - FOUND_WORKSHOP_COST_GOLD);
    expect(totalWorldGold(byAlderman)).toBe(totalWorldGold(w));
  });
});
