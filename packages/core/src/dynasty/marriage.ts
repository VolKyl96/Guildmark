/**
 * Two-seal marriage charters (Sprint 03 §2): a dowry is escrowed on an open `MarriageProposal`
 * (part of `totalWorldGold`) until the other house seals it, rejects it, or it lapses.
 * Sealing moves the departing betrothed — with their guild craft — into the receiving house.
 */
import { hasVendetta } from "../politics/syndicateIds";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "../politics/diplomacy";
import { m } from "../i18n/types";
import { plotDoorway } from "../world/create";
import type { Dynasty, Pact, WorldState } from "../world/types";
import { GUILD_ADULT_AGE } from "../economy/guilds";
import { withPawns } from "./houseSeats";
import { MAX_HOUSE_MEMBERS } from "./lifecycle";
import type { DynastyMember } from "./traits";

export const MAX_DOWRY_GOLD = 500;
export const MARRIAGE_PROPOSAL_TTL_MINUTES = 2880;
/** Open proposals per proposing house. */
export const MAX_OPEN_MARRIAGE_PROPOSALS = 6;
export const MARRIAGE_RENOWN = 4;
/** Paid house-to-house for a foster apprenticeship (`dynasty/fostering.ts`). */
export const FOSTER_APPRENTICE_COST_GOLD = 55;

export interface MarriageProposal {
  readonly id: string;
  readonly proposerDynastyId: string;
  readonly targetDynastyId: string;
  readonly proposerMemberId: string;
  readonly targetMemberId: string;
  /** Either `proposerDynastyId` or `targetDynastyId`: the house where the newlyweds will live. */
  readonly receivingDynastyId: string;
  readonly dowryGold: number;
  /** Conserved escrow gold (equals `dowryGold`); summed in `totalWorldGold(world)`. */
  readonly escrowGold: number;
  readonly createdAtMinute: number;
  readonly expiresAtMinute: number;
}

/** The match a house asks for (shape of the `proposeMarriage` vote action). */
export interface MarriageTerms {
  readonly targetDynastyId: string;
  readonly proposerMemberId: string;
  readonly targetMemberId: string;
  readonly receivingDynastyId: string;
  readonly dowryGold: number;
}

type Match = Pick<MarriageProposal, "proposerDynastyId" | "targetDynastyId" | "proposerMemberId" | "targetMemberId" | "receivingDynastyId">;

interface Betrothal {
  readonly receiving: Dynasty;
  readonly departing: Dynasty;
  readonly staying: DynastyMember;
  readonly leaving: DynastyMember;
}

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

const isAdult = (mem: DynastyMember) => mem.ageYears >= GUILD_ADULT_AGE;

/**
 * Resolves a valid match on the current world, or `null`. `excludeProposalId` lets an
 * open proposal re-validate itself (its own betrothed are naturally "already promised").
 */
export function canMarry(world: WorldState, match: Match, excludeProposalId?: string): Betrothal | null {
  const { proposerDynastyId: pId, targetDynastyId: tId, receivingDynastyId: rId } = match;
  if (pId === tId || (rId !== pId && rId !== tId) || hasVendetta(world, pId, tId)) return null;
  const proposer = world.dynasties.find((d) => d.id === pId);
  const target = world.dynasties.find((d) => d.id === tId);
  const pm = proposer?.members.find((x) => x.id === match.proposerMemberId);
  const tm = target?.members.find((x) => x.id === match.targetMemberId);
  if (!proposer || !target || !pm || !tm) return null;
  if (!isAdult(pm) || !isAdult(tm) || pm.spouseMemberId !== undefined || tm.spouseMemberId !== undefined) return null;
  if (pm.sex === tm.sex) return null;
  const promised = (id: string) =>
    world.marriageProposals.some(
      (mp) => mp.id !== excludeProposalId && (mp.proposerMemberId === id || mp.targetMemberId === id)
    );
  if (promised(pm.id) || promised(tm.id)) return null;
  const [receiving, departing, staying, leaving] = rId === pId ? [proposer, target, pm, tm] : [target, proposer, tm, pm];
  if (leaving.isHead || world.tableSeats.some((s) => s.memberId === leaving.id)) return null;
  if (departing.members.filter(isAdult).length < 2) return null;
  if (receiving.members.length >= MAX_HOUSE_MEMBERS) return null;
  return { receiving, departing, staying, leaving };
}

/** An open proposal that could still be sealed on this world. */
export function canStillSettleProposal(world: WorldState, mp: MarriageProposal): boolean {
  return canMarry(world, mp, mp.id) !== null;
}

/** Dowry to escrow for `terms` proposed by `dyn`, or `null` when the match cannot be offered. Ignores affordability. */
export function proposeMarriageCost(world: WorldState, dyn: Dynasty, terms: MarriageTerms): number | null {
  if (!Number.isInteger(terms.dowryGold) || terms.dowryGold < 0 || terms.dowryGold > MAX_DOWRY_GOLD) return null;
  const open = world.marriageProposals.filter((mp) => mp.proposerDynastyId === dyn.id).length;
  if (open >= MAX_OPEN_MARRIAGE_PROPOSALS) return null;
  return canMarry(world, { ...terms, proposerDynastyId: dyn.id }) ? terms.dowryGold : null;
}

/** Opens the proposal; the dowry has ALREADY been taken from the proposer's chest by the caller. */
export function openMarriageProposal(world: WorldState, proposerDynastyId: string, terms: MarriageTerms): WorldState {
  const base = `mp:${world.minute}`;
  let n = 0;
  while (world.marriageProposals.some((mp) => mp.id === `${base}:${n}`)) n++;
  const proposal: MarriageProposal = {
    id: `${base}:${n}`,
    proposerDynastyId,
    targetDynastyId: terms.targetDynastyId,
    proposerMemberId: terms.proposerMemberId,
    targetMemberId: terms.targetMemberId,
    receivingDynastyId: terms.receivingDynastyId,
    dowryGold: terms.dowryGold,
    escrowGold: terms.dowryGold,
    createdAtMinute: world.minute,
    expiresAtMinute: world.minute + MARRIAGE_PROPOSAL_TTL_MINUTES,
  };
  return { ...world, marriageProposals: [...world.marriageProposals, proposal] };
}

/** Removes the proposal and refunds 100% of its escrow to the proposer's chest. */
export function withdrawMarriageProposal(world: WorldState, proposalId: string): WorldState {
  const mp = world.marriageProposals.find((x) => x.id === proposalId);
  if (!mp) return world;
  const out = { ...world, marriageProposals: world.marriageProposals.filter((x) => x.id !== proposalId) };
  const proposer = out.dynasties.find((d) => d.id === mp.proposerDynastyId);
  // A vanished proposer house cannot happen in play; keep the gold in the town rather than lose it.
  return proposer
    ? replaceDynasty(out, { ...proposer, gold: proposer.gold + mp.escrowGold })
    : { ...out, townTreasuryGold: out.townTreasuryGold + mp.escrowGold };
}

/** Lapsed or no-longer-possible proposals are withdrawn with a full refund. */
export function expireMarriageProposals(world: WorldState): WorldState {
  let out = world;
  for (const mp of world.marriageProposals) {
    if (world.minute >= mp.expiresAtMinute || !canStillSettleProposal(out, mp)) out = withdrawMarriageProposal(out, mp.id);
  }
  return out;
}

/** True when `targetDynastyId` could seal `proposalId` right now. */
export function canAcceptMarriage(world: WorldState, targetDynastyId: string, proposalId: string): boolean {
  const mp = world.marriageProposals.find((x) => x.id === proposalId);
  return !!mp && mp.targetDynastyId === targetDynastyId && canStillSettleProposal(world, mp);
}

/** Refunds the departing pawn's task escrow (gold to the paying wallet, raw to its yard). */
function refundDepartingTask(world: WorldState, departing: Dynasty, memberId: string): WorldState {
  const task = departing.pawns.find((p) => p.memberId === memberId)?.activeTask;
  if (!task) return world;
  const workshops =
    task.escrowRaw > 0 && task.targetWorkshopId !== undefined
      ? world.workshops.map((w) => (w.id === task.targetWorkshopId ? { ...w, rawStock: w.rawStock + task.escrowRaw } : w))
      : world.workshops;
  const seat = world.tableSeats.find((s) => s.seatId === task.paidFromSeatId);
  if (seat) {
    const tableSeats = world.tableSeats.map((s) => (s === seat ? { ...s, pocketGold: s.pocketGold + task.escrowGold } : s));
    return { ...world, workshops, tableSeats };
  }
  return replaceDynasty({ ...world, workshops }, { ...departing, gold: departing.gold + task.escrowGold });
}

function charterPact(world: WorldState, mp: MarriageProposal, b: Betrothal): Pact {
  const base = `pact_marriage:${mp.id.slice(3)}`;
  let id = base;
  for (let n = 1; world.pacts.some((p) => p.id === id); n++) id = `${base}:${n}`;
  const [a, c] = [b.receiving.houseName, b.departing.houseName];
  return {
    id,
    title: m(`Шлюбна Грамота: ${a} і ${c}`, `Marriage Charter: ${a} & ${c}`),
    partyADynastyId: mp.proposerDynastyId,
    partyBDynastyId: mp.targetDynastyId,
    terms: m(
      `${b.staying.name} і ${b.leaving.name} поєднані шлюбом і живуть у домі ${a}. Придане: ${mp.dowryGold} зол.`,
      `${b.staying.name} and ${b.leaving.name} are wed and dwell in the house of ${a}. Dowry: ${mp.dowryGold} gold.`
    ),
    status: "sealed",
    sealedAtMinute: world.minute,
  };
}

/**
 * Seals the charter: the departing betrothed (with guild, rank, trade XP and traits) joins the
 * receiving house, the dowry passes to the target house, both houses gain renown and a sealed
 * pact is recorded. An invalid match is withdrawn with a full refund instead.
 */
export function acceptMarriage(world: WorldState, proposalId: string): WorldState {
  const mp = world.marriageProposals.find((x) => x.id === proposalId);
  if (!mp) return world;
  const b0 = canMarry(world, mp, mp.id);
  if (!b0) return withdrawMarriageProposal(world, mp.id);

  let out = refundDepartingTask(world, b0.departing, b0.leaving.id);
  const departing = out.dynasties.find((d) => d.id === b0.departing.id)!;
  const { assignedWorkshopId: _drop, ...rest } = b0.leaving;
  const newcomer: DynastyMember = { ...rest, spouseMemberId: b0.staying.id };
  out = replaceDynasty(
    out,
    withPawns(
      { ...departing, members: departing.members.filter((x) => x.id !== newcomer.id) },
      departing.pawns.filter((p) => p.memberId !== newcomer.id)
    )
  );
  const receiving = out.dynasties.find((d) => d.id === b0.receiving.id)!;
  const members = [
    ...receiving.members.map((x) => (x.id === b0.staying.id ? { ...x, spouseMemberId: newcomer.id } : x)),
    newcomer,
  ];
  const pawn = { memberId: newcomer.id, position: plotDoorway(receiving.manorPlotId, out.townId), travel: null, activeTask: null };
  out = replaceDynasty(out, withPawns({ ...receiving, members }, [...receiving.pawns, pawn]));

  const pact = charterPact(out, mp, b0);
  out = {
    ...out,
    marriageProposals: out.marriageProposals.filter((x) => x.id !== mp.id),
    pacts: [...out.pacts, pact],
    dynasties: out.dynasties.map((d) => {
      if (d.id !== mp.proposerDynastyId && d.id !== mp.targetDynastyId) return d;
      const dowry = d.id === mp.targetDynastyId ? mp.escrowGold : 0;
      return { ...d, gold: d.gold + dowry, renown: d.renown + MARRIAGE_RENOWN };
    }),
  };
  return recordDiplomacy(out, mp.proposerDynastyId, mp.targetDynastyId, "marriage_bond", DIPLOMACY_DELTAS.marriage_bond);
}

export function hasSealedPactBetween(world: WorldState, a: string, b: string): boolean {
  return world.pacts.some(
    (p) =>
      p.status === "sealed" &&
      ((p.partyADynastyId === a && p.partyBDynastyId === b) || (p.partyADynastyId === b && p.partyBDynastyId === a))
  );
}
