import type { DistrictId } from "../nav/types";
import { hiddenRoll } from "../rng/prng";
import { DAYS_PER_SEASON, MINUTES_PER_DAY, SEASONS } from "../time/clock";
import type { DisasterKind, UnrevealedDisaster } from "./types";

const DISTRICTS: readonly DistrictId[] = ["upper_terrace", "mill_valley", "market_suburb", "outskirts"];
const KINDS: readonly DisasterKind[] = ["fire", "flood", "frost"];
export const SEASON_MINUTES = DAYS_PER_SEASON * MINUTES_PER_DAY;

function pickHidden<T>(secret: number, scope: string, items: readonly T[]): T {
  return items[Math.floor(hiddenRoll(secret, scope) * items.length)];
}

/**
 * Secret-keyed disaster roll for absolute season index `seasonIndex` (0-based).
 * Mixes `world.secret` so clients can never pre-compute it.
 * Strikes on day 2 or 3 of the season between 10:00 and 20:00.
 */
export function rollSeasonDisaster(secret: number, seasonIndex: number): UnrevealedDisaster {
  const scope = `disaster:${seasonIndex}`;
  const dayOffset = 1 + Math.floor(hiddenRoll(secret, `${scope}:day`) * 2);
  const minuteOffset = 600 + Math.floor(hiddenRoll(secret, `${scope}:minute`) * 600);
  return {
    id: `disaster:${seasonIndex}`,
    season: SEASONS[seasonIndex % SEASONS.length],
    kind: pickHidden(secret, `${scope}:kind`, KINDS),
    targetDistrict: pickHidden(secret, `${scope}:district`, DISTRICTS),
    strikeMinute: seasonIndex * SEASON_MINUTES + dayOffset * MINUTES_PER_DAY + minuteOffset,
    revealed: false,
  };
}

export function seasonIndexOf(worldMinute: number): number {
  return Math.floor(Math.max(0, worldMinute) / SEASON_MINUTES);
}
