import { z } from "zod";
import { MAX_DOWRY_GOLD } from "../dynasty/marriage";
import { MAX_CELLAR_UNITS } from "../economy/cellars";
import { GUILD_STATUTE_IDS } from "../politics/coalitions";
import { CIVIC_PILLAR_KEYS } from "../politics/civicProjects";
import { DISTRICT_IDS, GATE_TARIFF_IDS, MAGISTRAT_OFFICE_IDS, TOWN_DECREE_IDS } from "../politics/magistrat";
import {
  CellarGoodIdSchema,
  FreeCompanyContractIdSchema,
  GuildIdSchema,
  HomesteadYardIdSchema,
  SafeIdSchema,
  TraditionIdSchema,
} from "./primitives";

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

export const MagistratOfficeIdSchema = z.enum(MAGISTRAT_OFFICE_IDS);
export const CivicPillarKeySchema = z.enum(CIVIC_PILLAR_KEYS);
export const CastMagistratVoteCommandSchema = z
  .object({ type: z.literal("castMagistratVote"), officeId: MagistratOfficeIdSchema, candidateDynastyId: SafeIdSchema })
  .strict();
export const EnactTownDecreeCommandSchema = z
  .object({ type: z.literal("enactTownDecree"), decree: z.enum(TOWN_DECREE_IDS) })
  .strict();
export const SetWatchDistrictCommandSchema = z
  .object({ type: z.literal("setWatchDistrict"), district: z.enum(DISTRICT_IDS) })
  .strict();
export const SetGateTariffCommandSchema = z
  .object({ type: z.literal("setGateTariff"), tariff: z.enum(GATE_TARIFF_IDS) })
  .strict();
export const ContributeCivicProjectCommandSchema = z
  .object({ type: z.literal("contributeCivicProject"), pillar: CivicPillarKeySchema })
  .strict();
export const CallFairAuctionCommandSchema = z.object({ type: z.literal("callFairAuction") }).strict();
export const PlaceAuctionBidCommandSchema = z
  .object({ type: z.literal("placeAuctionBid"), auctionId: SafeIdSchema, bidGold: z.number().finite().int().min(10).max(5000) })
  .strict();
