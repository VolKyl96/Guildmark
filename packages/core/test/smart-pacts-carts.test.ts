import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand, boycottsAgainst, caravanDispatchQuote, createInitialWorld, DISTANT_CITIES,
  explainShopAttraction, MAX_WEAR, openLoanCuts, PLAYER_DYNASTY_ID, takeLoanCut, MINUTES_PER_DAY, SEASON_MINUTES, stepPactDeadlines,
  stepSupplyCarts, stepWorld, totalWorldGold, trustBetween, viewFor, type Dynasty, type Pact, type WorldState,
} from "../src/index";

const HOLTZ = "dyn_holtz";
/** The yeoman player owns the South Farmstead. */
const SUPPLIER = PLAYER_DYNASTY_ID;
const BRUNO = "dyn_bruno";
const RAVEN = "dyn_raven";
const GOLDSCALE = "dyn_goldscale";
const FARM = "wk_south_farmstead";
const BREWERY = "wk_mill_brewery";
const SMITHY = "wk_mill_smithy";

const house = (w: WorldState, id: string): Dynasty => w.dynasties.find((d) => d.id === id)!;
const yard = (w: WorldState, id: string) => w.workshops.find((x) => x.id === id)!;
const patchYard = (w: WorldState, id: string, p: object): WorldState => ({
  ...w, workshops: w.workshops.map((x) => (x.id === id ? { ...x, ...p } : x)),
});
const patchHouse = (w: WorldState, id: string, p: Partial<Dynasty>): WorldState => ({
  ...w, dynasties: w.dynasties.map((d) => (d.id === id ? { ...d, ...p } : d)),
});
const rich = (): WorldState =>
  [SUPPLIER, HOLTZ, BRUNO, RAVEN, GOLDSCALE].reduce((w, id) => patchHouse(w, id, { gold: 600 }), createInitialWorld({ secret: 7 }));

/** Proposes from `from` to `to`, has `to` accept, and returns the world and the sealed pact. */
function seal(w0: WorldState, from: string, to: string, clause: object, collateralGold = 0): [WorldState, Pact] {
  const offered = applyPlayerCommand(w0, from, { type: "proposePact", targetDynastyId: to, clause, collateralGold });
  expect(offered.pactProposals).toHaveLength(1);
  const w = applyPlayerCommand(offered, to, { type: "respondPact", proposalId: offered.pactProposals[0].id, accept: true });
  expect(w.pactProposals).toEqual([]);
  expect(totalWorldGold(w)).toBe(totalWorldGold(w0));
  return [w, w.pacts[w.pacts.length - 1]];
}

const route = { kind: "supply_route", supplierDynastyId: SUPPLIER, supplierWorkshopId: FARM, buyerDynastyId: BRUNO, buyerWorkshopId: BREWERY, goodId: "grain", unitPriceGold: 5, minUnitsPerSeason: 3 };
const pactOf = (w: WorldState, id: string) => w.pacts.find((p) => p.id === id)!;
/** A shift minute; carts only roll through `stepSupplyCarts`, so nothing else moves gold or grain. */
const atShift = (w: WorldState): WorldState => ({ ...w, minute: w.minute - (w.minute % MINUTES_PER_DAY) + 10 * 60 });
const tick = (w: WorldState) => stepSupplyCarts({ ...w, minute: w.minute + 1 });

describe("supply_route carts", () => {
  it("rolls a live cart from the farmstead to the brewery, pays escrow on arrival and resets the met quota", () => {
    const [sealed, pact] = seal(rich(), SUPPLIER, BRUNO, route, 40);
    expect(pact).toMatchObject({ status: "sealed", collateralEscrowGold: 40, collateralPayerDynastyId: SUPPLIER });
    expect(house(sealed, SUPPLIER).gold).toBe(560);
    expect(trustBetween(sealed, SUPPLIER, BRUNO)).toBe(trustBetween(rich(), SUPPLIER, BRUNO) + 20);

    let w = patchYard(patchYard(atShift(sealed), FARM, { finishedStock: 5 }), BREWERY, { rawStock: 0 });
    const total = totalWorldGold(w);
    w = tick(w);
    expect(w.supplyCarts).toHaveLength(1);
    expect(w.supplyCarts[0]).toMatchObject({ units: 3, escrowGold: 15 });
    expect(yard(w, FARM).finishedStock).toBe(2);
    expect(house(w, BRUNO).gold).toBe(585);
    const start = w.supplyCarts[0].position;
    let moved = false;
    for (let i = 0; i < 600 && w.supplyCarts.length > 0; i++) {
      w = tick(w);
      expect(totalWorldGold(w)).toBe(total);
      if (w.supplyCarts[0] && w.supplyCarts[0].position.x !== start.x) moved = true;
    }
    expect(moved).toBe(true);
    expect(w.supplyCarts).toEqual([]);
    expect(yard(w, BREWERY).rawStock).toBe(3);
    expect(house(w, SUPPLIER).gold).toBe(575);
    const delivered = pactOf(w, pact.id);
    expect(delivered.clause).toMatchObject({ deliveredThisSeason: 3 });

    // Quota met: the season boundary keeps the seal and starts the count again.
    const closing = { ...w, minute: SEASON_MINUTES * 2 - 1, pacts: w.pacts.map((p) => (p.id === pact.id ? { ...p, sealedAtMinute: 0 } : p)) };
    const next = stepPactDeadlines(closing, { ...closing, minute: SEASON_MINUTES * 2 });
    expect(pactOf(next, pact.id)).toMatchObject({ status: "sealed", clause: { deliveredThisSeason: 0 } });
  });

  it("keeps its quota under normal play through the real tick loop", () => {
    const [w0, pact] = seal(createInitialWorld({ secret: 7 }), SUPPLIER, BRUNO, route, 20);
    const total = totalWorldGold(w0);
    let w = w0;
    let carts = 0;
    while (w.minute <= SEASON_MINUTES * 2 + 60) {
      w = stepWorld(w, 60);
      expect(totalWorldGold(w)).toBe(total);
      carts = Math.max(carts, w.supplyCarts.filter((c) => c.pactId === pact.id).length);
    }
    expect(carts).toBe(1);
    expect(pactOf(w, pact.id).status).toBe("sealed");
  });

  it("auto-breaks a supplier who missed the season quota: collateral to the buyer, -35 trust", () => {
    const [sealed, pact] = seal(rich(), SUPPLIER, BRUNO, route, 40);
    const closing = { ...sealed, minute: SEASON_MINUTES * 2 - 1 };
    const broken = stepPactDeadlines(closing, { ...closing, minute: SEASON_MINUTES * 2 });
    expect(pactOf(broken, pact.id)).toMatchObject({ status: "broken", brokenByDynastyId: SUPPLIER, collateralEscrowGold: 0 });
    expect(house(broken, BRUNO).gold).toBe(house(sealed, BRUNO).gold + 40);
    expect(trustBetween(broken, SUPPLIER, BRUNO)).toBe(trustBetween(sealed, SUPPLIER, BRUNO) - 35);
    expect(totalWorldGold(broken)).toBe(totalWorldGold(closing));

    // A pact sealed during the closing season gets a full season of grace.
    const fresh = { ...closing, pacts: closing.pacts.map((p) => (p.id === pact.id ? { ...p, sealedAtMinute: closing.minute - 10 } : p)) };
    expect(pactOf(stepPactDeadlines(fresh, { ...fresh, minute: SEASON_MINUTES * 2 }), pact.id).status).toBe("sealed");

    // Through the real tick loop as well.
    const stepped = stepWorld({ ...closing, minute: SEASON_MINUTES * 2 - 2 }, 3);
    expect(pactOf(stepped, pact.id).status).toBe("broken");
    expect(totalWorldGold(stepped)).toBe(totalWorldGold(closing));
  });

  it("returns cart goods to the supplier and escrow to the buyer when the pact breaks mid-street", () => {
    const [sealed, pact] = seal(rich(), SUPPLIER, BRUNO, route, 40);
    const before = patchYard(patchYard(atShift(sealed), FARM, { finishedStock: 5 }), BREWERY, { rawStock: 0 });
    let w = before;
    for (let i = 0; i < 4; i++) w = tick(w);
    expect(w.supplyCarts).toHaveLength(1);
    const broken = applyPlayerCommand(w, BRUNO, { type: "breakPact", pactId: pact.id });
    expect(broken.supplyCarts).toEqual([]);
    expect(pactOf(broken, pact.id)).toMatchObject({ status: "broken", brokenByDynastyId: BRUNO });
    expect(yard(broken, FARM).finishedStock).toBe(5);
    expect(house(broken, BRUNO).gold).toBe(house(before, BRUNO).gold);
    // The buyer broke it, so the supplier's collateral goes home.
    expect(house(broken, SUPPLIER).gold).toBe(house(before, SUPPLIER).gold + 40);
    expect(totalWorldGold(broken)).toBe(totalWorldGold(before));
    expect(applyPlayerCommand(broken, BRUNO, { type: "breakPact", pactId: pact.id })).toBe(broken);
  });
});

describe("tolling_order", () => {
  const order = (w: WorldState) => ({
    kind: "tolling_order", clientDynastyId: HOLTZ, craftsmanDynastyId: BRUNO, craftsmanWorkshopId: SMITHY,
    inputGood: "ore", outputGood: "tools", units: 2, feeEscrowGold: 30, deadlineMinute: w.minute + MINUTES_PER_DAY,
  });
  const setup = (): [WorldState, Pact] => {
    const w0 = patchHouse(rich(), HOLTZ, { merchantStock: { ore: 2 } });
    const [w, pact] = seal(w0, HOLTZ, BRUNO, order(w0), 25);
    expect(house(w, HOLTZ)).toMatchObject({ gold: 570, merchantStock: { ore: 0 } });
    expect(house(w, BRUNO).gold).toBe(575);
    return [w, pact];
  };

  it("works the inputs, pays the fee and returns the collateral on completion", () => {
    const [sealed, pact] = setup();
    let w = patchYard(atShift(sealed), SMITHY, { wear: 0 });
    for (let i = 0; i < 120; i++) w = tick(w);
    expect(pactOf(w, pact.id)).toMatchObject({ status: "sealed", fulfilled: true, collateralEscrowGold: 0, clause: { deliveredUnits: 2, feeEscrowGold: 0 } });
    expect(house(w, HOLTZ).merchantStock.tools).toBe(2);
    expect(house(w, BRUNO).gold).toBe(575 + 30 + 25);
    expect(totalWorldGold(w)).toBe(totalWorldGold(sealed));
  });

  it("auto-breaks an overdue order: inputs and fee back to the client plus the craftsman's collateral", () => {
    const [sealed, pact] = setup();
    const stalled = patchYard(sealed, SMITHY, { wear: MAX_WEAR });
    const deadline = (pact.clause as { deadlineMinute: number }).deadlineMinute;
    const due = stepPactDeadlines(stalled, { ...stalled, minute: deadline });
    expect(pactOf(due, pact.id)).toMatchObject({ status: "broken", brokenByDynastyId: BRUNO, clause: { feeEscrowGold: 0 } });
    expect(house(due, HOLTZ)).toMatchObject({ gold: 570 + 30 + 25, merchantStock: { ore: 2 } });
    expect(totalWorldGold(due)).toBe(totalWorldGold(stalled));
  });
});

describe("counter_loan, convoy, boycott and privacy", () => {
  it("garnishes the borrower's counter sales until exactly the agreed total is repaid", () => {
    const loan = { kind: "counter_loan", lenderDynastyId: HOLTZ, borrowerDynastyId: RAVEN, principalGold: 20, repayTotalGold: 24, revenueCutRate: 0.25 };
    const [w0, pact] = seal(rich(), HOLTZ, RAVEN, loan, 10);
    expect(house(w0, RAVEN).gold).toBe(600 + 20 - 10);
    expect(house(w0, HOLTZ).gold).toBe(580);
    const total = totalWorldGold(w0);
    let w = w0;
    for (let day = 0; day < 6 && !pactOf(w, pact.id).fulfilled; day++) {
      w = stepWorld(w, MINUTES_PER_DAY / 4);
      expect(totalWorldGold(w)).toBe(total);
    }
    expect(pactOf(w, pact.id)).toMatchObject({ fulfilled: true, collateralEscrowGold: 0, clause: { repaidGold: 24 } });
    const cuts = openLoanCuts(w0);
    expect(takeLoanCut(cuts, RAVEN, 12)).toEqual({ lenderId: HOLTZ, cut: 3 });
    expect(takeLoanCut(cuts, RAVEN, 1)).toEqual({ lenderId: HOLTZ, cut: 1 });
    expect(takeLoanCut(cuts, HOLTZ, 12)).toBeNull();
  });

  it("halves an armed guard's hire for a house in a caravan convoy", () => {
    const [w] = seal(rich(), GOLDSCALE, BRUNO, { kind: "caravan_convoy" });
    const order = { tradingHouseId: "wk_market_trading", cityId: "sonnvik", cargoGood: "ale", units: 4, armedGuard: true } as const;
    const solo = caravanDispatchQuote(rich(), house(w, GOLDSCALE), order)!;
    const convoy = caravanDispatchQuote(w, house(w, GOLDSCALE), order)!;
    expect(solo.guardGold).toBe(DISTANT_CITIES.sonnvik.guardCostGold);
    expect(convoy.guardGold).toBe(Math.floor(DISTANT_CITIES.sonnvik.guardCostGold / 2));
  });

  it("turns burghers and patricians away from a boycotted house, capped at -2.4", () => {
    const [w, pact] = seal(rich(), HOLTZ, BRUNO, { kind: "trade_boycott", targetDynastyId: RAVEN });
    expect(pact.collateralPayerDynastyId).toBe(HOLTZ);
    expect(boycottsAgainst(w, RAVEN)).toBe(1);
    const shop = { ...yard(w, "wk_upper_apothecary"), priceGold: 12, finishedStock: 3 };
    const owner = house(w, RAVEN);
    expect(explainShopAttraction(shop, owner, "patricians", 100, undefined, undefined, undefined, 1).breakdown.boycott).toBeCloseTo(-1.2);
    expect(explainShopAttraction(shop, owner, "burghers", 100, undefined, undefined, undefined, 3).breakdown.boycott).toBeCloseTo(-2.4);
    expect(explainShopAttraction(shop, owner, "folk", 100, undefined, undefined, undefined, 3).breakdown.boycott).toBe(0);
  });

  it("keeps open offers private to their two houses and refunds every escrow on refusal, cancel or expiry", () => {
    const w0 = rich();
    const total = totalWorldGold(w0);
    const loan = { kind: "counter_loan", lenderDynastyId: HOLTZ, borrowerDynastyId: BRUNO, principalGold: 100, repayTotalGold: 130, revenueCutRate: 0.25 };
    const open = applyPlayerCommand(w0, HOLTZ, { type: "proposePact", targetDynastyId: BRUNO, clause: loan, collateralGold: 0 });
    expect(open.pactProposals[0]).toMatchObject({ escrowGold: 100 });
    expect(house(open, HOLTZ).gold).toBe(500);
    expect(totalWorldGold(open)).toBe(total);
    expect(viewFor(open, HOLTZ).pactProposals).toHaveLength(1);
    expect(viewFor(open, BRUNO).pactProposals).toHaveLength(1);
    expect(viewFor(open, RAVEN).pactProposals).toEqual([]);
    expect(viewFor(open, null).pactProposals).toEqual([]);
    const id = open.pactProposals[0].id;
    for (const done of [
      applyPlayerCommand(open, BRUNO, { type: "respondPact", proposalId: id, accept: false }),
      applyPlayerCommand(open, HOLTZ, { type: "cancelPactProposal", proposalId: id }),
      stepWorld({ ...open, minute: open.pactProposals[0].expiresAtMinute - 1 }, 1),
    ]) {
      expect(done.pactProposals).toEqual([]);
      expect(totalWorldGold(done)).toBe(total);
    }
    expect(house(applyPlayerCommand(open, HOLTZ, { type: "cancelPactProposal", proposalId: id }), HOLTZ).gold).toBe(600);
    // Only the target may answer, only the proposer may withdraw.
    expect(applyPlayerCommand(open, RAVEN, { type: "respondPact", proposalId: id, accept: true })).toBe(open);
    expect(applyPlayerCommand(open, BRUNO, { type: "cancelPactProposal", proposalId: id })).toBe(open);
  });

  it("rejects forged counters, self-pacts, outsider parties and bad loan terms", () => {
    const w = rich();
    const offer = (from: string, to: string, clause: object, collateralGold = 0) =>
      applyPlayerCommand(w, from, { type: "proposePact", targetDynastyId: to, clause, collateralGold });
    expect(offer(HOLTZ, BRUNO, { ...route, deliveredThisSeason: 99 })).toBe(w);
    expect(offer(HOLTZ, HOLTZ, { kind: "caravan_convoy" })).toBe(w);
    expect(offer(HOLTZ, RAVEN, route)).toBe(w);
    expect(offer(HOLTZ, BRUNO, { kind: "trade_boycott", targetDynastyId: BRUNO })).toBe(w);
    expect(offer(HOLTZ, BRUNO, { kind: "counter_loan", lenderDynastyId: HOLTZ, borrowerDynastyId: BRUNO, principalGold: 200, repayTotalGold: 150, revenueCutRate: 0.25 })).toBe(w);
    expect(offer(HOLTZ, BRUNO, { ...route, goodId: "ore" })).toBe(w);
    expect(offer(HOLTZ, BRUNO, { kind: "caravan_convoy" }, 301)).toBe(w);
    expect(offer(HOLTZ, BRUNO, { kind: "caravan_convoy" }, Number.NaN)).toBe(w);
  });
});
