import { repairCostGold, cherishMember, WINTER_CELLAR_COST_GOLD, type HomesteadState } from "../dynasty/homestead";
import { seatOfMember, setSeatPocket } from "../dynasty/houseSeats";
import { seasonOf } from "../time/clock";
import type { Dynasty, WorldState } from "./types";

/** Small household spend (pocket first, else house chest) to the treasury, then the new homestead. */
function payForHome(
  world: WorldState,
  actor: Dynasty,
  callerMemberId: string,
  cost: number,
  homestead: HomesteadState,
  members = actor.members
): WorldState {
  const seat = seatOfMember(world, actor.id, callerMemberId);
  const pocket = seat !== null && seat.pocketGold >= cost ? seat : null;
  if (!pocket && actor.gold < cost) return world;
  const paid = pocket ? setSeatPocket(world, pocket.seatId, pocket.pocketGold - cost) : world;
  const next: Dynasty = { ...actor, gold: pocket ? actor.gold : actor.gold - cost, homestead, members };
  return {
    ...paid,
    townTreasuryGold: paid.townTreasuryGold + cost,
    dynasties: paid.dynasties.map((d) => (d.id === next.id ? next : d)),
  };
}

export function repairHome(world: WorldState, actor: Dynasty, callerMemberId: string): WorldState {
  const home = actor.homestead;
  if (home.homeCondition >= 100) return world;
  return payForHome(world, actor, callerMemberId, repairCostGold(home), { ...home, homeCondition: 100 });
}

export function stockWinterCellar(world: WorldState, actor: Dynasty, callerMemberId: string): WorldState {
  const season = seasonOf(world.minute);
  const home = actor.homestead;
  if (home.winterCellarStocked || (season !== "autumn" && season !== "winter")) return world;
  const members = actor.members.map((x) => cherishMember(x, home, world.minute));
  return payForHome(world, actor, callerMemberId, WINTER_CELLAR_COST_GOLD, { ...home, winterCellarStocked: true }, members);
}
