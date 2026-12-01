import { m, type Msg } from "../i18n/types";
import type { WorldState } from "../world/types";

export type CivicRank = 0 | 1 | 2 | 3;
export const CIVIC_RANKS: readonly CivicRank[] = [0, 1, 2, 3];
export const MAX_SERVICE_POINTS = 300;

export interface CivicRankDefinition {
  readonly rank: CivicRank;
  readonly name: Msg;
  readonly requiredServicePoints: number;
  /** Renown awarded on reaching the rank while the house is free. */
  readonly promotionRenown: number;
  /** Nominal civic pay of the rank; activity formulas in `world/activities.ts` carry their own per-rank steps. */
  readonly payBonusGold: number;
}

function civic(
  rank: CivicRank,
  name: Msg,
  requiredServicePoints: number,
  promotionRenown: number,
  payBonusGold: number
): CivicRankDefinition {
  return { rank, name, requiredServicePoints, promotionRenown, payBonusGold };
}

export const CIVIC_RANK_DEFS: Readonly<Record<CivicRank, CivicRankDefinition>> = {
  0: civic(0, m("Містянин", "Townsfolk"), 0, 0, 0),
  1: civic(1, m("Добрий сусід", "Good Neighbour"), 40, 8, 3),
  2: civic(2, m("Шанований міщанин", "Honoured Burgher"), 110, 16, 6),
  3: civic(3, m("Старійшина громади", "Elder of the Commons"), 220, 28, 10),
};

/** A house is free while it owns no commercial workshop. */
export function isFreeHouse(world: Pick<WorldState, "workshops">, dynastyId: string): boolean {
  return !world.workshops.some((w) => w.ownerDynastyId === dynastyId);
}

export function deriveCivicRank(servicePoints: number): CivicRank {
  let best: CivicRank = 0;
  for (const r of CIVIC_RANKS) if (servicePoints >= CIVIC_RANK_DEFS[r].requiredServicePoints) best = r;
  return best;
}

/** Adds service points; a free house also earns the renown of every newly reached rank. */
export function grantServicePoints(world: WorldState, dynastyId: string, points: number): WorldState {
  const add = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  if (add === 0 || !world.dynasties.some((d) => d.id === dynastyId)) return world;
  const free = isFreeHouse(world, dynastyId);
  return {
    ...world,
    dynasties: world.dynasties.map((d) => {
      if (d.id !== dynastyId) return d;
      const servicePoints = Math.min(MAX_SERVICE_POINTS, d.servicePoints + add);
      const civicRank = deriveCivicRank(servicePoints);
      let renown = d.renown;
      if (free) {
        for (const r of CIVIC_RANKS) {
          if (r > d.civicRank && r <= civicRank) renown += CIVIC_RANK_DEFS[r].promotionRenown;
        }
      }
      return { ...d, servicePoints, civicRank, renown };
    }),
  };
}
