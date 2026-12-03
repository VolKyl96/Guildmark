import { HOME_LEVEL_DEFS, HOMESTEAD_YARD_DEFS, nextRoomBuild, nextYardCost, ROOM_DEFS, withRoom, type HomeLevel } from "../dynasty/homestead";
import { canAdoptTradition } from "../dynasty/traditions";
import { dist } from "../nav/spline";
import { ACTIVITY_REACH_PX } from "./activities";
import {
  HOUSE_VOTE_TTL_MINUTES,
  MAX_OPEN_HOUSE_VOTES,
  VOTE_GOLD_THRESHOLD,
  humanSeatCount,
  voteMajority,
  withPawns,
  type HouseVoteAction,
  type HouseVoteProposal,
} from "../dynasty/houseSeats";
import { acceptMarriage, canAcceptMarriage, openMarriageProposal, proposeMarriageCost } from "../dynasty/marriage";
import { canDynastyOperateKind, GUILD_ADULT_AGE, guildOfWorkshop, maxGuildRankForKind } from "../economy/guilds";
import { getSlotOptionById } from "../economy/workshops";
import { acceptPactCost, isActivePact, openPactProposal, proposePactCost, sealPactProposal } from "../politics/pacts";
import { breachPact } from "./stepSupplyCarts";
import type { WorkshopKind } from "../nav/types";
import { getTownGraph, type TownId } from "../towns/registry";
import { makeWorkshop, plotDoorway } from "./create";
import { caravanDispatchQuote, launchCaravan } from "./stepCaravans";
import type { Dynasty, WorldState } from "./types";
import { reconcileMagistrat } from "../politics/magistrat";

export const FOUND_WORKSHOP_COST_GOLD = 120;
export const RELOCATE_MANOR_COST_GOLD = 220;
export const RELOCATE_MANOR_RENOWN = 10;
export const RELOCATE_MIN_HOME_LEVEL = 2;

/**
 * Founding fee for `kind`: doubled under a `competitor_quota` statute when the craft already trades
 * in town and `dyn` is not that guild's Alderman. Takes the world or a player view.
 */
export function workshopFoundingCost(
  world: Pick<WorldState, "workshops" | "coalitions">,
  dyn: Pick<Dynasty, "id">,
  kind: WorkshopKind
): number {
  const c = world.coalitions?.[guildOfWorkshop(kind)];
  const quota = c?.statute === "competitor_quota" && c.aldermanDynastyId !== dyn.id && world.workshops.some((w) => w.kind === kind);
  return quota ? FOUND_WORKSHOP_COST_GOLD * 2 : FOUND_WORKSHOP_COST_GOLD;
}

/** A manor plot nobody lives in or lets out. */
export function isVacantManor(world: WorldState, plotId: string): boolean {
  const plot = getTownGraph(world.townId).plots.find((p) => p.id === plotId);
  return (
    plot?.kind === "manor" &&
    !world.dynasties.some((d) => d.manorPlotId === plotId || d.homestead.leasedPlotIds.includes(plotId))
  );
}

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

/** Gold cost when `action` can run for `dyn` right now; `null` when it cannot. Ignores affordability. */
function actionCost(world: WorldState, dyn: Dynasty, action: HouseVoteAction): number | null {
  const town = getTownGraph(world.townId);
  switch (action.kind) {
    case "foundWorkshop": {
      const plot = town.plots.find((p) => p.id === action.plotId);
      if (!plot || world.workshops.some((w) => w.plotId === plot.id)) return null;
      if (plot.kind !== "workshop" && plot.defaultWorkshopType !== action.workshopKind) return null;
      return canDynastyOperateKind(dyn, action.workshopKind) ? workshopFoundingCost(world, dyn, action.workshopKind) : null;
    }
    case "equipSlot": {
      const ws = world.workshops.find((w) => w.id === action.workshopId);
      const opt = getSlotOptionById(action.optionId);
      if (!ws || ws.ownerDynastyId !== dyn.id || !opt) return null;
      if (opt.workshopKind !== ws.kind || opt.slotIndex !== action.slotIndex || ws.slots[action.slotIndex] === opt.id) return null;
      if (opt.requiresWaterwheel && !town.plots.find((p) => p.id === ws.plotId)?.hasWaterwheel) return null;
      if (dyn.guildmarkRank < (opt.requiresGuildmarkRank ?? 0)) return null;
      if (opt.requiresGuildRank !== undefined && (maxGuildRankForKind(dyn, ws.kind) ?? -1) < opt.requiresGuildRank) return null;
      return opt.installCostGold;
    }
    case "breakPact": {
      const pact = world.pacts.find((p) => p.id === action.pactId);
      const party = pact && (pact.partyADynastyId === dyn.id || pact.partyBDynastyId === dyn.id);
      return party && isActivePact(pact) ? 0 : null;
    }
    case "upgradeHome": {
      if (!Object.hasOwn(HOME_LEVEL_DEFS, action.targetLevel)) return null;
      const next = dyn.homestead.level + 1;
      return next <= 4 && action.targetLevel === next ? HOME_LEVEL_DEFS[action.targetLevel].upgradeCostGold : null;
    }
    case "buildHomeRoom":
      return Object.hasOwn(ROOM_DEFS, action.roomId) ? (nextRoomBuild(dyn.homestead, action.roomId)?.costGold ?? null) : null;
    case "dispatchCaravan":
      return caravanDispatchQuote(world, dyn, action)?.totalOutlayGold ?? null;
    case "treasurySpend":
      return action.amountGold;
    case "electHouseHead": {
      const heir = dyn.members.find((x) => x.id === action.memberId);
      return heir && heir.ageYears >= GUILD_ADULT_AGE && !heir.isHead ? 0 : null;
    }
    case "proposeMarriage":
      return proposeMarriageCost(world, dyn, action);
    case "acceptMarriage":
      return canAcceptMarriage(world, dyn.id, action.proposalId) ? 0 : null;
    case "proposePact":
      return proposePactCost(world, dyn, action);
    case "acceptPact":
      return acceptPactCost(world, dyn.id, action.proposalId);
    case "adoptTradition":
      return canAdoptTradition(dyn, action.traditionId) ? 0 : null;
    case "buildHomesteadYard":
      return Object.hasOwn(HOMESTEAD_YARD_DEFS, action.upgradeId) ? nextYardCost(dyn.homestead, action.upgradeId) : null;
    case "relocateManor":
      return isVacantManor(world, action.plotId) && dyn.homestead.level >= RELOCATE_MIN_HOME_LEVEL ? RELOCATE_MANOR_COST_GOLD : null;
  }
}

/** Effects only (gold already settled). `before` is the world the price was checked against. */
function applyEffects(before: WorldState, world: WorldState, dyn: Dynasty, action: HouseVoteAction): WorldState {
  switch (action.kind) {
    case "foundWorkshop": {
      const plot = getTownGraph(world.townId).plots.find((p) => p.id === action.plotId)!;
      const ws = makeWorkshop(plot.id, action.workshopKind, dyn, plot.name, "standard", world.minute, 0, 0, 0, world.townId);
      // A sitting People's Tribune who opens a workshop is no longer a free house.
      return reconcileMagistrat({ ...world, workshops: [...world.workshops, ws] });
    }
    case "equipSlot":
      return {
        ...world,
        workshops: world.workshops.map((w) => {
          if (w.id !== action.workshopId) return w;
          const slots: [string | null, string | null, string | null, string | null] = [...w.slots];
          slots[action.slotIndex] = action.optionId;
          return { ...w, slots };
        }),
      };
    case "breakPact":
      return breachPact(world, action.pactId, dyn.id);
    case "upgradeHome": {
      const homestead = { ...dyn.homestead, level: action.targetLevel as HomeLevel };
      const renown = dyn.renown + HOME_LEVEL_DEFS[action.targetLevel].upgradeRenown;
      return replaceDynasty(world, { ...dyn, homestead, renown });
    }
    case "buildHomeRoom": {
      const { tier } = nextRoomBuild(dyn.homestead, action.roomId)!;
      return replaceDynasty(world, { ...dyn, homestead: withRoom(dyn.homestead, action.roomId, tier) });
    }
    case "dispatchCaravan":
      return launchCaravan(world, dyn, action, caravanDispatchQuote(before, dyn, action)!);
    case "treasurySpend":
      return world;
    case "electHouseHead": {
      const members = dyn.members.map((x) => ({ ...x, isHead: x.id === action.memberId }));
      const pawns = [...dyn.pawns.filter((p) => p.memberId === action.memberId), ...dyn.pawns.filter((p) => p.memberId !== action.memberId)];
      return replaceDynasty(world, withPawns({ ...dyn, members }, pawns));
    }
    case "proposeMarriage": {
      const { kind: _kind, ...terms } = action;
      return openMarriageProposal(world, dyn.id, terms);
    }
    case "acceptMarriage":
      return acceptMarriage(world, action.proposalId);
    case "proposePact": {
      const { kind: _kind, ...terms } = action;
      return openPactProposal(world, dyn.id, terms);
    }
    case "acceptPact":
      return sealPactProposal(world, action.proposalId);
    case "adoptTradition":
      return replaceDynasty(world, { ...dyn, traditions: [...dyn.traditions, action.traditionId] });
    case "buildHomesteadYard": {
      const homestead = { ...dyn.homestead, yardUpgrades: [...dyn.homestead.yardUpgrades, action.upgradeId] };
      return replaceDynasty(world, { ...dyn, homestead });
    }
    case "relocateManor":
      return replaceDynasty(world, relocatedHouse(dyn, action.plotId, world.townId));
  }
}

/** The family moves to `plotId`, lets out the old manor, and idle members at home walk in with it. */
function relocatedHouse(dyn: Dynasty, plotId: string, townId: TownId): Dynasty {
  const oldDoor = plotDoorway(dyn.manorPlotId, townId);
  const newDoor = plotDoorway(plotId, townId);
  const pawns = dyn.pawns.map((p) =>
    !p.travel && !p.activeTask && dist(p.position, oldDoor) <= ACTIVITY_REACH_PX ? { ...p, position: newDoor } : p
  );
  const homestead = { ...dyn.homestead, leasedPlotIds: [...dyn.homestead.leasedPlotIds, dyn.manorPlotId] };
  return withPawns({ ...dyn, manorPlotId: plotId, homestead, renown: dyn.renown + RELOCATE_MANOR_RENOWN }, pawns);
}

/**
 * Pays `action` from the house chest and applies it; unchanged world when invalid or unaffordable.
 * The cost goes to the treasury, except a dowry or pact share, which `applyEffects` escrows on the proposal or pact.
 */
function performHouseAction(world: WorldState, dynastyId: string, action: HouseVoteAction): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const cost = dyn ? actionCost(world, dyn, action) : null;
  if (!dyn || cost === null || dyn.gold < cost) return world;
  const paid = { ...dyn, gold: dyn.gold - cost };
  const escrowed = action.kind === "proposeMarriage" || action.kind === "proposePact" || action.kind === "acceptPact";
  const toTreasury = escrowed ? 0 : cost;
  return applyEffects(world, replaceDynasty({ ...world, townTreasuryGold: world.townTreasuryGold + toTreasury }, paid), paid, action);
}

/**
 * Solo houses (<= 1 human seat) act at once. Shared houses escrow the cost of
 * major actions (found a workshop, break a pact, crown a new head, marriage charters, spend >= VOTE_GOLD_THRESHOLD)
 * into a `HouseVoteProposal` carrying the proposer's yes.
 */
export function runHouseAction(
  world: WorldState,
  dynastyId: string,
  proposerMemberId: string,
  action: HouseVoteAction
): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const cost = dyn ? actionCost(world, dyn, action) : null;
  if (!dyn || cost === null || dyn.gold < cost) return world;
  const major =
    action.kind === "foundWorkshop" ||
    action.kind === "breakPact" ||
    action.kind === "electHouseHead" ||
    action.kind === "proposeMarriage" ||
    action.kind === "acceptMarriage" ||
    action.kind === "adoptTradition" ||
    action.kind === "relocateManor" ||
    cost >= VOTE_GOLD_THRESHOLD;
  if (!major || humanSeatCount(world, dyn.id) <= 1) return performHouseAction(world, dyn.id, action);
  if (dyn.houseVotes.length >= MAX_OPEN_HOUSE_VOTES) return world;

  const base = `vote:${dyn.id}:${world.minute}`;
  let n = 0;
  while (dyn.houseVotes.some((v) => v.id === `${base}:${n}`)) n++;
  const proposal: HouseVoteProposal = {
    id: `${base}:${n}`,
    proposerMemberId,
    action,
    escrowGold: cost,
    createdAtMinute: world.minute,
    expiresAtMinute: world.minute + HOUSE_VOTE_TTL_MINUTES,
    yesMemberIds: [proposerMemberId],
    noMemberIds: [],
  };
  return replaceDynasty(world, { ...dyn, gold: dyn.gold - cost, houseVotes: [...dyn.houseVotes, proposal] });
}

/** Removes the proposal, refunds its escrow to the house chest, then (if passed) performs it from there. */
function settleVote(world: WorldState, dynastyId: string, voteId: string, passed: boolean): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const vote = dyn?.houseVotes.find((v) => v.id === voteId);
  if (!dyn || !vote) return world;
  const refunded = replaceDynasty(world, {
    ...dyn,
    gold: dyn.gold + vote.escrowGold,
    houseVotes: dyn.houseVotes.filter((v) => v.id !== voteId),
  });
  // The family approved one price: if the action now costs something else, only refund.
  const house = refunded.dynasties.find((d) => d.id === dynastyId)!;
  return passed && actionCost(refunded, house, vote.action) === vote.escrowGold
    ? performHouseAction(refunded, dynastyId, vote.action)
    : refunded;
}

/** Records one member's vote (no double votes) and settles the proposal once the outcome is certain. */
export function castHouseVote(
  world: WorldState,
  dynastyId: string,
  memberId: string,
  voteId: string,
  choice: "yes" | "no"
): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const vote = dyn?.houseVotes.find((v) => v.id === voteId);
  if (!dyn || !vote || vote.yesMemberIds.includes(memberId) || vote.noMemberIds.includes(memberId)) return world;
  const next: HouseVoteProposal =
    choice === "yes"
      ? { ...vote, yesMemberIds: [...vote.yesMemberIds, memberId] }
      : { ...vote, noMemberIds: [...vote.noMemberIds, memberId] };
  const humans = humanSeatCount(world, dyn.id);
  const majority = voteMajority(humans);
  if (next.yesMemberIds.length >= majority) return settleVote(world, dyn.id, vote.id, true);
  if (humans - next.noMemberIds.length < majority) return settleVote(world, dyn.id, vote.id, false);
  return replaceDynasty(world, { ...dyn, houseVotes: dyn.houseVotes.map((v) => (v.id === vote.id ? next : v)) });
}

/** Expires stale proposals (100% escrow refund). */
export function expireHouseVotes(world: WorldState): WorldState {
  let out = world;
  for (const d of world.dynasties) {
    for (const v of d.houseVotes) {
      if (world.minute >= v.expiresAtMinute) out = settleVote(out, d.id, v.id, false);
    }
  }
  return out;
}
