/** Sprint 04 town-politics commands (Magistrat, civic projects, Fair auctions), split from `commands.ts`. */
import type { ResolvedActor } from "../dynasty/houseSeats";
import { callFairAuction, placeAuctionBid } from "../economy/auctions";
import type { AnyCommand } from "../protocol/schemas";
import { contributeCivicProject } from "../politics/civicProjects";
import { castMagistratVote, enactTownDecree, setGateTariff, setWatchDistrict } from "../politics/magistrat";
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
    default:
      return world;
  }
}
