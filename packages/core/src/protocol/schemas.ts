import { z } from "zod";
import { HOMESTEAD_YARD_IDS, ROOM_IDS } from "../dynasty/homestead";
import { TRADITION_IDS } from "../dynasty/traditions";
import { CELLAR_GOOD_IDS, MAX_CELLAR_UNITS } from "../economy/cellars";
import { FREE_COMPANY_CONTRACT_IDS } from "../economy/freeCompany";
import { MAX_DOWRY_GOLD } from "../dynasty/marriage";
import { DISTANT_CITY_IDS, MAX_CARAVAN_UNITS } from "../economy/caravans";
import { GOOD_IDS, type GoodId } from "../economy/goods";
import { MAX_ORDER_UNITS } from "../economy/market";
import { GUILD_STATUTE_IDS } from "../politics/coalitions";
import { SEASONS } from "../time/clock";
import { KRONBURG_TOWN } from "../towns/kronburg";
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

export const Vec2Schema = z
  .object({
    x: z.number().finite().min(0).max(KRONBURG_TOWN.width),
    y: z.number().finite().min(0).max(KRONBURG_TOWN.height),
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
export const SeasonSchema = z.enum(SEASONS);
export const RoomIdSchema = z.enum(ROOM_IDS);
export const DistantCityIdSchema = z.enum(DISTANT_CITY_IDS);
export const FamilyRoleSchema = z.enum(["master", "factor", "envoy", "warden", "heir"]);
export const TraditionIdSchema = z.enum(TRADITION_IDS);
export const HomesteadYardIdSchema = z.enum(HOMESTEAD_YARD_IDS);
export const FreeCompanyContractIdSchema = z.enum(FREE_COMPANY_CONTRACT_IDS);
export const CellarGoodIdSchema = z.enum(CELLAR_GOOD_IDS);

/** `memberId` picks one of the actor's own adult pawns (default: the seat's bound member). */
export const MoveHeroCommandSchema = z
  .object({ type: z.literal("moveHero"), target: Vec2Schema, memberId: SafeIdSchema.optional() })
  .strict();
export const SetPriceCommandSchema = z
  .object({
    type: z.literal("setPrice"),
    workshopId: SafeIdSchema,
    priceGold: z.number().finite().int().min(1).max(MAX_PRICE_GOLD),
  })
  .strict();
export const SetPolicyCommandSchema = z
  .object({ type: z.literal("setPolicy"), workshopId: SafeIdSchema, policy: WorkshopPolicySchema })
  .strict();
export const EquipSlotCommandSchema = z
  .object({
    type: z.literal("equipSlot"),
    workshopId: SafeIdSchema,
    slotIndex: z.number().finite().int().min(0).max(3),
    optionId: SafeIdSchema,
  })
  .strict();
export const StartHeroTaskCommandSchema = z
  .object({
    type: z.literal("startHeroTask"),
    kind: HeroTaskKindSchema,
    targetWorkshopId: SafeIdSchema.optional(),
    targetGuild: GuildIdSchema.optional(),
    memberId: SafeIdSchema.optional(),
  })
  .strict();
export const CancelHeroTaskCommandSchema = z
  .object({ type: z.literal("cancelHeroTask"), memberId: SafeIdSchema.optional() })
  .strict();
export const AssignMemberCommandSchema = z
  .object({
    type: z.literal("assignMember"),
    memberId: SafeIdSchema,
    workshopId: SafeIdSchema.nullable(),
  })
  .strict();
export const SetMemberRoleCommandSchema = z
  .object({
    type: z.literal("setMemberRole"),
    memberId: SafeIdSchema,
    role: FamilyRoleSchema,
  })
  .strict();
export const BreakPactCommandSchema = z
  .object({
    type: z.literal("breakPact"),
    pactId: SafeIdSchema,
  })
  .strict();
export const FoundWorkshopCommandSchema = z
  .object({ type: z.literal("foundWorkshop"), plotId: SafeIdSchema, kind: WorkshopKindSchema })
  .strict();
/** Crowns another living adult of the actor's house as Head (a House Vote in shared houses). */
export const ElectHouseHeadCommandSchema = z
  .object({ type: z.literal("electHouseHead"), memberId: SafeIdSchema })
  .strict();
export const CastHouseVoteCommandSchema = z
  .object({ type: z.literal("castHouseVote"), voteId: SafeIdSchema, vote: z.enum(["yes", "no"]) })
  .strict();

export const HealMemberCommandSchema = z
  .object({ type: z.literal("healMember"), memberId: SafeIdSchema.optional(), workshopId: SafeIdSchema.optional() })
  .strict();
export const HomeRestCommandSchema = z
  .object({ type: z.literal("homeRest"), memberId: SafeIdSchema.optional() })
  .strict();

export const UpgradeHomeCommandSchema = z.object({ type: z.literal("upgradeHome") }).strict();
export const BuildHomeRoomCommandSchema = z
  .object({ type: z.literal("buildHomeRoom"), roomId: RoomIdSchema })
  .strict();
export const RepairHomeCommandSchema = z.object({ type: z.literal("repairHome") }).strict();
export const StockWinterCellarCommandSchema = z.object({ type: z.literal("stockWinterCellar") }).strict();

export const SetSeasonalOrderCommandSchema = z
  .object({
    type: z.literal("setSeasonalOrder"),
    goodId: GoodIdSchema,
    buySeason: SeasonSchema,
    sellSeason: SeasonSchema,
    targetUnits: z.number().finite().int().min(1).max(MAX_ORDER_UNITS),
  })
  .strict();
export const ClearSeasonalOrderCommandSchema = z
  .object({ type: z.literal("clearSeasonalOrder"), goodId: GoodIdSchema })
  .strict();

export const DispatchCaravanCommandSchema = z
  .object({
    type: z.literal("dispatchCaravan"),
    tradingHouseId: SafeIdSchema,
    cityId: DistantCityIdSchema,
    cargoGood: GoodIdSchema,
    units: z.number().finite().int().min(1).max(MAX_CARAVAN_UNITS),
    armedGuard: z.boolean(),
  })
  .strict();

/** Offers a marriage charter to another house; the dowry is escrowed until the second seal. */
export const ProposeMarriageCommandSchema = z
  .object({
    type: z.literal("proposeMarriage"),
    targetDynastyId: SafeIdSchema,
    proposerMemberId: SafeIdSchema,
    targetMemberId: SafeIdSchema,
    receivingDynastyId: SafeIdSchema,
    dowryGold: z.number().finite().int().min(0).max(MAX_DOWRY_GOLD),
  })
  .strict();
export const RespondMarriageCommandSchema = z
  .object({ type: z.literal("respondMarriage"), proposalId: SafeIdSchema, accept: z.boolean() })
  .strict();
export const CancelMarriageProposalCommandSchema = z
  .object({ type: z.literal("cancelMarriageProposal"), proposalId: SafeIdSchema })
  .strict();
export const FosterApprenticeCommandSchema = z
  .object({ type: z.literal("fosterApprentice"), memberId: SafeIdSchema, mentorDynastyId: SafeIdSchema })
  .strict();

export const AdoptTraditionCommandSchema = z
  .object({ type: z.literal("adoptTradition"), traditionId: TraditionIdSchema })
  .strict();
export const BuildHomesteadYardCommandSchema = z
  .object({ type: z.literal("buildHomesteadYard"), upgradeId: HomesteadYardIdSchema })
  .strict();
export const RelocateManorCommandSchema = z.object({ type: z.literal("relocateManor"), plotId: SafeIdSchema }).strict();
export const DispatchFreeCompanyCommandSchema = z
  .object({ type: z.literal("dispatchFreeCompany"), contractId: FreeCompanyContractIdSchema })
  .strict();
export const LayDownCellarCommandSchema = z
  .object({
    type: z.literal("layDownCellar"),
    goodId: CellarGoodIdSchema,
    units: z.number().finite().int().min(1).max(MAX_CELLAR_UNITS),
    targetSeasons: z.union([z.literal(1), z.literal(2)]),
  })
  .strict();
export const BroachCellarCommandSchema = z.object({ type: z.literal("broachCellar"), batchId: SafeIdSchema }).strict();
export const GuildStatuteIdSchema = z.enum(GUILD_STATUTE_IDS);
export const CastGuildVoteCommandSchema = z
  .object({ type: z.literal("castGuildVote"), guildId: GuildIdSchema, candidateDynastyId: SafeIdSchema })
  .strict();
export const EnactGuildStatuteCommandSchema = z
  .object({ type: z.literal("enactGuildStatute"), guildId: GuildIdSchema, statute: GuildStatuteIdSchema })
  .strict();

export const ClientCommandSchema = z.discriminatedUnion("type", [
  MoveHeroCommandSchema,
  SetPriceCommandSchema,
  SetPolicyCommandSchema,
  EquipSlotCommandSchema,
  StartHeroTaskCommandSchema,
  CancelHeroTaskCommandSchema,
  AssignMemberCommandSchema,
  SetMemberRoleCommandSchema,
  BreakPactCommandSchema,
  FoundWorkshopCommandSchema,
  CastHouseVoteCommandSchema,
  ElectHouseHeadCommandSchema,
  HealMemberCommandSchema,
  HomeRestCommandSchema,
  UpgradeHomeCommandSchema,
  BuildHomeRoomCommandSchema,
  RepairHomeCommandSchema,
  StockWinterCellarCommandSchema,
  SetSeasonalOrderCommandSchema,
  ClearSeasonalOrderCommandSchema,
  DispatchCaravanCommandSchema,
  ProposeMarriageCommandSchema,
  RespondMarriageCommandSchema,
  CancelMarriageProposalCommandSchema,
  FosterApprenticeCommandSchema,
  AdoptTraditionCommandSchema,
  BuildHomesteadYardCommandSchema,
  RelocateManorCommandSchema,
  DispatchFreeCompanyCommandSchema,
  LayDownCellarCommandSchema,
  BroachCellarCommandSchema,
  CastGuildVoteCommandSchema,
  EnactGuildStatuteCommandSchema,
]);
export type ClientCommand = z.infer<typeof ClientCommandSchema>;

export const SetPaceCommandSchema = z
  .object({
    type: z.literal("setPace"),
    pace: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(4)]),
  })
  .strict();
export const AdvanceTimeCommandSchema = z
  .object({ type: z.literal("advanceTime"), minutes: z.number().finite().int().min(1).max(1440) })
  .strict();

export const HostCommandSchema = z.discriminatedUnion("type", [SetPaceCommandSchema, AdvanceTimeCommandSchema]);
export type HostCommand = z.infer<typeof HostCommandSchema>;

export const AnyCommandSchema = z.discriminatedUnion("type", [
  ...ClientCommandSchema.options,
  ...HostCommandSchema.options,
]);
export type AnyCommand = ClientCommand | HostCommand;

export const HOST_COMMAND_TYPES: ReadonlySet<string> = new Set(HostCommandSchema.options.map((o) => o.shape.type.value));

/** Remote wire envelope: remote sockets may only ever carry client commands. */
export const WireClientEnvelopeSchema = z
  .object({
    v: z.literal(1),
    seq: z.number().finite().int().min(0).max(MAX_SEQ),
    command: ClientCommandSchema,
  })
  .strict();
export type WireClientEnvelope = z.infer<typeof WireClientEnvelopeSchema>;

/** UTF-8 byte length without relying on TextEncoder (core has no DOM/Node libs). */
export function utf8ByteLength(s: string): number {
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

export type WireParseResult =
  | { readonly ok: true; readonly envelope: WireClientEnvelope }
  | { readonly ok: false; readonly reason: "too_large" | "bad_json" | "invalid" };

/** Size-capped, never-throwing parse of a raw wire message. */
export function parseWireClientMessage(raw: string): WireParseResult {
  if (typeof raw !== "string" || utf8ByteLength(raw) > MAX_WIRE_MESSAGE_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "bad_json" };
  }
  const parsed = WireClientEnvelopeSchema.safeParse(json);
  return parsed.success ? { ok: true, envelope: parsed.data } : { ok: false, reason: "invalid" };
}
