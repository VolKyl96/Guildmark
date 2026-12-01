import type { RoomId } from "../dynasty/homestead";
import type { OriginId } from "../economy/guilds";
import type { SeasonalOrder } from "../economy/market";
import type { WorkshopPolicy } from "../economy/workshops";
import { m, type Msg } from "../i18n/types";
import type { GuildStatuteId } from "../politics/coalitions";
import type { WorkshopKind } from "../nav/types";
import type { ActivityKind, Dynasty } from "../world/types";

export type BotArchetypeId = "land_baron" | "proud_craftsman" | "merchant_speculator" | "apothecary_weaver" | "freeburgher";

export interface BotArchetype {
  readonly id: BotArchetypeId;
  readonly name: Msg;
  /** The house never spends its chest below this. */
  readonly goldReserve: number;
  /** Counter price relative to the yard's suggested fair price. */
  readonly priceFactor: number;
  /** Production policy it keeps per craft (others stay as they are). */
  readonly policies: Readonly<Partial<Record<WorkshopKind, WorkshopPolicy>>>;
  /** Which yard slot options it buys first. */
  readonly slotFocus: "quality" | "throughput";
  /** Home rooms in build order (rival pairs are skipped by the house rules). */
  readonly roomPlan: readonly RoomId[];
  /** Standing Wheel-of-Seasons orders (merchants with a trading house only). */
  readonly seasonalOrders: readonly SeasonalOrder[];
  readonly sendsCaravans: boolean;
  /** Founds this kind on a vacant lot when wealthy. */
  readonly expandKind?: WorkshopKind;
  /** Rotating paid street work of idle adults (the free house lives on it). */
  readonly streetWork: readonly ActivityKind[];
  /** Statute it enacts while sitting as a guild Alderman. */
  readonly preferredStatute?: GuildStatuteId;
}

export const BOT_ARCHETYPES: Readonly<Record<BotArchetypeId, BotArchetype>> = {
  land_baron: {
    id: "land_baron",
    preferredStatute: "joint_supply",
    policies: { farmstead: "volume", pasture: "volume", mine: "standard", bakery: "standard" },
    name: m("Земельний Барон", "Land Baron"),
    goldReserve: 60,
    priceFactor: 1,
    slotFocus: "throughput",
    roomPlan: ["kitchen", "chapel", "parlour", "great_hall"],
    seasonalOrders: [],
    sendsCaravans: false,
    streetWork: [],
  },
  proud_craftsman: {
    id: "proud_craftsman",
    preferredStatute: "hallmark_feast",
    policies: { smithy: "guildmark", weavery: "guildmark", brewery: "volume" },
    name: m("Гордий Цеховик", "Proud Craftsman"),
    goldReserve: 80,
    priceFactor: 1,
    slotFocus: "quality",
    roomPlan: ["study", "kitchen", "parlour", "great_hall"],
    seasonalOrders: [],
    sendsCaravans: false,
    streetWork: [],
  },
  merchant_speculator: {
    id: "merchant_speculator",
    preferredStatute: "competitor_quota",
    policies: { trading_house: "standard", tavern: "standard" },
    name: m("Купець-Спекулянт", "Merchant Speculator"),
    goldReserve: 60,
    priceFactor: 0.95,
    slotFocus: "throughput",
    roomPlan: ["study", "parlour", "kitchen", "great_hall"],
    seasonalOrders: [
      { goodId: "grain", buySeason: "autumn", sellSeason: "spring", targetUnits: 8 },
      { goodId: "wool", buySeason: "spring", sellSeason: "winter", targetUnits: 8 },
    ],
    sendsCaravans: true,
    streetWork: [],
  },
  apothecary_weaver: {
    id: "apothecary_weaver",
    preferredStatute: "open_craft",
    policies: { apothecary: "guildmark" },
    name: m("Господиня Аптеки", "Apothecary Matron"),
    goldReserve: 70,
    // Under the burghers' price ceiling, so burghers and patricians both visit her clinic.
    priceFactor: 0.7,
    slotFocus: "quality",
    roomPlan: ["chapel", "kitchen", "parlour", "great_hall"],
    seasonalOrders: [],
    sendsCaravans: false,
    expandKind: "apothecary",
    streetWork: [],
  },
  freeburgher: {
    id: "freeburgher",
    policies: {},
    name: m("Вільний Міщанин", "Freeburgher"),
    goldReserve: 30,
    priceFactor: 1,
    slotFocus: "throughput",
    roomPlan: ["kitchen", "chapel", "parlour", "great_hall"],
    seasonalOrders: [],
    sendsCaravans: false,
    streetWork: ["watch_patrol", "town_errand", "hired_shift", "forage_herbs"],
  },
};

/** The authored town houses; any other house plays its origin. */
const HOUSE_ARCHETYPES: Readonly<Record<string, BotArchetypeId>> = {
  dyn_holtz: "land_baron",
  dyn_bruno: "proud_craftsman",
  dyn_goldscale: "merchant_speculator",
  dyn_raven: "apothecary_weaver",
  dyn_erasmus: "freeburgher",
};

const ORIGIN_ARCHETYPES: Readonly<Record<OriginId, BotArchetypeId>> = {
  yeomen: "land_baron",
  craftsmen: "proud_craftsman",
  merchants: "merchant_speculator",
  noble: "freeburgher",
  freeman: "freeburgher",
};

export function archetypeFor(d: Pick<Dynasty, "id" | "origin">): BotArchetype {
  const id = Object.hasOwn(HOUSE_ARCHETYPES, d.id) ? HOUSE_ARCHETYPES[d.id] : ORIGIN_ARCHETYPES[d.origin];
  return BOT_ARCHETYPES[id];
}
