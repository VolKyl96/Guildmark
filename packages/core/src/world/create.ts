import { DEFAULT_HOMESTEAD } from "../dynasty/homestead";
import {
  makePawns,
  makeTableSeats,
  startingGoldForSeats,
  DEFAULT_POCKET_GOLD,
  type HouseSeatCount,
} from "../dynasty/houseSeats";
import { DEFAULT_HEALTH_FIELDS } from "../dynasty/health";
import type { DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import { deriveCivicRank } from "../economy/freeman";
import { CUSTOMER_STRATA, STRATUM_PROFILES, type CustomerStratum, type TownCustomer } from "../economy/customers";
import { GUILD_RANK_DEFS, ORIGIN_DEFS, type GuildId, type GuildRank, type OriginId } from "../economy/guilds";
import { initialMarket } from "../economy/market";
import { computeWorkshopMetrics, deriveYardVisualState, type Workshop } from "../economy/workshops";
import { m, type Msg } from "../i18n/types";
import type { Vec2, WorkshopKind } from "../nav/types";
import { hashSeed32, hiddenRoll } from "../rng/prng";
import { chronicleYearOf, DAY_START_MINUTE } from "../time/clock";
import { getTownGraph, type TownId } from "../towns/registry";
import { rollSeasonDisaster } from "./disaster";
import { initialCoalitions } from "../politics/coalitions";
import { openCivicProject } from "../politics/civicProjects";
import { initialMagistrat } from "../politics/magistrat";
import { DEFAULT_NIGHT_STAMINA } from "../politics/syndicateIds";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "../politics/diplomacy";
import { rollYearTheme } from "./yearThemes";
import type { Dynasty, Pact, WorldState } from "./types";

export interface CreateWorldOptions {
  readonly worldId?: string;
  readonly townId?: TownId;
  /** Host-only 32-bit secret; the host should supply it from a CSPRNG. */
  readonly secret?: number;
  readonly playerHouseName?: string;
  readonly townTreasuryGold?: number;
  /** Starting origin of the player's house (default `"yeomen"`). */
  readonly playerOrigin?: OriginId;
  /** Human seats sharing the player's house (default 1 = solo). */
  readonly playerHouseSeatCount?: HouseSeatCount;
}

export const PLAYER_DYNASTY_ID = "dyn_player";
export const HOLTZ_DYNASTY_ID = "dyn_holtz";
export const ERASMUS_DYNASTY_ID = "dyn_erasmus";
export const INITIAL_TREASURY_GOLD = 2640;

export function plotDoorway(plotId: string, townId: TownId = "kronburg"): Vec2 {
  const plot = getTownGraph(townId).plots.find((p) => p.id === plotId);
  if (!plot) throw new Error(`Unknown plot: ${plotId}`);
  return plot.doorway;
}

interface HouseSeed {
  readonly id: string;
  readonly houseName: string;
  readonly heraldry: DynastyHeraldry;
  readonly origin: OriginId;
  readonly manorPlotId: string;
  readonly gold: number;
  readonly renown: number;
  readonly guildmarkRank: number;
  readonly traditions: readonly TraditionId[];
  readonly members: readonly Omit<DynastyMember, keyof typeof DEFAULT_HEALTH_FIELDS>[];
  readonly isBot: boolean;
}

/** Guild standing of a member: trade XP starts at the rank's threshold. */
function standing(guild: GuildId | null, guildRank: GuildRank) {
  return { guild, guildRank, tradeXp: GUILD_RANK_DEFS[guildRank].requiredTradeXp };
}

/** Plots the player's house starts with, per origin; never crosses its guild. */
const PLAYER_WORKSHOP_PLOTS: Readonly<Record<OriginId, readonly string[]>> = {
  yeomen: ["ws_mill_bakery", "ws_south_farmstead"],
  craftsmen: ["ws_mill_brewery"],
  merchants: ["plot_crossroads_inn"],
  noble: [],
  freeman: [],
};

export function workshopIdForPlot(plotId: string): string {
  return `wk_${plotId.replace(/^[a-z]+_/, "")}`;
}

function houseSeeds(playerHouseName: string, playerOrigin: OriginId, seatCount: HouseSeatCount): readonly HouseSeed[] {
  const o = ORIGIN_DEFS[playerOrigin];
  const owned = PLAYER_WORKSHOP_PLOTS[playerOrigin].map(workshopIdForPlot);
  const assign = (i: number) => (owned[i] !== undefined ? { assignedWorkshopId: owned[i] } : {});
  const adult = standing(o.guild, o.startingRank);
  return [
    {
      id: PLAYER_DYNASTY_ID,
      houseName: playerHouseName,
      heraldry: { primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" },
      origin: playerOrigin,
      manorPlotId: "manor_mill_house",
      gold: startingGoldForSeats(o.startingGold, seatCount),
      renown: o.startingRenown,
      guildmarkRank: 1,
      traditions: ["brook_guild"],
      isBot: false,
      members: [
        { id: "mem_player_head", name: "Andriy", sex: "m", ageYears: 38, role: "master", traits: ["golden_hands"], isHead: true, spouseMemberId: "mem_player_wife", ...adult, ...assign(0) },
        { id: "mem_player_wife", name: "Olena", sex: "f", ageYears: 34, role: "factor", traits: ["keen_merchant"], isHead: false, spouseMemberId: "mem_player_head", ...adult, ...assign(1) },
        { id: "mem_player_heir", name: "Taras", sex: "m", ageYears: 14, role: "heir", traits: ["iron_will"], isHead: false, parentIds: ["mem_player_head", "mem_player_wife"], ...standing(o.guild, 0) },
        // Adult co-owners for shared-house seats 3 and 4.
        ...(seatCount >= 3 ? [{ id: "mem_player_cousin", name: "Bohdan", sex: "m" as const, ageYears: 30, role: "envoy" as const, traits: ["sharp_tongue" as const], isHead: false, ...adult }] : []),
        ...(seatCount >= 4 ? [{ id: "mem_player_sister", name: "Iryna", sex: "f" as const, ageYears: 27, role: "warden" as const, traits: ["keen_merchant" as const], isHead: false, ...adult }] : []),
      ],
    },
    {
      id: "dyn_goldscale",
      houseName: "Goldscale",
      heraldry: { primaryHex: "#1d3a5f", accentHex: "#d8b45a", sigil: "scales" },
      origin: "merchants",
      manorPlotId: "manor_market_house",
      gold: 220,
      renown: 24,
      guildmarkRank: 2,
      traditions: ["fair_measure"],
      isBot: true,
      members: [
        { id: "mem_goldscale_head", name: "Martin Goldscale", sex: "m", ageYears: 52, role: "factor", traits: ["keen_merchant", "sharp_tongue"], isHead: true, ...standing("merchants", 2), assignedWorkshopId: "wk_market_trading" },
        { id: "mem_goldscale_son", name: "Lukas Goldscale", sex: "m", ageYears: 24, role: "envoy", traits: ["sharp_tongue"], isHead: false, parentIds: ["mem_goldscale_head"], ...standing("merchants", 1) },
      ],
    },
    {
      id: "dyn_bruno",
      houseName: "Bruno",
      heraldry: { primaryHex: "#2b2b2b", accentHex: "#b8562e", sigil: "anvil" },
      origin: "craftsmen",
      manorPlotId: "manor_upper_east",
      gold: 180,
      renown: 18,
      guildmarkRank: 3,
      traditions: ["steel_stamp"],
      isBot: true,
      members: [
        { id: "mem_bruno_head", name: "Master Bruno", sex: "m", ageYears: 47, role: "master", traits: ["golden_hands", "iron_will"], isHead: true, ...standing("craftsmen", 2), assignedWorkshopId: "wk_mill_smithy" },
        { id: "mem_bruno_daughter", name: "Greta", sex: "f", ageYears: 19, role: "warden", traits: ["iron_will"], isHead: false, parentIds: ["mem_bruno_head"], ...standing("craftsmen", 1), assignedWorkshopId: "wk_upper_weavery" },
      ],
    },
    {
      id: "dyn_raven",
      houseName: "Raven",
      heraldry: { primaryHex: "#241a2e", accentHex: "#9aa4b8", sigil: "raven" },
      origin: "merchants",
      manorPlotId: "manor_upper_west",
      gold: 200,
      renown: 20,
      guildmarkRank: 2,
      traditions: ["sealed_word"],
      isBot: true,
      members: [
        { id: "mem_raven_head", name: "Widow Raven", sex: "f", ageYears: 56, role: "master", traits: ["night_fox", "golden_hands"], isHead: true, ...standing("merchants", 2), assignedWorkshopId: "wk_upper_apothecary" },
        { id: "mem_raven_nephew", name: "Edric", sex: "m", ageYears: 28, role: "envoy", traits: ["night_fox"], isHead: false, ...standing("merchants", 1) },
      ],
    },
    {
      id: HOLTZ_DYNASTY_ID,
      houseName: "Holtz",
      heraldry: { primaryHex: "#3d4a22", accentHex: "#c8a65a", sigil: "wheatsheaf" },
      origin: "yeomen",
      manorPlotId: "manor_outskirts_estate",
      gold: 200,
      renown: 16,
      guildmarkRank: 2,
      traditions: ["brook_guild"],
      isBot: true,
      members: [
        { id: "mem_holtz_head", name: "Konrad Holtz", sex: "m", ageYears: 49, role: "master", traits: ["iron_will"], isHead: true, spouseMemberId: "mem_holtz_wife", ...standing("yeomen", 2), assignedWorkshopId: "wk_east_pasture" },
        { id: "mem_holtz_wife", name: "Hedwig Holtz", sex: "f", ageYears: 44, role: "warden", traits: ["golden_hands"], isHead: false, spouseMemberId: "mem_holtz_head", ...standing("yeomen", 1), assignedWorkshopId: "wk_ne_mine" },
      ],
    },
    {
      id: ERASMUS_DYNASTY_ID,
      houseName: "Erasmus",
      heraldry: { primaryHex: "#6b2d1f", accentHex: "#e0c47a", sigil: "scroll" },
      origin: "freeman",
      manorPlotId: "manor_suburb_tribune",
      gold: ORIGIN_DEFS.freeman.startingGold,
      renown: ORIGIN_DEFS.freeman.startingRenown,
      guildmarkRank: 1,
      traditions: ["fair_measure"],
      isBot: true,
      members: [
        { id: "mem_erasmus_head", name: "Erasmus", sex: "m", ageYears: 45, role: "envoy", traits: ["sharp_tongue", "iron_will"], isHead: true, guild: null, guildRank: 0, tradeXp: 0 },
        { id: "mem_erasmus_niece", name: "Clara Erasmus", sex: "f", ageYears: 21, role: "warden", traits: ["keen_merchant"], isHead: false, guild: null, guildRank: 0, tradeXp: 0 },
      ],
    },
  ];
}

interface WorkshopSeed {
  readonly plotId: string;
  readonly kind: WorkshopKind;
  readonly owner: string;
  readonly name: Msg;
  readonly policy: Workshop["policy"];
}

/**
 * Default owners. Every origin takes over the seeds listed in `PLAYER_WORKSHOP_PLOTS`
 * (the yeomen player takes Holtz's bakery and farmstead), so all 3 guilds always trade.
 */
const WORKSHOP_SEEDS: readonly WorkshopSeed[] = [
  { plotId: "ws_mill_bakery", kind: "bakery", owner: HOLTZ_DYNASTY_ID, name: m("Пекарня біля Млина", "Mill Bakery"), policy: "standard" },
  { plotId: "ws_south_farmstead", kind: "farmstead", owner: HOLTZ_DYNASTY_ID, name: m("Південний Фільварок", "South Farmstead"), policy: "volume" },
  { plotId: "plot_east_pasture", kind: "pasture", owner: HOLTZ_DYNASTY_ID, name: m("Пасовища Гольців", "Holtz Pastures"), policy: "volume" },
  { plotId: "plot_ne_mine", kind: "mine", owner: HOLTZ_DYNASTY_ID, name: m("Штольня Гольців", "Holtz Adit"), policy: "standard" },
  { plotId: "ws_market_trading", kind: "trading_house", owner: "dyn_goldscale", name: m("Торговий Дім Голдскейлів", "Goldscale Trading House"), policy: "standard" },
  { plotId: "plot_crossroads_inn", kind: "tavern", owner: "dyn_goldscale", name: m("Заїзд «Золотий Віз»", "The Golden Wain Inn"), policy: "standard" },
  { plotId: "ws_mill_brewery", kind: "brewery", owner: "dyn_bruno", name: m("Броварня Струмка", "Brookside Brewery"), policy: "volume" },
  { plotId: "ws_mill_smithy", kind: "smithy", owner: "dyn_bruno", name: m("Кузня Майстра Бруно", "Master Bruno's Smithy"), policy: "guildmark" },
  { plotId: "ws_upper_weavery", kind: "weavery", owner: "dyn_bruno", name: m("Ткальня Бруно", "Bruno's Weavery"), policy: "guildmark" },
  { plotId: "ws_upper_apothecary", kind: "apothecary", owner: "dyn_raven", name: m("Аптека Вдови Рейвен", "Widow Raven's Apothecary"), policy: "guildmark" },
];

/** A fresh, fairly priced workshop owned by `owner` on `plotId`. */
export function makeWorkshop(
  plotId: string,
  kind: WorkshopKind,
  owner: Dynasty,
  name: Msg,
  policy: Workshop["policy"],
  minute: number,
  rawStock = 0,
  finishedStock = 0,
  wear = 0,
  townId: TownId = "kronburg"
): Workshop {
  const draft: Workshop = {
    id: workshopIdForPlot(plotId),
    plotId,
    kind,
    ownerDynastyId: owner.id,
    name,
    slots: [null, null, null, null],
    policy,
    priceGold: 1,
    rawStock,
    maxRawStock: 12,
    finishedStock,
    maxFinishedStock: 18,
    progressMinutes: 0,
    wear,
    visualState: "working",
    lastSaleMinute: null,
    lastSaleAmountGold: 0,
  };
  const priced = { ...draft, priceGold: computeWorkshopMetrics(draft, owner, townId).suggestedFairPriceGold };
  return { ...priced, visualState: deriveYardVisualState(priced, minute) };
}

function seedsForOrigin(origin: OriginId): readonly WorkshopSeed[] {
  const mine = PLAYER_WORKSHOP_PLOTS[origin];
  return WORKSHOP_SEEDS.map((ws) => (mine.includes(ws.plotId) ? { ...ws, owner: PLAYER_DYNASTY_ID } : ws));
}

const CUSTOMER_HOMES: Readonly<Record<CustomerStratum, readonly string[]>> = {
  folk: ["plot_crossroads_inn", "plot_wharf_store", "plot_east_pasture", "plot_ne_mine"],
  burghers: ["plot_guildhall", "plot_crossroads_inn", "plot_wharf_store"],
  patricians: ["plot_cathedral", "plot_magistrat", "plot_guildhall"],
  caravans: ["plot_crossroads_inn", "plot_east_pasture"],
};
const CUSTOMER_COUNTS: Readonly<Record<CustomerStratum, number>> = { folk: 6, burghers: 4, patricians: 3, caravans: 3 };
const CUSTOMER_NAMES: readonly string[] = [
  "Hanna", "Petro", "Marta", "Ivan", "Sofia", "Bohdan", "Ilse", "Konrad",
  "Ulrike", "Dietrich", "Ostap", "Yaryna", "Wilhelm", "Zofia", "Hassan", "Arvid",
];

function makeCustomers(secret: number, townId: TownId): TownCustomer[] {
  const out: TownCustomer[] = [];
  let n = 0;
  for (const stratum of CUSTOMER_STRATA) {
    const homes = CUSTOMER_HOMES[stratum];
    for (let i = 0; i < CUSTOMER_COUNTS[stratum]; i++) {
      const id = `cust_${String(n + 1).padStart(2, "0")}`;
      const homePlotId = homes[i % homes.length];
      out.push({
        id,
        name: CUSTOMER_NAMES[n % CUSTOMER_NAMES.length],
        stratum,
        homePlotId,
        purseGold: Math.ceil(STRATUM_PROFILES[stratum].budgetGold * 1.5),
        position: plotDoorway(homePlotId, townId),
        travel: null,
        targetWorkshopId: null,
        state: "at_home",
        cooldownUntilMinute: DAY_START_MINUTE + 60 + Math.floor(hiddenRoll(secret, `cust:init:${id}`) * 180),
      });
      n++;
    }
  }
  return out;
}

function makeDynasty(seed: HouseSeed, _secret: number, townId: TownId): Dynasty {
  const members: DynastyMember[] = seed.members.map((mem) => ({ ...mem, ...DEFAULT_HEALTH_FIELDS }));
  const pawns = makePawns(members, plotDoorway(seed.manorPlotId, townId));
  return {
    ...seed,
    servicePoints: ORIGIN_DEFS[seed.origin].startingServicePoints,
    civicRank: deriveCivicRank(ORIGIN_DEFS[seed.origin].startingServicePoints),
    members,
    hero: pawns[0],
    pawns,
    houseVotes: [],
    guildmarkHonor: 0,
    seasonalOrders: [],
    merchantStock: {},
    cellarBatches: [],
    homestead: DEFAULT_HOMESTEAD,
    ancestors: [],
    heirlooms: [],
    secretBag: {
      smuggledGoods: 0,
      secretPlotTargetId: null,
      nightStamina: DEFAULT_NIGHT_STAMINA,
    },
    ownEvidence: [],
  };
}

export function createInitialWorld(options: CreateWorldOptions = {}): WorldState {
  const townId = options.townId ?? "kronburg";
  const town = getTownGraph(townId);
  const secret = (options.secret ?? hashSeed32("guildmark:kronburg:default")) >>> 0;
  const origin = options.playerOrigin ?? "yeomen";
  const seatCount = options.playerHouseSeatCount ?? 1;
  const dynasties = houseSeeds(options.playerHouseName ?? "Velmar", origin, seatCount).map((s) => makeDynasty(s, secret, townId));
  // Richer origins and extra seats (capital + pockets) draw from the treasury so world gold never varies.
  const originGoldDelta = ORIGIN_DEFS[origin].startingGold - ORIGIN_DEFS.yeomen.startingGold;
  const seatGoldDelta =
    startingGoldForSeats(0, seatCount) + (seatCount >= 2 ? seatCount * DEFAULT_POCKET_GOLD : 0);

  const workshops: Workshop[] = seedsForOrigin(origin).map((ws) => {
    const plotName = townId === "kronburg" ? ws.name : (town.plots.find((p) => p.id === ws.plotId)?.name ?? ws.name);
    return makeWorkshop(
      ws.plotId,
      ws.kind,
      dynasties.find((d) => d.id === ws.owner)!,
      plotName,
      ws.policy,
      DAY_START_MINUTE,
      6,
      8,
      10,
      townId
    );
  });

  const pacts: Pact[] = [
    {
      id: "pact_iron_supply",
      title: m("Угода про Залізні Поставки", "Iron Supply Accord"),
      partyADynastyId: PLAYER_DYNASTY_ID,
      partyBDynastyId: "dyn_bruno",
      terms: m(
        "Кузня Бруно кує обручі для діжок пекарні за чесною мірою.",
        "Bruno's smithy forges hoops for the bakery's tubs at fair measure."
      ),
      status: "sealed",
      sealedAtMinute: 0,
    },
    {
      id: "pact_cloth_caravan",
      title: m("Суконна Караванна Грамота", "Cloth Caravan Compact"),
      partyADynastyId: "dyn_goldscale",
      partyBDynastyId: "dyn_bruno",
      terms: m(
        "Каравани Голдскейлів везуть сукно Бруно до Імперської брами.",
        "Goldscale caravans carry Bruno cloth to the Imperial Gate."
      ),
      status: "sealed",
      sealedAtMinute: 0,
    },
  ];

  const world: WorldState = {
    id: options.worldId ?? `world_${townId}`,
    townId,
    minute: DAY_START_MINUTE,
    pace: 1,
    secret,
    townTreasuryGold: Math.max(
      0,
      Math.floor(options.townTreasuryGold ?? INITIAL_TREASURY_GOLD) - originGoldDelta - seatGoldDelta
    ),
    dynasties,
    tableSeats: makeTableSeats(dynasties, PLAYER_DYNASTY_ID, seatCount),
    workshops,
    market: initialMarket(),
    caravans: [],
    customers: makeCustomers(secret, townId),
    pacts,
    marriageProposals: [],
    pactProposals: [],
    supplyCarts: [],
    recentSales: [],
    unrevealedDisaster: rollSeasonDisaster(secret, 0, townId),
    yearTheme: rollYearTheme(secret, chronicleYearOf(DAY_START_MINUTE)),
    relations: [],
    coalitions: initialCoalitions(dynasties),
    magistrat: initialMagistrat({ dynasties, workshops }, townId),
    civicProject: null,
    activeAuction: null,
    lastSpecialAuctionSeason: -1,
    operatives: [],
    districtWatches: [],
    secretPoisonings: [],
    courtCases: [],
    vendettas: [],
    wergildProposals: [],
    activeScene: null,
    yearFolios: [],
  };
  return openCivicProject(withRelationsFromPacts(world, pacts), 0);
}

/** Initial pacts open each pair's memory with a `sealed_pact` (stamped at the pact's minute). */
function withRelationsFromPacts(world: WorldState, pacts: readonly Pact[]): WorldState {
  const sealed = pacts.reduce(
    (w, p) => recordDiplomacy({ ...w, minute: p.sealedAtMinute }, p.partyADynastyId, p.partyBDynastyId, "sealed_pact", DIPLOMACY_DELTAS.sealed_pact),
    world
  );
  return { ...sealed, minute: world.minute };
}
