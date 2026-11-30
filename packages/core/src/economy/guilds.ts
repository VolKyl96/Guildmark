import type { DynastyMember } from "../dynasty/traits";
import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";

export type GuildId = "yeomen" | "craftsmen" | "merchants";
export const GUILD_IDS: readonly GuildId[] = ["yeomen", "craftsmen", "merchants"];

export const GUILD_NAMES: Readonly<Record<GuildId, Msg>> = {
  yeomen: m("Цех Йоменів", "Yeomen's Guild"),
  craftsmen: m("Цех Ремісників", "Craftsmen's Guild"),
  merchants: m("Купецька Гільдія", "Merchants' Guild"),
};

/** Apprentice, Journeyman, Master, Elder. */
export type GuildRank = 0 | 1 | 2 | 3;
export const GUILD_RANKS: readonly GuildRank[] = [0, 1, 2, 3];

export interface GuildRankDefinition {
  readonly rank: GuildRank;
  readonly name: Msg;
  readonly requiredTradeXp: number;
  readonly examCostGold: number;
  readonly maxSlotCount: 1 | 2 | 3 | 4;
}

export const GUILD_RANK_DEFS: Readonly<Record<GuildRank, GuildRankDefinition>> = {
  0: { rank: 0, name: m("Учень", "Apprentice"), requiredTradeXp: 0, examCostGold: 0, maxSlotCount: 1 },
  1: { rank: 1, name: m("Підмайстер", "Journeyman"), requiredTradeXp: 100, examCostGold: 40, maxSlotCount: 2 },
  2: { rank: 2, name: m("Майстер", "Master"), requiredTradeXp: 300, examCostGold: 120, maxSlotCount: 3 },
  3: { rank: 3, name: m("Старшина", "Elder"), requiredTradeXp: 700, examCostGold: 300, maxSlotCount: 4 },
};

export const WORKSHOP_GUILD: Readonly<Record<WorkshopKind, GuildId>> = {
  farmstead: "yeomen",
  pasture: "yeomen",
  mine: "yeomen",
  bakery: "yeomen",
  smithy: "craftsmen",
  weavery: "craftsmen",
  brewery: "craftsmen",
  trading_house: "merchants",
  tavern: "merchants",
  apothecary: "merchants",
};

export function guildOfWorkshop(kind: WorkshopKind): GuildId {
  return WORKSHOP_GUILD[kind];
}

export type OriginId = GuildId | "noble" | "freeman";
export const ORIGIN_IDS: readonly OriginId[] = ["yeomen", "craftsmen", "merchants", "noble", "freeman"];

export interface OriginDefinition {
  readonly id: OriginId;
  readonly name: Msg;
  readonly desc: Msg;
  readonly guild: GuildId | null;
  readonly startingRank: GuildRank;
  readonly startingGold: number;
  readonly startingRenown: number;
  readonly startingWorkshopCount: number;
  readonly startingServicePoints: number;
}

/** Fair valuation used to balance origins: every origin is worth exactly this much. */
export const ORIGIN_TARGET_WORTH_GOLD = 460;
export const WORKSHOP_ASSET_VALUE_GOLD = 120;
export const RENOWN_VALUE_GOLD = 2;
export const SERVICE_POINT_VALUE_GOLD = 1;

/** Charter value of a rank = every exam fee already paid to reach it. */
function charterValue(guild: GuildId | null, rank: GuildRank): number {
  if (guild === null) return 0;
  let v = 0;
  for (const r of GUILD_RANKS) if (r <= rank) v += GUILD_RANK_DEFS[r].examCostGold;
  return v;
}

type OriginDraft = Omit<OriginDefinition, "id" | "startingGold">;

/** Starting gold is derived so every origin lands exactly on the target worth. */
function origin(id: OriginId, d: OriginDraft): OriginDefinition {
  const assets =
    d.startingWorkshopCount * WORKSHOP_ASSET_VALUE_GOLD +
    d.startingRenown * RENOWN_VALUE_GOLD +
    d.startingServicePoints * SERVICE_POINT_VALUE_GOLD +
    charterValue(d.guild, d.startingRank);
  return { id, ...d, startingGold: ORIGIN_TARGET_WORTH_GOLD - assets };
}

export const ORIGIN_DEFS: Readonly<Record<OriginId, OriginDefinition>> = {
  yeomen: origin("yeomen", {
    name: m("Йомени", "Yeomen"),
    desc: m("Поле й млин: дім починає з Пекарні та Фільварку.", "Field and mill: the house starts with a Bakery and a Farmstead."),
    guild: "yeomen", startingRank: 1, startingRenown: 10, startingWorkshopCount: 2, startingServicePoints: 0,
  }),
  craftsmen: origin("craftsmen", {
    name: m("Ремісники", "Craftsmen"),
    desc: m("Горно й верстат: дім починає з Броварні.", "Forge and loom: the house starts with a Brewery."),
    guild: "craftsmen", startingRank: 1, startingRenown: 10, startingWorkshopCount: 1, startingServicePoints: 0,
  }),
  merchants: origin("merchants", {
    name: m("Купці", "Merchants"),
    desc: m("Ваги й печатка: дім починає з Корчми.", "Scales and seal: the house starts with a Tavern."),
    guild: "merchants", startingRank: 1, startingRenown: 15, startingWorkshopCount: 1, startingServicePoints: 0,
  }),
  noble: origin("noble", {
    name: m("Шляхта", "Nobility"),
    desc: m("Без цеху й майстерень, зате зі славою роду та скарбницею.", "No guild or workshops, but a famed name and a fuller chest."),
    guild: null, startingRank: 0, startingRenown: 40, startingWorkshopCount: 0, startingServicePoints: 0,
  }),
  freeman: origin("freeman", {
    name: m("Вільні Міщани", "Freeburghers"),
    desc: m("Без цеху: шана міста здобувається службою та найманою працею.", "Guildless: civic honour is earned by service and hired work."),
    guild: null, startingRank: 0, startingRenown: 5, startingWorkshopCount: 0, startingServicePoints: 30,
  }),
};

export function originWorth(id: OriginId): number {
  const o = ORIGIN_DEFS[id];
  return (
    o.startingGold +
    o.startingWorkshopCount * WORKSHOP_ASSET_VALUE_GOLD +
    o.startingRenown * RENOWN_VALUE_GOLD +
    o.startingServicePoints * SERVICE_POINT_VALUE_GOLD +
    charterValue(o.guild, o.startingRank)
  );
}

export const GUILD_ADULT_AGE = 16;

type MemberGuildView = Pick<DynastyMember, "ageYears" | "guild" | "guildRank">;

/** Highest rank held by an adult member of the kind's guild, or `null` if none. */
export function maxGuildRankForKind(
  dynasty: { readonly members: readonly MemberGuildView[] },
  kind: WorkshopKind
): GuildRank | null {
  const guild = guildOfWorkshop(kind);
  let best: GuildRank | null = null;
  for (const mem of dynasty.members) {
    if (mem.ageYears < GUILD_ADULT_AGE || mem.guild !== guild) continue;
    if (best === null || mem.guildRank > best) best = mem.guildRank;
  }
  return best;
}

export function canDynastyOperateKind(
  dynasty: { readonly members: readonly MemberGuildView[] },
  kind: WorkshopKind
): boolean {
  return maxGuildRankForKind(dynasty, kind) !== null;
}
