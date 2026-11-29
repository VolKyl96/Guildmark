import type { DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import { CUSTOMER_STRATA, STRATUM_PROFILES, type CustomerStratum, type TownCustomer } from "../economy/customers";
import { computeWorkshopMetrics, deriveYardVisualState, type Workshop } from "../economy/workshops";
import { m, type Msg } from "../i18n/types";
import type { Vec2, WorkshopKind } from "../nav/types";
import { hashSeed32, hiddenRoll } from "../rng/prng";
import { DAY_START_MINUTE } from "../time/clock";
import { KRONBURG_TOWN } from "../towns/kronburg";
import { rollSeasonDisaster } from "./disaster";
import type { Dynasty, Pact, WorldState } from "./types";

export interface CreateWorldOptions {
  readonly worldId?: string;
  /** Host-only 32-bit secret; the host should supply it from a CSPRNG. */
  readonly secret?: number;
  readonly playerHouseName?: string;
  readonly townTreasuryGold?: number;
}

export const PLAYER_DYNASTY_ID = "dyn_player";
export const INITIAL_TREASURY_GOLD = 2400;

export function plotDoorway(plotId: string): Vec2 {
  const plot = KRONBURG_TOWN.plots.find((p) => p.id === plotId);
  if (!plot) throw new Error(`Unknown plot: ${plotId}`);
  return plot.doorway;
}

interface HouseSeed {
  readonly id: string;
  readonly houseName: string;
  readonly heraldry: DynastyHeraldry;
  readonly manorPlotId: string;
  readonly gold: number;
  readonly renown: number;
  readonly guildmarkRank: number;
  readonly traditions: readonly TraditionId[];
  readonly members: readonly DynastyMember[];
  readonly isBot: boolean;
}

function houseSeeds(playerHouseName: string): readonly HouseSeed[] {
  return [
    {
      id: PLAYER_DYNASTY_ID,
      houseName: playerHouseName,
      heraldry: { primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" },
      manorPlotId: "manor_mill_house",
      gold: 160,
      renown: 10,
      guildmarkRank: 1,
      traditions: ["brook_guild"],
      isBot: false,
      members: [
        { id: "mem_player_head", name: "Andriy", sex: "m", ageYears: 38, role: "master", traits: ["golden_hands"], isHead: true, assignedWorkshopId: "wk_mill_bakery" },
        { id: "mem_player_wife", name: "Olena", sex: "f", ageYears: 34, role: "factor", traits: ["keen_merchant"], isHead: false, assignedWorkshopId: "wk_south_farmstead" },
        { id: "mem_player_heir", name: "Taras", sex: "m", ageYears: 14, role: "heir", traits: ["iron_will"], isHead: false },
      ],
    },
    {
      id: "dyn_goldscale",
      houseName: "Goldscale",
      heraldry: { primaryHex: "#1d3a5f", accentHex: "#d8b45a", sigil: "scales" },
      manorPlotId: "manor_market_house",
      gold: 220,
      renown: 24,
      guildmarkRank: 2,
      traditions: ["fair_measure"],
      isBot: true,
      members: [
        { id: "mem_goldscale_head", name: "Martin Goldscale", sex: "m", ageYears: 52, role: "factor", traits: ["keen_merchant", "sharp_tongue"], isHead: true, assignedWorkshopId: "wk_market_trading" },
        { id: "mem_goldscale_son", name: "Lukas Goldscale", sex: "m", ageYears: 24, role: "envoy", traits: ["sharp_tongue"], isHead: false, assignedWorkshopId: "wk_mill_brewery" },
      ],
    },
    {
      id: "dyn_bruno",
      houseName: "Bruno",
      heraldry: { primaryHex: "#2b2b2b", accentHex: "#b8562e", sigil: "anvil" },
      manorPlotId: "manor_upper_east",
      gold: 180,
      renown: 18,
      guildmarkRank: 3,
      traditions: ["steel_stamp"],
      isBot: true,
      members: [
        { id: "mem_bruno_head", name: "Master Bruno", sex: "m", ageYears: 47, role: "master", traits: ["golden_hands", "iron_will"], isHead: true, assignedWorkshopId: "wk_mill_smithy" },
        { id: "mem_bruno_daughter", name: "Greta", sex: "f", ageYears: 19, role: "warden", traits: ["iron_will"], isHead: false },
      ],
    },
    {
      id: "dyn_raven",
      houseName: "Raven",
      heraldry: { primaryHex: "#241a2e", accentHex: "#9aa4b8", sigil: "raven" },
      manorPlotId: "manor_upper_west",
      gold: 200,
      renown: 20,
      guildmarkRank: 2,
      traditions: ["sealed_word"],
      isBot: true,
      members: [
        { id: "mem_raven_head", name: "Widow Raven", sex: "f", ageYears: 56, role: "master", traits: ["night_fox", "golden_hands"], isHead: true, assignedWorkshopId: "wk_upper_weavery" },
        { id: "mem_raven_nephew", name: "Edric", sex: "m", ageYears: 28, role: "envoy", traits: ["night_fox"], isHead: false },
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

const WORKSHOP_SEEDS: readonly WorkshopSeed[] = [
  { plotId: "ws_mill_bakery", kind: "bakery", owner: PLAYER_DYNASTY_ID, name: m("Пекарня біля Млина", "Mill Bakery"), policy: "standard" },
  { plotId: "ws_south_farmstead", kind: "farmstead", owner: PLAYER_DYNASTY_ID, name: m("Південний Фільварок", "South Farmstead"), policy: "volume" },
  { plotId: "ws_market_trading", kind: "trading_house", owner: "dyn_goldscale", name: m("Торговий Дім Голдскейлів", "Goldscale Trading House"), policy: "standard" },
  { plotId: "ws_mill_brewery", kind: "brewery", owner: "dyn_goldscale", name: m("Броварня Струмка", "Brookside Brewery"), policy: "volume" },
  { plotId: "ws_mill_smithy", kind: "smithy", owner: "dyn_bruno", name: m("Кузня Майстра Бруно", "Master Bruno's Smithy"), policy: "guildmark" },
  { plotId: "ws_upper_weavery", kind: "weavery", owner: "dyn_raven", name: m("Ткальня Вдови Рейвен", "Widow Raven's Weavery"), policy: "guildmark" },
];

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

function makeCustomers(secret: number): TownCustomer[] {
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
        position: plotDoorway(homePlotId),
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

function makeDynasty(seed: HouseSeed, secret: number): Dynasty {
  const head = seed.members.find((mem) => mem.isHead) ?? seed.members[0];
  return {
    ...seed,
    hero: { memberId: head.id, position: plotDoorway(seed.manorPlotId), travel: null, activeTask: null },
    secretBag: {
      smuggledGoods: 0,
      secretPlotTargetId: null,
      nightStamina: 3 + Math.floor(hiddenRoll(secret, `stamina:${seed.id}`) * 3),
    },
  };
}

export function createInitialWorld(options: CreateWorldOptions = {}): WorldState {
  const secret = (options.secret ?? hashSeed32("guildmark:kronburg:default")) >>> 0;
  const dynasties = houseSeeds(options.playerHouseName ?? "Velmar").map((s) => makeDynasty(s, secret));

  const workshops: Workshop[] = WORKSHOP_SEEDS.map((ws) => {
    const owner = dynasties.find((d) => d.id === ws.owner)!;
    const draft: Workshop = {
      id: `wk_${ws.plotId.slice(3)}`,
      plotId: ws.plotId,
      kind: ws.kind,
      ownerDynastyId: ws.owner,
      name: ws.name,
      slots: [null, null, null],
      policy: ws.policy,
      priceGold: 1,
      rawStock: 6,
      maxRawStock: 12,
      finishedStock: 8,
      maxFinishedStock: 18,
      progressMinutes: 0,
      wear: 10,
      visualState: "working",
      lastSaleMinute: null,
      lastSaleAmountGold: 0,
    };
    const priced = { ...draft, priceGold: computeWorkshopMetrics(draft, owner).suggestedFairPriceGold };
    return { ...priced, visualState: deriveYardVisualState(priced, DAY_START_MINUTE) };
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
      partyBDynastyId: "dyn_raven",
      terms: m(
        "Каравани Голдскейлів везуть сукно Рейвен до Імперської брами.",
        "Goldscale caravans carry Raven cloth to the Imperial Gate."
      ),
      status: "sealed",
      sealedAtMinute: 0,
    },
  ];

  return {
    id: options.worldId ?? "world_kronburg",
    townId: "kronburg",
    minute: DAY_START_MINUTE,
    pace: 1,
    secret,
    townTreasuryGold: Math.max(0, Math.floor(options.townTreasuryGold ?? INITIAL_TREASURY_GOLD)),
    dynasties,
    workshops,
    customers: makeCustomers(secret),
    pacts,
    recentSales: [],
    unrevealedDisaster: rollSeasonDisaster(secret, 0),
  };
}
