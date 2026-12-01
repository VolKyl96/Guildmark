import { promises as fsp } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  CARAVAN_PHASES,
  CellarGoodIdSchema,
  DIPLOMACY_MEMORY_KINDS,
  GuildStatuteIdSchema,
  MAX_DIPLOMACY_MEMORIES,
  MAX_TRUST,
  HOMESTEAD_YARD_IDS,
  HomesteadYardIdSchema,
  MAX_CELLAR_UNITS,
  MAX_MATURED_SEASONS,
  TraditionIdSchema,
  YEAR_THEME_IDS,
  DistantCityIdSchema,
  MAX_CARAVAN_UNITS,
  CONDITION_IDS,
  GOOD_IDS,
  GoodIdSchema,
  MAX_ORDER_UNITS,
  MAX_SEASONAL_ORDERS,
  SeasonSchema,
  type GoodId,
  FamilyRoleSchema,
  GUILDMARK_VERSION,
  HEIRLOOM_IDS,
  MAX_ANCESTORS,
  GuildIdSchema,
  HeroTaskKindSchema,
  MAX_HEALTH,
  MAX_OPEN_HOUSE_VOTES,
  MAX_DOWRY_GOLD,
  MAX_OPEN_MARRIAGE_PROPOSALS,
  MIN_HEALTH,
  RoomIdSchema,
  SafeIdSchema,
  SEASONS,
  TRAIT_IDS,
  type TraitId,
  WorkshopKindSchema,
  chronicleYearOf,
  seasonOf,
  type WorldState,
} from "@guildmark/core";

/** 1 = Sprint 01 (the field is absent), 2 = Sprint 02, 3 = Sprint 03. `ensureHouseSeats` upgrades older worlds on load. */
export const SAVE_SCHEMA_VERSION = 3;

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
    townId: z.literal("kronburg"),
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

const IdObject = z.object({ id: SafeIdSchema }).passthrough();
const MAX_ENTITIES = 4096;

const EnergyValue = z.number().finite().int().min(0).max(10);
const MinuteValue = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
/** Health fields are optional so older saves still load (`ensureHouseSeats` backfills them). */
const SavedMember = IdObject.extend({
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
const SavedAncestor = z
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
const SavedPawn = z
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
const SavedHomestead = z.object({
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
const SavedCellarBatch = z
  .object({
    id: SafeIdSchema,
    goodId: CellarGoodIdSchema,
    units: z.number().finite().int().min(1).max(MAX_CELLAR_UNITS),
    laidAtMinute: MinuteValue,
    targetSeasons: z.union([z.literal(1), z.literal(2)]),
    maturedSeasons: z.number().finite().int().min(0).max(MAX_MATURED_SEASONS),
  })
  .strict();

const GoodUnits = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
const goodShape = <T extends z.ZodTypeAny>(value: T) =>
  Object.fromEntries(GOOD_IDS.map((g) => [g, value])) as Record<GoodId, T>;
/** The tick loop prices and trades these, so unknown goods or seasons must not load. */
const SavedMarket = z.object({ stocks: z.object(goodShape(GoodUnits)).strict() });
const SavedSeasonalOrders = z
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
const SavedWorkshop = IdObject.extend({ slots: z.array(SafeIdSchema.nullable()).min(3).max(4) });

const CoinValue = z.number().finite().int().min(0).max(Number.MAX_SAFE_INTEGER);
const SavedPoint = z.object({ x: z.number().finite(), y: z.number().finite() });
const SavedSegment = z
  .object({ from: SavedPoint, to: SavedPoint, lengthPx: z.number().finite(), speedFactor: z.number().finite() })
  .passthrough();
const SavedTravel = z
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
const SavedCaravan = z.object({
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

const SavedVoteAction = z.discriminatedUnion("kind", [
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
]);

const SavedMarriageProposal = z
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

const SavedHouseVote = z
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

const SavedRelation = z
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

const SavedCoalition = (guildId: "yeomen" | "craftsmen" | "merchants") =>
  z
    .object({
      guildId: z.literal(guildId),
      aldermanDynastyId: SafeIdSchema.nullable(),
      statute: GuildStatuteIdSchema,
      votes: z.record(SafeIdSchema, SafeIdSchema).refine((v) => Object.keys(v).length <= 16, "too many votes"),
    })
    .strict();

/** Bounded structural validation of a persisted `WorldState`. */
export const SavedWorldSchema = z
  .object({
    id: SafeIdSchema,
    townId: z.literal("kronburg"),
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
          seasonalOrders: SavedSeasonalOrders.optional(),
          merchantStock: z.object(goodShape(GoodUnits.optional())).strict().optional(),
          houseVotes: z.array(SavedHouseVote).max(MAX_OPEN_HOUSE_VOTES).optional(),
          // Optional so older saves still load (`ensureHouseSeats` backfills it).
          homestead: SavedHomestead.optional(),
          // Sprint 03; optional so older saves still load.
          cellarBatches: z.array(SavedCellarBatch).max(3).optional(),
          lastFreeCompanySeason: MinuteValue.optional(),
          pawns: z.array(SavedPawn).max(MAX_ENTITIES).optional(),
          // Optional so older saves still load (`ensureHouseSeats` backfills them).
          ancestors: z.array(SavedAncestor).max(MAX_ANCESTORS).optional(),
          heirlooms: z.array(z.enum(HEIRLOOM_IDS)).max(HEIRLOOM_IDS.length).optional(),
          members: z.array(SavedMember).max(MAX_ENTITIES),
          hero: z.object({ memberId: SafeIdSchema }).passthrough(),
          secretBag: z.object({}).passthrough(),
        })
      )
      .min(1)
      .max(16),
    workshops: z.array(SavedWorkshop).max(MAX_ENTITIES),
    market: SavedMarket.optional(),
    // Optional so older saves still load (`ensureHouseSeats` backfills it).
    caravans: z.array(SavedCaravan).max(MAX_ENTITIES).optional(),
    customers: z.array(IdObject).max(MAX_ENTITIES),
    pacts: z.array(IdObject).max(MAX_ENTITIES),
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
  })
  .strict();

export interface LoadedSave {
  readonly meta: SaveMeta;
  readonly world: WorldState;
  /** True when the primary world file was unusable and `.prev` was used. */
  readonly recoveredFromPrev: boolean;
}

const RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const MAX_RENAME_ATTEMPTS = 8;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function errCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null ? (error as { code?: string }).code : undefined;
}

/** `rename` with bounded exponential backoff for transient Windows locks. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await fsp.rename(from, to);
      return;
    } catch (error) {
      if (!RETRY_CODES.has(errCode(error) ?? "") || attempt >= MAX_RENAME_ATTEMPTS - 1) throw error;
      await sleep(10 * 2 ** attempt);
    }
  }
}

/** Writes `<file>.tmp` (fsynced), rotates the current file to `.prev`, renames into place. */
async function writeAtomic(file: string, contents: string): Promise<void> {
  const tmp = `${file}.tmp`;
  const handle = await fsp.open(tmp, "w");
  try {
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await renameWithRetry(file, `${file}.prev`);
  } catch (error) {
    if (errCode(error) !== "ENOENT") throw error;
  }
  await renameWithRetry(tmp, file);
}

async function readValidated<T>(file: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(JSON.parse(await fsp.readFile(file, "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads `file`, falling back to `file.prev` when missing, truncated, or invalid. */
async function readWithFallback<T>(file: string, schema: z.ZodType<T>): Promise<{ value: T; fromPrev: boolean } | null> {
  const primary = await readValidated(file, schema);
  if (primary !== null) return { value: primary, fromPrev: false };
  const prev = await readValidated(`${file}.prev`, schema);
  return prev !== null ? { value: prev, fromPrev: true } : null;
}

export function metaFor(slot: string, world: WorldState, now: Date = new Date()): SaveMeta {
  const head = world.dynasties.find((d) => !d.isBot) ?? world.dynasties[0];
  return {
    slot,
    townId: world.townId,
    houseName: head?.houseName ?? "—",
    year: chronicleYearOf(world.minute),
    season: seasonOf(world.minute),
    minute: world.minute,
    version: GUILDMARK_VERSION,
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAtIso: now.toISOString(),
  };
}

/**
 * Single-owner save store. Only the host process may construct one; every write
 * for the directory is serialized through one promise chain.
 */
export class SaveStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly dir: string) {}

  private paths(slotRaw: string): { meta: string; world: string; slot: string } {
    const slot = SaveSlotSchema.parse(slotRaw);
    return {
      slot,
      meta: path.join(this.dir, `${slot}.meta.json`),
      world: path.join(this.dir, `${slot}.world.json`),
    };
  }

  private serialize<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** World first, meta last: a meta header never points at an unwritten world. */
  async save(slotRaw: string, world: WorldState, now: Date = new Date()): Promise<SaveMeta> {
    const p = this.paths(slotRaw);
    const meta = metaFor(p.slot, world, now);
    return this.serialize(async () => {
      await fsp.mkdir(this.dir, { recursive: true });
      await writeAtomic(p.world, JSON.stringify(world));
      await writeAtomic(p.meta, JSON.stringify(meta));
      return meta;
    });
  }

  /** Reads ONLY the lightweight `.meta.json` headers, newest first. */
  async listSaves(): Promise<SaveMeta[]> {
    let names: string[];
    try {
      names = await fsp.readdir(this.dir);
    } catch (error) {
      if (errCode(error) === "ENOENT") return [];
      throw error;
    }
    const out: SaveMeta[] = [];
    for (const name of names) {
      if (!name.endsWith(".meta.json")) continue;
      const slot = name.slice(0, -".meta.json".length);
      if (!SaveSlotSchema.safeParse(slot).success) continue;
      const meta = await readWithFallback(path.join(this.dir, name), SaveMetaSchema);
      if (meta && meta.value.slot === slot) out.push(meta.value);
    }
    return out.sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  }

  async loadSave(slotRaw: string): Promise<LoadedSave> {
    const p = this.paths(slotRaw);
    return this.serialize(async () => {
      const world = await readWithFallback(p.world, SavedWorldSchema);
      if (!world) throw new Error(`save "${p.slot}" is missing or corrupt`);
      const meta = await readWithFallback(p.meta, SaveMetaSchema);
      const state = world.value as unknown as WorldState;
      return {
        meta: meta?.value ?? metaFor(p.slot, state),
        world: state,
        recoveredFromPrev: world.fromPrev,
      };
    });
  }
}
