import { z } from "zod";
import { ALL_STOCK_GOOD_IDS, CARAVAN_PHASES, CellarGoodIdSchema, DIPLOMACY_MEMORY_KINDS, GuildStatuteIdSchema, MAX_DIPLOMACY_MEMORIES, MAX_TRUST, HOMESTEAD_YARD_IDS, HomesteadYardIdSchema, MAX_CELLAR_UNITS, MAX_MATURED_SEASONS, TraditionIdSchema, DistantCityIdSchema, MAX_CARAVAN_UNITS, CONDITION_IDS, GOOD_IDS, GoodIdSchema, MAX_ORDER_UNITS, MAX_SEASONAL_ORDERS, OutskirtsActivityKindSchema, OutskirtsEncounterIdSchema, SeasonSchema, VictoryRuleSchema, type GoodId, type StockGoodId, FamilyRoleSchema, GuildIdSchema, HeroTaskKindSchema, MAX_HEALTH, MAX_DOWRY_GOLD, MAX_PACT_COLLATERAL_GOLD, PactClauseOfferSchema, MIN_HEALTH, RoomIdSchema, SafeIdSchema, TRAIT_IDS, type TraitId, WorkshopKindSchema } from "@guildmark/core";

export const IdObject = z.object({ id: SafeIdSchema }).passthrough();
export const MAX_ENTITIES = 4096;

export const EnergyValue = z.number().finite().int().min(0).max(10);
export const MinuteValue = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
/** Health fields are optional so older saves still load (`ensureHouseSeats` backfills them). */
export const SavedMember = IdObject.extend({
  health: z.number().finite().int().min(MIN_HEALTH).max(MAX_HEALTH).optional(),
  energy: EnergyValue.optional(),
  maxEnergy: EnergyValue.min(1).optional(),
  conditions: z
    .array(
      z.object({
        id: z.enum(CONDITION_IDS as [string, ...string[]]),
        appliedAtMinute: MinuteValue,
        expiresAtMinute: MinuteValue.nullable(),
      })
    )
    .max(CONDITION_IDS.length)
    .optional(),
  // Sprint 03 genealogy; optional so older saves still load.
  spouseMemberId: SafeIdSchema.optional(),
  parentIds: z.array(SafeIdSchema).max(2).optional(),
});

/** Lineage records are display-only, but still bounded. */
export const SavedAncestor = z
  .object({
    id: SafeIdSchema,
    name: z.string().min(1).max(80),
    sex: z.enum(["m", "f"]),
    diedAtYear: z.number().finite().int().min(0).max(100_000),
    ageAtDeath: z.number().finite().int().min(0).max(200),
    role: FamilyRoleSchema,
    guild: GuildIdSchema.nullable(),
    guildRank: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    traits: z.array(z.enum(TRAIT_IDS as [TraitId, ...TraitId[]])).max(TRAIT_IDS.length),
    wasHead: z.boolean(),
  })
  .strict();

/** An unknown task kind would crash the tick loop, so tasks are checked on load. */
export const SavedPawn = z
  .object({
    memberId: SafeIdSchema,
    activeTask: z
      .object({
        kind: HeroTaskKindSchema,
        targetGuild: GuildIdSchema.optional(),
        escrowGold: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
      })
      .passthrough()
      .nullable(),
  })
  .passthrough();

/** The tick loop indexes room and level tables, so a malformed homestead must not load. */
export const SavedHomestead = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  rooms: z
    .array(z.object({ id: RoomIdSchema, tier: z.union([z.literal(1), z.literal(2), z.literal(3)]) }))
    .max(4),
  homeCondition: z.number().finite().int().min(0).max(100),
  winterCellarStocked: z.boolean(),
  // Sprint 03 courtyard and leases; optional so Sprint 02 saves still load (`ensureHouseSeats` backfills them).
  yardUpgrades: z.array(HomesteadYardIdSchema).max(HOMESTEAD_YARD_IDS.length).optional(),
  leasedPlotIds: z.array(SafeIdSchema).max(16).optional(),
});

/** The tick loop prices broached batches by good, so unknown goods must not load. */
export const SavedCellarBatch = z
  .object({
    id: SafeIdSchema,
    goodId: CellarGoodIdSchema,
    units: z.number().finite().int().min(1).max(MAX_CELLAR_UNITS),
    laidAtMinute: MinuteValue,
    targetSeasons: z.union([z.literal(1), z.literal(2)]),
    maturedSeasons: z.number().finite().int().min(0).max(MAX_MATURED_SEASONS),
  })
  .strict();

export const GoodUnits = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const goodShape = <T extends z.ZodTypeAny>(value: T) =>
  Object.fromEntries(GOOD_IDS.map((g) => [g, value])) as Record<GoodId, T>;
export const stockGoodShape = <T extends z.ZodTypeAny>(value: T) =>
  Object.fromEntries(ALL_STOCK_GOOD_IDS.map((g) => [g, value])) as Record<StockGoodId, T>;
export const SavedOutskirtsEncounter = z
  .object({
    id: SafeIdSchema,
    encounterId: OutskirtsEncounterIdSchema,
    memberId: SafeIdSchema,
    activityKind: OutskirtsActivityKindSchema,
    createdAtMinute: MinuteValue,
    expiresAtMinute: MinuteValue,
  })
  .strict();
/** The tick loop prices and trades these, so unknown goods or seasons must not load. */
export const SavedMarket = z.object({ stocks: z.object(goodShape(GoodUnits)).strict() });
export const SavedSeasonalOrders = z
  .array(
    z.object({
      goodId: GoodIdSchema,
      buySeason: SeasonSchema,
      sellSeason: SeasonSchema,
      targetUnits: z.number().finite().int().min(1).max(MAX_ORDER_UNITS),
    })
  )
  .max(MAX_SEASONAL_ORDERS);
/** Older yards have 3 slots (`ensureHouseSeats` adds the 4th). */
export const SavedWorkshop = IdObject.extend({
  slots: z.array(SafeIdSchema.nullable()).min(3).max(4),
  counterfeitTargetDynastyId: SafeIdSchema.optional(),
});

export const CoinValue = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const SavedPoint = z.object({ x: z.number().finite(), y: z.number().finite() });
export const SavedSegment = z
  .object({ from: SavedPoint, to: SavedPoint, lengthPx: z.number().finite(), speedFactor: z.number().finite() })
  .passthrough();
export const SavedTravel = z
  .object({
    route: z.object({ segments: z.array(SavedSegment).max(MAX_ENTITIES) }).passthrough(),
    segIndex: z.number().finite().int().min(0),
    segOffsetPx: z.number().finite().min(0),
    position: SavedPoint,
    done: z.boolean(),
    passedTriggers: z.array(z.string().max(64)).max(MAX_ENTITIES),
  })
  .passthrough();
/** The tick loop walks these carts and settles their escrows, so malformed ones must not load. */
export const SavedCaravan = z.object({
  id: SafeIdSchema,
  ownerDynastyId: SafeIdSchema,
  tradingHouseId: SafeIdSchema,
  cityId: DistantCityIdSchema,
  cargoGood: GoodIdSchema,
  units: z.number().finite().int().min(1).max(MAX_CARAVAN_UNITS),
  armedGuard: z.boolean(),
  phase: z.enum(CARAVAN_PHASES),
  position: SavedPoint,
  travel: SavedTravel.nullable(),
  abroadRemainingMinutes: MinuteValue,
  tollEscrowGold: CoinValue,
  payoutEscrowGold: CoinValue,
  ambushed: z.boolean(),
});

export const SavedVoteAction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("foundWorkshop"), plotId: SafeIdSchema, workshopKind: WorkshopKindSchema }).strict(),
  z
    .object({
      kind: z.literal("equipSlot"),
      workshopId: SafeIdSchema,
      slotIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
      optionId: SafeIdSchema,
    })
    .strict(),
  z.object({ kind: z.literal("breakPact"), pactId: SafeIdSchema }).strict(),
  z.object({ kind: z.literal("upgradeHome"), targetLevel: z.union([z.literal(2), z.literal(3), z.literal(4)]) }).strict(),
  z.object({ kind: z.literal("buildHomeRoom"), roomId: RoomIdSchema }).strict(),
  z
    .object({
      kind: z.literal("dispatchCaravan"),
      tradingHouseId: SafeIdSchema,
      cityId: DistantCityIdSchema,
      cargoGood: GoodIdSchema,
      units: z.number().finite().int().min(1).max(MAX_CARAVAN_UNITS),
      armedGuard: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal("treasurySpend"), amountGold: CoinValue, reason: z.string().max(120) }).strict(),
  z.object({ kind: z.literal("electHouseHead"), memberId: SafeIdSchema }).strict(),
  z
    .object({
      kind: z.literal("proposeMarriage"),
      targetDynastyId: SafeIdSchema,
      proposerMemberId: SafeIdSchema,
      targetMemberId: SafeIdSchema,
      receivingDynastyId: SafeIdSchema,
      dowryGold: z.number().finite().int().min(0).max(MAX_DOWRY_GOLD),
    })
    .strict(),
  z.object({ kind: z.literal("acceptMarriage"), proposalId: SafeIdSchema }).strict(),
  z.object({ kind: z.literal("adoptTradition"), traditionId: TraditionIdSchema }).strict(),
  z.object({ kind: z.literal("buildHomesteadYard"), upgradeId: HomesteadYardIdSchema }).strict(),
  z.object({ kind: z.literal("relocateManor"), plotId: SafeIdSchema }).strict(),
  z
    .object({
      kind: z.literal("proposePact"),
      targetDynastyId: SafeIdSchema,
      clause: PactClauseOfferSchema,
      collateralGold: z.number().finite().int().min(0).max(MAX_PACT_COLLATERAL_GOLD),
    })
    .strict(),
  z.object({ kind: z.literal("acceptPact"), proposalId: SafeIdSchema }).strict(),
]);

export const SavedMarriageProposal = z
  .object({
    id: SafeIdSchema,
    proposerDynastyId: SafeIdSchema,
    targetDynastyId: SafeIdSchema,
    proposerMemberId: SafeIdSchema,
    targetMemberId: SafeIdSchema,
    receivingDynastyId: SafeIdSchema,
    dowryGold: z.number().finite().int().min(0).max(MAX_DOWRY_GOLD),
    escrowGold: z.number().finite().int().min(0).max(MAX_DOWRY_GOLD),
    createdAtMinute: MinuteValue,
    expiresAtMinute: MinuteValue,
  })
  .strict();

export const SavedHouseVote = z
  .object({
    id: SafeIdSchema,
    proposerMemberId: SafeIdSchema,
    action: SavedVoteAction,
    escrowGold: CoinValue,
    createdAtMinute: MinuteValue,
    expiresAtMinute: MinuteValue,
    yesMemberIds: z.array(SafeIdSchema).max(16),
    noMemberIds: z.array(SafeIdSchema).max(16),
  })
  .strict();

export const SavedRelation = z
  .object({
    houseAId: SafeIdSchema,
    houseBId: SafeIdSchema,
    trust: z.number().finite().int().min(-MAX_TRUST).max(MAX_TRUST),
    memories: z
      .array(
        z
          .object({
            kind: z.enum(DIPLOMACY_MEMORY_KINDS),
            delta: z.number().finite().int().min(-2 * MAX_TRUST).max(2 * MAX_TRUST),
            minute: MinuteValue,
          })
          .strict()
      )
      .max(MAX_DIPLOMACY_MEMORIES),
  })
  .strict();

export const SavedCoalition = (guildId: "yeomen" | "craftsmen" | "merchants") =>
  z
    .object({
      guildId: z.literal(guildId),
      aldermanDynastyId: SafeIdSchema.nullable(),
      statute: GuildStatuteIdSchema,
      votes: z.record(SafeIdSchema, SafeIdSchema).refine((v) => Object.keys(v).length <= 16, "too many votes"),
    })
    .strict();

export const SavedVictoryRule = VictoryRuleSchema;
const SavedVictoryStanding = z
  .object({
    dynastyId: SafeIdSchema,
    renown: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
    liquidGold: CoinValue,
    workshopsGold: CoinValue,
    homesteadGold: CoinValue,
    netWorthGold: CoinValue,
    grandeurScore: z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER),
  })
  .strict();
export const SavedVictoryOutcome = z
  .object({
    mode: z.enum(["chronicle_years", "ascendancy_race"]),
    achievedAtMinute: MinuteValue,
    achievedYear: z.number().finite().int().min(0).max(1_000_000),
    winnerDynastyId: SafeIdSchema,
    standings: z.array(SavedVictoryStanding).max(16),
    continuedFreePlay: z.boolean(),
  })
  .strict();

/** Bounded structural validation of a persisted `WorldState`. */
