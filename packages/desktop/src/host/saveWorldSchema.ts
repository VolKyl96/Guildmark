import { z } from "zod";
import { YEAR_THEME_IDS, HEIRLOOM_IDS, MAX_ANCESTORS, MAX_OPEN_HOUSE_VOTES, MAX_OPEN_MARRIAGE_PROPOSALS, MAX_OPEN_PACT_PROPOSALS, SafeIdSchema, SEASONS, SignatureWareIdSchema, TownIdSchema } from "@guildmark/core";
import { SavedOwnEvidence, savedSyndicateWorldShape } from "./saveWorldSyndicate";
import { SavedAuction, SavedCivicProject, SavedMagistrat, SavedPact, SavedPactProposal, SavedSupplyCart } from "./saveWorldPolitics";
import { IdObject, MAX_ENTITIES, MinuteValue, SavedMember, SavedAncestor, SavedPawn, SavedHomestead, SavedCellarBatch, GoodUnits, stockGoodShape, SavedOutskirtsEncounter, SavedVictoryRule, SavedVictoryOutcome, SavedMarket, SavedSeasonalOrders, SavedWorkshop, SavedCaravan, SavedMarriageProposal, SavedHouseVote, SavedRelation, SavedCoalition } from "./saveWorldParts";


/** 1 = Sprint 01 (absent), 2 = Sprint 02, 3 = Sprint 03, 4 = Sprint 04, 5 = Sprint 05. `ensureHouseSeats` upgrades older worlds on load. */
export const SAVE_SCHEMA_VERSION = 5;

/** Windows device names that must never become a file stem. */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * Save slot code: a `SafeIdSchema` id further restricted for file names
 * (no `:` — an NTFS alternate data stream — and no Windows device names).
 */
export const SaveSlotSchema = SafeIdSchema.refine((s) => /^[A-Za-z0-9_-]+$/.test(s), {
  message: "slot must be [A-Za-z0-9_-]",
}).refine((s) => !WINDOWS_RESERVED.test(s), { message: "reserved device name" });

export const SaveMetaSchema = z
  .object({
    slot: SaveSlotSchema,
    townId: TownIdSchema.default("kronburg"),
    houseName: z.string().min(1).max(80),
    year: z.number().finite().int().min(0).max(100_000),
    season: z.enum(SEASONS),
    minute: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
    version: z.string().min(1).max(32),
    schemaVersion: z.number().int().min(1).max(SAVE_SCHEMA_VERSION).optional(),
    updatedAtIso: z.string().datetime(),
  })
  .strict();
export type SaveMeta = z.infer<typeof SaveMetaSchema>;

export const SavedWorldSchema = z
  .object({
    id: SafeIdSchema,
    townId: TownIdSchema.default("kronburg"),
    minute: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
    pace: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(4)]),
    secret: z.number().finite().int().min(0).max(0xffffffff),
    townTreasuryGold: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
    // Optional so Sprint 01 saves still load (`ensureHouseSeats` fills them in).
    tableSeats: z
      .array(z.object({ seatId: SafeIdSchema, dynastyId: SafeIdSchema, memberId: SafeIdSchema }).passthrough())
      .max(16)
      .optional(),
    dynasties: z
      .array(
        IdObject.extend({
          houseName: z.string().min(1).max(80),
          gold: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
          // Optional so older saves still load (`ensureHouseSeats` backfills them).
          servicePoints: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
          civicRank: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
          guildmarkHonor: z.number().finite().int().min(0).max(100).optional(),
          signatureWare: SignatureWareIdSchema.optional(),
          seasonalOrders: SavedSeasonalOrders.optional(),
          merchantStock: z.object(stockGoodShape(GoodUnits.optional())).strict().optional(),
          houseVotes: z.array(SavedHouseVote).max(MAX_OPEN_HOUSE_VOTES).optional(),
          // Optional so older saves still load (`ensureHouseSeats` backfills it).
          homestead: SavedHomestead.optional(),
          // Sprint 03; optional so older saves still load.
          cellarBatches: z.array(SavedCellarBatch).max(3).optional(),
          lastFreeCompanySeason: MinuteValue.optional(),
          taxImmuneSeason: MinuteValue.optional(),
          pawns: z.array(SavedPawn).max(MAX_ENTITIES).optional(),
          // Optional so older saves still load (`ensureHouseSeats` backfills them).
          ancestors: z.array(SavedAncestor).max(MAX_ANCESTORS).optional(),
          heirlooms: z.array(z.enum(HEIRLOOM_IDS)).max(HEIRLOOM_IDS.length).optional(),
          members: z.array(SavedMember).max(MAX_ENTITIES),
          hero: z.object({ memberId: SafeIdSchema }).passthrough(),
          secretBag: z.object({ scoutedDisasterSeason: MinuteValue.optional() }).passthrough(),
          // Sprint 04 court evidence; optional so older saves still load.
          ownEvidence: SavedOwnEvidence.optional(),
          pendingEncounter: SavedOutskirtsEncounter.optional(),
        })
      )
      .min(1)
      .max(16),
    workshops: z.array(SavedWorkshop).max(MAX_ENTITIES),
    market: SavedMarket.optional(),
    // Optional so older saves still load (`ensureHouseSeats` backfills it).
    caravans: z.array(SavedCaravan).max(MAX_ENTITIES).optional(),
    customers: z.array(IdObject).max(MAX_ENTITIES),
    pacts: z.array(SavedPact).max(MAX_ENTITIES),
    // Optional so older saves still load (`ensureHouseSeats` backfills it).
    marriageProposals: z.array(SavedMarriageProposal).max(MAX_OPEN_MARRIAGE_PROPOSALS * 16).optional(),
    recentSales: z.array(IdObject).max(MAX_ENTITIES),
    unrevealedDisaster: z.object({ id: z.string().min(1).max(64), revealed: z.boolean() }).passthrough(),
    // Optional so older saves still load (`ensureHouseSeats` rolls it).
    yearTheme: z.enum(YEAR_THEME_IDS).optional(),
    // Sprint 03 diplomacy and guild coalitions; optional so older saves still load (`ensureHouseSeats` backfills them).
    relations: z.array(SavedRelation).max(120).optional(),
    coalitions: z
      .object({ yeomen: SavedCoalition("yeomen"), craftsmen: SavedCoalition("craftsmen"), merchants: SavedCoalition("merchants") })
      .strict()
      .optional(),
    // Sprint 04 town politics; optional so older saves still load (`ensureHouseSeats` backfills them).
    magistrat: SavedMagistrat.optional(),
    civicProject: SavedCivicProject.nullable().optional(),
    activeAuction: SavedAuction.nullable().optional(),
    lastSpecialAuctionSeason: z.number().finite().int().min(-1).max(Number.MAX_SAFE_INTEGER).optional(),
    pactProposals: z.array(SavedPactProposal).max(MAX_OPEN_PACT_PROPOSALS * 16).optional(),
    supplyCarts: z.array(SavedSupplyCart).max(MAX_ENTITIES).optional(),
    ...savedSyndicateWorldShape,
    victoryRule: SavedVictoryRule.optional(),
    victoryOutcome: SavedVictoryOutcome.nullable().optional(),
  })
  .strict();
