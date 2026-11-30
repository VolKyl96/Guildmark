import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";
import type { Season } from "../time/clock";

export type GoodId =
  | "grain"
  | "wool"
  | "ore"
  | "herbs"
  | "timber"
  | "bread"
  | "ale"
  | "tools"
  | "cloth"
  | "remedies";

export const GOOD_IDS: readonly GoodId[] = [
  "grain", "wool", "ore", "herbs", "timber", "bread", "ale", "tools", "cloth", "remedies",
];

export interface GoodDefinition {
  readonly id: GoodId;
  readonly name: Msg;
  readonly basePriceGold: number;
  readonly perishable: boolean;
  readonly seasonalMultiplier: Readonly<Record<Season, number>>;
}

type GoodRow = readonly [uk: string, en: string, price: number, perishable: boolean, spring: number, summer: number, autumn: number, winter: number];

const GOOD_ROWS: Readonly<Record<GoodId, GoodRow>> = {
  grain: ["Зерно", "Grain", 2, false, 1.15, 1.05, 0.8, 1.1],
  wool: ["Вовна", "Wool", 3, false, 0.85, 0.95, 1.05, 1.2],
  ore: ["Руда", "Ore", 4, false, 1, 0.95, 1, 1.1],
  herbs: ["Трави", "Herbs", 3, true, 0.9, 0.8, 1.1, 1.3],
  timber: ["Деревина", "Timber", 2, false, 1, 0.9, 1, 1.2],
  bread: ["Хліб", "Bread", 4, true, 1.05, 1, 0.9, 1.1],
  ale: ["Пиво", "Ale", 6, false, 1, 1.15, 1, 0.95],
  tools: ["Знаряддя", "Tools", 14, false, 1.15, 1, 1, 0.9],
  cloth: ["Сукно", "Cloth", 12, false, 0.95, 0.9, 1.05, 1.15],
  remedies: ["Ліки", "Remedies", 10, true, 1, 0.9, 1.05, 1.25],
};

export const GOOD_DEFS: Readonly<Record<GoodId, GoodDefinition>> = Object.fromEntries(
  GOOD_IDS.map((id) => {
    const r = GOOD_ROWS[id];
    return [id, { id, name: m(r[0], r[1]), basePriceGold: r[2], perishable: r[3], seasonalMultiplier: { spring: r[4], summer: r[5], autumn: r[6], winter: r[7] } }];
  })
) as Record<GoodId, GoodDefinition>;

/** Seasonal market price, a positive integer. */
export function goodSeasonalPrice(goodId: GoodId, season: Season): number {
  const g = GOOD_DEFS[goodId];
  return Math.max(1, Math.round(g.basePriceGold * g.seasonalMultiplier[season]));
}

export interface WorkshopRecipe {
  readonly inputGood: GoodId | null;
  readonly secondaryInputGood?: GoodId;
  readonly outputGood: GoodId;
  readonly secondaryGood?: GoodId;
}

/** Inputs cross guild lines: craftsmen and merchants depend on yeomen raw goods. */
export const WORKSHOP_RECIPES: Readonly<Record<WorkshopKind, WorkshopRecipe>> = {
  farmstead: { inputGood: null, outputGood: "grain" },
  pasture: { inputGood: null, outputGood: "wool", secondaryGood: "herbs" },
  mine: { inputGood: null, outputGood: "ore", secondaryGood: "timber" },
  bakery: { inputGood: "grain", outputGood: "bread" },
  smithy: { inputGood: "ore", outputGood: "tools" },
  weavery: { inputGood: "wool", outputGood: "cloth" },
  brewery: { inputGood: "grain", outputGood: "ale" },
  apothecary: { inputGood: "herbs", outputGood: "remedies" },
  tavern: { inputGood: "bread", secondaryInputGood: "ale", outputGood: "ale" },
  trading_house: { inputGood: "tools", secondaryInputGood: "cloth", outputGood: "tools" },
};
