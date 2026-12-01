/** One public theme per chronicle year, rolled from the host secret at each new year. Moves no gold. */
import type { CustomerStratum } from "../economy/customers";
import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";
import { hiddenRoll } from "../rng/prng";
import type { Season } from "../time/clock";

export const YEAR_THEME_IDS = [
  "grand_fair_year",
  "three_frosts_winter",
  "royal_muster",
  "bountiful_harvest",
  "pilgrim_jubilee",
] as const;
export type YearThemeId = (typeof YEAR_THEME_IDS)[number];

export interface YearThemeDefinition {
  readonly id: YearThemeId;
  readonly name: Msg;
  readonly desc: Msg;
}

export const YEAR_THEME_DEFS: Readonly<Record<YearThemeId, YearThemeDefinition>> = {
  grand_fair_year: {
    id: "grand_fair_year",
    name: m("Великий Ярмарковий Рік", "Grand Fair Year"),
    desc: m("Каравани щедріші й охочіше купують у місті.", "Caravans carry fuller purses and buy eagerly in town."),
  },
  three_frosts_winter: {
    id: "three_frosts_winter",
    name: m("Зима Трьох Морозів", "Winter of Three Frosts"),
    desc: m("Восени й узимку шукають ліків і хліба; дахи зношуються швидше.", "Autumn and winter crave remedies and bread; roofs wear faster."),
  },
  royal_muster: {
    id: "royal_muster",
    name: m("Королівський Огляд", "Royal Muster"),
    desc: m("Міщани й патриції скуповують зброю та сукно.", "Burghers and patricians buy up arms and cloth."),
  },
  bountiful_harvest: {
    id: "bountiful_harvest",
    name: m("Рік Щедрого Колосу", "Bountiful Harvest"),
    desc: m("Хутори й пасовища дають більше з кожної партії.", "Farmsteads and pastures yield more from every batch."),
  },
  pilgrim_jubilee: {
    id: "pilgrim_jubilee",
    name: m("Паломницький Ювілей", "Pilgrim Jubilee"),
    desc: m("Прочани заповнюють корчми й пекарні; молитва в соборі славніша.", "Pilgrims fill taverns and bakeries; cathedral prayer earns more renown."),
  },
};

/** Secret-keyed: clients cannot foresee next year's theme. */
export function rollYearTheme(secret: number, chronicleYear: number): YearThemeId {
  return YEAR_THEME_IDS[Math.floor(hiddenRoll(secret, `yearTheme:${chronicleYear}`) * YEAR_THEME_IDS.length)];
}

/** Extra shop attraction for one stratum and craft under the year's theme. */
export function yearThemeAttraction(
  theme: YearThemeId | undefined,
  stratum: CustomerStratum,
  kind: WorkshopKind,
  season: Season | undefined
): number {
  switch (theme) {
    case "grand_fair_year":
      return stratum === "caravans" ? 0.8 : 0;
    case "three_frosts_winter":
      return (season === "autumn" || season === "winter") && (kind === "apothecary" || kind === "bakery") ? 1 : 0;
    case "royal_muster":
      return (stratum === "burghers" || stratum === "patricians") && (kind === "smithy" || kind === "weavery") ? 1.2 : 0;
    case "pilgrim_jubilee":
      return kind === "tavern" || kind === "bakery" ? 1 : 0;
    default:
      return 0;
  }
}

export const GRAND_FAIR_CARAVAN_STIPEND_GOLD = 4;
export const THREE_FROSTS_WINTER_DECAY = 4;
export const PILGRIM_PRAYER_RENOWN = 2;
