import { z } from "zod";
import { MAX_DOWRY_GOLD } from "../dynasty/marriage";
import { MAX_CELLAR_UNITS } from "../economy/cellars";
import { GUILD_STATUTE_IDS } from "../politics/coalitions";
import { CIVIC_PILLAR_KEYS } from "../politics/civicProjects";
import { DISTRICT_IDS, GATE_TARIFF_IDS, MAGISTRAT_OFFICE_IDS, TOWN_DECREE_IDS } from "../politics/magistrat";
import { BOOK_SCENE_KINDS, SCENE_MAX_STAKE_GOLD, SCENE_MOVES } from "../world/sceneIds";
import { APPROACH_ROUTES, COURT_VERDICTS, MAX_WERGILD_GOLD, SYNDICATE_OP_KINDS } from "../politics/syndicateIds";
import {
  CellarGoodIdSchema,
  FreeCompanyContractIdSchema,
  GoodIdSchema,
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

const pactGold = (min: number, max: number) => z.number().finite().int().min(min).max(max);
/**
 * Clause offered in `proposePact`: progress counters (`deliveredThisSeason`, `deliveredUnits`, `repaidGold`)
 * are never client input; the host starts them at 0. Cross-field rules live in `politics/pacts.ts`.
 */
export const PactClauseOfferSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("supply_route"),
      supplierDynastyId: SafeIdSchema,
      supplierWorkshopId: SafeIdSchema,
      buyerDynastyId: SafeIdSchema,
      buyerWorkshopId: SafeIdSchema,
      goodId: GoodIdSchema,
      unitPriceGold: pactGold(1, 40),
      minUnitsPerSeason: pactGold(2, 12),
    })
    .strict(),
  z
    .object({
      kind: z.literal("tolling_order"),
      clientDynastyId: SafeIdSchema,
      craftsmanDynastyId: SafeIdSchema,
      craftsmanWorkshopId: SafeIdSchema,
      inputGood: GoodIdSchema,
      outputGood: GoodIdSchema,
      units: pactGold(1, 8),
      feeEscrowGold: pactGold(0, 300),
      deadlineMinute: pactGold(0, Number.MAX_SAFE_INTEGER),
    })
    .strict(),
  z
    .object({
      kind: z.literal("counter_loan"),
      lenderDynastyId: SafeIdSchema,
      borrowerDynastyId: SafeIdSchema,
      principalGold: pactGold(20, 500),
      repayTotalGold: pactGold(20, 800),
      revenueCutRate: z.number().finite().min(0.05).max(0.5),
    })
    .strict(),
  z.object({ kind: z.literal("caravan_convoy") }).strict(),
  z.object({ kind: z.literal("trade_boycott"), targetDynastyId: SafeIdSchema }).strict(),
]);
export type PactClauseOffer = z.infer<typeof PactClauseOfferSchema>;

export const ProposePactCommandSchema = z
  .object({
    type: z.literal("proposePact"),
    targetDynastyId: SafeIdSchema,
    clause: PactClauseOfferSchema,
    collateralGold: pactGold(0, 300),
  })
  .strict();
export const RespondPactCommandSchema = z
  .object({ type: z.literal("respondPact"), proposalId: SafeIdSchema, accept: z.boolean() })
  .strict();
export const CancelPactProposalCommandSchema = z
  .object({ type: z.literal("cancelPactProposal"), proposalId: SafeIdSchema })
  .strict();

/** Syndicate: target fields are cross-checked per operation in `politics/syndicate.ts`. */
export const LaunchSyndicateOpCommandSchema = z
  .object({
    type: z.literal("launchSyndicateOp"),
    opKind: z.enum(SYNDICATE_OP_KINDS),
    approachRoute: z.enum(APPROACH_ROUTES),
    targetDynastyId: SafeIdSchema.optional(),
    targetWorkshopId: SafeIdSchema.optional(),
  })
  .strict();
export const FundDistrictWatchCommandSchema = z
  .object({ type: z.literal("fundDistrictWatch"), district: z.enum(DISTRICT_IDS) })
  .strict();
export const SellSmuggledGoodsCommandSchema = z.object({ type: z.literal("sellSmuggledGoods") }).strict();
export const InspectWorkshopCommandSchema = z.object({ type: z.literal("inspectWorkshop"), workshopId: SafeIdSchema }).strict();
export const FileCourtCaseCommandSchema = z.object({ type: z.literal("fileCourtCase"), evidenceId: SafeIdSchema }).strict();
export const VoteCourtCaseCommandSchema = z
  .object({ type: z.literal("voteCourtCase"), caseId: SafeIdSchema, verdict: z.enum(COURT_VERDICTS) })
  .strict();
export const ProposeWergildCommandSchema = z
  .object({ type: z.literal("proposeWergild"), vendettaId: SafeIdSchema, goldOffered: z.number().finite().int().min(0).max(MAX_WERGILD_GOLD) })
  .strict();
export const RespondWergildCommandSchema = z
  .object({ type: z.literal("respondWergild"), proposalId: SafeIdSchema, accept: z.boolean() })
  .strict();

/** Book of Hours scenes: membership, sides and phases are cross-checked in `world/scenes.ts`. */
export const BookSceneKindSchema = z.enum(BOOK_SCENE_KINDS);
export const SceneMoveIdSchema = z.enum(SCENE_MOVES);
export const OpenBookSceneCommandSchema = z
  .object({
    type: z.literal("openBookScene"),
    kind: BookSceneKindSchema,
    teamSize: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    stakeGold: z.number().finite().int().min(0).max(SCENE_MAX_STAKE_GOLD),
    opponentDynastyId: SafeIdSchema.optional(),
    memberId: SafeIdSchema.optional(),
  })
  .strict();
export const JoinBookSceneCommandSchema = z
  .object({ type: z.literal("joinBookScene"), sceneId: SafeIdSchema, side: z.enum(["A", "B"]), memberId: SafeIdSchema.optional() })
  .strict();
export const CancelBookSceneCommandSchema = z.object({ type: z.literal("cancelBookScene"), sceneId: SafeIdSchema }).strict();
export const ChooseSceneMoveCommandSchema = z
  .object({ type: z.literal("chooseSceneMove"), sceneId: SafeIdSchema, move: SceneMoveIdSchema, memberId: SafeIdSchema.optional() })
  .strict();
