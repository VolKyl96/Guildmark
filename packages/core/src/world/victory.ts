import { HOME_LEVEL_DEFS, HOMESTEAD_YARD_DEFS, type HomeLevel } from "../dynasty/homestead";
import { getSlotOptionById } from "../economy/workshops";
import { chronicleYearOf, yearOf } from "../time/clock";
import type { Dynasty, WorldState } from "./types";

const WORKSHOP_BASE_FOUNDING_GOLD = 120;

export const VICTORY_MODES = ["chronicle_years", "ascendancy_race", "endless"] as const;
export type VictoryMode = (typeof VICTORY_MODES)[number];

export const CHRONICLE_YEAR_OPTIONS = [3, 5] as const;
export type ChronicleYearsTarget = (typeof CHRONICLE_YEAR_OPTIONS)[number];

export const DEFAULT_ASCENDANCY_RENOWN = 150;
export const DEFAULT_ASCENDANCY_NET_WORTH_GOLD = 2500;

export interface VictoryRule {
  readonly mode: VictoryMode;
  /** Finished chronicle years for `"chronicle_years"` (default `3`). */
  readonly targetYears?: ChronicleYearsTarget;
  /** Target renown threshold for `"ascendancy_race"` (default `150`). */
  readonly targetRenown?: number;
  /** Target net worth gold threshold for `"ascendancy_race"` (default `2500`). */
  readonly targetNetWorthGold?: number;
}

export const DEFAULT_VICTORY_RULE: VictoryRule = { mode: "endless" };

export interface VictoryStanding {
  readonly dynastyId: string;
  readonly renown: number;
  readonly liquidGold: number;
  readonly workshopsGold: number;
  readonly homesteadGold: number;
  readonly netWorthGold: number;
  readonly grandeurScore: number;
}

export interface VictoryOutcome {
  readonly mode: Exclude<VictoryMode, "endless">;
  readonly achievedAtMinute: number;
  readonly achievedYear: number;
  readonly winnerDynastyId: string;
  readonly standings: readonly VictoryStanding[];
  /** True after the player/host clicks "Continue free play" on the Victory Folio. */
  readonly continuedFreePlay: boolean;
}

function cumulativeHomeLevelGold(level: HomeLevel): number {
  let sum = 0;
  for (let lv = 2 as HomeLevel; lv <= level; lv = (lv + 1) as HomeLevel) {
    sum += HOME_LEVEL_DEFS[lv].upgradeCostGold;
  }
  return sum;
}

export interface StandingWorldLike {
  readonly workshops: ReadonlyArray<{
    readonly ownerDynastyId: string;
    readonly kind: WorldState["workshops"][number]["kind"];
    readonly slots: readonly (string | null)[];
  }>;
  readonly tableSeats?: ReadonlyArray<{
    readonly dynastyId: string;
    readonly pocketGold: number | null;
  }>;
}

export type StandingDynastyLike = Pick<
  Dynasty,
  "id" | "gold" | "renown" | "homestead" | "heirlooms" | "traditions"
>;

/**
 * Single transparent Grandeur & Net Worth formula shared identically by guild magnates
 * and workshop-less `freeman` houses: every coin in chest, pockets, homestead, leases,
 * or workshops counts 1:1 toward net worth, combined with Renown, Heirlooms, and Traditions.
 */
export function computeHouseStanding(world: StandingWorldLike, d: StandingDynastyLike): VictoryStanding {
  const pocketGold = (world.tableSeats ?? [])
    .filter((s) => s.dynastyId === d.id)
    .reduce((acc, s) => acc + (s.pocketGold ?? 0), 0);
  const liquidGold = d.gold + pocketGold;

  let workshopsGold = 0;
  for (const w of world.workshops) {
    if (w.ownerDynastyId !== d.id) continue;
    workshopsGold += WORKSHOP_BASE_FOUNDING_GOLD;
    for (const slotId of w.slots) {
      if (!slotId) continue;
      const opt = getSlotOptionById(slotId);
      if (opt && opt.workshopKind === w.kind) workshopsGold += opt.installCostGold;
    }
  }

  let roomsGold = 0;
  for (const r of d.homestead.rooms) roomsGold += r.tier * 55;
  let yardsGold = 0;
  for (const y of d.homestead.yardUpgrades) {
    if (Object.hasOwn(HOMESTEAD_YARD_DEFS, y)) yardsGold += HOMESTEAD_YARD_DEFS[y].costGold;
  }
  const leasesGold = d.homestead.leasedPlotIds.length * 140;
  const homesteadGold = cumulativeHomeLevelGold(d.homestead.level) + roomsGold + yardsGold + leasesGold;

  const netWorthGold = liquidGold + workshopsGold + homesteadGold;
  const grandeurScore =
    d.renown * 4 + Math.floor(netWorthGold / 10) + d.heirlooms.length * 25 + d.traditions.length * 12;

  return {
    dynastyId: d.id,
    renown: d.renown,
    liquidGold,
    workshopsGold,
    homesteadGold,
    netWorthGold,
    grandeurScore,
  };
}

export function computeTableStandings(
  world: StandingWorldLike & { readonly dynasties: readonly StandingDynastyLike[] }
): VictoryStanding[] {
  return world.dynasties
    .map((d) => computeHouseStanding(world, d))
    .sort(
      (a, b) =>
        b.grandeurScore - a.grandeurScore ||
        b.renown - a.renown ||
        b.netWorthGold - a.netWorthGold ||
        (a.dynastyId < b.dynastyId ? -1 : a.dynastyId > b.dynastyId ? 1 : 0)
    );
}

/** Evaluates table victory conditions at the end of a minute; seals `victoryOutcome` at most once. */
export function stepVictory(world0: WorldState, world: WorldState): WorldState {
  const rule = world.victoryRule;
  if (rule.mode === "endless" || world.victoryOutcome !== null) return world;

  if (rule.mode === "chronicle_years") {
    const targetYears = rule.targetYears ?? 3;
    const prevYear = yearOf(world0.minute);
    const curYear = yearOf(world.minute);
    if (curYear <= prevYear || prevYear < targetYears) return world;
    const standings = computeTableStandings(world);
    const winner = standings[0];
    if (!winner) return world;
    return {
      ...world,
      pace: 0,
      victoryOutcome: {
        mode: "chronicle_years",
        achievedAtMinute: world.minute,
        achievedYear: chronicleYearOf(world0.minute),
        winnerDynastyId: winner.dynastyId,
        standings,
        continuedFreePlay: false,
      },
    };
  }

  const targetRenown = rule.targetRenown ?? DEFAULT_ASCENDANCY_RENOWN;
  const targetWorth = rule.targetNetWorthGold ?? DEFAULT_ASCENDANCY_NET_WORTH_GOLD;
  const standings = computeTableStandings(world);
  const qualified = standings.filter((s) => s.renown >= targetRenown && s.netWorthGold >= targetWorth);
  if (qualified.length === 0) return world;
  return {
    ...world,
    pace: 0,
    victoryOutcome: {
      mode: "ascendancy_race",
      achievedAtMinute: world.minute,
      achievedYear: chronicleYearOf(world.minute),
      winnerDynastyId: qualified[0].dynastyId,
      standings,
      continuedFreePlay: false,
    },
  };
}

/** Marks the chronicle victory acknowledged so free play continues indefinitely. */
export function continueAfterVictory(world: WorldState): WorldState {
  if (!world.victoryOutcome || world.victoryOutcome.continuedFreePlay) return world;
  return {
    ...world,
    pace: world.pace === 0 ? 1 : world.pace,
    victoryOutcome: { ...world.victoryOutcome, continuedFreePlay: true },
  };
}
