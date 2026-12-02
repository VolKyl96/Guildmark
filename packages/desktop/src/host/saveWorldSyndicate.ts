import { z } from "zod";
import {
  APPROACH_ROUTES, ARCHERY_CUP_GOLD, BOOK_SCENE_KINDS, COURT_EVIDENCE_KINDS, SCENE_MAX_STAKE_GOLD, SCENE_MOVES, VENDETTA_MIN_STAKE_GOLD, DISTRICT_IDS, MAX_COURT_FINE_GOLD, MAX_OWN_EVIDENCE, MAX_WERGILD_GOLD, MAX_YEAR_FOLIOS,
  SafeIdSchema, isSafeKey, SYNDICATE_OP_FEES, SYNDICATE_OP_KINDS, YEAR_THEME_IDS,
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

/** `${dynastyId}:${memberId}`: two safe ids joined by a colon (rejecting `Object.prototype` keys). */
const SeatKey = z
  .string()
  .regex(/^[A-Za-z0-9:_-]{3,129}$/)
  .refine((s) => isSafeKey(s) && s.includes(":") && s.split(":").every(isSafeKey), { message: "forbidden seatKey" });
const MAX_SCENE_STAKE = Math.max(SCENE_MAX_STAKE_GOLD, VENDETTA_MIN_STAKE_GOLD, SCENE_MAX_STAKE_GOLD * 2);
const Moves = z.record(SeatKey, z.enum(SCENE_MOVES)).refine((m) => Object.keys(m).length <= 6, "too many moves");
export const SavedBookScene = z
  .object({
    id: SafeIdSchema,
    kind: z.enum(BOOK_SCENE_KINDS),
    teamSize: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    phase: z.enum(["lobby", "playing", "resolved"]),
    stakePerMemberGold: z.number().finite().int().min(0).max(MAX_SCENE_STAKE),
    stakeEscrowGold: z.number().finite().int().min(0).max(6 * MAX_SCENE_STAKE + ARCHERY_CUP_GOLD),
    round: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    maxRounds: z.union([z.literal(2), z.literal(3)]),
    scoreA: z.number().finite().int().min(0).max(1000),
    scoreB: z.number().finite().int().min(0).max(1000),
    participants: z
      .array(
        z
          .object({
            seatKey: SeatKey,
            dynastyId: SafeIdSchema,
            memberId: SafeIdSchema,
            side: z.enum(["A", "B"]),
            stakePaidGold: z.number().finite().int().min(0).max(MAX_SCENE_STAKE),
            isBot: z.boolean(),
          })
          .strict()
      )
      .max(6),
    committedMoves: Moves,
    lastRoundMoves: Moves,
    winnerSide: z.enum(["A", "B", "draw"]).nullable(),
    expiresAtMinute: MinuteValue,
  })
  .strict()
  .refine((s) => {
    // The escrow is exactly the stakes plus (archery only) the municipal cup; a resolved scene holds nothing.
    const cup = s.stakeEscrowGold - s.participants.reduce((sum, p) => sum + p.stakePaidGold, 0);
    return s.phase === "resolved" ? s.stakeEscrowGold === 0 : cup >= 0 && cup <= (s.kind === "archery_tourney" ? ARCHERY_CUP_GOLD : 0);
  }, "forged scene escrow");

/** World-level fields; optional so older saves still load (`ensureHouseSeats` backfills them). */
export const savedSyndicateWorldShape = {
  operatives: z.array(SavedOperative).max(16 * 3).optional(),
  districtWatches: z.array(z.enum(DISTRICT_IDS)).max(DISTRICT_IDS.length).optional(),
  secretPoisonings: z.array(SavedPoisoning).max(MAX_ENTITIES).optional(),
  courtCases: z.array(SavedCourtCase).max(MAX_ENTITIES).optional(),
  vendettas: z.array(SavedVendetta).max(MAX_ENTITIES).optional(),
  wergildProposals: z.array(SavedWergildProposal).max(MAX_ENTITIES).optional(),
  yearFolios: z.array(SavedYearFolio).max(MAX_YEAR_FOLIOS).optional(),
  activeScene: SavedBookScene.nullable().optional(),
};
