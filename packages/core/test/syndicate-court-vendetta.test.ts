import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand, completeActivity, computeWatchLanterns, explainShopAttraction, plotDoorway, createInitialWorld, ensureHouseSeats, hasCondition, MINUTES_PER_DAY, PLAYER_DYNASTY_ID,
  rollSeasonDisaster, routeVia, APPROACH_WAYPOINTS, SMUGGLE_DROP, stepSupplyCarts, stepSyndicate, stepWorld, totalWorldGold,
  trustBetween, viewFor, type Dynasty, type SyndicateOperative, type WorldState,
} from "../src/index";

const PLAYER = PLAYER_DYNASTY_ID;
const BRUNO = "dyn_bruno";
const HOLTZ = "dyn_holtz";
const RAVEN = "dyn_raven";
const ERASMUS = "dyn_erasmus"; // People's Tribune in the default table
const GOLDSCALE = "dyn_goldscale"; // holds the other three offices
const BAKERY = "wk_mill_bakery";
const APOTHECARY = "wk_upper_apothecary";

const house = (w: WorldState, id: string): Dynasty => w.dynasties.find((d) => d.id === id)!;
const patchHouse = (w: WorldState, id: string, p: Partial<Dynasty>): WorldState => ({
  ...w, dynasties: w.dynasties.map((d) => (d.id === id ? { ...d, ...p } : d)),
});
/** Default table at `hh:00` of day 2, every house rich enough to act. */
const at = (hour: number): WorldState => {
  const w0 = createInitialWorld({ secret: 7 });
  const w = w0.dynasties.reduce((acc, d) => patchHouse(acc, d.id, { gold: 400 }), w0);
  return { ...w, minute: MINUTES_PER_DAY + hour * 60 };
};
const tick = (w: WorldState) => stepSyndicate({ ...w, minute: w.minute + 1 });
const runOps = (w0: WorldState, max = 400): WorldState => {
  let w = w0;
  for (let i = 0; i < max && w.operatives.length > 0; i++) w = tick(w);
  return w;
};
const launch = (w: WorldState, actor: string, order: object) => applyPlayerCommand(w, actor, { type: "launchSyndicateOp", ...order });
/** Puts the operative on its final step so only the doorway decides interception. */
const nearlyThere = (w: WorldState): WorldState => ({
  ...w,
  operatives: w.operatives.map((op): SyndicateOperative => {
    const segs = op.travel.route.segments;
    const last = segs[segs.length - 1];
    return { ...op, position: last.to, travel: { ...op.travel, segIndex: segs.length - 1, segOffsetPx: Math.max(0, last.lengthPx - 1), position: last.to } };
  }),
});

describe("day/night Syndicate operatives", () => {
  it("gates heavy ops to dusk/night, escrows the fee and keeps the operative secret from rivals", () => {
    const w0 = at(10);
    const total = totalWorldGold(w0);
    expect(launch(w0, PLAYER, { opKind: "sabotage_yard", approachRoute: "wharf_alley", targetWorkshopId: "wk_mill_smithy" })).toBe(w0);
    const w = launch(w0, PLAYER, { opKind: "spy_ledger", approachRoute: "mill_bridge", targetDynastyId: BRUNO });
    expect(w.operatives).toHaveLength(1);
    expect(w.operatives[0]).toMatchObject({ ownerDynastyId: PLAYER, escrowGold: 16, targetDynastyId: BRUNO });
    expect(house(w, PLAYER)).toMatchObject({ gold: 384, secretBag: { nightStamina: 1 } });
    expect(totalWorldGold(w)).toBe(total);

    expect(viewFor(w, PLAYER).ownOperatives).toHaveLength(1);
    for (const viewer of [BRUNO, RAVEN, null]) {
      const v = viewFor(w, viewer);
      expect(v.ownOperatives).toEqual([]);
      expect(JSON.stringify(v)).not.toContain(w.operatives[0].id);
    }
    // Rejected input never reaches the simulation.
    expect(launch(w0, PLAYER, { opKind: "spy_ledger", approachRoute: "mill_bridge", targetDynastyId: "__proto__" })).toBe(w0);
    expect(launch(w0, PLAYER, { opKind: "spy_ledger", approachRoute: "rooftops", targetDynastyId: BRUNO })).toBe(w0);
  });

  it("joins the den, the approach waypoint and the destination into one walk", () => {
    const route = routeVia(APPROACH_WAYPOINTS.wharf_alley, SMUGGLE_DROP);
    const last = route.segments[route.segments.length - 1];
    expect(Math.hypot(last.to.x - route.snappedTarget.x, last.to.y - route.snappedTarget.y)).toBeLessThan(1);
    expect(route.crossedTriggers).toContain("trig_imperial_gate");
  });

  it("a daytime spy reaches the ledger unseen and scouts the disaster for its house alone", () => {
    const w0 = launch(at(8), PLAYER, { opKind: "spy_ledger", approachRoute: "mill_bridge", targetDynastyId: BRUNO });
    const total = totalWorldGold(w0);
    const w = runOps(w0);
    expect(w.operatives).toEqual([]);
    expect(w.townTreasuryGold).toBe(w0.townTreasuryGold + 16);
    expect(house(w, PLAYER).renown).toBe(house(w0, PLAYER).renown + 3);
    expect(totalWorldGold(w)).toBe(total);
    const dis = w.unrevealedDisaster;
    expect(viewFor(w, PLAYER).scoutedDisaster).toEqual({ season: dis.season, kind: dis.kind, targetDistrict: dis.targetDistrict, strikeMinute: dis.strikeMinute });
    for (const viewer of [BRUNO, RAVEN, null]) expect(viewFor(w, viewer).scoutedDisaster).toBeNull();
  });

  it("a watch lantern at night catches the saboteur red-handed: fee to the treasury, evidence to the victim, a vendetta", () => {
    let w = launch(at(23), PLAYER, { opKind: "sabotage_yard", approachRoute: "wharf_alley", targetWorkshopId: "wk_mill_smithy" });
    const lantern = computeWatchLanterns({ ...w, minute: w.minute + 1 })[0];
    w = { ...w, operatives: w.operatives.map((op) => ({ ...op, position: lantern })) };
    const total = totalWorldGold(w);
    const after = tick(w);
    expect(after.operatives).toEqual([]);
    expect(after.townTreasuryGold).toBe(w.townTreasuryGold + 24);
    expect(house(after, BRUNO).ownEvidence).toMatchObject([{ kind: "caught_red_handed", culpritDynastyId: PLAYER, victimDynastyId: BRUNO }]);
    expect(after.vendettas).toMatchObject([{ aggrievedDynastyId: BRUNO, culpritDynastyId: PLAYER }]);
    expect(after.workshops.find((x) => x.id === "wk_mill_smithy")!.wear).toBe(w.workshops.find((x) => x.id === "wk_mill_smithy")!.wear);
    expect(totalWorldGold(after)).toBe(total);
    expect(viewFor(after, PLAYER).dynasties.find((d) => d.id === BRUNO)!.ownEvidence).toBeNull();
  });

  it("a sound watch kennel guards the target house even by day", () => {
    const kennel = (w: WorldState) => patchHouse(w, BRUNO, { homestead: { ...house(w, BRUNO).homestead, yardUpgrades: ["watch_kennel"], homeCondition: 100 } });
    const w = runOps(nearlyThere(launch(kennel(at(8)), PLAYER, { opKind: "spy_ledger", approachRoute: "mill_bridge", targetDynastyId: BRUNO })));
    expect(house(w, PLAYER).secretBag.scoutedDisasterSeason).toBeUndefined();
    expect(house(w, BRUNO).ownEvidence[0]).toMatchObject({ kind: "caught_red_handed", culpritDynastyId: PLAYER });
  });

  it("daytime smuggling risks the customs gate; caught runs give the Tribune evidence, clean runs fence for treasury gold", () => {
    const outcomes = new Set<string>();
    for (let minute = 0; minute < 12; minute++) {
      let w = at(8);
      w = { ...w, minute: w.minute + minute, magistrat: { ...w.magistrat, gateTariff: "high" } };
      w = launch(w, PLAYER, { opKind: "smuggle_cargo", approachRoute: "wharf_alley" });
      const total = totalWorldGold(w);
      let crossed = false;
      for (let i = 0; i < 400 && w.operatives.length > 0; i++) {
        w = tick(w);
        crossed ||= w.operatives.some((op) => op.travel.passedTriggers.includes("trig_imperial_gate"));
      }
      expect(totalWorldGold(w)).toBe(total);
      if (house(w, ERASMUS).ownEvidence.length > 0) outcomes.add("caught");
      else {
        expect(crossed).toBe(true);
        expect(house(w, PLAYER).secretBag.smuggledGoods).toBe(2);
        const sold = applyPlayerCommand(w, PLAYER, { type: "sellSmuggledGoods" });
        expect(house(sold, PLAYER).gold).toBe(house(w, PLAYER).gold + 22);
        expect(totalWorldGold(sold)).toBe(total);
        outcomes.add("clean");
      }
    }
    expect([...outcomes].sort()).toEqual(["caught", "clean"]);
  });

  it("refreshes night stamina to 2 at dusk and dawn", () => {
    const w = patchHouse({ ...at(17), minute: MINUTES_PER_DAY + 18 * 60 - 1 }, PLAYER, { secretBag: { ...house(at(17), PLAYER).secretBag, nightStamina: 0 } });
    expect(house(tick(w), PLAYER).secretBag.nightStamina).toBe(2);
  });
});

describe("counterfeit marks, inspection and the Magistrat court", () => {
  /** The player's bakery secretly bears Bruno's rank-3 Guildmark. */
  const forged = (): WorldState => {
    const w0 = at(9);
    expect(launch(w0, PLAYER, { opKind: "forge_guildmark", approachRoute: "mill_bridge", targetWorkshopId: BAKERY, targetDynastyId: ERASMUS })).toBe(w0);
    return runOps(launch(w0, PLAYER, { opKind: "forge_guildmark", approachRoute: "mill_bridge", targetWorkshopId: BAKERY, targetDynastyId: BRUNO }));
  };

  it("a counterfeit mark lifts patrician attraction to the impersonated house's rank", () => {
    const shop = at(9).workshops.find((x) => x.id === BAKERY)!;
    const owner = { guildmarkRank: 1, renown: 0 };
    const score = (fake?: number) => explainShopAttraction(shop, owner, "patricians", 100, undefined, undefined, undefined, 0, fake).breakdown.guildmark;
    expect(score(0)).toBe(score());
    expect(score(3)).toBeGreaterThan(score(0));
    expect(score(3)).toBe(explainShopAttraction(shop, { ...owner, guildmarkRank: 3 }, "patricians", 100).breakdown.guildmark);
  });

  it("hides the counterfeit from everyone but the forger until the Tribune exposes it", () => {
    const w = forged();
    expect(w.workshops.find((x) => x.id === BAKERY)!.counterfeitTargetDynastyId).toBe(BRUNO);
    expect(viewFor(w, PLAYER).workshops.find((x) => x.id === BAKERY)!.ownCounterfeitTargetId).toBe(BRUNO);
    for (const viewer of [BRUNO, ERASMUS, null]) {
      const v = viewFor(w, viewer);
      expect(v.workshops.find((x) => x.id === BAKERY)!.ownCounterfeitTargetId).toBeNull();
      expect(JSON.stringify(v)).not.toContain("counterfeitTargetDynastyId");
    }
    const inspect = { type: "inspectWorkshop", workshopId: BAKERY };
    expect(applyPlayerCommand(w, RAVEN, inspect)).toBe(w);
    const exposed = applyPlayerCommand(w, ERASMUS, inspect);
    expect(exposed.workshops.find((x) => x.id === BAKERY)!.counterfeitTargetDynastyId).toBeUndefined();
    const ev = house(exposed, ERASMUS).ownEvidence[0];
    expect(ev).toMatchObject({ kind: "counterfeit_mark", culpritDynastyId: PLAYER, victimDynastyId: BRUNO, fineGold: 60 });
    expect(house(exposed, BRUNO).ownEvidence[0].id).toBe(ev.id);
    expect(exposed.vendettas).toMatchObject([{ aggrievedDynastyId: BRUNO, culpritDynastyId: PLAYER }]);
  });

  it("files a public case, convicts on a bench majority, pays the fine to the victim and ends the vendetta", () => {
    const exposed = applyPlayerCommand(forged(), ERASMUS, { type: "inspectWorkshop", workshopId: BAKERY });
    const evId = house(exposed, BRUNO).ownEvidence[0].id;
    const filed = applyPlayerCommand(exposed, BRUNO, { type: "fileCourtCase", evidenceId: evId });
    expect(house(filed, BRUNO).ownEvidence).toEqual([]);
    expect(filed.courtCases).toMatchObject([{ status: "open", culpritDynastyId: PLAYER, victimDynastyId: BRUNO, closesAtMinute: filed.minute + 180 }]);
    const caseId = filed.courtCases[0].id;
    expect(viewFor(filed, RAVEN).courtCases).toHaveLength(1);
    // The accused never sits on the bench; houses without office cannot vote.
    expect(applyPlayerCommand(filed, PLAYER, { type: "voteCourtCase", caseId, verdict: "dismiss" })).toBe(filed);
    expect(applyPlayerCommand(filed, RAVEN, { type: "voteCourtCase", caseId, verdict: "dismiss" })).toBe(filed);

    const total = totalWorldGold(filed);
    const judged = applyPlayerCommand(filed, GOLDSCALE, { type: "voteCourtCase", caseId, verdict: "guilty" });
    expect(judged.courtCases[0]).toMatchObject({ status: "guilty", guiltyVotes: 4, closedAtMinute: filed.minute });
    expect(house(judged, BRUNO).gold).toBe(house(filed, BRUNO).gold + 60);
    expect(house(judged, PLAYER).gold).toBe(house(filed, PLAYER).gold - 60);
    expect(house(judged, BRUNO).renown).toBe(house(filed, BRUNO).renown + 6);
    expect(judged.vendettas).toEqual([]);
    expect(trustBetween(judged, BRUNO, PLAYER)).toBe(trustBetween(filed, BRUNO, PLAYER) - 35);
    expect(totalWorldGold(judged)).toBe(total);

    // The Tribune's copy of the same evidence can never be tried twice.
    const again = applyPlayerCommand(judged, ERASMUS, { type: "fileCourtCase", evidenceId: evId });
    expect(again.courtCases).toHaveLength(1);
    expect(house(again, ERASMUS).ownEvidence).toEqual([]);
  });

  it("caps the fine at the culprit's chest and dismisses on a tie at closing time", () => {
    const exposed = applyPlayerCommand(forged(), ERASMUS, { type: "inspectWorkshop", workshopId: BAKERY });
    const poor = patchHouse(exposed, PLAYER, { gold: 7 });
    const filed = applyPlayerCommand(poor, BRUNO, { type: "fileCourtCase", evidenceId: house(poor, BRUNO).ownEvidence[0].id });
    const judged = applyPlayerCommand(filed, GOLDSCALE, { type: "voteCourtCase", caseId: filed.courtCases[0].id, verdict: "guilty" });
    expect(house(judged, PLAYER).gold).toBe(0);
    expect(house(judged, BRUNO).gold).toBe(house(filed, BRUNO).gold + 7);
    // No bot sits on the bench while the clock runs out.
    const lapsed = stepWorld({ ...filed, dynasties: filed.dynasties.map((d) => ({ ...d, isBot: false })) }, 181);
    expect(lapsed.courtCases[0].status).toBe("dismissed");
    expect(lapsed.vendettas).toHaveLength(1);
  });
});

describe("poison and the physician's seal", () => {
  const poisoned = (): WorldState => {
    const w = launch(at(23), PLAYER, { opKind: "night_poison", approachRoute: "shadow_climb", targetDynastyId: HOLTZ });
    expect(w.operatives).toHaveLength(1);
    return runOps(nearlyThere(w));
  };

  it("poisons a Holtz adult in secret; only a stocked apothecary cures it and seals evidence for court", () => {
    const w = poisoned();
    const victim = house(w, HOLTZ).members.find((x) => hasCondition(x, "poisoned"))!;
    expect(w.secretPoisonings).toMatchObject([{ memberId: victim.id, poisonedByDynastyId: PLAYER }]);
    for (const viewer of [HOLTZ, PLAYER, null]) {
      const json = JSON.stringify(viewFor(w, viewer));
      expect(json).not.toContain("secretPoisonings");
      expect(json).not.toContain("poisonedByDynastyId");
    }

    const heal = { type: "healMember", memberId: victim.id, workshopId: APOTHECARY };
    const emptyShop = { ...w, workshops: w.workshops.map((x) => (x.kind === "apothecary" ? { ...x, finishedStock: 0 } : x)) };
    const herbal = applyPlayerCommand(emptyShop, HOLTZ, heal);
    expect(hasCondition(house(herbal, HOLTZ).members.find((x) => x.id === victim.id)!, "poisoned")).toBe(true);
    expect(house(herbal, HOLTZ).ownEvidence).toEqual([]);

    const total = totalWorldGold(w);
    const cured = applyPlayerCommand(w, HOLTZ, heal);
    expect(hasCondition(house(cured, HOLTZ).members.find((x) => x.id === victim.id)!, "poisoned")).toBe(false);
    expect(house(cured, HOLTZ).ownEvidence).toMatchObject([{ kind: "physician_seal", culpritDynastyId: PLAYER, victimDynastyId: HOLTZ, fineGold: 65 }]);
    expect(cured.secretPoisonings).toEqual([]);
    expect(cured.vendettas).toMatchObject([{ aggrievedDynastyId: HOLTZ, culpritDynastyId: PLAYER }]);
    expect(viewFor(cured, PLAYER).dynasties.find((d) => d.id === HOLTZ)!.ownEvidence).toBeNull();
    expect(totalWorldGold(cured)).toBe(total);
  });
  it("a physician visit at a stocked apothecary also cures the poison and seals evidence; an empty one does not", () => {
    const w = poisoned();
    const victim = house(w, HOLTZ).members.find((x) => hasCondition(x, "poisoned"))!;
    const task = { id: "t1", kind: "visit_physician" as const, targetWorkshopId: APOTHECARY, startMinute: w.minute, endMinute: w.minute + 60, durationMinutes: 60, escrowGold: 14, escrowRaw: 0 };
    const visited = completeActivity(w, HOLTZ, victim.id, task, "visit_physician");
    expect(hasCondition(house(visited, HOLTZ).members.find((x) => x.id === victim.id)!, "poisoned")).toBe(false);
    expect(house(visited, HOLTZ).ownEvidence).toMatchObject([{ kind: "physician_seal", culpritDynastyId: PLAYER }]);
    const empty = { ...w, workshops: w.workshops.map((x) => (x.id === APOTHECARY ? { ...x, finishedStock: 0 } : x)) };
    const unstocked = completeActivity(empty, HOLTZ, victim.id, task, "visit_physician");
    expect(hasCondition(house(unstocked, HOLTZ).members.find((x) => x.id === victim.id)!, "poisoned")).toBe(true);
    expect(house(unstocked, HOLTZ).ownEvidence).toEqual([]);
  });
});

describe("vendetta embargo and wergild peace", () => {
  const feud = (w: WorldState): WorldState => ({ ...w, vendettas: [{ id: "vd:1:0", aggrievedDynastyId: BRUNO, culpritDynastyId: PLAYER, startedAtMinute: 0 }] });

  it("freezes supply-route carts between the feuding houses", () => {
    let w = applyPlayerCommand(at(9), PLAYER, {
      type: "proposePact", targetDynastyId: BRUNO, collateralGold: 0,
      clause: { kind: "supply_route", supplierDynastyId: PLAYER, supplierWorkshopId: "wk_south_farmstead", buyerDynastyId: BRUNO, buyerWorkshopId: "wk_mill_brewery", goodId: "grain", unitPriceGold: 5, minUnitsPerSeason: 3 },
    });
    w = applyPlayerCommand(w, BRUNO, { type: "respondPact", proposalId: w.pactProposals[0].id, accept: true });
    w = { ...w, minute: MINUTES_PER_DAY + 10 * 60 - 1, workshops: w.workshops.map((x) => (x.id === "wk_mill_brewery" ? { ...x, rawStock: 0 } : x)) };
    const cartTick = (x: WorldState) => stepSupplyCarts({ ...x, minute: x.minute + 1 });
    expect(cartTick(feud(w)).supplyCarts).toEqual([]);
    expect(cartTick(w).supplyCarts).toHaveLength(1);
  });

  it("blocks hired shifts and fostering between the houses", () => {
    const smithy = at(9).workshops.find((x) => x.id === "wk_mill_smithy")!;
    const atSmithy = (w: WorldState): WorldState => ({
      ...w,
      dynasties: w.dynasties.map((d) => (d.id === PLAYER ? { ...d, pawns: d.pawns.map((p) => ({ ...p, position: plotDoorway(smithy.plotId) })) } : d)),
    });
    const shift = { type: "startHeroTask", kind: "hired_shift", targetWorkshopId: smithy.id };
    const calm = atSmithy(at(9));
    expect(applyPlayerCommand(calm, PLAYER, shift)).not.toBe(calm);
    const feuding = feud(calm);
    expect(applyPlayerCommand(feuding, PLAYER, shift)).toBe(feuding);
  });

  it("escrows a wergild offer visible only to the two houses; acceptance pays, ends the feud and seals a peace charter", () => {
    const w0 = feud(at(9));
    const total = totalWorldGold(w0);
    expect(applyPlayerCommand(w0, RAVEN, { type: "proposeWergild", vendettaId: "vd:1:0", goldOffered: 30 })).toBe(w0);
    expect(applyPlayerCommand(w0, PLAYER, { type: "proposeWergild", vendettaId: "vd:1:0", goldOffered: Number.NaN })).toBe(w0);
    const offered = applyPlayerCommand(w0, PLAYER, { type: "proposeWergild", vendettaId: "vd:1:0", goldOffered: 30 });
    expect(house(offered, PLAYER).gold).toBe(370);
    expect(totalWorldGold(offered)).toBe(total);
    expect(viewFor(offered, BRUNO).wergildProposals).toHaveLength(1);
    expect(viewFor(offered, RAVEN).wergildProposals).toEqual([]);
    const proposalId = offered.wergildProposals[0].id;

    const refused = applyPlayerCommand(offered, BRUNO, { type: "respondWergild", proposalId, accept: false });
    expect(house(refused, PLAYER).gold).toBe(400);
    expect(refused.vendettas).toHaveLength(1);

    const peace = applyPlayerCommand(offered, BRUNO, { type: "respondWergild", proposalId, accept: true });
    expect(house(peace, BRUNO).gold).toBe(430);
    expect(peace.vendettas).toEqual([]);
    expect(peace.pacts[peace.pacts.length - 1]).toMatchObject({ partyADynastyId: PLAYER, partyBDynastyId: BRUNO, status: "sealed" });
    expect(peace.pacts[peace.pacts.length - 1].title.en).toBe("Wergild Peace Charter");
    expect(trustBetween(peace, PLAYER, BRUNO)).toBe(trustBetween(offered, PLAYER, BRUNO) + 15);
    expect(totalWorldGold(peace)).toBe(total);
  });
});

describe("Year Folio and save backfill", () => {
  it("writes a public folio for the finished year at the boundary", () => {
    const w0 = createInitialWorld({ secret: 11 });
    const w = stepWorld({ ...w0, minute: 12 * MINUTES_PER_DAY - 1 }, 1);
    expect(w.yearFolios).toHaveLength(1);
    const f = w.yearFolios[0];
    expect(f).toMatchObject({ year: 1412, theme: w0.yearTheme, tribuneDynastyId: ERASMUS, burgomasterDynastyId: GOLDSCALE, convictionsCount: 0 });
    expect(f.disasterSummary.map((d) => d.kind)).toEqual([0, 1, 2, 3].map((s) => rollSeasonDisaster(11, s).kind));
    expect(viewFor(w, null).yearFolios).toEqual(w.yearFolios);
  });

  it("backfills Sprint 04 Syndicate fields on older worlds", () => {
    const w = createInitialWorld();
    const { operatives: _o, courtCases: _c, vendettas: _v, wergildProposals: _w, yearFolios: _y, secretPoisonings: _p, districtWatches: _d, ...old } = w;
    const loaded = ensureHouseSeats({ ...old, dynasties: w.dynasties.map(({ ownEvidence: _e, ...d }) => d) } as unknown as WorldState);
    expect(loaded).toMatchObject({ operatives: [], courtCases: [], vendettas: [], wergildProposals: [], yearFolios: [], secretPoisonings: [], districtWatches: [] });
    expect(loaded.dynasties.every((d) => Array.isArray(d.ownEvidence))).toBe(true);
  });

  it("funds a neighbourhood watch lantern for the season", () => {
    const w0 = at(9);
    const w = applyPlayerCommand(w0, PLAYER, { type: "fundDistrictWatch", district: "mill_valley" });
    expect(w.townTreasuryGold).toBe(w0.townTreasuryGold + 25);
    expect(computeWatchLanterns(w)).toContainEqual({ x: 1120, y: 715 });
    expect(viewFor(w, RAVEN).districtWatches).toEqual(["mill_valley"]);
    expect(totalWorldGold(w)).toBe(totalWorldGold(w0));
  });
});
