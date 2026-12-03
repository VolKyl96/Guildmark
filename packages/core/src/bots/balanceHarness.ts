/** Headless multi-year balance run shared by `pnpm balance:sim` and the bot interdependence test. */
import { HOME_LEVEL_DEFS, ROOM_DEFS, type HomeLevel } from "../dynasty/homestead";
import { installedSlotOptions } from "../economy/workshops";
import type { CivicRank } from "../economy/freeman";
import {
  GUILD_IDS,
  guildOfWorkshop,
  ORIGIN_DEFS,
  RENOWN_VALUE_GOLD,
  SERVICE_POINT_VALUE_GOLD,
  WORKSHOP_ASSET_VALUE_GOLD,
  type GuildId,
  type OriginId,
} from "../economy/guilds";
import { DAYS_PER_YEAR, MINUTES_PER_DAY } from "../time/clock";
import type { TownId } from "../towns/registry";
import { createInitialWorld, PLAYER_DYNASTY_ID } from "../world/create";
import { stepWorld } from "../world/step";
import { totalWorldGold, type Dynasty, type WorldState } from "../world/types";
import { isBotTurn, runBotTurn } from "./stepBots";

export interface BalanceScenarioOptions {
  readonly years: number;
  readonly playerOrigin: OriginId;
  readonly townId?: TownId;
  /** Plays the player's house with its origin's bot archetype. */
  readonly drivePlayerWithAi?: boolean;
  readonly secret?: number;
}

export interface HouseBalance {
  readonly id: string;
  readonly houseName: string;
  readonly origin: OriginId;
  readonly guild: GuildId | null;
  readonly gold0: number;
  readonly gold: number;
  readonly renown0: number;
  readonly renown: number;
  readonly worth0: number;
  readonly worth: number;
  readonly guildmarkRank: number;
  readonly civicRank: CivicRank;
  readonly homeLevel: HomeLevel;
  readonly workshops: number;
  /** Counter and clinic sales per game year. */
  readonly salesByYear: readonly number[];
}

export interface BalanceReport {
  readonly playerOrigin: OriginId;
  readonly minutes: number;
  readonly totalGold0: number;
  readonly totalGold: number;
  /** First minute where `totalWorldGold` drifted, or `null`. */
  readonly goldDriftMinute: number | null;
  readonly treasuryGold: number;
  readonly caravansCompleted: number;
  /** Sales per guild in the final year. */
  readonly lastYearGuildSales: Readonly<Record<GuildId, number>>;
  readonly houses: readonly HouseBalance[];
}

/** Gold plus the origin valuation of renown, service and workshops, and the build cost of yard slots and the home. */
function worthOf(world: WorldState, d: Dynasty): number {
  let assets = 0;
  for (let l = 2; l <= d.homestead.level; l++) assets += HOME_LEVEL_DEFS[l as HomeLevel].upgradeCostGold;
  for (const r of d.homestead.rooms) assets += ROOM_DEFS[r.id].tierCostsGold.slice(0, r.tier).reduce((s, g) => s + g, 0);
  const yards = world.workshops.filter((w) => w.ownerDynastyId === d.id);
  for (const w of yards) for (const o of installedSlotOptions(w)) assets += o.installCostGold;
  return d.gold + d.renown * RENOWN_VALUE_GOLD + d.servicePoints * SERVICE_POINT_VALUE_GOLD + yards.length * WORKSHOP_ASSET_VALUE_GOLD + assets;
}

export function runBalanceScenario(options: BalanceScenarioOptions): BalanceReport {
  const start = createInitialWorld({
    secret: options.secret ?? 0x5eed2b07,
    playerOrigin: options.playerOrigin,
    ...(options.townId ? { townId: options.townId } : {}),
  });
  const minutes = Math.max(0, Math.floor(options.years)) * DAYS_PER_YEAR * MINUTES_PER_DAY;
  const yearMinutes = DAYS_PER_YEAR * MINUTES_PER_DAY;
  const totalGold0 = totalWorldGold(start);
  const playerIndex = start.dynasties.findIndex((d) => d.id === PLAYER_DYNASTY_ID);
  const sales = new Map<string, number[]>(start.dynasties.map((d) => [d.id, []]));
  const lastYearGuildSales: Record<GuildId, number> = { yeomen: 0, craftsmen: 0, merchants: 0 };
  let caravansCompleted = 0;
  let goldDriftMinute: number | null = null;

  let w = start;
  for (let i = 0; i < minutes; i++) {
    if (options.drivePlayerWithAi && isBotTurn(w.minute, playerIndex)) w = runBotTurn(w, PLAYER_DYNASTY_ID);
    const before = w;
    w = stepWorld(w, 1);
    if (goldDriftMinute === null && totalWorldGold(w) !== totalGold0) goldDriftMinute = w.minute;
    const year = Math.floor(i / yearMinutes);
    for (const s of w.recentSales) {
      if (s.minute !== w.minute) continue;
      const shop = w.workshops.find((x) => x.id === s.workshopId);
      if (!shop) continue;
      const row = sales.get(shop.ownerDynastyId);
      if (row) row[year] = (row[year] ?? 0) + 1;
      if (year === options.years - 1) lastYearGuildSales[guildOfWorkshop(shop.kind)]++;
    }
    for (const c of before.caravans) if (!w.caravans.some((x) => x.id === c.id)) caravansCompleted++;
  }

  const houses = w.dynasties.map((d): HouseBalance => {
    const d0 = start.dynasties.find((x) => x.id === d.id)!;
    return {
      id: d.id,
      houseName: d.houseName,
      origin: d.origin,
      guild: ORIGIN_DEFS[d.origin].guild,
      gold0: d0.gold,
      gold: d.gold,
      renown0: d0.renown,
      renown: d.renown,
      worth0: worthOf(start, d0),
      worth: worthOf(w, d),
      guildmarkRank: d.guildmarkRank,
      civicRank: d.civicRank,
      homeLevel: d.homestead.level,
      workshops: w.workshops.filter((x) => x.ownerDynastyId === d.id).length,
      salesByYear: Array.from({ length: options.years }, (_, y) => sales.get(d.id)?.[y] ?? 0),
    };
  });
  return {
    playerOrigin: options.playerOrigin,
    minutes,
    totalGold0,
    totalGold: totalWorldGold(w),
    goldDriftMinute,
    treasuryGold: w.townTreasuryGold,
    caravansCompleted,
    lastYearGuildSales,
    houses,
  };
}

/** Every balance rule the report breaks; empty when the town is healthy. */
export function balanceFailures(r: BalanceReport): string[] {
  const out: string[] = [];
  if (r.goldDriftMinute !== null || r.totalGold !== r.totalGold0) {
    out.push(`world gold drifted (minute ${r.goldDriftMinute}): ${r.totalGold0} -> ${r.totalGold}`);
  }
  for (const g of GUILD_IDS) {
    const members = r.houses.filter((h) => h.guild === g);
    const worth0 = members.reduce((s, h) => s + h.worth0, 0);
    const worth = members.reduce((s, h) => s + h.worth, 0);
    if (members.length === 0) out.push(`guild ${g} has no house`);
    if (worth <= worth0) out.push(`guild ${g} lost net worth: ${worth0} -> ${worth}`);
    if (!members.some((h) => h.renown > h.renown0)) out.push(`guild ${g} gained no renown`);
    if (r.lastYearGuildSales[g] === 0) out.push(`guild ${g} made no sales in the final year`);
  }
  for (const h of r.houses.filter((x) => x.guild === null)) {
    if (h.worth <= h.worth0 || h.renown <= h.renown0) out.push(`free house ${h.id} did not grow: ${h.worth0} -> ${h.worth}`);
  }
  if (r.caravansCompleted === 0) out.push("no distant caravan completed");
  return out;
}
