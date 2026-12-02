/** Sprint 04 town-politics commands (Magistrat, civic projects, Fair auctions, smart pacts), split from `commands.ts`. */
import type { ResolvedActor } from "../dynasty/houseSeats";
import { callFairAuction, placeAuctionBid } from "../economy/auctions";
import type { AnyCommand } from "../protocol/schemas";
import { contributeCivicProject } from "../politics/civicProjects";
import { castMagistratVote, enactTownDecree, setGateTariff, setWatchDistrict } from "../politics/magistrat";
import { runHouseAction } from "./houseVotes";
import { withdrawPactProposal } from "../politics/pacts";
import { fileCourtCase, inspectWorkshop, proposeWergild, respondWergild, voteCourtCase } from "../politics/court";
import { fundDistrictWatch, launchSyndicateOp, sellSmuggledGoods } from "../politics/syndicate";
import { humanSeatCount, VOTE_GOLD_THRESHOLD } from "../dynasty/houseSeats";
import { cancelBookScene, chooseSceneMove, joinBookScene, openBookScene } from "./scenes";
import type { WorldState } from "./types";

/** Already-validated command from a resolved actor; unknown or rejected commands return the SAME world. */
export function applyPoliticsCommand(world: WorldState, resolved: ResolvedActor, cmd: AnyCommand): WorldState {
  const actor = resolved.dynasty;
  switch (cmd.type) {
    case "castMagistratVote":
      return castMagistratVote(world, actor, cmd.officeId, cmd.candidateDynastyId);
    case "enactTownDecree":
      return enactTownDecree(world, actor, cmd.decree);
    case "setWatchDistrict":
      return setWatchDistrict(world, actor, cmd.district);
    case "setGateTariff":
      return setGateTariff(world, actor, cmd.tariff);
    case "contributeCivicProject":
      return contributeCivicProject(world, actor, cmd.pillar);
    case "callFairAuction":
      return callFairAuction(world, actor);
    case "placeAuctionBid":
      return placeAuctionBid(world, resolved, cmd.auctionId, cmd.bidGold);
    case "proposePact": {
      const { type: _type, ...terms } = cmd;
      return runHouseAction(world, actor.id, resolved.memberId, { kind: "proposePact", ...terms });
    }
    case "respondPact": {
      const pp = world.pactProposals.find((x) => x.id === cmd.proposalId);
      if (!pp || pp.targetDynastyId !== actor.id) return world;
      if (!cmd.accept) return withdrawPactProposal(world, pp.id);
      const pending = actor.houseVotes.some((v) => v.action.kind === "acceptPact" && v.action.proposalId === pp.id);
      return pending ? world : runHouseAction(world, actor.id, resolved.memberId, { kind: "acceptPact", proposalId: pp.id });
    }
    case "cancelPactProposal": {
      const pp = world.pactProposals.find((x) => x.id === cmd.proposalId);
      return pp && pp.proposerDynastyId === actor.id ? withdrawPactProposal(world, pp.id) : world;
    }
    case "launchSyndicateOp": {
      const { type: _type, ...order } = cmd;
      return launchSyndicateOp(world, actor, order);
    }
    case "fundDistrictWatch":
      return fundDistrictWatch(world, actor, cmd.district);
    case "sellSmuggledGoods":
      return sellSmuggledGoods(world, actor);
    case "inspectWorkshop":
      return inspectWorkshop(world, actor, cmd.workshopId);
    case "fileCourtCase":
      return fileCourtCase(world, actor, cmd.evidenceId);
    case "voteCourtCase":
      return voteCourtCase(world, actor, cmd.caseId, cmd.verdict);
    case "proposeWergild":
      // shortcut: a vote-sized wergild from a shared chest is refused; route it through a `HouseVoteAction` if needed.
      if (cmd.goldOffered >= VOTE_GOLD_THRESHOLD && humanSeatCount(world, actor.id) >= 2) return world;
      return proposeWergild(world, actor, cmd.vendettaId, cmd.goldOffered);
    case "respondWergild":
      return respondWergild(world, actor, cmd.proposalId, cmd.accept);
    case "openBookScene": {
      const { type: _type, ...order } = cmd;
      return openBookScene(world, resolved, order);
    }
    case "joinBookScene":
      return joinBookScene(world, resolved, cmd.sceneId, cmd.side, cmd.memberId);
    case "cancelBookScene":
      return cancelBookScene(world, resolved, cmd.sceneId);
    case "chooseSceneMove":
      return chooseSceneMove(world, resolved, cmd.sceneId, cmd.move, cmd.memberId);
    default:
      return world;
  }
}
