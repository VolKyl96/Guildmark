import { memberWorkEfficiency } from "../dynasty/health";
import { HEIRLOOM_BONUS, hasHeirloom } from "../dynasty/heirlooms";
import type { Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";
import { isWorkshopShiftMinute } from "../time/clock";
import { getTownProfile, type TownId } from "../towns/registry";
import type { Dynasty } from "../world/types";
import { guildOfWorkshop } from "./guilds";
import { getSlotOptionById, type YardSlotOption } from "./slotCatalog";

export * from "./slotCatalog";

export type WorkshopPolicy = "volume" | "standard" | "guildmark";
export type YardVisualState = "working" | "starved_input" | "full_output" | "worn";

export const WORKSHOP_KINDS: readonly WorkshopKind[] = [
  "bakery",
  "smithy",
  "brewery",
  "weavery",
  "trading_house",
  "farmstead",
  "pasture",
  "mine",
  "tavern",
  "apothecary",
];
export const WORKSHOP_POLICIES: readonly WorkshopPolicy[] = ["volume", "standard", "guildmark"];

export interface Workshop {
  readonly id: string;
  readonly plotId: string;
  readonly kind: WorkshopKind;
  readonly ownerDynastyId: string;
  readonly name: Msg;
  readonly slots: readonly [string | null, string | null, string | null, string | null];
  readonly policy: WorkshopPolicy;
  /** Positive integer counter price. */
  readonly priceGold: number;
  readonly rawStock: number;
  readonly maxRawStock: number;
  readonly finishedStock: number;
  readonly maxFinishedStock: number;
  readonly progressMinutes: number;
  /** 0..100 */
  readonly wear: number;
  readonly visualState: YardVisualState;
  readonly lastSaleMinute: number | null;
  readonly lastSaleAmountGold: number;
  /** Host-only: rival house whose Guildmark this yard secretly counterfeits (`forge_guildmark`). */
  readonly counterfeitTargetDynastyId?: string;
}

export interface WorkshopKindProfile {
  readonly batchMinutes: number;
  readonly outputUnits: number;
  readonly basePriceGold: number;
}

export const WORKSHOP_KIND_PROFILES: Readonly<Record<WorkshopKind, WorkshopKindProfile>> = {
  bakery: { batchMinutes: 45, outputUnits: 3, basePriceGold: 4 },
  smithy: { batchMinutes: 90, outputUnits: 1, basePriceGold: 14 },
  brewery: { batchMinutes: 120, outputUnits: 3, basePriceGold: 6 },
  weavery: { batchMinutes: 80, outputUnits: 1, basePriceGold: 12 },
  trading_house: { batchMinutes: 60, outputUnits: 2, basePriceGold: 16 },
  farmstead: { batchMinutes: 100, outputUnits: 4, basePriceGold: 5 },
  pasture: { batchMinutes: 110, outputUnits: 3, basePriceGold: 5 },
  mine: { batchMinutes: 120, outputUnits: 2, basePriceGold: 7 },
  tavern: { batchMinutes: 50, outputUnits: 3, basePriceGold: 7 },
  apothecary: { batchMinutes: 90, outputUnits: 1, basePriceGold: 13 },
};

const POLICY_BATCH_FACTOR: Readonly<Record<WorkshopPolicy, number>> = {
  volume: 0.8,
  standard: 1,
  guildmark: 1.35,
};
const POLICY_OUTPUT_DELTA: Readonly<Record<WorkshopPolicy, number>> = {
  volume: 1,
  standard: 0,
  guildmark: 0,
};
const POLICY_QUALITY_DELTA: Readonly<Record<WorkshopPolicy, number>> = {
  volume: -1,
  standard: 0,
  guildmark: 2,
};
const POLICY_PRICE_FACTOR: Readonly<Record<WorkshopPolicy, number>> = {
  volume: 0.85,
  standard: 1,
  guildmark: 1.4,
};

export const WORN_THRESHOLD = 80;
export const MAX_WEAR = 100;

export interface WorkshopMetrics {
  /** Effective minutes per batch (always >= 5). */
  readonly batchMinutes: number;
  /** Finished units per completed batch (integer >= 1). */
  readonly outputUnits: number;
  /** Quality stamp score in [0, 10]. */
  readonly qualityStamp: number;
  /** Suggested fair counter price (integer >= 1). */
  readonly suggestedFairPriceGold: number;
  /** Probability in [0, 0.5] that a batch spares its raw input. */
  readonly inputSaveChance: number;
  /** Wear added per completed batch. */
  readonly wearPerBatch: number;
}

export function installedSlotOptions(workshop: Workshop): readonly YardSlotOption[] {
  const out: YardSlotOption[] = [];
  for (const id of workshop.slots) {
    if (id === null) continue;
    const opt = getSlotOptionById(id);
    if (opt && opt.workshopKind === workshop.kind) out.push(opt);
  }
  return out;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function computeWorkshopMetrics(
  workshop: Workshop,
  ownerDynasty: Pick<Dynasty, "members" | "traditions" | "guildmarkRank"> & Partial<Pick<Dynasty, "heirlooms">>,
  townId: TownId = "kronburg"
): WorkshopMetrics {
  const profile = WORKSHOP_KIND_PROFILES[workshop.kind];
  const opts = installedSlotOptions(workshop);
  let throughput = 0;
  let gmBonus = 0;
  let save = 0;
  for (const o of opts) {
    throughput += o.throughputBonus;
    gmBonus += o.guildmarkBonus;
    save += o.inputSaveChance;
  }

  const assigned = ownerDynasty.members.filter((mem) => mem.assignedWorkshopId === workshop.id);
  const hasTrait = (t: string) => assigned.some((mem) => mem.traits.some((x) => x === t));
  const traitQuality = hasTrait("golden_hands") ? 1 : 0;
  const traitPrice = hasTrait("keen_merchant") ? 1.1 : 1;
  const traditionQuality = ownerDynasty.traditions.includes("steel_stamp") ? 1 : 0;
  const town = getTownProfile(townId);
  const brook =
    ownerDynasty.traditions.includes("brook_guild") &&
    town.graph.plots.find((p) => p.id === workshop.plotId)?.district === town.waterCraftDistrict;
  const heirloomQuality =
    (hasHeirloom(ownerDynasty, "guildmark_matrix") ? HEIRLOOM_BONUS.matrixQuality : 0) +
    (hasHeirloom(ownerDynasty, "first_master_hammer") && guildOfWorkshop(workshop.kind) === "craftsmen"
      ? HEIRLOOM_BONUS.hammerQuality
      : 0);

  // Average health efficiency of the assigned masters; exactly 1 when healthy or unstaffed.
  const efficiency = assigned.length
    ? assigned.reduce((sum, mem) => sum + memberWorkEfficiency(mem), 0) / assigned.length
    : 1;

  const wornFactor = workshop.wear >= WORN_THRESHOLD ? 1.5 : 1;
  const batchMinutes = Math.max(
    5,
    (profile.batchMinutes * POLICY_BATCH_FACTOR[workshop.policy] * wornFactor) / ((1 + throughput) * efficiency)
  );
  const outputUnits = Math.max(1, profile.outputUnits + POLICY_OUTPUT_DELTA[workshop.policy]);
  const qualityStamp = clamp(
    1 +
      ownerDynasty.guildmarkRank * 0.5 +
      POLICY_QUALITY_DELTA[workshop.policy] +
      gmBonus +
      traitQuality +
      traditionQuality +
      heirloomQuality -
      (workshop.wear >= WORN_THRESHOLD ? 1 : 0),
    0,
    10
  );
  const suggestedFairPriceGold = Math.max(
    1,
    Math.round(
      profile.basePriceGold * (1 + 0.08 * qualityStamp) * POLICY_PRICE_FACTOR[workshop.policy] * traitPrice
    )
  );
  return {
    batchMinutes,
    outputUnits,
    qualityStamp,
    suggestedFairPriceGold,
    inputSaveChance: clamp(save, 0, 0.5),
    wearPerBatch: (hasTrait("iron_will") ? 0.5 : 1) * (brook ? 0.85 : 1),
  };
}

export function deriveYardVisualState(workshop: Workshop, worldMinute: number): YardVisualState {
  if (workshop.wear >= WORN_THRESHOLD) return "worn";
  if (workshop.finishedStock >= workshop.maxFinishedStock) return "full_output";
  // During the shift a yard holding only a partial raw unit cannot start a batch.
  if (workshop.rawStock <= 0 || (isWorkshopShiftMinute(worldMinute) && workshop.rawStock < 1)) {
    return "starved_input";
  }
  return "working";
}
