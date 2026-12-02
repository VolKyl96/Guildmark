import { z } from "zod";
import {
  APPROACH_ROUTES, COURT_EVIDENCE_KINDS, DISTRICT_IDS, MAX_COURT_FINE_GOLD, MAX_OWN_EVIDENCE, MAX_WERGILD_GOLD, MAX_YEAR_FOLIOS,
  SafeIdSchema, SYNDICATE_OP_FEES, SYNDICATE_OP_KINDS, YEAR_THEME_IDS,
} from "@guildmark/core";
import { MAX_ENTITIES, MinuteValue, SavedPoint, SavedTravel } from "./saveWorldParts";

/** Sprint 04 Syndicate, court and chronicle state; every escrow is bounded because the tick loop pays out of it. */
const MAX_OP_FEE = Math.max(...Object.values(SYNDICATE_OP_FEES));
const Ids = (max: number) => z.array(SafeIdSchema).max(max);

export const SavedOperative = z
  .object({
    id: SafeIdSchema,
    ownerDynastyId: SafeIdSchema,
    opKind: z.enum(SYNDICATE_OP_KINDS),
    approachRoute: z.enum(APPROACH_ROUTES),
    targetDynastyId: SafeIdSchema.nullable(),
    targetWorkshopId: SafeIdSchema.nullable(),
    escrowGold: z.number().finite().int().min(0).max(MAX_OP_FEE),
    position: SavedPoint,
    travel: SavedTravel,
    startedAtMinute: MinuteValue,
  })
  .strict();

export const SavedEvidence = z
  .object({
    id: SafeIdSchema,
    kind: z.enum(COURT_EVIDENCE_KINDS),
    culpritDynastyId: SafeIdSchema,
    victimDynastyId: SafeIdSchema,
    fineGold: z.number().finite().int().min(0).max(MAX_COURT_FINE_GOLD),
    issuedAtMinute: MinuteValue,
  })
  .strict();
export const SavedOwnEvidence = z.array(SavedEvidence).max(MAX_OWN_EVIDENCE);

export const SavedPoisoning = z
  .object({ memberId: SafeIdSchema, victimDynastyId: SafeIdSchema, poisonedByDynastyId: SafeIdSchema, minute: MinuteValue })
  .strict();

const Votes = z.number().finite().int().min(0).max(1000);
export const SavedCourtCase = z
  .object({
    id: SafeIdSchema,
    evidenceId: SafeIdSchema,
    kind: z.enum(COURT_EVIDENCE_KINDS),
    plaintiffDynastyId: SafeIdSchema,
    culpritDynastyId: SafeIdSchema,
    victimDynastyId: SafeIdSchema,
    fineGold: z.number().finite().int().min(0).max(MAX_COURT_FINE_GOLD),
    status: z.enum(["open", "guilty", "dismissed"]),
    openedAtMinute: MinuteValue,
    closesAtMinute: MinuteValue,
    closedAtMinute: MinuteValue.nullable(),
    guiltyVotes: Votes,
    dismissVotes: Votes,
    voterDynastyIds: Ids(16),
  })
  .strict();

export const SavedVendetta = z
  .object({ id: SafeIdSchema, aggrievedDynastyId: SafeIdSchema, culpritDynastyId: SafeIdSchema, startedAtMinute: MinuteValue })
  .strict();

export const SavedWergildProposal = z
  .object({
    id: SafeIdSchema,
    vendettaId: SafeIdSchema,
    proposerDynastyId: SafeIdSchema,
    targetDynastyId: SafeIdSchema,
    escrowGold: z.number().finite().int().min(0).max(MAX_WERGILD_GOLD),
    createdAtMinute: MinuteValue,
    expiresAtMinute: MinuteValue,
  })
  .strict();

const Count = z.number().finite().int().min(0).max(MAX_ENTITIES);
export const SavedYearFolio = z
  .object({
    year: z.number().finite().int().min(0).max(1_000_000),
    theme: z.enum(YEAR_THEME_IDS),
    burgomasterDynastyId: SafeIdSchema.nullable(),
    tribuneDynastyId: SafeIdSchema.nullable(),
    pactsSealedCount: Count,
    convictionsCount: Count,
    disasterSummary: z
      .array(z.object({ kind: z.enum(["fire", "flood", "frost"]), targetDistrict: z.enum(DISTRICT_IDS) }).strict())
      .max(4),
    leadingRenownDynastyId: SafeIdSchema.nullable(),
  })
  .strict();

/** World-level fields; optional so older saves still load (`ensureHouseSeats` backfills them). */
export const savedSyndicateWorldShape = {
  operatives: z.array(SavedOperative).max(16 * 3).optional(),
  districtWatches: z.array(z.enum(DISTRICT_IDS)).max(DISTRICT_IDS.length).optional(),
  secretPoisonings: z.array(SavedPoisoning).max(MAX_ENTITIES).optional(),
  courtCases: z.array(SavedCourtCase).max(MAX_ENTITIES).optional(),
  vendettas: z.array(SavedVendetta).max(MAX_ENTITIES).optional(),
  wergildProposals: z.array(SavedWergildProposal).max(MAX_ENTITIES).optional(),
  yearFolios: z.array(SavedYearFolio).max(MAX_YEAR_FOLIOS).optional(),
};
