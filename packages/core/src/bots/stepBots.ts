/**
 * Guild bot AI. Bots act ONLY through `applyPlayerCommand(world, bot.id, cmd, false)`: they never
 * write gold, stock or ranks, and never read `world.secret`, rival secret bags or the hidden disaster.
 */
import { hasCategory } from "../dynasty/health";
import { HOME_LEVEL_DEFS, nextRoomBuild } from "../dynasty/homestead";
import { canAdoptTradition, TRADITION_IDS } from "../dynasty/traditions";
import { DISTANT_CITIES, DISTANT_CITY_IDS, MAX_CARAVAN_UNITS } from "../economy/caravans";
import { canDispatchFreeCompany, FREE_COMPANY_CONTRACT_IDS, freeCompanyRewardGold } from "../economy/freeCompany";
import { isFreeHouse } from "../economy/freeman";
import { GUILD_ADULT_AGE, GUILD_IDS, GUILD_RANK_DEFS, type GuildRank } from "../economy/guilds";
import { canTradeSeasonally } from "../economy/market";
import { computeWorkshopMetrics, getSlotOptionsFor, type SlotIndex, type Workshop } from "../economy/workshops";
import { dist } from "../nav/spline";
import { guildVotingWeight } from "../politics/coalitions";
import { trustBetween } from "../politics/diplomacy";
import type { ClientCommand } from "../protocol/schemas";
import { DAY_START_MINUTE, minuteOfDay, seasonOf } from "../time/clock";
import { getTownGraph } from "../towns/registry";
import { ACTIVITY_REACH_PX } from "../world/activities";
import { applyPlayerCommand } from "../world/commands";
import { plotDoorway } from "../world/create";
import { workshopFoundingCost } from "../world/houseVotes";
import { caravanDispatchQuote, type CaravanOrder } from "../world/stepCaravans";
import type { ActivityKind, Dynasty, MemberPawn, WorldState } from "../world/types";
import { archetypeFor, type BotArchetype } from "./archetypes";
import { stepBotCourtship } from "./courtship";
import { runBotPolitics, stepBotPolitics } from "./politicsBot";

export const BOT_TURN_PERIOD_MINUTES = 60;
export const BOT_LAST_TURN_MINUTE = 21 * 60;
const REPAIR_HOME_BELOW = 75;
const REPAIR_YARD_WEAR = 60;
const SICK_HEALTH = 60;
/** Stand a little inside the activity reach so floating-point paths still count. */
const ARRIVE_PX = ACTIVITY_REACH_PX - 20;
const REPAIR_HEARTH_GOLD = 12;
/** Trust a bot needs before it backs a guildmate for Alderman. */
const BACK_ALLY_TRUST = 35;

/** Waking-hours schedule; houses are staggered by their table index (no secret involved). */
export function isBotTurn(minute: number, houseIndex: number): boolean {
  const mod = minuteOfDay(minute);
  return mod >= DAY_START_MINUTE && mod <= BOT_LAST_TURN_MINUTE && (mod + houseIndex * 13) % BOT_TURN_PERIOD_MINUTES === 0;
}

/** Bots answer marriage charters and bid at a live blitz, then every bot house whose turn it is plays one turn. */
export function stepBots(world: WorldState): WorldState {
  let out = stepBotPolitics(stepBotCourtship(world));
  world.dynasties.forEach((d, i) => {
    if (d.isBot && isBotTurn(world.minute, i)) out = runBotTurn(out, d.id);
  });
  return out;
}

interface Turn {
  world: WorldState;
  readonly id: string;
  readonly a: BotArchetype;
}

const house = (t: Turn): Dynasty => t.world.dynasties.find((d) => d.id === t.id)!;
const spendable = (t: Turn): number => house(t).gold - t.a.goldReserve;
const ownYards = (t: Turn): Workshop[] => t.world.workshops.filter((w) => w.ownerDynastyId === t.id);

/** Applies `cmd` as the house; true when the town accepted it. */
function act(t: Turn, cmd: ClientCommand): boolean {
  const next = applyPlayerCommand(t.world, t.id, cmd, false);
  if (next === t.world) return false;
  t.world = next;
  return true;
}

function care(t: Turn): void {
  for (const mem of house(t).members) {
    if (mem.health < SICK_HEALTH || hasCategory(mem, ["illness", "injury"])) act(t, { type: "healMember", memberId: mem.id });
  }
}

function home(t: Turn): void {
  const h = house(t).homestead;
  if (h.homeCondition < REPAIR_HOME_BELOW) act(t, { type: "repairHome" });
  const season = seasonOf(t.world.minute);
  if (!h.winterCellarStocked && (season === "autumn" || season === "winter") && spendable(t) >= 36) {
    act(t, { type: "stockWinterCellar" });
  }
  // Wealth first goes into the trade; only a comfortable surplus builds the home.
  const next = house(t).homestead.level + 1;
  if (next <= 4 && spendable(t) >= HOME_LEVEL_DEFS[next as 2 | 3 | 4].upgradeCostGold + t.a.goldReserve) {
    act(t, { type: "upgradeHome" });
  }
  for (const roomId of t.a.roomPlan) {
    const build = nextRoomBuild(house(t).homestead, roomId);
    if (build && spendable(t) >= build.costGold + t.a.goldReserve) act(t, { type: "buildHomeRoom", roomId });
  }
}

function yards(t: Turn): void {
  for (const ws0 of ownYards(t)) {
    const policy = t.a.policies[ws0.kind];
    if (policy && ws0.policy !== policy) act(t, { type: "setPolicy", workshopId: ws0.id, policy });
    const ws1 = t.world.workshops.find((w) => w.id === ws0.id)!;
    const fair = Math.max(1, Math.round(computeWorkshopMetrics(ws1, house(t), t.world.townId).suggestedFairPriceGold * t.a.priceFactor));
    if (ws1.priceGold !== fair) act(t, { type: "setPrice", workshopId: ws1.id, priceGold: fair });
    for (const slotIndex of [0, 1, 2, 3] as const) {
      const ws = t.world.workshops.find((w) => w.id === ws0.id)!;
      if (ws.slots[slotIndex] !== null) continue;
      const key = t.a.slotFocus === "quality" ? "guildmarkBonus" : "throughputBonus";
      const options = [...getSlotOptionsFor(ws.kind, slotIndex as SlotIndex)].sort((x, y) => y[key] - x[key]);
      for (const o of options) {
        if (o.installCostGold <= spendable(t) && act(t, { type: "equipSlot", workshopId: ws.id, slotIndex, optionId: o.id })) break;
      }
    }
  }
  // Idle adults staff the least-staffed yard.
  const yardIds = ownYards(t).map((w) => w.id);
  if (yardIds.length === 0) return;
  for (const mem of house(t).members) {
    if (mem.ageYears < GUILD_ADULT_AGE || mem.assignedWorkshopId !== undefined) continue;
    const staff = (id: string) => house(t).members.filter((x) => x.assignedWorkshopId === id).length;
    const target = [...yardIds].sort((x, y) => staff(x) - staff(y))[0];
    act(t, { type: "assignMember", memberId: mem.id, workshopId: target });
  }
}

function trade(t: Turn): void {
  if (!canTradeSeasonally(house(t), t.world.workshops)) return;
  for (const o of t.a.seasonalOrders) {
    if (!house(t).seasonalOrders.some((x) => x.goodId === o.goodId)) act(t, { type: "setSeasonalOrder", ...o });
  }
  if (!t.a.sendsCaravans || t.world.caravans.some((c) => c.ownerDynastyId === t.id)) return;
  const tradingHouse = ownYards(t).find((w) => w.kind === "trading_house");
  if (!tradingHouse) return;
  let best: { order: CaravanOrder; profit: number } | null = null;
  for (const cityId of DISTANT_CITY_IDS) {
    const city = DISTANT_CITIES[cityId];
    for (const cargoGood of city.dearExports) {
      // A cart is charged for every unit, so it only loads what the exchange really holds.
      const units = Math.min(MAX_CARAVAN_UNITS, t.world.market.stocks[cargoGood] - 2);
      if (units < 3) continue;
      const order: CaravanOrder = { tradingHouseId: tradingHouse.id, cityId, cargoGood, units, armedGuard: city.banditRisk >= 0.2 };
      const quote = caravanDispatchQuote(t.world, house(t), order);
      if (!quote || quote.expectedNetProfitGold <= 0 || quote.totalOutlayGold > spendable(t)) continue;
      if (!best || quote.expectedNetProfitGold > best.profit) best = { order, profit: quote.expectedNetProfitGold };
    }
  }
  if (best) act(t, { type: "dispatchCaravan", ...best.order });
}

function expand(t: Turn): void {
  const kind = t.a.expandKind;
  if (!kind || spendable(t) < workshopFoundingCost(t.world, house(t), kind) + t.a.goldReserve * 2) return;
  const plot = getTownGraph(t.world.townId).plots.find((p) => p.kind === "workshop" && !t.world.workshops.some((w) => w.plotId === p.id));
  if (plot) act(t, { type: "foundWorkshop", plotId: plot.id, kind });
}

/** House traditions as soon as renown allows, and the season's best-paid Free Company contract. */
function civic(t: Turn): void {
  for (const traditionId of TRADITION_IDS) {
    if (canAdoptTradition(house(t), traditionId)) act(t, { type: "adoptTradition", traditionId });
  }
  if (!canDispatchFreeCompany(t.world, house(t))) return;
  const pay = (id: (typeof FREE_COMPANY_CONTRACT_IDS)[number]) => freeCompanyRewardGold(t.world, id);
  const contractId = [...FREE_COMPANY_CONTRACT_IDS].sort((x, y) => pay(y) - pay(x))[0];
  act(t, { type: "dispatchFreeCompany", contractId });
}

/** Back the most renowned trusted guildmate who outshines the house, else itself; an Alderman enacts its statute. */
function guilds(t: Turn): void {
  for (const guildId of GUILD_IDS) {
    const me = house(t);
    if (guildVotingWeight(me, guildId) <= 0) continue;
    const ally = t.world.dynasties
      .filter((d) => d.id !== me.id && d.renown > me.renown && guildVotingWeight(d, guildId) > 0)
      .filter((d) => trustBetween(t.world, me.id, d.id) >= BACK_ALLY_TRUST)
      .sort((x, y) => y.renown - x.renown || (x.id < y.id ? -1 : 1))[0];
    act(t, { type: "castGuildVote", guildId, candidateDynastyId: ally?.id ?? me.id });
    const statute = t.a.preferredStatute;
    const c = t.world.coalitions[guildId];
    if (statute && c.aldermanDynastyId === me.id && c.statute !== statute) act(t, { type: "enactGuildStatute", guildId, statute });
  }
}

/** At the place: start the deed. Elsewhere: walk there (the next turn starts it). */
function goDo(t: Turn, pawn: MemberPawn, plotId: string, kind: ActivityKind, targetWorkshopId?: string): void {
  const door = plotDoorway(plotId, t.world.townId);
  if (dist(pawn.position, door) > ARRIVE_PX) {
    act(t, { type: "moveHero", memberId: pawn.memberId, target: door });
    return;
  }
  act(t, { type: "startHeroTask", memberId: pawn.memberId, kind, ...(targetWorkshopId ? { targetWorkshopId } : {}) });
}

const STREET_PLACES: Partial<Record<ActivityKind, string>> = {
  watch_patrol: "plot_magistrat",
  town_errand: "plot_magistrat",
  forage_herbs: "plot_east_pasture",
};

function deeds(t: Turn): void {
  for (const pawn of house(t).pawns) {
    const mem = house(t).members.find((x) => x.id === pawn.memberId)!;
    const now = house(t).pawns.find((p) => p.memberId === pawn.memberId)!;
    if (now.activeTask || now.travel || mem.energy < 1) continue;
    const worn = ownYards(t).find((w) => w.wear >= REPAIR_YARD_WEAR && w.rawStock >= 1);
    if (worn && spendable(t) >= REPAIR_HEARTH_GOLD) {
      act(t, { type: "startHeroTask", memberId: mem.id, kind: "repair_hearth", targetWorkshopId: worn.id });
      continue;
    }
    // Schooling the kin: sit the guild exam once the trade experience is there.
    const next = mem.guild !== null && mem.guildRank < 3 ? GUILD_RANK_DEFS[(mem.guildRank + 1) as GuildRank] : null;
    if (next && mem.ageYears >= GUILD_ADULT_AGE && mem.tradeXp >= next.requiredTradeXp && spendable(t) >= next.examCostGold) {
      goDo(t, now, "plot_guildhall", "guild_exam");
      continue;
    }
    // Street work sends one representative at a time and leans on private hired shifts when the town chest runs low.
    if (t.a.streetWork.length === 0 || !isFreeHouse(t.world, t.id) || mem.energy * 3 <= mem.maxEnergy * 2) continue;
    if (house(t).pawns.some((p) => p.activeTask)) break;
    const slot = Math.floor(t.world.minute / BOT_TURN_PERIOD_MINUTES) + house(t).pawns.indexOf(now);
    const kind = t.world.townTreasuryGold < 500 ? "hired_shift" : t.a.streetWork[slot % t.a.streetWork.length];
    if (kind === "hired_shift") {
      const yard = t.world.workshops
        .filter((w) => w.ownerDynastyId !== t.id)
        .sort((x, y) => dist(now.position, plotDoorway(x.plotId, t.world.townId)) - dist(now.position, plotDoorway(y.plotId, t.world.townId)))[0];
      if (yard) goDo(t, now, yard.plotId, kind, yard.id);
    } else if (STREET_PLACES[kind]) goDo(t, now, STREET_PLACES[kind], kind);
  }
}

/** One turn of a house played by its archetype (bots, or the AI-driven player in `balance:sim`). */
export function runBotTurn(world: WorldState, dynastyId: string, archetype?: BotArchetype): WorldState {
  const d = world.dynasties.find((x) => x.id === dynastyId);
  if (!d) return world;
  const t: Turn = { world, id: d.id, a: archetype ?? archetypeFor(d) };
  care(t);
  home(t);
  yards(t);
  trade(t);
  expand(t);
  civic(t);
  guilds(t);
  deeds(t);
  return runBotPolitics(t.world, t.id);
}
