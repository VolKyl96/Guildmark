import { z } from "zod";
import { HOMESTEAD_YARD_IDS, ROOM_IDS } from "../dynasty/homestead";
import { TABLE_HOUSE_COUNTS } from "../dynasty/houseSeats";
import { TRADITION_IDS } from "../dynasty/traditions";
import { CELLAR_GOOD_IDS } from "../economy/cellars";
import { FREE_COMPANY_CONTRACT_IDS } from "../economy/freeCompany";
import { DISTANT_CITY_IDS } from "../economy/caravans";
import { GOOD_IDS, OVERSEAS_GOOD_IDS, type GoodId } from "../economy/goods";
import { SIGNATURE_WARE_IDS } from "../economy/guildmark";
import { SEASONS } from "../time/clock";
import { MAX_WORLD_HEIGHT, MAX_WORLD_WIDTH, TOWN_IDS } from "../towns/registry";
import { OUTSKIRTS_ACTIVITY_KINDS, OUTSKIRTS_CHOICE_IDS, OUTSKIRTS_ENCOUNTER_IDS } from "../world/encounters";
import { VICTORY_MODES } from "../world/victory";
import { HERO_TASK_KINDS } from "../world/types";

export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "isPrototypeOf",
  "propertyIsEnumerable",
]);

export const SAFE_ID_PATTERN = /^[A-Za-z0-9:_-]{1,64}$/;
export const MAX_WIRE_MESSAGE_BYTES = 16 * 1024;
export const MAX_PRICE_GOLD = 999;
export const MAX_SEQ = 2 ** 31 - 1;

/** True when `key` can never alias an `Object.prototype` member. */
export function isSafeKey(key: string): boolean {
  return typeof key === "string" && !FORBIDDEN_KEYS.has(key) && !Object.hasOwn(Object.prototype, key);
}

export const SafeIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(SAFE_ID_PATTERN)
  .refine((s) => isSafeKey(s), { message: "forbidden id" });

export const TownIdSchema = z.enum(TOWN_IDS);

export const Vec2Schema = z
  .object({
    x: z.number().finite().min(0).max(MAX_WORLD_WIDTH),
    y: z.number().finite().min(0).max(MAX_WORLD_HEIGHT),
  })
  .strict();

export const WorkshopPolicySchema = z.enum(["volume", "standard", "guildmark"]);
export const HeroTaskKindSchema = z.enum(HERO_TASK_KINDS);
export const GuildIdSchema = z.enum(["yeomen", "craftsmen", "merchants"]);
export const WorkshopKindSchema = z.enum([
  "bakery", "smithy", "brewery", "weavery", "trading_house", "farmstead", "pasture", "mine", "tavern", "apothecary",
]);
export const OriginIdSchema = z.enum(["yeomen", "craftsmen", "merchants", "noble", "freeman"]);
export const GoodIdSchema = z.enum(GOOD_IDS as [GoodId, ...GoodId[]]);
export const OverseasGoodIdSchema = z.enum(OVERSEAS_GOOD_IDS);
export const SignatureWareIdSchema = z.enum(SIGNATURE_WARE_IDS);
export const OutskirtsEncounterIdSchema = z.enum(OUTSKIRTS_ENCOUNTER_IDS);
export const OutskirtsChoiceIdSchema = z.enum(OUTSKIRTS_CHOICE_IDS);
export const OutskirtsActivityKindSchema = z.enum(OUTSKIRTS_ACTIVITY_KINDS);
export const SeasonSchema = z.enum(SEASONS);
export const RoomIdSchema = z.enum(ROOM_IDS);
export const DistantCityIdSchema = z.enum(DISTANT_CITY_IDS);
export const FamilyRoleSchema = z.enum(["master", "factor", "envoy", "warden", "heir"]);
export const TraditionIdSchema = z.enum(TRADITION_IDS);
export const HomesteadYardIdSchema = z.enum(HOMESTEAD_YARD_IDS);
export const FreeCompanyContractIdSchema = z.enum(FREE_COMPANY_CONTRACT_IDS);
export const CellarGoodIdSchema = z.enum(CELLAR_GOOD_IDS);
export const VictoryModeSchema = z.enum(VICTORY_MODES);
export const TableHouseCountSchema = z.union(
  TABLE_HOUSE_COUNTS.map((n) => z.literal(n)) as unknown as [
    z.ZodLiteral<4>,
    z.ZodLiteral<5>,
    z.ZodLiteral<6>,
    z.ZodLiteral<7>,
    z.ZodLiteral<8>,
  ]
);
export const VictoryRuleSchema = z
  .object({
    mode: VictoryModeSchema,
    targetYears: z.union([z.literal(3), z.literal(5)]).optional(),
    targetRenown: z.number().finite().int().min(10).max(10_000).optional(),
    targetNetWorthGold: z.number().finite().int().min(100).max(1_000_000).optional(),
  })
  .strict();
