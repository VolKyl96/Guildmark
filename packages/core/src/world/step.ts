import { MAX_WEAR } from "../economy/workshops";
import { advanceTravel } from "../nav/pathfinder";
import { DAY_START_MINUTE, MINUTES_PER_DAY, minuteOfDay } from "../time/clock";
import { KRONBURG_TOWN } from "../towns/kronburg";
import { rollSeasonDisaster, seasonIndexOf } from "./disaster";
import { plotDistrict } from "./routes";
import { payDawnStipends, stepCustomers, stepWorkshops } from "./stepEconomy";
import { completeDueHeroTasks } from "./tasks";
import type { Dynasty, WorldState } from "./types";

export const GATE_TOLL_GOLD = 2;
export const MAX_STEP_MINUTES = MINUTES_PER_DAY;

const GATE_TOLL_IDS = new Set(KRONBURG_TOWN.triggers.filter((t) => t.type === "gate_toll").map((t) => t.id));

/** Hero walking + gate tolls (dynasty -> treasury when affordable). */
function stepHeroes(world: WorldState): WorldState {
  let treasury = world.townTreasuryGold;
  let changed = false;
  const dynasties = world.dynasties.map((d): Dynasty => {
    const travel0 = d.hero.travel;
    if (!travel0) return d;
    changed = true;
    const travel = advanceTravel(travel0, 1, undefined, KRONBURG_TOWN.triggers);
    let gold = d.gold;
    const before = new Set(travel0.passedTriggers);
    for (const id of travel.passedTriggers) {
      if (!before.has(id) && GATE_TOLL_IDS.has(id) && gold >= GATE_TOLL_GOLD) {
        gold -= GATE_TOLL_GOLD;
        treasury += GATE_TOLL_GOLD;
      }
    }
    return {
      ...d,
      gold,
      hero: { ...d.hero, position: travel.position, travel: travel.done ? null : travel },
    };
  });
  return changed ? { ...world, townTreasuryGold: treasury, dynasties } : world;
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

function stepOneMinute(world0: WorldState): WorldState {
  let world: WorldState = { ...world0, minute: world0.minute + 1 };
  if (minuteOfDay(world.minute) === DAY_START_MINUTE) world = payDawnStipends(world);
  world = completeDueHeroTasks(world);
  world = stepHeroes(world);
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
