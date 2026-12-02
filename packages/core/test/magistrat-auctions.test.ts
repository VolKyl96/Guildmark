import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand,
  AUCTION_COOP_TRUST_GOLD,
  AUCTION_DURATION_MINUTES,
  CIVIC_FREEMAN_SHARE_GOLD,
  createInitialWorld,
  DEFAULT_POCKET_GOLD,
  ensureHouseSeats,
  heroGateToll,
  MIN_TREASURY_RESERVE_GOLD,
  openCivicProject,
  openFairAuction,
  payMagistratStipends,
  PLAYER_DYNASTY_ID,
  quoteCaravanSpread,
  SEASON_MINUTES,
  seasonOf,
  spendableTreasury,
  stepCivicSeason,
  stepOpenGates,
  stepWorld,
  totalWorldGold,
  trustBetween,
  viewFor,
  type AuctionLotKind,
  type Dynasty,
  type MagistratOfficeId,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const S1 = PLAYER_DYNASTY_ID;
const S2 = `${PLAYER_DYNASTY_ID}:s2`;
const FOUND = { type: "foundWorkshop", plotId: "ws_vacant_upper", kind: "farmstead" } as const;

const world = (seats: 1 | 2 = 1) => createInitialWorld({ secret: SECRET, playerHouseSeatCount: seats });
const dyn = (w: WorldState, id: string) => w.dynasties.find((d) => d.id === id)!;
/** No house is bot-driven, so no bot joins the bidding while the clock runs. */
const quiet = (w: WorldState): WorldState => ({ ...w, dynasties: w.dynasties.map((d) => ({ ...d, isBot: false })) });
const seat = (w: WorldState, id: string) => w.tableSeats.find((s) => s.seatId === id)!;
const patchDyn = (w: WorldState, id: string, patch: Partial<Dynasty>): WorldState => ({
  ...w,
  dynasties: w.dynasties.map((d) => (d.id === id ? { ...d, ...patch } : d)),
});
const withHolder = (w: WorldState, office: MagistratOfficeId, id: string): WorldState => ({
  ...w,
  magistrat: { ...w.magistrat, offices: { ...w.magistrat.offices, [office]: { ...w.magistrat.offices[office], holderDynastyId: id } } },
});

describe("Magistrat treasury reserve", () => {
  it("never pays stipends or civic prizes out of the last 120 treasury gold", () => {
    expect(MIN_TREASURY_RESERVE_GOLD).toBe(120);
    expect(spendableTreasury(100)).toBe(0);
    expect(spendableTreasury(130)).toBe(10);
    const low = { ...world(), townTreasuryGold: 127 };
    const paid = payMagistratStipends(low);
    expect(paid.townTreasuryGold).toBe(120);
    expect(totalWorldGold(paid)).toBe(totalWorldGold(low));
    expect(payMagistratStipends({ ...low, townTreasuryGold: 90 }).townTreasuryGold).toBe(90);
    const opened = openCivicProject({ ...low, civicProject: null }, 1);
    expect(opened.civicProject!.rewardEscrowGold).toBe(0);
    const rich = openCivicProject({ ...low, civicProject: null, townTreasuryGold: 2000 }, 1);
    expect(rich.civicProject!.rewardEscrowGold).toBe(120);
    expect(rich.townTreasuryGold).toBe(1880);
  });

  it("pays every office holder at dawn inside stepWorld while conserving gold", () => {
    const w0 = world();
    const g0 = dyn(w0, "dyn_goldscale").gold;
    const w1 = payMagistratStipends(w0);
    expect(dyn(w1, "dyn_goldscale").gold - g0).toBe(6 + 5 + 4);
    expect(dyn(w1, "dyn_erasmus").gold - dyn(w0, "dyn_erasmus").gold).toBe(8);
    const day = stepWorld(w0, 1440);
    expect(totalWorldGold(day)).toBe(totalWorldGold(w0));
  });
});

describe("Magistrat elections and levers", () => {
  it("elects by civic weight, keeps the Tribune strictly free, and re-elects when the Tribune founds a workshop", () => {
    let w = world();
    expect(w.magistrat.offices.peoples_tribune.holderDynastyId).toBe("dyn_erasmus");
    // A workshop owner can never be backed for Tribune.
    expect(applyPlayerCommand(w, S1, { type: "castMagistratVote", officeId: "peoples_tribune", candidateDynastyId: S1 })).toBe(w);
    // Burgomaster needs renown >= 15 or civic rank: the player (renown 10) is ineligible until famous.
    expect(applyPlayerCommand(w, "dyn_raven", { type: "castMagistratVote", officeId: "burgomaster", candidateDynastyId: S1 })).toBe(w);
    w = patchDyn(w, S1, { renown: 90 });
    for (const voter of ["dyn_raven", "dyn_holtz", "dyn_erasmus", "dyn_bruno"]) {
      w = applyPlayerCommand(w, voter, { type: "castMagistratVote", officeId: "burgomaster", candidateDynastyId: S1 });
    }
    expect(w.magistrat.offices.burgomaster.holderDynastyId).toBe(S1);
    // Make the player a free house, crown it Tribune, then let it open a workshop.
    w = { ...w, workshops: w.workshops.filter((x) => x.ownerDynastyId !== S1) };
    for (const voter of [S1, "dyn_raven", "dyn_holtz", "dyn_erasmus", "dyn_bruno"]) {
      w = applyPlayerCommand(w, voter, { type: "castMagistratVote", officeId: "peoples_tribune", candidateDynastyId: S1 });
    }
    expect(w.magistrat.offices.peoples_tribune.holderDynastyId).toBe(S1);
    w = applyPlayerCommand(w, S1, FOUND);
    expect(w.workshops.some((x) => x.ownerDynastyId === S1)).toBe(true);
    expect(w.magistrat.offices.peoples_tribune.holderDynastyId).toBe("dyn_erasmus");
  });

  it("lets only the holder enact decrees, patrols and tariffs", () => {
    const w0 = world();
    expect(applyPlayerCommand(w0, S1, { type: "enactTownDecree", decree: "paved_highways" })).toBe(w0);
    const w = withHolder(withHolder(withHolder(w0, "burgomaster", S1), "watch_captain", S1), "customs_warden", S1);
    let out = applyPlayerCommand(w, S1, { type: "enactTownDecree", decree: "fire_cisterns" });
    out = applyPlayerCommand(out, S1, { type: "setWatchDistrict", district: "outskirts" });
    out = applyPlayerCommand(out, S1, { type: "setGateTariff", tariff: "high" });
    expect(out.magistrat).toMatchObject({ decree: "fire_cisterns", patrolDistrict: "outskirts", gateTariff: "high" });
  });

  it("paved highways speed pawns by 15%", () => {
    const w0 = applyPlayerCommand(world(), S1, { type: "moveHero", target: { x: 2300, y: 1450 } });
    const paved = { ...w0, magistrat: { ...w0.magistrat, decree: "paved_highways" as const } };
    const start = dyn(w0, S1).hero.position;
    const dist = (w: WorldState) => {
      const p = dyn(stepWorld(w, 10), S1).hero.position;
      return Math.hypot(p.x - start.x, p.y - start.y);
    };
    expect(dist(paved)).toBeGreaterThan(dist(w0) * 1.1);
  });

  it("fire cisterns halve fire wear and flood losses", () => {
    const w0 = world();
    const target = w0.workshops[0];
    const strike = (kind: "fire" | "flood", decree: "standard_charter" | "fire_cisterns") => {
      const w: WorldState = {
        ...w0,
        workshops: w0.workshops.map((x) => (x.id === target.id ? { ...x, wear: 0, rawStock: 8 } : x)),
        magistrat: { ...w0.magistrat, decree },
        unrevealedDisaster: { ...w0.unrevealedDisaster, kind, strikeMinute: w0.minute, revealed: false, targetDistrict: districtOf(w0, target.plotId) },
      };
      return stepWorld(w, 1).workshops.find((x) => x.id === target.id)!;
    };
    expect(strike("fire", "fire_cisterns").wear * 2).toBeCloseTo(strike("fire", "standard_charter").wear, 0);
    expect(strike("flood", "standard_charter").rawStock).toBeLessThan(strike("flood", "fire_cisterns").rawStock);
  });

  it("open gates week restocks scarce raw goods without moving gold; tariffs scale tolls", () => {
    const w0 = world();
    const w = { ...w0, magistrat: { ...w0.magistrat, decree: "open_gates_week" as const }, market: { stocks: { ...w0.market.stocks, grain: 5, ore: 9 } } };
    const out = stepOpenGates(w);
    expect(out.market.stocks.grain).toBe(8);
    expect(out.market.stocks.ore).toBe(9);
    expect(totalWorldGold(out)).toBe(totalWorldGold(w));
    const tariff = (gateTariff: "low" | "normal" | "high") => ({ ...w0, magistrat: { ...w0.magistrat, gateTariff } });
    expect(heroGateToll(tariff("low"), { traditions: [] })).toBe(1);
    expect(heroGateToll(tariff("high"), { traditions: [] })).toBe(4);
    expect(heroGateToll(tariff("high"), { traditions: ["sealed_word"] })).toBe(3);
    expect(heroGateToll(tariff("low"), { traditions: ["sealed_word"] })).toBe(1);
    const q = (gateTariff: "low" | "normal" | "high") =>
      quoteCaravanSpread({ market: w0.market, season: seasonOf(w0.minute), cityId: "sonnvik", cargoGood: "grain", units: 4, armedGuard: false, guildmarkRank: 1, gateTariff }).gateTollGold;
    expect(q("low")).toBeLessThanOrEqual(q("normal"));
    expect(q("high")).toBeGreaterThan(q("normal"));
  });
});

function districtOf(w: WorldState, plotId: string) {
  // Probe the district by striking every district and seeing which one hits the yard.
  for (const d of ["upper_terrace", "mill_valley", "market_suburb", "outskirts"] as const) {
    const s = stepWorld({ ...w, unrevealedDisaster: { ...w.unrevealedDisaster, kind: "fire", strikeMinute: w.minute, revealed: false, targetDistrict: d } }, 1);
    if (s.workshops.find((x) => x.plotId === plotId)!.wear > w.workshops.find((x) => x.plotId === plotId)!.wear) return d;
  }
  throw new Error("no district");
}

describe("Civic projects (Цехова Толока)", () => {
  it("completes with goods and a freeman share, pays the prize out, and builds trust", () => {
    let w = world();
    const p = w.civicProject!;
    const total0 = totalWorldGold(w);
    w = patchDyn(w, "dyn_goldscale", { merchantStock: { [p.pillarGoods.craftsmen]: 6, [p.pillarGoods.merchants]: 6 } });
    w = patchDyn(w, S1, { merchantStock: { [p.pillarGoods.yeomen]: 3 } });
    const erasmusGold = dyn(w, "dyn_erasmus").gold;
    const treasury0 = w.townTreasuryGold;
    w = applyPlayerCommand(w, "dyn_erasmus", { type: "contributeCivicProject", pillar: "yeomen" });
    expect(dyn(w, "dyn_erasmus").gold).toBe(erasmusGold - CIVIC_FREEMAN_SHARE_GOLD);
    expect(w.townTreasuryGold).toBe(treasury0 + CIVIC_FREEMAN_SHARE_GOLD);
    expect(dyn(w, "dyn_erasmus").servicePoints).toBeGreaterThan(0);
    w = applyPlayerCommand(w, S1, { type: "contributeCivicProject", pillar: "yeomen" });
    // The yeomen quota is full; a third share is refused.
    expect(applyPlayerCommand(w, "dyn_erasmus", { type: "contributeCivicProject", pillar: "yeomen" })).toBe(w);
    for (const pillar of ["craftsmen", "craftsmen", "merchants", "merchants"] as const) {
      w = applyPlayerCommand(w, "dyn_goldscale", { type: "contributeCivicProject", pillar });
    }
    expect(w.civicProject).toMatchObject({ completed: true, rewardEscrowGold: 0 });
    expect(dyn(w, "dyn_goldscale").merchantStock[p.pillarGoods.craftsmen]).toBe(0);
    expect(trustBetween(w, S1, "dyn_erasmus")).toBeGreaterThanOrEqual(10);
    expect(trustBetween(w, "dyn_goldscale", "dyn_erasmus")).toBeGreaterThanOrEqual(10);
    expect(totalWorldGold(w)).toBe(total0);
    expect(applyPlayerCommand(w, S1, { type: "contributeCivicProject", pillar: "merchants" })).toBe(w);
  });

  it("settles a partial project pro rata at the season boundary and returns the rest to the treasury", () => {
    let w = world();
    const p = w.civicProject!;
    w = patchDyn(w, S1, { merchantStock: { [p.pillarGoods.yeomen]: 3 } });
    w = applyPlayerCommand(w, S1, { type: "contributeCivicProject", pillar: "yeomen" });
    const total0 = totalWorldGold(w);
    // Exact pro-rata settlement: 1 of 6 shares of the 120 prize, 100 back to the treasury.
    const settled = stepCivicSeason(w, 1);
    expect(dyn(settled, S1).gold).toBe(dyn(w, S1).gold + Math.floor(p.rewardEscrowGold / 6));
    expect(dyn(settled, S1).renown).toBe(dyn(w, S1).renown + 3);
    expect(settled.townTreasuryGold).toBe(w.townTreasuryGold + p.rewardEscrowGold - Math.floor(p.rewardEscrowGold / 6) - settled.civicProject!.rewardEscrowGold);
    expect(settled.civicProject).toMatchObject({ seasonIndex: 1, completed: false });
    expect(totalWorldGold(settled)).toBe(total0);
    // And inside stepWorld across the real boundary.
    let out = w;
    while (out.minute < SEASON_MINUTES) out = stepWorld(out, Math.min(1440, SEASON_MINUTES - out.minute));
    expect(out.civicProject!.id).toBe("civic:1");
    expect(totalWorldGold(out)).toBe(total0);
  });

  it("backfills older saves with a closed, unfunded project so loaded gold never shifts", () => {
    const w = world();
    const { magistrat: _m, civicProject: _c, activeAuction: _a, lastSpecialAuctionSeason: _l, ...legacy } = w;
    const loaded = ensureHouseSeats({ ...(legacy as WorldState), townTreasuryGold: w.townTreasuryGold + w.civicProject!.rewardEscrowGold });
    expect(loaded.civicProject).toMatchObject({ rewardEscrowGold: 0, completed: true });
    expect(loaded.activeAuction).toBeNull();
    expect(totalWorldGold(loaded)).toBe(totalWorldGold(w));
  });
});

describe("Fair Blitz Auctions", () => {
  it("drops 4x and 2x to 1x when a lot opens, leaving a paused table paused", () => {
    expect(openFairAuction({ ...world(), pace: 4 }).pace).toBe(1);
    expect(openFairAuction({ ...world(), pace: 2 }).pace).toBe(1);
    expect(openFairAuction({ ...world(), pace: 0 }).pace).toBe(0);
    const w = { ...world(), minute: SEASON_MINUTES + 599, pace: 4 as const };
    const opened = stepWorld(w, 1);
    expect(opened.activeAuction).toMatchObject({ id: "auction:1", settled: false, endsAtMinute: SEASON_MINUTES + 600 + AUCTION_DURATION_MINUTES });
    expect(opened.pace).toBe(1);
  });

  it("refunds outbid escrow to its exact sources and caps a co-op partner's chest draw at 80", () => {
    const w0 = openFairAuction(world(2));
    const id = w0.activeAuction!.id;
    const total0 = totalWorldGold(w0);
    const chest0 = dyn(w0, S1).gold;
    const bid = (w: WorldState, who: string, bidGold: number) => applyPlayerCommand(w, who, { type: "placeAuctionBid", auctionId: id, bidGold });
    // The partner (not Head): 20 from the pocket + up to 80 from the chest.
    expect(bid(w0, S2, DEFAULT_POCKET_GOLD + AUCTION_COOP_TRUST_GOLD + 1)).toBe(w0);
    let w = bid(w0, S2, DEFAULT_POCKET_GOLD + AUCTION_COOP_TRUST_GOLD);
    expect(seat(w, S2).pocketGold).toBe(0);
    expect(dyn(w, S1).gold).toBe(chest0 - AUCTION_COOP_TRUST_GOLD);
    expect(totalWorldGold(w)).toBe(total0);
    expect(bid(w, "dyn_goldscale", 104)).toBe(w); // under the 5-gold increment
    w = bid(w, "dyn_goldscale", 120);
    expect(seat(w, S2).pocketGold).toBe(DEFAULT_POCKET_GOLD);
    expect(dyn(w, S1).gold).toBe(chest0);
    expect(w.activeAuction).toMatchObject({ leadingDynastyId: "dyn_goldscale", leadingBidEscrowGold: 120, minNextBidGold: 125 });
    // The Head bids freely from the chest beyond the partner cap.
    w = bid(w, S1, 200);
    expect(w.activeAuction).toMatchObject({ leadingSeatId: S1, leadingFromPocketGold: DEFAULT_POCKET_GOLD, leadingFromChestGold: 180 });
    // Self top-up refunds first, so the same sources pay again.
    w = bid(w, S1, 210);
    expect(seat(w, S1).pocketGold).toBe(0);
    expect(dyn(w, S1).gold).toBe(chest0 - 190);
    expect(totalWorldGold(w)).toBe(total0);
    // Rivals see the bid but not the seat pocket split.
    expect(viewFor(w, "dyn_goldscale").activeAuction).toMatchObject({ leadingBidEscrowGold: 210, leadingSeatId: null, leadingFromPocketGold: 0 });
    expect(viewFor(w, S2).activeAuction!.leadingSeatId).toBe(S1);
  });

  it("extends the hammer to 10 minutes on a bid in the final 8 and pays the treasury at the hammer", () => {
    let w = openFairAuction(quiet(world()));
    const a = w.activeAuction!;
    w = stepWorld(w, AUCTION_DURATION_MINUTES - 6);
    w = applyPlayerCommand(w, "dyn_goldscale", { type: "placeAuctionBid", auctionId: a.id, bidGold: 40 });
    expect(w.activeAuction!.endsAtMinute).toBe(w.minute + 10);
    const total0 = totalWorldGold(w);
    const late = stepWorld(w, 9);
    expect(late.activeAuction!.settled).toBe(false);
    const done = stepWorld(late, 1);
    expect(done.activeAuction).toMatchObject({ settled: true, leadingBidEscrowGold: 0 });
    expect(totalWorldGold(done)).toBe(total0);
    expect(applyPlayerCommand(done, S1, { type: "placeAuctionBid", auctionId: a.id, bidGold: 60 })).toBe(done);
  });

  it("grants all four lots to the winner", () => {
    const win = (lotKind: AuctionLotKind, goodId: "ore" | "wool" | "tools" | null, units: number, who = "dyn_bruno") => {
      const w0 = openFairAuction(quiet(world()));
      const w1: WorldState = { ...w0, activeAuction: { ...w0.activeAuction!, lotKind, goodId, units } };
      const w2 = applyPlayerCommand(w1, who, { type: "placeAuctionBid", auctionId: w1.activeAuction!.id, bidGold: 30 });
      const total0 = totalWorldGold(w2);
      const out = stepWorld(w2, AUCTION_DURATION_MINUTES);
      expect(totalWorldGold(out)).toBe(total0);
      return { before: w2, after: out };
    };
    const bale = win("imperial_raw_bale", "ore", 12);
    const smithy = (w: WorldState) => w.workshops.find((x) => x.ownerDynastyId === "dyn_bruno" && x.kind === "smithy")!;
    const raw = smithy(bale.after).rawStock - smithy(bale.before).rawStock;
    expect(raw + (dyn(bale.after, "dyn_bruno").merchantStock.ore ?? 0) - (dyn(bale.before, "dyn_bruno").merchantStock.ore ?? 0)).toBeGreaterThanOrEqual(10);
    const seal = win("royal_purveyor_seal", null, 1);
    expect(dyn(seal.after, "dyn_bruno").renown).toBeGreaterThanOrEqual(dyn(seal.before, "dyn_bruno").renown + 12);
    const chest = win("seized_masterworks", "tools", 8, "dyn_raven");
    expect((dyn(chest.after, "dyn_raven").merchantStock.tools ?? 0) - (dyn(chest.before, "dyn_raven").merchantStock.tools ?? 0)).toBe(8);
    const immune = win("charter_tax_immunity", null, 1);
    expect(dyn(immune.after, "dyn_bruno").taxImmuneSeason).toBe(0);
  });

  it("rejects malformed bids at the protocol boundary", () => {
    const w = openFairAuction(world());
    const id = w.activeAuction!.id;
    for (const bad of [
      { type: "placeAuctionBid", auctionId: id, bidGold: Number.NaN },
      { type: "placeAuctionBid", auctionId: id, bidGold: Infinity },
      { type: "placeAuctionBid", auctionId: id, bidGold: 9 },
      { type: "placeAuctionBid", auctionId: id, bidGold: 5001 },
      { type: "placeAuctionBid", auctionId: "__proto__", bidGold: 50 },
      { type: "contributeCivicProject", pillar: "constructor" },
      { type: "castMagistratVote", officeId: "king", candidateDynastyId: S1 },
    ]) expect(applyPlayerCommand(w, S1, bad)).toBe(w);
  });

  it("lets the Burgomaster call one extra auction per season", () => {
    const w0 = withHolder(world(), "burgomaster", S1);
    expect(applyPlayerCommand(w0, "dyn_raven", { type: "callFairAuction" })).toBe(w0);
    const called = applyPlayerCommand(w0, S1, { type: "callFairAuction" });
    expect(called.activeAuction?.id).toBe("auction:0:called");
    expect(called.lastSpecialAuctionSeason).toBe(0);
    const settled = stepWorld(called, AUCTION_DURATION_MINUTES);
    expect(applyPlayerCommand(settled, S1, { type: "callFairAuction" })).toBe(settled);
  });
});
