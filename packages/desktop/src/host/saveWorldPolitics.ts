import { z } from "zod";
import {
  AUCTION_LOT_KINDS, CIVIC_PILLAR_KEYS, CIVIC_PROJECT_KINDS, DISTRICT_IDS, GATE_TARIFF_IDS,
  GoodIdSchema, MAGISTRAT_OFFICE_IDS, MAX_PACT_COLLATERAL_GOLD, PactClauseOfferSchema, SUPPLY_CART_MAX_UNITS, SafeIdSchema, TOWN_DECREE_IDS, type MagistratOfficeId,
} from "@guildmark/core";
import { IdObject, MinuteValue, SavedPoint, SavedTravel } from "./saveWorldParts";

/** Sprint 04 town politics; every field is optional on the world so Sprint 03 saves still load. */
const Gold = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
const Votes = z.record(SafeIdSchema, SafeIdSchema).refine((v) => Object.keys(v).length <= 16, "too many votes");
const Seat = (officeId: MagistratOfficeId) =>
  z.object({ officeId: z.literal(officeId), holderDynastyId: SafeIdSchema.nullable(), votes: Votes }).strict();
const pillarShape = <T extends z.ZodTypeAny>(v: T) => ({ yeomen: v, craftsmen: v, merchants: v });

export const SavedMagistrat = z
  .object({
    offices: z
      .object(Object.fromEntries(MAGISTRAT_OFFICE_IDS.map((id) => [id, Seat(id)])) as Record<MagistratOfficeId, ReturnType<typeof Seat>>)
      .strict(),
    decree: z.enum(TOWN_DECREE_IDS),
    patrolDistrict: z.enum(DISTRICT_IDS),
    gateTariff: z.enum(GATE_TARIFF_IDS),
  })
  .strict();

export const SavedCivicProject = z
  .object({
    id: SafeIdSchema,
    kind: z.enum(CIVIC_PROJECT_KINDS),
    seasonIndex: MinuteValue,
    rewardEscrowGold: Gold,
    requiredPerPillar: z.number().finite().int().min(1).max(10),
    pillarGoods: z.object(pillarShape(GoodIdSchema)).strict(),
    pillarProgress: z.object(pillarShape(z.number().finite().int().min(0).max(10))).strict(),
    contributions: z
      .record(SafeIdSchema, z.number().finite().int().min(0).max(CIVIC_PILLAR_KEYS.length * 10))
      .refine((v) => Object.keys(v).length <= 16, "too many contributors"),
    completed: z.boolean(),
  })
  .strict();

export const SavedAuction = z
  .object({
    id: SafeIdSchema,
    lotKind: z.enum(AUCTION_LOT_KINDS),
    goodId: GoodIdSchema.nullable(),
    units: z.number().finite().int().min(0).max(100),
    minNextBidGold: Gold,
    leadingDynastyId: SafeIdSchema.nullable(),
    leadingSeatId: SafeIdSchema.nullable(),
    leadingFromPocketGold: Gold,
    leadingFromChestGold: Gold,
    leadingBidEscrowGold: Gold,
    startedAtMinute: MinuteValue,
    endsAtMinute: MinuteValue,
    settled: z.boolean(),
  })
  .strict()
  .refine((a) => a.leadingBidEscrowGold === a.leadingFromPocketGold + a.leadingFromChestGold, "escrow split mismatch");

const Count = (max: number) => z.number().finite().int().min(0).max(max);
const [routeClause, tollingClause, loanClause, convoyClause, boycottClause] = PactClauseOfferSchema.options;
/** A pact clause with its progress counters; the tick loop pays out of these, so they are bounded. */
export const SavedPactClause = z.discriminatedUnion("kind", [
  routeClause.extend({ deliveredThisSeason: Count(100_000) }),
  tollingClause.extend({ deliveredUnits: Count(8) }),
  loanClause.extend({ repaidGold: Count(800) }),
  convoyClause,
  boycottClause,
]);

/** Pacts may hold collateral and fees in escrow; title and terms text pass through. */
export const SavedPact = IdObject.extend({
  status: z.enum(["sealed", "broken"]),
  clause: SavedPactClause.optional(),
  collateralEscrowGold: Count(MAX_PACT_COLLATERAL_GOLD).optional(),
  collateralPayerDynastyId: SafeIdSchema.optional(),
  fulfilled: z.boolean().optional(),
});

/** Open pact offers: the tick loop refunds their escrows, so malformed ones must not load. */
export const SavedPactProposal = z
  .object({
    id: SafeIdSchema,
    proposerDynastyId: SafeIdSchema,
    targetDynastyId: SafeIdSchema,
    clause: SavedPactClause,
    collateralGold: z.number().finite().int().min(0).max(MAX_PACT_COLLATERAL_GOLD),
    escrowGold: Gold,
    escrowInputGood: GoodIdSchema.optional(),
    escrowInputUnits: z.number().finite().int().min(0).max(8),
    createdAtMinute: MinuteValue,
    expiresAtMinute: MinuteValue,
  })
  .strict();

export const SavedSupplyCart = z
  .object({
    id: SafeIdSchema,
    pactId: SafeIdSchema,
    supplierDynastyId: SafeIdSchema,
    buyerDynastyId: SafeIdSchema,
    fromWorkshopId: SafeIdSchema,
    toWorkshopId: SafeIdSchema,
    goodId: GoodIdSchema,
    units: z.number().finite().int().min(1).max(SUPPLY_CART_MAX_UNITS),
    escrowGold: Gold,
    position: SavedPoint,
    travel: SavedTravel,
  })
  .strict();
