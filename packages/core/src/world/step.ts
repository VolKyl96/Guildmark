import { stepBots } from "../bots/stepBots";
import { stepDawnHealth } from "../dynasty/health";
import { homeComfortFactor, stepCellarDawn, stepHomeDawn, stepHomeSeason } from "../dynasty/homestead";
import { awardEarnedHeirlooms } from "../dynasty/heirlooms";
import { withPawns } from "../dynasty/houseSeats";
import { stepYearLifecycle } from "../dynasty/lifecycle";
import { expireMarriageProposals } from "../dynasty/marriage";
import { executeSeasonalOrders, spoilMerchantStock } from "../economy/market";
import { MAX_WEAR } from "../economy/workshops";
import { advanceTravel } from "../nav/pathfinder";
import { DAY_START_MINUTE, MINUTES_PER_DAY, minuteOfDay, yearOf } from "../time/clock";
import { KRONBURG_TOWN } from "../towns/kronburg";
import { rollSeasonDisaster, seasonIndexOf } from "./disaster";
import { plotDistrict } from "./routes";
import { stepCaravans } from "./stepCaravans";
import { payDawnStipends, stepCustomers, stepDawnTithes, stepWorkshops } from "./stepEconomy";
import { expireHouseVotes } from "./houseVotes";
import { completeDueHeroTasks } from "./tasks";
import type { Dynasty, WorldState } from "./types";

export const GATE_TOLL_GOLD = 2;
export const MAX_STEP_MINUTES = MINUTES_PER_DAY;

const GATE_TOLL_IDS = new Set(KRONBURG_TOWN.triggers.filter((t) => t.type === "gate_toll").map((t) => t.id));

/** Pawn walking + gate tolls (seat pocket first, else house chest -> treasury when affordable). */
function stepHeroes(world: WorldState): WorldState {
  let treasury = world.townTreasuryGold;
  let seats = world.tableSeats;
  let changed = false;
  const dynasties = world.dynasties.map((d): Dynasty => {
    if (!d.pawns.some((p) => p.travel)) return d;
    changed = true;
    let gold = d.gold;
    const pawns = d.pawns.map((p) => {
      const travel0 = p.travel;
      if (!travel0) return p;
      const travel = advanceTravel(travel0, 1, undefined, KRONBURG_TOWN.triggers);
      const before = new Set(travel0.passedTriggers);
      for (const id of travel.passedTriggers) {
        if (before.has(id) || !GATE_TOLL_IDS.has(id)) continue;
        const si = seats.findIndex((s) => s.dynastyId === d.id && s.memberId === p.memberId);
        if (si >= 0 && seats[si].pocketGold >= GATE_TOLL_GOLD) {
          seats = seats.map((s, i) => (i === si ? { ...s, pocketGold: s.pocketGold - GATE_TOLL_GOLD } : s));
          treasury += GATE_TOLL_GOLD;
        } else if (gold >= GATE_TOLL_GOLD) {
          gold -= GATE_TOLL_GOLD;
          treasury += GATE_TOLL_GOLD;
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
    const workshops = out.workshops.map((w) => {
      if (plotDistrict(w.plotId) !== dis.targetDistrict) return w;
      if (dis.kind === "fire") return { ...w, wear: Math.min(MAX_WEAR, w.wear + 25) };
      if (dis.kind === "flood") return { ...w, rawStock: Math.floor(w.rawStock / 2) };
      return { ...w, progressMinutes: 0, wear: Math.min(MAX_WEAR, w.wear + 10) };
    });
    out = { ...out, workshops, unrevealedDisaster: { ...dis, revealed: true } };
  }
  const season = seasonIndexOf(out.minute);
  const disSeason = Number(out.unrevealedDisaster.id.split(":")[1]);
  if (out.unrevealedDisaster.revealed && season > disSeason) {
    out = { ...out, unrevealedDisaster: rollSeasonDisaster(out.secret, season) };
  }
  return out;
}

function stepDawn(world: WorldState): WorldState {
  const stocked = executeSeasonalOrders(stepCellarDawn(payDawnStipends(stepDawnTithes(world))));
  const comfort = new Map(stocked.dynasties.map((d) => [d.id, homeComfortFactor(d.homestead)]));
  return awardEarnedHeirlooms(stepHomeDawn(stepDawnHealth(stocked, (id) => comfort.get(id) ?? 1)));
}

function stepOneMinute(world0: WorldState): WorldState {
  let world: WorldState = { ...world0, minute: world0.minute + 1 };
  if (yearOf(world.minute) > yearOf(world0.minute)) world = stepYearLifecycle(world);
  if (seasonIndexOf(world.minute) > seasonIndexOf(world0.minute)) world = spoilMerchantStock(stepHomeSeason(world));
  if (minuteOfDay(world.minute) === DAY_START_MINUTE) world = stepDawn(world);
  world = expireHouseVotes(world);
  world = expireMarriageProposals(world);
  world = completeDueHeroTasks(world);
  world = stepBots(world);
  world = stepHeroes(world);
  world = stepCaravans(world);
  world = stepWorkshops(world);
  world = stepCustomers(world);
  world = stepDisaster(world);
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
