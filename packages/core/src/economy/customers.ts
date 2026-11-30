import type { Season } from "../time/clock";
import type { TravelState, Vec2, WorkshopKind } from "../nav/types";
import type { Dynasty } from "../world/types";
import type { Workshop, WorkshopPolicy } from "./workshops";

export type CustomerStratum = "folk" | "burghers" | "patricians" | "caravans";
export const CUSTOMER_STRATA: readonly CustomerStratum[] = ["folk", "burghers", "patricians", "caravans"];

export type CustomerState = "at_home" | "going_to_shop" | "returning_home";

export interface TownCustomer {
  readonly id: string;
  readonly name: string;
  readonly stratum: CustomerStratum;
  readonly homePlotId: string;
  /** Non-negative integer; part of the conserved world gold. */
  readonly purseGold: number;
  readonly position: Vec2;
  readonly travel: TravelState | null;
  readonly targetWorkshopId: string | null;
  readonly state: CustomerState;
  readonly cooldownUntilMinute: number;
}

/** Winter fevers and chills draw townsfolk to the apothecary. */
export const WINTER_APOTHECARY_BONUS = 1.5;

export interface StratumProfile {
  /** Price the stratum considers "fair" for a typical purchase. */
  readonly budgetGold: number;
  /** Hard ceiling: shops priced above this are never visited. */
  readonly maxPriceGold: number;
  /** How strongly price below budget attracts (folk are most price-sensitive). */
  readonly priceSensitivity: number;
  /** Weight of the owner's guildmark rank and the yard's quality stamp. */
  readonly guildmarkWeight: number;
  /** Attraction per production policy. */
  readonly policyAffinity: Readonly<Record<WorkshopPolicy, number>>;
  /** Pixels of walking that cost one point of attraction. */
  readonly distanceTolerancePx: number;
  /** Integer stipend received at dawn from the town treasury. */
  readonly dawnStipendGold: number;
  /** Mild per-craft preference. */
  readonly kindAffinity: Readonly<Partial<Record<WorkshopKind, number>>>;
}

export const STRATUM_PROFILES: Readonly<Record<CustomerStratum, StratumProfile>> = {
  folk: {
    budgetGold: 5,
    maxPriceGold: 9,
    priceSensitivity: 4,
    guildmarkWeight: 0.15,
    policyAffinity: { volume: 1.5, standard: 0.5, guildmark: -0.5 },
    distanceTolerancePx: 500,
    dawnStipendGold: 8,
    kindAffinity: { bakery: 1, farmstead: 1, brewery: 0.5, tavern: 1, pasture: 0.5, mine: 0.3 },
  },
  burghers: {
    budgetGold: 13,
    maxPriceGold: 24,
    priceSensitivity: 2,
    guildmarkWeight: 0.6,
    policyAffinity: { volume: 0.3, standard: 0.6, guildmark: 1 },
    distanceTolerancePx: 650,
    dawnStipendGold: 16,
    kindAffinity: { smithy: 0.8, weavery: 0.8, brewery: 0.5, apothecary: 0.8, tavern: 0.5 },
  },
  patricians: {
    budgetGold: 26,
    maxPriceGold: 48,
    priceSensitivity: 0.8,
    guildmarkWeight: 1.2,
    policyAffinity: { volume: -1.5, standard: 0.3, guildmark: 2.5 },
    distanceTolerancePx: 800,
    dawnStipendGold: 34,
    kindAffinity: { weavery: 1, trading_house: 1, smithy: 0.5, apothecary: 1 },
  },
  caravans: {
    budgetGold: 18,
    maxPriceGold: 34,
    priceSensitivity: 1.5,
    guildmarkWeight: 0.5,
    policyAffinity: { volume: 1, standard: 0.6, guildmark: 0.4 },
    distanceTolerancePx: 1400,
    dawnStipendGold: 24,
    kindAffinity: { trading_house: 1.5, brewery: 0.8, farmstead: 0.5, tavern: 1.2, mine: 0.6, pasture: 0.4 },
  },
};

/**
 * Transparent shop attraction score for a customer of `stratum` standing
 * `distancePx` away. Higher is better; `-Infinity` means "never visit".
 *
 * score = priceFairness * sensitivity
 *       + guildmarkWeight * (rank + qualityHint)
 *       + policyAffinity + kindAffinity
 *       + renown * 0.02
 *       - distancePx / distanceTolerance
 *       + winter apothecary bonus
 */
export function scoreShop(
  shop: Workshop,
  owner: Pick<Dynasty, "guildmarkRank" | "renown">,
  stratum: CustomerStratum,
  distancePx: number,
  season?: Season
): number {
  const p = STRATUM_PROFILES[stratum];
  if (shop.finishedStock <= 0) return -Infinity;
  if (!(shop.priceGold > 0) || shop.priceGold > p.maxPriceGold) return -Infinity;
  if (!Number.isFinite(distancePx) || distancePx < 0) return -Infinity;

  const priceFairness = (p.budgetGold - shop.priceGold) / p.budgetGold;
  const qualityHint = shop.policy === "guildmark" ? 1 : shop.policy === "volume" ? -0.5 : 0;
  const rankScore = p.guildmarkWeight * (owner.guildmarkRank + qualityHint);
  const wornPenalty = shop.visualState === "worn" ? 1 : 0;
  return (
    priceFairness * p.priceSensitivity +
    rankScore +
    p.policyAffinity[shop.policy] +
    (p.kindAffinity[shop.kind] ?? 0) +
    owner.renown * 0.02 -
    wornPenalty -
    distancePx / p.distanceTolerancePx +
    (season === "winter" && shop.kind === "apothecary" ? WINTER_APOTHECARY_BONUS : 0)
  );
}
