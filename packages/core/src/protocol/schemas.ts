import { z } from "zod";
import { MAX_CARAVAN_UNITS } from "../economy/caravans";
import { MAX_ORDER_UNITS } from "../economy/market";
import {
  DistantCityIdSchema,
  GoodIdSchema,
  GuildIdSchema,
  HeroTaskKindSchema,
  OriginIdSchema,
  OutskirtsChoiceIdSchema,
  RoomIdSchema,
  SafeIdSchema,
  SeasonSchema,
  Vec2Schema,
  WorkshopKindSchema,
  WorkshopPolicySchema,
  FamilyRoleSchema,
  MAX_PRICE_GOLD,
  MAX_SEQ,
  MAX_WIRE_MESSAGE_BYTES,
  FORBIDDEN_KEYS,
  SAFE_ID_PATTERN,
  isSafeKey,
} from "./primitives";
import {
  AdoptTraditionCommandSchema, BroachCellarCommandSchema, BuildHomesteadYardCommandSchema,
  CancelMarriageProposalCommandSchema, CastGuildVoteCommandSchema, DispatchFreeCompanyCommandSchema,
  EnactGuildStatuteCommandSchema, FosterApprenticeCommandSchema, LayDownCellarCommandSchema,
  ProposeMarriageCommandSchema, RelocateManorCommandSchema, RespondMarriageCommandSchema,
  CastMagistratVoteCommandSchema, EnactTownDecreeCommandSchema, SetWatchDistrictCommandSchema, SetGateTariffCommandSchema,
  ContributeCivicProjectCommandSchema, CallFairAuctionCommandSchema, PlaceAuctionBidCommandSchema,
  ProposePactCommandSchema, RespondPactCommandSchema, CancelPactProposalCommandSchema,
  LaunchSyndicateOpCommandSchema, FundDistrictWatchCommandSchema, SellSmuggledGoodsCommandSchema, InspectWorkshopCommandSchema,
  FileCourtCaseCommandSchema, VoteCourtCaseCommandSchema, ProposeWergildCommandSchema, RespondWergildCommandSchema,
  OpenBookSceneCommandSchema, JoinBookSceneCommandSchema, CancelBookSceneCommandSchema, ChooseSceneMoveCommandSchema,
} from "./politicsSchemas";

export * from "./primitives";
export * from "./politicsSchemas";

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

export const ChooseOutskirtsEncounterCommandSchema = z
  .object({
    type: z.literal("chooseOutskirtsEncounter"),
    encounterId: SafeIdSchema,
    choice: OutskirtsChoiceIdSchema,
  })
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
  ChooseOutskirtsEncounterCommandSchema,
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
  CastMagistratVoteCommandSchema,
  EnactTownDecreeCommandSchema,
  SetWatchDistrictCommandSchema,
  SetGateTariffCommandSchema,
  ContributeCivicProjectCommandSchema,
  CallFairAuctionCommandSchema,
  PlaceAuctionBidCommandSchema,
  ProposePactCommandSchema,
  RespondPactCommandSchema,
  CancelPactProposalCommandSchema,
  LaunchSyndicateOpCommandSchema,
  FundDistrictWatchCommandSchema,
  SellSmuggledGoodsCommandSchema,
  InspectWorkshopCommandSchema,
  FileCourtCaseCommandSchema,
  VoteCourtCaseCommandSchema,
  ProposeWergildCommandSchema,
  RespondWergildCommandSchema,
  OpenBookSceneCommandSchema,
  JoinBookSceneCommandSchema,
  CancelBookSceneCommandSchema,
  ChooseSceneMoveCommandSchema,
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
export const ContinueAfterVictoryCommandSchema = z.object({ type: z.literal("continueAfterVictory") }).strict();

export const HostCommandSchema = z.discriminatedUnion("type", [
  SetPaceCommandSchema,
  AdvanceTimeCommandSchema,
  ContinueAfterVictoryCommandSchema,
]);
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
