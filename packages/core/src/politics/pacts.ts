/**
 * Smart wax-seal pacts (Sprint 04 §3): typed clauses, two-seal proposals with escrowed gold and
 * input goods (all part of `totalWorldGold`), collateral of honour, and counter-loan garnish.
 * Live supply carts, tolling progress and breaches are in `world/stepSupplyCarts.ts`.
 */
import { GOOD_DEFS, WORKSHOP_RECIPES, type GoodId } from "../economy/goods";
import { t } from "../i18n/index";
import { m, type Msg } from "../i18n/types";
import type { PactClauseOffer } from "../protocol/politicsSchemas";
import { MINUTES_PER_DAY } from "../time/clock";
import type { Dynasty, Pact, WorldState } from "../world/types";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "./diplomacy";

export const PACT_CLAUSE_KINDS = ["supply_route", "tolling_order", "counter_loan", "caravan_convoy", "trade_boycott"] as const;
export type PactClauseKind = (typeof PACT_CLAUSE_KINDS)[number];

export type PactClause =
  | (Extract<PactClauseOffer, { kind: "supply_route" }> & { readonly deliveredThisSeason: number })
  | (Extract<PactClauseOffer, { kind: "tolling_order" }> & { readonly deliveredUnits: number })
  | (Extract<PactClauseOffer, { kind: "counter_loan" }> & { readonly repaidGold: number })
  | Extract<PactClauseOffer, { kind: "caravan_convoy" }>
  | Extract<PactClauseOffer, { kind: "trade_boycott" }>;

export const MAX_OPEN_PACT_PROPOSALS = 6;
export const MAX_PACT_COLLATERAL_GOLD = 300;
export const PACT_PROPOSAL_TTL_MINUTES = 1440;
/** A tolling order must be due within this many days. */
export const MAX_TOLLING_DAYS = 12;

export interface PactProposal {
  readonly id: string;
  readonly proposerDynastyId: string;
  readonly targetDynastyId: string;
  readonly clause: PactClause;
  readonly collateralGold: number;
  /** Proposer's escrow (collateral, loan principal or tolling fee it owes); summed in `totalWorldGold`. */
  readonly escrowGold: number;
  readonly escrowInputGood?: GoodId;
  readonly escrowInputUnits: number;
  readonly createdAtMinute: number;
  readonly expiresAtMinute: number;
}

/** The deal a house offers (shape of the `proposePact` vote action). */
export interface PactTerms {
  readonly targetDynastyId: string;
  readonly clause: PactClauseOffer;
  readonly collateralGold: number;
}

type World = Pick<WorldState, "pacts">;

export const isActivePact = (p: Pact): boolean => p.status === "sealed" && p.fulfilled !== true;

/** True when `dynastyId` rides in an active caravan convoy pact. */
export function hasCaravanConvoy(world: Partial<World>, dynastyId: string): boolean {
  return (world.pacts ?? []).some(
    (p) => isActivePact(p) && p.clause?.kind === "caravan_convoy" && (p.partyADynastyId === dynastyId || p.partyBDynastyId === dynastyId)
  );
}

/** Active trade boycotts aimed at `dynastyId`. */
export function boycottsAgainst(world: Partial<World>, dynastyId: string): number {
  return (world.pacts ?? []).filter((p) => isActivePact(p) && p.clause?.kind === "trade_boycott" && p.clause.targetDynastyId === dynastyId).length;
}

function toClause(offer: PactClauseOffer): PactClause {
  switch (offer.kind) {
    case "supply_route":
      return { ...offer, deliveredThisSeason: 0 };
    case "tolling_order":
      return { ...offer, deliveredUnits: 0 };
    case "counter_loan":
      return { ...offer, repaidGold: 0 };
    default:
      return { ...offer };
  }
}

/** The two houses a clause binds, or `null` for clauses that bind whoever signs. */
function clauseParties(c: PactClauseOffer): readonly [string, string] | null {
  if (c.kind === "supply_route") return [c.supplierDynastyId, c.buyerDynastyId];
  if (c.kind === "tolling_order") return [c.clientDynastyId, c.craftsmanDynastyId];
  if (c.kind === "counter_loan") return [c.lenderDynastyId, c.borrowerDynastyId];
  return null;
}

/** Party whose collateral is at stake: the one with a duty to perform (else the proposer). */
export function collateralPayerOf(c: PactClauseOffer, proposerId: string): string {
  if (c.kind === "supply_route") return c.supplierDynastyId;
  if (c.kind === "tolling_order") return c.craftsmanDynastyId;
  if (c.kind === "counter_loan") return c.borrowerDynastyId;
  return proposerId;
}

/** Gold and input units `who` must escrow to seal: collateral if it is the payer, principal if lender, fee and inputs if client. */
function owedBy(c: PactClauseOffer, proposerId: string, collateralGold: number, who: string): { gold: number; units: number } {
  let gold = collateralPayerOf(c, proposerId) === who ? collateralGold : 0;
  if (c.kind === "counter_loan" && c.lenderDynastyId === who) gold += c.principalGold;
  const client = c.kind === "tolling_order" && c.clientDynastyId === who;
  if (client) gold += c.feeEscrowGold;
  return { gold, units: client ? c.units : 0 };
}

function ownsYard(world: WorldState, wsId: string, ownerId: string): WorldState["workshops"][number] | null {
  const ws = world.workshops.find((w) => w.id === wsId);
  return ws && ws.ownerDynastyId === ownerId ? ws : null;
}

/** Cross-field rules the Zod schema cannot express; checked on proposal AND again on the second seal. */
export function isValidPactOffer(world: WorldState, proposerId: string, targetId: string, c: PactClauseOffer, collateralGold: number): boolean {
  if (proposerId === targetId || !Number.isInteger(collateralGold) || collateralGold < 0 || collateralGold > MAX_PACT_COLLATERAL_GOLD) return false;
  const known = (id: string) => world.dynasties.some((d) => d.id === id);
  if (!known(proposerId) || !known(targetId)) return false;
  const parties = clauseParties(c);
  if (parties && !(parties.includes(proposerId) && parties.includes(targetId))) return false;
  switch (c.kind) {
    case "supply_route": {
      const from = ownsYard(world, c.supplierWorkshopId, c.supplierDynastyId);
      const to = ownsYard(world, c.buyerWorkshopId, c.buyerDynastyId);
      return !!from && !!to && WORKSHOP_RECIPES[from.kind].outputGood === c.goodId && WORKSHOP_RECIPES[to.kind].inputGood === c.goodId;
    }
    case "tolling_order": {
      const ws = ownsYard(world, c.craftsmanWorkshopId, c.craftsmanDynastyId);
      const r = ws && WORKSHOP_RECIPES[ws.kind];
      const due = c.deadlineMinute > world.minute && c.deadlineMinute <= world.minute + MAX_TOLLING_DAYS * MINUTES_PER_DAY;
      return !!r && r.inputGood === c.inputGood && r.outputGood === c.outputGood && due;
    }
    case "counter_loan":
      return c.repayTotalGold >= c.principalGold;
    case "caravan_convoy":
      return true;
    case "trade_boycott":
      return known(c.targetDynastyId) && c.targetDynastyId !== proposerId && c.targetDynastyId !== targetId;
  }
}

const stockOf = (d: Dynasty, good: GoodId) => d.merchantStock[good] ?? 0;

/** Gold `dyn` must escrow to offer `terms`, or `null` when it cannot offer them now. Ignores gold affordability. */
export function proposePactCost(world: WorldState, dyn: Dynasty, terms: PactTerms): number | null {
  if (!isValidPactOffer(world, dyn.id, terms.targetDynastyId, terms.clause, terms.collateralGold)) return null;
  if (world.pactProposals.filter((pp) => pp.proposerDynastyId === dyn.id).length >= MAX_OPEN_PACT_PROPOSALS) return null;
  const owed = owedBy(terms.clause, dyn.id, terms.collateralGold, dyn.id);
  if (owed.units > 0 && terms.clause.kind === "tolling_order" && stockOf(dyn, terms.clause.inputGood) < owed.units) return null;
  return owed.gold;
}

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

/** Adds gold (a vanished house's share stays in the town treasury) and goods to a house. */
export function creditHouse(world: WorldState, id: string, gold: number, good?: GoodId, units = 0): WorldState {
  const d = world.dynasties.find((x) => x.id === id);
  if (!d) {
    const stocks = good && units !== 0 ? { ...world.market.stocks, [good]: world.market.stocks[good] + units } : world.market.stocks;
    return { ...world, townTreasuryGold: world.townTreasuryGold + gold, market: { stocks } };
  }
  const merchantStock = good && units !== 0 ? { ...d.merchantStock, [good]: stockOf(d, good) + units } : d.merchantStock;
  return replaceDynasty(world, { ...d, gold: d.gold + gold, merchantStock });
}

/** Opens the proposal; its gold has ALREADY been taken from the proposer's chest by the caller. Input units are taken here. */
export function openPactProposal(world: WorldState, proposerId: string, terms: PactTerms): WorldState {
  const owed = owedBy(terms.clause, proposerId, terms.collateralGold, proposerId);
  const inputGood = terms.clause.kind === "tolling_order" && owed.units > 0 ? terms.clause.inputGood : undefined;
  let out = world;
  if (inputGood) out = creditHouse(out, proposerId, 0, inputGood, -owed.units);
  const base = `pp:${world.minute}`;
  let n = 0;
  while (out.pactProposals.some((pp) => pp.id === `${base}:${n}`)) n++;
  const proposal: PactProposal = {
    id: `${base}:${n}`,
    proposerDynastyId: proposerId,
    targetDynastyId: terms.targetDynastyId,
    clause: toClause(terms.clause),
    collateralGold: terms.collateralGold,
    escrowGold: owed.gold,
    ...(inputGood ? { escrowInputGood: inputGood } : {}),
    escrowInputUnits: inputGood ? owed.units : 0,
    createdAtMinute: world.minute,
    expiresAtMinute: world.minute + PACT_PROPOSAL_TTL_MINUTES,
  };
  return { ...out, pactProposals: [...out.pactProposals, proposal] };
}

/** Removes the proposal and refunds 100% of its gold and input units to the proposer. */
export function withdrawPactProposal(world: WorldState, proposalId: string): WorldState {
  const pp = world.pactProposals.find((x) => x.id === proposalId);
  if (!pp) return world;
  const out = { ...world, pactProposals: world.pactProposals.filter((x) => x.id !== proposalId) };
  return creditHouse(out, pp.proposerDynastyId, pp.escrowGold, pp.escrowInputGood, pp.escrowInputUnits);
}

export function expirePactProposals(world: WorldState): WorldState {
  let out = world;
  for (const pp of world.pactProposals) if (world.minute >= pp.expiresAtMinute) out = withdrawPactProposal(out, pp.id);
  return out;
}

/** Gold the target must escrow to seal `proposalId`, or `null` when it cannot be sealed now. Ignores gold affordability. */
export function acceptPactCost(world: WorldState, targetId: string, proposalId: string): number | null {
  const pp = world.pactProposals.find((x) => x.id === proposalId);
  const target = world.dynasties.find((d) => d.id === targetId);
  if (!pp || !target || pp.targetDynastyId !== targetId) return null;
  if (!isValidPactOffer(world, pp.proposerDynastyId, targetId, pp.clause, pp.collateralGold)) return null;
  const owed = owedBy(pp.clause, pp.proposerDynastyId, pp.collateralGold, targetId);
  if (owed.units > 0 && pp.clause.kind === "tolling_order" && stockOf(target, pp.clause.inputGood) < owed.units) return null;
  return owed.gold;
}

function pactText(world: WorldState, pp: PactProposal): { title: Msg; terms: Msg } {
  const name = (id: string) => world.dynasties.find((d) => d.id === id)?.houseName ?? id;
  const c = pp.clause;
  const both = (fn: (loc: "uk" | "en") => string) => m(fn("uk"), fn("en"));
  const params = (loc: "uk" | "en"): Record<string, string | number> => {
    const base = { a: name(pp.proposerDynastyId), b: name(pp.targetDynastyId) };
    switch (c.kind) {
      case "supply_route":
        return { ...base, supplier: name(c.supplierDynastyId), buyer: name(c.buyerDynastyId), units: c.minUnitsPerSeason, good: GOOD_DEFS[c.goodId].name[loc], price: c.unitPriceGold };
      case "tolling_order":
        return { ...base, craftsman: name(c.craftsmanDynastyId), client: name(c.clientDynastyId), units: c.units, input: GOOD_DEFS[c.inputGood].name[loc], output: GOOD_DEFS[c.outputGood].name[loc], day: Math.floor(c.deadlineMinute / MINUTES_PER_DAY) + 1, fee: c.feeEscrowGold };
      case "counter_loan":
        return { ...base, lender: name(c.lenderDynastyId), borrower: name(c.borrowerDynastyId), principal: c.principalGold, total: c.repayTotalGold, rate: Math.round(c.revenueCutRate * 100) };
      case "trade_boycott":
        return { ...base, target: name(c.targetDynastyId) };
      default:
        return base;
    }
  };
  return { title: both((loc) => t(`pact.clause.${c.kind}`, loc)), terms: both((loc) => t(`pact.terms.${c.kind}`, loc, params(loc))) };
}

/**
 * Second seal: the target's share has ALREADY been taken from its chest by the caller (its input units are taken here).
 * Collateral stays on the pact, a tolling fee and its inputs stay on the clause, and a loan principal goes to the borrower.
 */
export function sealPactProposal(world: WorldState, proposalId: string): WorldState {
  const pp = world.pactProposals.find((x) => x.id === proposalId);
  if (!pp) return world;
  const c = pp.clause;
  const owed = owedBy(c, pp.proposerDynastyId, pp.collateralGold, pp.targetDynastyId);
  let out: WorldState = { ...world, pactProposals: world.pactProposals.filter((x) => x.id !== pp.id) };
  if (owed.units > 0 && c.kind === "tolling_order") out = creditHouse(out, pp.targetDynastyId, 0, c.inputGood, -owed.units);
  if (c.kind === "counter_loan") out = creditHouse(out, c.borrowerDynastyId, c.principalGold);
  const base = `pact:${world.minute}`;
  let n = 0;
  while (out.pacts.some((p) => p.id === `${base}:${n}`)) n++;
  const pact: Pact = {
    id: `${base}:${n}`,
    ...pactText(world, pp),
    partyADynastyId: pp.proposerDynastyId,
    partyBDynastyId: pp.targetDynastyId,
    status: "sealed",
    sealedAtMinute: world.minute,
    clause: c,
    collateralEscrowGold: pp.collateralGold,
    collateralPayerDynastyId: collateralPayerOf(c, pp.proposerDynastyId),
  };
  out = { ...out, pacts: [...out.pacts, pact] };
  return recordDiplomacy(out, pp.proposerDynastyId, pp.targetDynastyId, "sealed_pact", DIPLOMACY_DELTAS.sealed_pact);
}

export function replacePact(world: WorldState, next: Pact): WorldState {
  return { ...world, pacts: world.pacts.map((p) => (p.id === next.id ? next : p)) };
}

/** Marks a pact fulfilled and returns any intact collateral to whoever posted it. */
export function fulfillPact(world: WorldState, pactId: string): WorldState {
  const p = world.pacts.find((x) => x.id === pactId);
  if (!p || !isActivePact(p)) return world;
  const out = replacePact(world, { ...p, fulfilled: true, collateralEscrowGold: 0 });
  const collateral = p.collateralEscrowGold ?? 0;
  return collateral > 0 ? creditHouse(out, p.collateralPayerDynastyId ?? p.partyADynastyId, collateral) : out;
}
