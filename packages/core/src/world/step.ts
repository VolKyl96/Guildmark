import { stepBots } from "../bots/stepBots";
import { stepDawnHealth } from "../dynasty/health";
import { fluxShielded, hasSoundYard, homeComfortFactor, stepCellarDawn, stepHomeDawn, stepHomeSeason } from "../dynasty/homestead";
import { awardEarnedHeirlooms } from "../dynasty/heirlooms";
import { withPawns } from "../dynasty/houseSeats";
import { stepYearLifecycle } from "../dynasty/lifecycle";
import { expireMarriageProposals } from "../dynasty/marriage";
import { stepAuction } from "../economy/auctions";
import { stepCellarSeason } from "../economy/cellars";
import { executeSeasonalOrders, spoilMerchantStock } from "../economy/market";
import { MAX_WEAR } from "../economy/workshops";
import { advanceTravel, DEFAULT_WALK_SPEED_PX_PER_MIN } from "../nav/pathfinder";
import { chronicleYearOf, DAY_START_MINUTE, MINUTES_PER_DAY, minuteOfDay, yearOf } from "../time/clock";
import { getTownGraph } from "../towns/registry";
import { stepCivicSeason } from "../politics/civicProjects";
import {
  activeDecree,
  FIRE_CISTERNS_DAMAGE,
  heroGateToll,
  PAVED_HIGHWAYS_SPEED,
  payMagistratStipends,
  stepMagistratSeason,
  stepOpenGates,
} from "../politics/magistrat";
import { rollSeasonDisaster, seasonIndexOf } from "./disaster";
import { plotDistrict } from "./routes";
import { stepCaravans } from "./stepCaravans";
import { stepPactDeadlines, stepSupplyCarts } from "./stepSupplyCarts";
import { expirePactProposals } from "../politics/pacts";
import { payDawnStipends, stepCustomers, stepDawnTithes, stepWorkshops } from "./stepEconomy";
import { expireHouseVotes } from "./houseVotes";
import { expireOutskirtsEncounters } from "./encounters";
import { completeDueHeroTasks } from "./tasks";
import type { Dynasty, WorldState } from "./types";
import { rollYearTheme } from "./yearThemes";
import { recordYearFolio } from "./yearFolio";
import { stepCourt } from "../politics/court";
import { stepSyndicate } from "../politics/syndicate";
import { stepScenes } from "./scenes";
import { stepVictory } from "./victory";

/** Hero gate toll under the default `"normal"` tariff (see `heroGateToll`). */
export const GATE_TOLL_GOLD = 2;
/** Gate toll for a house of the Sealed Word under the default tariff. */
export const SEALED_WORD_TOLL_GOLD = 1;
export const SWIFT_STABLE_SPEED = 1.2;
export const LEASE_DAWN_RENT_GOLD = 8;
export const CIVIC_PILLAR_RENT_GOLD = 3;
export const MAX_STEP_MINUTES = MINUTES_PER_DAY;

/** Pawn walking + gate tolls under the customs tariff (seat pocket first, else house chest -> treasury when affordable). */
function stepHeroes(world: WorldState): WorldState {
  const town = getTownGraph(world.townId);
  const gateTollIds = new Set(town.triggers.filter((t) => t.type === "gate_toll").map((t) => t.id));
  const paved = activeDecree(world) === "paved_highways" ? PAVED_HIGHWAYS_SPEED : 1;
  let treasury = world.townTreasuryGold;
  let seats = world.tableSeats;
  let changed = false;
  const dynasties = world.dynasties.map((d): Dynasty => {
    if (!d.pawns.some((p) => p.travel)) return d;
    changed = true;
    let gold = d.gold;
    const toll = heroGateToll(world, d);
    const speed = DEFAULT_WALK_SPEED_PX_PER_MIN * paved * (hasSoundYard(d.homestead, "swift_stable") ? SWIFT_STABLE_SPEED : 1);
    const pawns = d.pawns.map((p) => {
      const travel0 = p.travel;
      if (!travel0) return p;
      const travel = advanceTravel(travel0, 1, speed, town.triggers);
      const before = new Set(travel0.passedTriggers);
      for (const id of travel.passedTriggers) {
        if (before.has(id) || !gateTollIds.has(id)) continue;
        const si = seats.findIndex((s) => s.dynastyId === d.id && s.memberId === p.memberId);
        if (si >= 0 && seats[si].pocketGold >= toll) {
          seats = seats.map((s, i) => (i === si ? { ...s, pocketGold: s.pocketGold - toll } : s));
          treasury += toll;
        } else if (gold >= toll) {
          gold -= toll;
          treasury += toll;
        }
      }
      return { ...p, position: travel.position, travel: travel.done ? null : travel };
    });
    return withPawns({ ...d, gold }, pawns);
  });
  return changed ? { ...world, townTreasuryGold: treasury, tableSeats: seats, dynasties } : world;
}

/** Strikes the secret seasonal disaster at its minute; rolls the next one each new season. */
function stepDisaster(world: WorldState): WorldState {
  let out = world;
  const dis = out.unrevealedDisaster;
  if (!dis.revealed && out.minute >= dis.strikeMinute) {
    const kennels = new Set(out.dynasties.filter((d) => hasSoundYard(d.homestead, "watch_kennel")).map((d) => d.id));
    const cisterns = activeDecree(out) === "fire_cisterns" ? FIRE_CISTERNS_DAMAGE : 1;
    const workshops = out.workshops.map((w) => {
      if (plotDistrict(w.plotId, out.townId) !== dis.targetDistrict) return w;
      // A sound watch kennel halves fire and frost wear on its house's yards.
      // Fire Cisterns (decree) halve wear and flood losses town-wide.
      const guard = (kennels.has(w.ownerDynastyId) ? 0.5 : 1) * cisterns;
      if (dis.kind === "fire") return { ...w, wear: Math.min(MAX_WEAR, w.wear + 25 * guard) };
      if (dis.kind === "flood") return { ...w, rawStock: w.rawStock - Math.floor(w.rawStock * 0.5 * cisterns) };
      return { ...w, progressMinutes: 0, wear: Math.min(MAX_WEAR, w.wear + 10 * guard) };
    });
    out = { ...out, workshops, unrevealedDisaster: { ...dis, revealed: true } };
  }
  const season = seasonIndexOf(out.minute);
  const disSeason = Number(out.unrevealedDisaster.id.split(":")[1]);
  if (out.unrevealedDisaster.revealed && season > disSeason) {
    out = { ...out, unrevealedDisaster: rollSeasonDisaster(out.secret, season, out.townId) };
  }
  return out;
}

/** Dawn rent for every leased former manor: treasury -> house chest, capped by the treasury. */
export function payLeaseRents(world: WorldState): WorldState {
  if (!world.dynasties.some((d) => d.homestead.leasedPlotIds.length > 0)) return world;
  let treasury = world.townTreasuryGold;
  const dynasties = world.dynasties.map((d) => {
    const perPlot = LEASE_DAWN_RENT_GOLD + (d.traditions.includes("civic_pillar") ? CIVIC_PILLAR_RENT_GOLD : 0);
    const rent = Math.min(treasury, perPlot * d.homestead.leasedPlotIds.length);
    if (rent <= 0) return d;
    treasury -= rent;
    return { ...d, gold: d.gold + rent };
  });
  return { ...world, townTreasuryGold: treasury, dynasties };
}

function stepDawn(world: WorldState): WorldState {
  const paid = payMagistratStipends(payDawnStipends(stepDawnTithes(world)));
  const stocked = executeSeasonalOrders(stepCellarDawn(payLeaseRents(stepOpenGates(paid))));
  const comfort = new Map(stocked.dynasties.map((d) => [d.id, homeComfortFactor(d.homestead)]));
  return awardEarnedHeirlooms(stepHomeDawn(stepDawnHealth(stocked, (id) => comfort.get(id) ?? 1, fluxShielded)));
}

function stepOneMinute(world0: WorldState): WorldState {
  let world: WorldState = { ...world0, minute: world0.minute + 1 };
  if (yearOf(world.minute) > yearOf(world0.minute)) {
    world = recordYearFolio(world0, world);
    world = { ...stepYearLifecycle(world), yearTheme: rollYearTheme(world.secret, chronicleYearOf(world.minute)) };
  }
  if (seasonIndexOf(world.minute) > seasonIndexOf(world0.minute)) {
    world = stepCellarSeason(spoilMerchantStock(stepHomeSeason(world)));
    world = stepCivicSeason(stepMagistratSeason(world), seasonIndexOf(world.minute));
    world = { ...world, districtWatches: [] };
  }
  if (minuteOfDay(world.minute) === DAY_START_MINUTE) world = stepDawn(world);
  world = expireHouseVotes(world);
  world = expireMarriageProposals(world);
  world = expirePactProposals(world);
  world = expireOutskirtsEncounters(world);
  world = completeDueHeroTasks(world);
  world = stepBots(world);
  world = stepHeroes(world);
  world = stepCaravans(world);
  world = stepSyndicate(world);
  world = stepCourt(world);
  world = stepPactDeadlines(world0, stepSupplyCarts(world));
  world = stepWorkshops(world);
  world = stepCustomers(world);
  world = stepDisaster(world);
  world = stepAuction(world);
  world = stepScenes(world);
  world = stepVictory(world0, world);
  return world;
}

/**
 * Pure, deterministic world advance by `deltaMinutes` whole minutes (clamped to 0..1440).
 * Conserves `totalWorldGold` exactly.
 */
export function stepWorld(world: WorldState, deltaMinutes = 1): WorldState {
  const n = Number.isFinite(deltaMinutes) ? Math.max(0, Math.min(MAX_STEP_MINUTES, Math.floor(deltaMinutes))) : 0;
  let out = world;
  for (let i = 0; i < n; i++) out = stepOneMinute(out);
  return out;
}
