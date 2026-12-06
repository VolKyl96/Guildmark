import { resolveActor } from "../dynasty/houseSeats";
import type { TownMarketState } from "../economy/market";
import type { WorldState } from "../world/types";
import type { PlayerWorldView } from "./types";
import {
  viewCaravan,
  viewCoalitions,
  viewCustomer,
  viewDynasty,
  viewGoods,
  viewMarriageProposal,
  viewPact,
  viewRelation,
  viewWorkshop,
} from "./viewEntities";

import { viewAuction, viewBookScene, viewCivicProject, viewMagistrat } from "./viewPolitics";
import { viewCourtCase, viewOwnOperatives, viewScoutedDisaster, viewVendetta, viewWergildProposals, viewYearFolio } from "./viewSyndicate";

export * from "./types";

/**
 * Explicit-allowlist projection of the world for one seat or dynasty id (or a spectator when `null`).
 * Co-owners of a house share its secrets; NEVER includes `world.secret`, unrevealed
 * disasters, or rival secret bags / task escrow / house votes / pockets / other houses' marriage proposals,
 * operatives, evidence, counterfeit marks, wergild offers, scouted disasters or current-round scene moves; poison records never leave the host.
 */
export function viewFor(world: WorldState, viewerSeatOrDynastyId: string | null): PlayerWorldView {
  const dis = world.unrevealedDisaster;
  const viewer = viewerSeatOrDynastyId === null ? null : resolveActor(world, viewerSeatOrDynastyId);
  const viewerDynastyId = viewer?.dynasty.id ?? null;
  return {
    id: world.id,
    townId: world.townId,
    viewerDynastyId,
    viewerSeatId: viewer?.seat?.seatId ?? null,
    viewerMemberId: viewer?.memberId ?? null,
    tableSeats: world.tableSeats.map((s) => ({
      seatId: s.seatId,
      dynastyId: s.dynastyId,
      memberId: s.memberId,
      isHuman: s.isHuman,
      pocketGold: s.dynastyId === viewerDynastyId ? s.pocketGold : null,
    })),
    minute: world.minute,
    pace: world.pace,
    townTreasuryGold: world.townTreasuryGold,
    dynasties: world.dynasties.map((d) => viewDynasty(d, viewerDynastyId)),
    workshops: world.workshops.map((w) => viewWorkshop(w, viewerDynastyId)),
    market: { stocks: viewGoods(world.market.stocks) as TownMarketState["stocks"] },
    caravans: world.caravans.map((c) => viewCaravan(c, viewerDynastyId)),
    customers: world.customers.map(viewCustomer),
    pacts: world.pacts.map(viewPact),
    marriageProposals:
      viewerDynastyId === null
        ? []
        : world.marriageProposals
            .filter((mp) => mp.proposerDynastyId === viewerDynastyId || mp.targetDynastyId === viewerDynastyId)
            .map(viewMarriageProposal),
    pactProposals:
      viewerDynastyId === null
        ? []
        : world.pactProposals
            .filter((pp) => pp.proposerDynastyId === viewerDynastyId || pp.targetDynastyId === viewerDynastyId)
            .map((pp) => ({ ...pp, clause: { ...pp.clause } })),
    supplyCarts: world.supplyCarts.map((sc) => ({ ...sc, position: { ...sc.position } })),
    recentSales: world.recentSales.map((s) => ({
      id: s.id,
      minute: s.minute,
      workshopId: s.workshopId,
      buyerId: s.buyerId,
      stratum: s.stratum,
      goldPaid: s.goldPaid,
    })),
    revealedDisaster: dis.revealed
      ? {
          id: dis.id,
          season: dis.season,
          kind: dis.kind,
          targetDistrict: dis.targetDistrict,
          strikeMinute: dis.strikeMinute,
          revealed: true,
        }
      : null,
    yearTheme: world.yearTheme,
    relations: world.relations.map(viewRelation),
    coalitions: viewCoalitions(world.coalitions),
    magistrat: viewMagistrat(world.magistrat),
    civicProject: viewCivicProject(world.civicProject),
    activeAuction: viewAuction(world.activeAuction, viewerDynastyId),
    lastSpecialAuctionSeason: world.lastSpecialAuctionSeason,
    ownOperatives: viewOwnOperatives(world, viewerDynastyId),
    districtWatches: [...world.districtWatches],
    courtCases: world.courtCases.map(viewCourtCase),
    vendettas: world.vendettas.map(viewVendetta),
    wergildProposals: viewWergildProposals(world, viewerDynastyId),
    yearFolios: world.yearFolios.map(viewYearFolio),
    scoutedDisaster: viewScoutedDisaster(world, viewerDynastyId),
    activeScene: viewBookScene(world.activeScene, viewerDynastyId),
    victoryRule: {
      mode: world.victoryRule.mode,
      ...(world.victoryRule.targetYears !== undefined ? { targetYears: world.victoryRule.targetYears } : {}),
      ...(world.victoryRule.targetRenown !== undefined ? { targetRenown: world.victoryRule.targetRenown } : {}),
      ...(world.victoryRule.targetNetWorthGold !== undefined ? { targetNetWorthGold: world.victoryRule.targetNetWorthGold } : {}),
    },
    victoryOutcome: world.victoryOutcome
      ? {
          mode: world.victoryOutcome.mode,
          achievedAtMinute: world.victoryOutcome.achievedAtMinute,
          achievedYear: world.victoryOutcome.achievedYear,
          winnerDynastyId: world.victoryOutcome.winnerDynastyId,
          continuedFreePlay: world.victoryOutcome.continuedFreePlay,
          standings: world.victoryOutcome.standings.map((s) => ({ ...s })),
        }
      : null,
  };
}
