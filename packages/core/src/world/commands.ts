import type { HomeLevel } from "../dynasty/homestead";
import { fosterApprentice } from "../dynasty/fostering";
import { resolveActor, withPawn, type HouseVoteAction } from "../dynasty/houseSeats";
import { canAcceptMarriage, withdrawMarriageProposal } from "../dynasty/marriage";
import { broachCellar, layDownCellar } from "../economy/cellars";
import { dispatchFreeCompany, freeCompanyMember } from "../economy/freeCompany";
import { canTradeSeasonally, withSeasonalOrder, withoutSeasonalOrder } from "../economy/market";
import type { SlotIndex, Workshop } from "../economy/workshops";
import { findWalkRoute, startTravel } from "../nav/pathfinder";
import { AnyCommandSchema, HOST_COMMAND_TYPES, type AnyCommand } from "../protocol/schemas";
import { castGuildVote, enactGuildStatute } from "../politics/coalitions";
import { DIPLOMACY_DELTAS, recordDiplomacyDaily } from "../politics/diplomacy";
import { getTownGraph } from "../towns/registry";
import { healMember, homeRest } from "./healing";
import { resolveOutskirtsEncounter } from "./encounters";
import { repairHome, stockWinterCellar } from "./homeCommands";
import { castHouseVote, runHouseAction } from "./houseVotes";
import { applyPoliticsCommand } from "./politicsCommands";
import { stepWorld } from "./step";
import { cancelHeroTask, startHeroTask } from "./tasks";
import { continueAfterVictory } from "./victory";
import type { Dynasty, MemberPawn, WorldState } from "./types";

function replaceWorkshop(world: WorldState, next: Workshop): WorldState {
  return { ...world, workshops: world.workshops.map((w) => (w.id === next.id ? next : w)) };
}

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

/**
 * Pure command application for a seat id (or a dynasty id = its primary seat). Re-validates `command` with Zod (callers may bypass
 * the wire envelope). Host commands require `isHost === true` (local MessagePort).
 * Any rejected command returns the SAME world reference.
 */
export function applyPlayerCommand(
  world: WorldState,
  actorSeatOrDynastyId: string,
  command: AnyCommand | unknown,
  isHost = false
): WorldState {
  const parsed = AnyCommandSchema.safeParse(command);
  if (!parsed.success) return world;
  const cmd = parsed.data;

  if (HOST_COMMAND_TYPES.has(cmd.type)) {
    if (isHost !== true) return world;
    if (cmd.type === "setPace") return cmd.pace === world.pace ? world : { ...world, pace: cmd.pace };
    if (cmd.type === "advanceTime") return stepWorld(world, cmd.minutes);
    if (cmd.type === "continueAfterVictory") return continueAfterVictory(world);
    return world;
  }

  const resolved = resolveActor(world, actorSeatOrDynastyId);
  if (!resolved) return world;
  const { dynasty: actor, memberId: seatMemberId, seat } = resolved;
  const heldByPartner = (id: string) =>
    world.tableSeats.some((s) => s.dynastyId === actor.id && s.isHuman && s.memberId === id && s.seatId !== seat?.seatId);
  /** Own adult pawn; a member bound to ANOTHER human seat of this house is off-limits. */
  const pawnFor = (requested: string | undefined): MemberPawn | null => {
    const id = requested ?? seatMemberId;
    return heldByPartner(id) ? null : (actor.pawns.find((p) => p.memberId === id) ?? null);
  };
  const house = (action: HouseVoteAction) => runHouseAction(world, actor.id, seatMemberId, action);
  const ownWorkshop = (id: string): Workshop | null => {
    const ws = world.workshops.find((w) => w.id === id);
    return ws && ws.ownerDynastyId === actor.id ? ws : null;
  };

  switch (cmd.type) {
    case "moveHero": {
      const pawn = pawnFor(cmd.memberId);
      if (!pawn || pawn.activeTask) return world;
      const route = findWalkRoute(getTownGraph(world.townId), pawn.position, cmd.target);
      if (route.segments.length === 0) return world;
      return replaceDynasty(world, withPawn(actor, { ...pawn, travel: startTravel(route) }));
    }
    case "setPrice": {
      const ws = ownWorkshop(cmd.workshopId);
      if (!ws) return world;
      let out = replaceWorkshop(world, { ...ws, priceGold: cmd.priceGold });
      if (cmd.priceGold >= ws.priceGold) return out;
      // Dumping under three quarters of a rival's counter of the same craft is remembered.
      for (const rival of world.workshops) {
        if (rival.kind !== ws.kind || rival.ownerDynastyId === actor.id) continue;
        if (cmd.priceGold > Math.floor(rival.priceGold * 0.75)) continue;
        out = recordDiplomacyDaily(out, actor.id, rival.ownerDynastyId, "price_undercut", DIPLOMACY_DELTAS.price_undercut);
      }
      return out;
    }
    case "setPolicy": {
      const ws = ownWorkshop(cmd.workshopId);
      return ws ? replaceWorkshop(world, { ...ws, policy: cmd.policy }) : world;
    }
    case "equipSlot":
      return house({ kind: "equipSlot", workshopId: cmd.workshopId, slotIndex: cmd.slotIndex as SlotIndex, optionId: cmd.optionId });
    case "foundWorkshop":
      return house({ kind: "foundWorkshop", plotId: cmd.plotId, workshopKind: cmd.kind });
    case "breakPact":
      return house({ kind: "breakPact", pactId: cmd.pactId });
    case "upgradeHome":
      return actor.homestead.level < 4
        ? house({ kind: "upgradeHome", targetLevel: (actor.homestead.level + 1) as HomeLevel })
        : world;
    case "buildHomeRoom":
      return house({ kind: "buildHomeRoom", roomId: cmd.roomId });
    case "dispatchCaravan": {
      const { type: _type, ...order } = cmd;
      return house({ kind: "dispatchCaravan", ...order });
    }
    case "chooseOutskirtsEncounter":
      return resolveOutskirtsEncounter(world, actor.id, cmd.encounterId, cmd.choice);
    case "electHouseHead":
      return house({ kind: "electHouseHead", memberId: cmd.memberId });
    case "proposeMarriage": {
      const { type: _type, ...terms } = cmd;
      return house({ kind: "proposeMarriage", ...terms });
    }
    case "respondMarriage": {
      const mp = world.marriageProposals.find((x) => x.id === cmd.proposalId);
      if (!mp || mp.targetDynastyId !== actor.id) return world;
      // A refusal, or a match that can no longer be sealed, returns the dowry at once.
      if (!cmd.accept || !canAcceptMarriage(world, actor.id, mp.id)) return withdrawMarriageProposal(world, mp.id);
      const pending = actor.houseVotes.some((v) => v.action.kind === "acceptMarriage" && v.action.proposalId === mp.id);
      return pending ? world : house({ kind: "acceptMarriage", proposalId: mp.id });
    }
    case "cancelMarriageProposal": {
      const mp = world.marriageProposals.find((x) => x.id === cmd.proposalId);
      return mp && mp.proposerDynastyId === actor.id ? withdrawMarriageProposal(world, mp.id) : world;
    }
    case "adoptTradition":
      return house({ kind: "adoptTradition", traditionId: cmd.traditionId });
    case "buildHomesteadYard":
      return house({ kind: "buildHomesteadYard", upgradeId: cmd.upgradeId });
    case "relocateManor":
      return house({ kind: "relocateManor", plotId: cmd.plotId });
    case "dispatchFreeCompany": {
      const partners = actor.members.map((x) => x.id).filter(heldByPartner);
      const memberId = freeCompanyMember(actor, seatMemberId, partners);
      return memberId ? dispatchFreeCompany(world, actor, memberId, cmd.contractId) : world;
    }
    case "layDownCellar":
      return layDownCellar(world, actor, cmd.goodId, cmd.units, cmd.targetSeasons);
    case "broachCellar":
      return broachCellar(world, actor, cmd.batchId);
    case "fosterApprentice":
      return fosterApprentice(world, actor, cmd.memberId, cmd.mentorDynastyId);
    case "repairHome":
      return repairHome(world, actor, seatMemberId);
    case "stockWinterCellar":
      return stockWinterCellar(world, actor, seatMemberId);
    case "castGuildVote":
      return castGuildVote(world, actor, cmd.guildId, cmd.candidateDynastyId);
    case "enactGuildStatute":
      return enactGuildStatute(world, actor, cmd.guildId, cmd.statute);
    case "castHouseVote":
      return seat?.isHuman ? castHouseVote(world, actor.id, seatMemberId, cmd.voteId, cmd.vote) : world;
    case "startHeroTask": {
      const pawn = pawnFor(cmd.memberId);
      return pawn ? startHeroTask(world, actor.id, pawn.memberId, cmd.kind, cmd.targetWorkshopId, cmd.targetGuild) : world;
    }
    case "cancelHeroTask": {
      const pawn = pawnFor(cmd.memberId);
      return pawn ? cancelHeroTask(world, actor.id, pawn.memberId) : world;
    }
    case "healMember":
      // Paying for a partner's cure is allowed; resting drives their own pawn.
      return healMember(world, actor, seatMemberId, cmd.memberId ?? seatMemberId, cmd.workshopId);
    case "homeRest": {
      const id = cmd.memberId ?? seatMemberId;
      return heldByPartner(id) ? world : homeRest(world, actor, id);
    }
    case "setSeasonalOrder":
    case "clearSeasonalOrder": {
      if (!canTradeSeasonally(actor, world.workshops)) return world;
      let next: Dynasty;
      if (cmd.type === "clearSeasonalOrder") next = withoutSeasonalOrder(actor, cmd.goodId);
      else {
        const { type: _type, ...order } = cmd;
        next = withSeasonalOrder(actor, order);
      }
      return next === actor ? world : replaceDynasty(world, next);
    }
    case "assignMember": {
      const member = actor.members.find((mem) => mem.id === cmd.memberId);
      if (!member) return world;
      if (cmd.workshopId !== null && !ownWorkshop(cmd.workshopId)) return world;
      const members = actor.members.map((mem) => {
        if (mem.id !== member.id) return mem;
        const { assignedWorkshopId: _drop, ...rest } = mem;
        return cmd.workshopId === null ? rest : { ...rest, assignedWorkshopId: cmd.workshopId };
      });
      return replaceDynasty(world, { ...actor, members });
    }
    case "setMemberRole": {
      const member = actor.members.find((mem) => mem.id === cmd.memberId);
      if (!member || member.role === cmd.role) return world;
      const members = actor.members.map((mem) =>
        mem.id === member.id ? { ...mem, role: cmd.role } : mem
      );
      return replaceDynasty(world, { ...actor, members });
    }
    default:
      return applyPoliticsCommand(world, resolved, cmd);
  }
}
