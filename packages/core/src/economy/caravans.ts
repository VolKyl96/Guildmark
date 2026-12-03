import { m, type Msg } from "../i18n/types";
import type { TravelState, Vec2 } from "../nav/types";
import type { Season } from "../time/clock";
import { GOOD_DEFS, type GoodId, type OverseasGoodId } from "./goods";
import { SIGNATURE_WARE_DEFS, type SignatureWareId } from "./guildmark";
import { marketBuyPriceGold, type TownMarketState } from "./market";
import { tariffCaravanToll, type GateTariffId } from "../politics/magistrat";

export type DistantCityId = "sonnvik" | "silbergrat" | "dreifurt" | "kaiserstadt";
export const DISTANT_CITY_IDS = ["sonnvik", "silbergrat", "dreifurt", "kaiserstadt"] as const;

export interface DistantCityDefinition {
  readonly id: DistantCityId;
  readonly name: Msg;
  readonly daysAbroad: number;
  readonly dearExports: readonly GoodId[];
  readonly cheapImport: GoodId;
  readonly returnCargo: OverseasGoodId;
  readonly returnCargoUnits: number;
  readonly exportMultiplier: number;
  readonly otherMultiplier: number;
  /** Chance that an unarmed caravan is ambushed. */
  readonly banditRisk: number;
  readonly guardCostGold: number;
  readonly minGuildmarkRank: number;
  readonly renownBonus: number;
}

export const DISTANT_CITIES: Readonly<Record<DistantCityId, DistantCityDefinition>> = {
  sonnvik: {
    id: "sonnvik",
    name: m("Зоннвік — Морський порт", "Sonnvik Sea Port"),
    daysAbroad: 2, dearExports: ["grain", "ale", "timber"], cheapImport: "herbs",
    returnCargo: "spices", returnCargoUnits: 2,
    exportMultiplier: 1.55, otherMultiplier: 1.1, banditRisk: 0.15, guardCostGold: 12, minGuildmarkRank: 1, renownBonus: 1,
  },
  silbergrat: {
    id: "silbergrat",
    name: m("Зільберґрат — Гірнича твердиня", "Silbergrat Mountain Hold"),
    daysAbroad: 3, dearExports: ["bread", "cloth", "remedies"], cheapImport: "ore",
    returnCargo: "mountain_root", returnCargoUnits: 2,
    exportMultiplier: 1.65, otherMultiplier: 1.15, banditRisk: 0.22, guardCostGold: 16, minGuildmarkRank: 1, renownBonus: 2,
  },
  dreifurt: {
    id: "dreifurt",
    name: m("Драйфурт — Вольний ярмарок", "Dreifurt Free Fair"),
    daysAbroad: 2, dearExports: ["tools", "ale", "remedies"], cheapImport: "wool",
    returnCargo: "carmine", returnCargoUnits: 2,
    exportMultiplier: 1.55, otherMultiplier: 1.15, banditRisk: 0.16, guardCostGold: 14, minGuildmarkRank: 1, renownBonus: 1,
  },
  kaiserstadt: {
    id: "kaiserstadt",
    name: m("Кайзерштадт — Столичний двір", "Kaiserstadt Imperial Court"),
    daysAbroad: 4, dearExports: ["tools", "cloth", "ale", "remedies"], cheapImport: "remedies",
    returnCargo: "spices", returnCargoUnits: 3,
    exportMultiplier: 2.0, otherMultiplier: 1.25, banditRisk: 0.4, guardCostGold: 26, minGuildmarkRank: 2, renownBonus: 6,
  },
};

export const MAX_CARAVAN_UNITS = 12;
export const CARAVAN_GATE_TOLL_GOLD = 6;
/** Share of the payout lost to bandits. */
export const CARAVAN_AMBUSH_LOSS = 0.65;
export const CARAVAN_IMPORT_UNITS = 2;

export const CARAVAN_PHASES = ["departing_to_gate", "abroad", "returning_from_gate"] as const;
export type CaravanPhase = (typeof CARAVAN_PHASES)[number];

export interface CaravanExpedition {
  readonly id: string;
  readonly ownerDynastyId: string;
  readonly tradingHouseId: string;
  readonly cityId: DistantCityId;
  readonly cargoGood: GoodId;
  readonly units: number;
  readonly armedGuard: boolean;
  readonly phase: CaravanPhase;
  readonly position: Vec2;
  readonly travel: TravelState | null;
  readonly abroadRemainingMinutes: number;
  /** Held until the cart crosses the Imperial Gate; part of `totalWorldGold`. */
  readonly tollEscrowGold: number;
  /** Reserved from the town treasury at dispatch; part of `totalWorldGold`. */
  readonly payoutEscrowGold: number;
  readonly ambushed: boolean;
}

export interface CaravanSpreadInput {
  readonly market: TownMarketState;
  readonly season: Season;
  readonly cityId: DistantCityId;
  readonly cargoGood: GoodId;
  readonly units: number;
  readonly armedGuard: boolean;
  readonly guildmarkRank: number;
  readonly discountPct?: number;
  /** Customs tariff of the Magistrat (default `"normal"`). */
  readonly gateTariff?: GateTariffId;
  /** Riding in a `caravan_convoy` pact halves the armed guard's hire. */
  readonly convoy?: boolean;
  /** Signature House Ware of the exporting house (Rank IV–V). */
  readonly signatureWare?: SignatureWareId | null;
}

export interface CaravanSpreadQuote {
  readonly cargoCostGold: number;
  readonly freightGold: number;
  readonly gateTollGold: number;
  readonly guardGold: number;
  readonly totalOutlayGold: number;
  readonly grossRevenueGold: number;
  /** Before bandits. */
  readonly expectedNetProfitGold: number;
}

export function quoteCaravanSpread(q: CaravanSpreadInput): CaravanSpreadQuote {
  const city = DISTANT_CITIES[q.cityId];
  const cargoCostGold = Math.max(
    1,
    Math.round(q.units * marketBuyPriceGold(q.market, q.cargoGood, q.season) * (1 - (q.discountPct ?? 0) / 100))
  );
  const freightGold = 4 + city.daysAbroad * 2;
  const guardGold = q.armedGuard ? (q.convoy ? Math.floor(city.guardCostGold / 2) : city.guardCostGold) : 0;
  const gateTollGold = tariffCaravanToll(CARAVAN_GATE_TOLL_GOLD, q.gateTariff);
  const totalOutlayGold = cargoCostGold + freightGold + gateTollGold + guardGold;
  const sig = q.signatureWare && Object.hasOwn(SIGNATURE_WARE_DEFS, q.signatureWare) ? SIGNATURE_WARE_DEFS[q.signatureWare] : null;
  const sigBonus = sig && sig.exportGood === q.cargoGood ? sig.exportMultiplierBonus : 0;
  const mult = (city.dearExports.includes(q.cargoGood) ? city.exportMultiplier : city.otherMultiplier) + sigBonus;
  const grossRevenueGold = Math.max(
    1,
    Math.round(q.units * GOOD_DEFS[q.cargoGood].basePriceGold * mult * (1 + (q.guildmarkRank - 1) * 0.08))
  );
  return {
    cargoCostGold,
    freightGold,
    gateTollGold,
    guardGold,
    totalOutlayGold,
    grossRevenueGold,
    expectedNetProfitGold: grossRevenueGold - totalOutlayGold,
  };
}
