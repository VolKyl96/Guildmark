import type { Dynasty } from "../world/types";
import { WORN_THRESHOLD, type Workshop, type WorkshopMetrics } from "./workshops";

export const MAX_GUILDMARK_RANK = 5;
export const GUILDMARK_HONOR_PER_RANK = 100;
export const HONOR_PER_SALE = 4;
export const HONOR_PER_MASTER_SALE = 8;
export const HONOR_MASTER_LINEAGE_BONUS = 2;
export const HONOR_WORN_SALE_PENALTY = 5;
export const HONOR_BROKEN_PACT_PENALTY = 25;
export const HONOR_AFTER_DEMOTION = 60;
export const GUILDMARK_PROMOTION_RENOWN = 6;
export const GUILDMARK_STAMP_THRESHOLD = 4.5;

export function gainHonor(d: Dynasty, amount: number): Dynasty {
  const honor = d.guildmarkHonor + amount;
  if (honor >= GUILDMARK_HONOR_PER_RANK && d.guildmarkRank < MAX_GUILDMARK_RANK) {
    return {
      ...d,
      guildmarkRank: d.guildmarkRank + 1,
      guildmarkHonor: honor - GUILDMARK_HONOR_PER_RANK,
      renown: d.renown + GUILDMARK_PROMOTION_RENOWN,
    };
  }
  return { ...d, guildmarkHonor: Math.min(GUILDMARK_HONOR_PER_RANK, honor) };
}

/** Honor below zero costs a rank (never below I). */
export function loseGuildmarkHonor(d: Dynasty, amount: number): Dynasty {
  const honor = d.guildmarkHonor - amount;
  return honor < 0 && d.guildmarkRank > 1
    ? { ...d, guildmarkRank: d.guildmarkRank - 1, guildmarkHonor: HONOR_AFTER_DEMOTION }
    : { ...d, guildmarkHonor: Math.max(0, honor) };
}

/** Applies one counter sale of `workshop` (its state at the moment of sale) to its owner. */
export function recordSaleGuildmarkProgress(
  dynasty: Dynasty,
  workshop: Workshop,
  metrics: WorkshopMetrics,
  /** Extra honor on qualifying sales (a guild Hallmark Feast). */
  bonusHonor = 0
): Dynasty {
  if (workshop.wear >= WORN_THRESHOLD) return loseGuildmarkHonor(dynasty, HONOR_WORN_SALE_PENALTY);
  if (workshop.policy !== "guildmark" && metrics.qualityStamp < GUILDMARK_STAMP_THRESHOLD) return dynasty;
  const masterLed = dynasty.members.some((x) => x.role === "master" && x.assignedWorkshopId === workshop.id);
  const lineage = dynasty.traditions.includes("master_lineage") ? HONOR_MASTER_LINEAGE_BONUS : 0;
  return gainHonor(dynasty, (masterLed ? HONOR_PER_MASTER_SALE : HONOR_PER_SALE) + lineage + bonusHonor);
}
