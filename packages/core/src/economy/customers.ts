import type { Season } from "../time/clock";
import type { TravelState, Vec2, WorkshopKind } from "../nav/types";
import { OPEN_CRAFT_BURGHER_ATTRACTION, type GuildStatuteId } from "../politics/coalitions";
import type { Dynasty } from "../world/types";
import { yearThemeAttraction, type YearThemeId } from "../world/yearThemes";
import { resolveSignatureWare, SIGNATURE_WARE_DEFS } from "./guildmark";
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
/** `signature_wares` lifts the patricians' hard price ceiling at Guildmark IV–V. */
export const SIGNATURE_PRICE_CEILING = 4;
/** Attraction lost with burghers and patricians per active trade boycott against the owner, capped. */
export const BOYCOTT_PENALTY = 1.2;
export const MAX_BOYCOTT_PENALTY = 2.4;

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

export interface AttractionBreakdown {
  readonly price: number;
  readonly guildmark: number;
  readonly policy: number;
  readonly kind: number;
  readonly renown: number;
  readonly season: number;
  /** Penalties are zero or negative, so the terms sum to the total. */
  readonly wearPenalty: number;
  readonly distancePenalty: number;
  /** Active trade boycotts against the owner turn burghers and patricians away. */
  readonly boycott: number;
}

export interface ShopAttraction {
  /** `-Infinity` means "never visit". */
  readonly totalScore: number;
  readonly visits: boolean;
  readonly breakdown: AttractionBreakdown;
  /** The blocker when never visited, else the largest of price, guildmark and distance. */
  readonly dominantReason: "price" | "guildmark" | "distance" | "stock" | "over_budget";
}

const NO_TERMS: AttractionBreakdown = {
  price: 0, guildmark: 0, policy: 0, kind: 0, renown: 0, season: 0, wearPenalty: 0, distancePenalty: 0, boycott: 0,
};

/** Why a customer of `stratum` standing `distancePx` away would (or would not) pick `shop`. */
export function explainShopAttraction(
  shop: Workshop,
  owner: Pick<Dynasty, "guildmarkRank" | "renown"> &
    Partial<Pick<Dynasty, "id" | "traditions" | "members" | "signatureWare">>,
  stratum: CustomerStratum,
  distancePx: number,
  season?: Season,
  yearTheme?: YearThemeId,
  /** Statute of the shop's guild. */
  statute?: GuildStatuteId,
  /** Active `trade_boycott` pacts aimed at the owner. */
  boycotts = 0,
  /** Host-only: Guildmark rank of the house a counterfeit mark impersonates (0 = honest yard). */
  impersonatedRank = 0
): ShopAttraction {
  const p = STRATUM_PROFILES[stratum];
  const never = (dominantReason: ShopAttraction["dominantReason"]): ShopAttraction => ({
    totalScore: -Infinity, visits: false, breakdown: NO_TERMS, dominantReason,
  });
  const traditions = owner.traditions ?? [];
  // A counterfeit mark steals the impersonated house's standing until an inspection exposes it.
  const rank = Math.max(owner.guildmarkRank, impersonatedRank);
  const signature = stratum === "patricians" && rank >= 4 && traditions.includes("signature_wares");
  const sigWareId = stratum === "patricians" ? resolveSignatureWare({ ...owner, guildmarkRank: rank }, [shop]) : null;
  const sigWare = sigWareId && SIGNATURE_WARE_DEFS[sigWareId].workshopKinds.includes(shop.kind) ? SIGNATURE_WARE_DEFS[sigWareId] : null;
  const fair = (stratum === "folk" || stratum === "burghers") && traditions.includes("fair_measure");
  const extraCeiling = (signature ? SIGNATURE_PRICE_CEILING : 0) + (sigWare ? sigWare.patricianCeilingBonus : 0);
  if (shop.finishedStock <= 0) return never("stock");
  if (!(shop.priceGold > 0) || shop.priceGold > p.maxPriceGold + extraCeiling) {
    return never("over_budget");
  }
  if (!Number.isFinite(distancePx) || distancePx < 0) return never("distance");

  const qualityHint = shop.policy === "guildmark" ? 1 : shop.policy === "volume" ? -0.5 : 0;
  const breakdown: AttractionBreakdown = {
    price: ((p.budgetGold - shop.priceGold) / p.budgetGold) * p.priceSensitivity + (fair ? 0.4 : 0),
    guildmark: p.guildmarkWeight * (rank + qualityHint) + (signature ? 1.2 : 0) + (sigWare ? sigWare.patricianPullBonus : 0),
    policy: p.policyAffinity[shop.policy],
    kind: (p.kindAffinity[shop.kind] ?? 0) + (statute === "open_craft" && stratum === "burghers" ? OPEN_CRAFT_BURGHER_ATTRACTION : 0),
    renown: owner.renown * 0.02,
    season:
      (season === "winter" && shop.kind === "apothecary" ? WINTER_APOTHECARY_BONUS : 0) +
      yearThemeAttraction(yearTheme, stratum, shop.kind, season),
    wearPenalty: shop.visualState === "worn" ? -1 : 0,
    distancePenalty: -distancePx / p.distanceTolerancePx,
    boycott: stratum === "burghers" || stratum === "patricians" ? -Math.min(MAX_BOYCOTT_PENALTY, BOYCOTT_PENALTY * boycotts) : 0,
  };
  const ranked = [
    ["price", breakdown.price],
    ["guildmark", breakdown.guildmark],
    ["distance", breakdown.distancePenalty],
  ] as const;
  return {
    totalScore: Object.values(breakdown).reduce((sum, v) => sum + v, 0),
    visits: true,
    breakdown,
    dominantReason: ranked.reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a))[0],
  };
}

/** Higher is better; `-Infinity` means "never visit". The terms are in `explainShopAttraction`. */
export function scoreShop(...args: Parameters<typeof explainShopAttraction>): number {
  return explainShopAttraction(...args).totalScore;
}
