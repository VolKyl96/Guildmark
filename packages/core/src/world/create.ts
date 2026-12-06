import { DEFAULT_HOMESTEAD } from "../dynasty/homestead";
import {
  makePawns,
  makeTableSeats,
  startingGoldForSeats,
  DEFAULT_POCKET_GOLD,
  type HouseSeatCount,
  type TableHouseCount,
} from "../dynasty/houseSeats";
import { DEFAULT_HEALTH_FIELDS } from "../dynasty/health";
import type { DynastyMember } from "../dynasty/traits";
import { deriveCivicRank } from "../economy/freeman";
import { CUSTOMER_STRATA, STRATUM_PROFILES, type CustomerStratum, type TownCustomer } from "../economy/customers";
import { ORIGIN_DEFS, type OriginId } from "../economy/guilds";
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
import {
  ERASMUS_DYNASTY_ID,
  HOLTZ_DYNASTY_ID,
  houseSeeds,
  PLAYER_DYNASTY_ID,
  PLAYER_WORKSHOP_PLOTS,
  workshopIdForPlot,
  type HouseSeed,
} from "./houseSeeds";
import { DEFAULT_VICTORY_RULE, type VictoryRule } from "./victory";
import { rollYearTheme } from "./yearThemes";
import type { Dynasty, Pact, WorldState } from "./types";

export { ERASMUS_DYNASTY_ID, HOLTZ_DYNASTY_ID, PLAYER_DYNASTY_ID, workshopIdForPlot };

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
  /** Number of active houses at the table (`4..8`, default `6`). */
  readonly houseCount?: TableHouseCount;
  /** Initial seats allocated to each rival house (`1` or `2`, default `1`). */
  readonly seatsPerRivalHouse?: 1 | 2;
  /** Victory Chronicle rule chosen at lobby setup (default `"endless"`). */
  readonly victoryRule?: VictoryRule;
}

export const INITIAL_TREASURY_GOLD = 2640;

export function plotDoorway(plotId: string, townId: TownId = "kronburg"): Vec2 {
  const plot = getTownGraph(townId).plots.find((p) => p.id === plotId);
  if (!plot) throw new Error(`Unknown plot: ${plotId}`);
  return plot.doorway;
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
  const houseCount = options.houseCount ?? 6;
  const rivalSeats = options.seatsPerRivalHouse ?? 1;
  const dynasties = houseSeeds(options.playerHouseName ?? "Velmar", origin, seatCount)
    .slice(0, houseCount)
    .map((s) => makeDynasty(s, secret, townId));
  const dynastyIds = new Set(dynasties.map((d) => d.id));
  // Richer origins and extra seats (capital + pockets) draw from the treasury so world gold never varies.
  const originGoldDelta = ORIGIN_DEFS[origin].startingGold - ORIGIN_DEFS.yeomen.startingGold;
  const seatGoldDelta =
    startingGoldForSeats(0, seatCount) + (seatCount >= 2 ? seatCount * DEFAULT_POCKET_GOLD : 0);
  const extraHouseTreasury = houseCount > 6 ? (houseCount - 6) * 300 : 0;

  const workshops: Workshop[] = seedsForOrigin(origin).map((ws) => {
    const plotName = townId === "kronburg" ? ws.name : (town.plots.find((p) => p.id === ws.plotId)?.name ?? ws.name);
    const owner = dynasties.find((d) => d.id === ws.owner) ?? dynasties[0];
    return makeWorkshop(
      ws.plotId,
      ws.kind,
      owner,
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
      status: "sealed" as const,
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
      status: "sealed" as const,
      sealedAtMinute: 0,
    },
  ].filter((p) => dynastyIds.has(p.partyADynastyId) && dynastyIds.has(p.partyBDynastyId));

  const world: WorldState = {
    id: options.worldId ?? `world_${townId}`,
    townId,
    minute: DAY_START_MINUTE,
    pace: 1,
    secret,
    townTreasuryGold: Math.max(
      0,
      Math.floor(options.townTreasuryGold ?? INITIAL_TREASURY_GOLD) + extraHouseTreasury - originGoldDelta - seatGoldDelta
    ),
    dynasties,
    tableSeats: makeTableSeats(dynasties, PLAYER_DYNASTY_ID, seatCount, rivalSeats),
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
    victoryRule: options.victoryRule ?? DEFAULT_VICTORY_RULE,
    victoryOutcome: null,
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
