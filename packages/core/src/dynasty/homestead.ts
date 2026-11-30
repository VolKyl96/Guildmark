/** Family homestead: tiers, rooms, upkeep and their dawn / season effects. Moves no gold. */
import { m, type Msg } from "../i18n/types";
import { hiddenRoll } from "../rng/prng";
import { MINUTES_PER_DAY, seasonOf } from "../time/clock";
import type { Dynasty, WorldState } from "../world/types";
import { HEIRLOOM_BONUS, hasHeirloom } from "./heirlooms";
import { addCondition, effectiveMaxEnergy, hasCategory, MAX_HEALTH, removeConditionsByCategory } from "./health";
import type { DynastyMember } from "./traits";

export type HomeLevel = 1 | 2 | 3 | 4;
export const ROOM_IDS = ["kitchen", "nursery", "study", "chapel", "parlour", "great_hall"] as const;
export type RoomId = (typeof ROOM_IDS)[number];
export type RoomTier = 1 | 2 | 3;

export interface HomeLevelDefinition {
  readonly level: HomeLevel;
  readonly name: Msg;
  readonly maxRoomSlots: number;
  readonly maxRoomTier: RoomTier;
  readonly upgradeCostGold: number;
  readonly upgradeRenown: number;
}

export interface RoomDefinition {
  readonly id: RoomId;
  readonly name: Msg;
  readonly desc: Msg;
  readonly rival: RoomId | null;
  readonly minHomeLevel: HomeLevel;
  readonly tierCostsGold: readonly [number, number, number];
}

export interface HomesteadState {
  readonly level: HomeLevel;
  readonly rooms: readonly { readonly id: RoomId; readonly tier: RoomTier }[];
  /** 0..100: roof and hearth upkeep. */
  readonly homeCondition: number;
  readonly winterCellarStocked: boolean;
}

export const DEFAULT_HOMESTEAD: HomesteadState = { level: 1, rooms: [], homeCondition: 100, winterCellarStocked: false };

/** Below this the house is worn: weaker dawns, no room bonuses. */
export const SOUND_HOME_CONDITION = 70;
export const WINTER_CELLAR_COST_GOLD = 36;
export const WORN_HOME_CHILL_CHANCE = 0.12;
const SEASON_DECAY = 12;
const WINTER_DECAY = 18;
const CHILD_AGE_LIMIT = 16;

function level(n: HomeLevel, name: Msg, maxRoomSlots: number, maxRoomTier: RoomTier, upgradeCostGold: number, upgradeRenown: number): HomeLevelDefinition {
  return { level: n, name, maxRoomSlots, maxRoomTier, upgradeCostGold, upgradeRenown };
}

export const HOME_LEVEL_DEFS: Readonly<Record<HomeLevel, HomeLevelDefinition>> = {
  1: level(1, m("Хатина", "Cottage"), 1, 1, 0, 0),
  2: level(2, m("Фахверковий Дім", "Timbered House"), 2, 2, 140, 6),
  3: level(3, m("Міська Кам'яниця", "Townhouse"), 3, 3, 260, 14),
  4: level(4, m("Патриціанська Садиба", "Manor"), 4, 3, 420, 26),
};

function room(
  id: RoomId,
  name: Msg,
  desc: Msg,
  rival: RoomId | null = null,
  minHomeLevel: HomeLevel = 1,
  tierCostsGold: readonly [number, number, number] = [45, 80, 120]
): RoomDefinition {
  return { id, name, desc, rival, minHomeLevel, tierCostsGold };
}

export const ROOM_DEFS: Readonly<Record<RoomId, RoomDefinition>> = {
  kitchen: room("kitchen", m("Велика Кухня", "Great Kitchen"), m("Ситніші вечері та міцніше здоров'я.", "Heartier suppers and sturdier health."), "nursery"),
  nursery: room("nursery", m("Дитяча", "Nursery"), m("Діти й учні швидше одужують.", "Children and apprentices mend faster."), "kitchen"),
  study: room("study", m("Кабінет", "Study"), m("Прискорює опанування фаху.", "Speeds the learning of a trade."), "chapel"),
  chapel: room("chapel", m("Домашня Каплиця", "House Chapel"), m("Щосезонна слава побожного дому.", "A devout house gains renown each season."), "study"),
  parlour: room("parlour", m("Вітальня", "Parlour"), m("Дешевші родинні учти.", "Cheaper family suppers."), null, 2),
  great_hall: room("great_hall", m("Велика Палата", "Great Hall"), m("Щосезонна слава шляхетного дому.", "A grand house gains renown each season."), null, 4, [60, 100, 150]),
};

/** Seasonal renown per room tier. */
const SEASON_RENOWN: Partial<Record<RoomId, number>> = { chapel: 2, great_hall: 5 };

export function roomTier(homestead: HomesteadState, id: RoomId): 0 | RoomTier {
  return homestead.rooms.find((r) => r.id === id)?.tier ?? 0;
}

/** Tier of a room whose bonus is live: 0 when unbuilt or the house is worn. */
function soundTier(homestead: HomesteadState, id: RoomId): number {
  return homestead.homeCondition >= SOUND_HOME_CONDITION ? roomTier(homestead, id) : 0;
}

export function homeComfortFactor(homestead: HomesteadState): number {
  if (homestead.homeCondition < SOUND_HOME_CONDITION) {
    return 0.5 + 0.5 * (Math.max(0, homestead.homeCondition) / SOUND_HOME_CONDITION);
  }
  return 1 + (homestead.level - 1) * 0.08 + roomTier(homestead, "kitchen") * 0.05;
}

export function studyTradeXp(homestead: HomesteadState, xp: number): number {
  return Math.round(xp * (1 + 0.2 * soundTier(homestead, "study")));
}

export function repairCostGold(homestead: HomesteadState): number {
  return Math.max(4, Math.ceil((100 - homestead.homeCondition) * 0.4));
}

/** The tier and price of the next build of `id`; `null` when the house rules forbid it. */
export function nextRoomBuild(homestead: HomesteadState, id: RoomId): { tier: RoomTier; costGold: number } | null {
  const def = ROOM_DEFS[id];
  const limits = HOME_LEVEL_DEFS[homestead.level];
  const current = roomTier(homestead, id);
  if (homestead.level < def.minHomeLevel || homestead.rooms.some((r) => r.id === def.rival)) return null;
  if (current === 0 ? homestead.rooms.length >= limits.maxRoomSlots : current >= limits.maxRoomTier) return null;
  const tier = (current + 1) as RoomTier;
  return { tier, costGold: def.tierCostsGold[tier - 1] };
}

export function withRoom(homestead: HomesteadState, id: RoomId, tier: RoomTier): HomesteadState {
  const rooms = roomTier(homestead, id)
    ? homestead.rooms.map((r) => (r.id === id ? { id, tier } : r))
    : [...homestead.rooms, { id, tier }];
  return { ...homestead, rooms };
}

/**
 * Condition changes re-derive `maxEnergy` without comfort; this restores it.
 * shortcut: other daytime condition changes still drop the comfort bonus until dawn, store the factor on the member if that matters.
 */
function withComfort(member: DynastyMember, homestead: HomesteadState, energy: number): DynastyMember {
  const maxEnergy = effectiveMaxEnergy(member, homeComfortFactor(homestead));
  return { ...member, maxEnergy, energy: Math.min(energy, maxEnergy) };
}

const heal = (member: DynastyMember, amount: number): DynastyMember => ({
  ...member,
  health: Math.min(MAX_HEALTH, member.health + amount),
});

export function cherishMember(member: DynastyMember, homestead: HomesteadState, minute: number): DynastyMember {
  return withComfort(addCondition(member, "cherished", minute, MINUTES_PER_DAY), homestead, member.energy);
}

/** `extraHeal`: heirloom bonus (the Herbal codex). */
export function restAtHome(member: DynastyMember, homestead: HomesteadState, minute: number, extraHeal = 0): DynastyMember {
  const rested = addCondition(removeConditionsByCategory(member, ["fatigue"]), "rested", minute, MINUTES_PER_DAY);
  return withComfort(heal(rested, 12 + 4 * roomTier(homestead, "kitchen") + extraHeal), homestead, member.energy + 2);
}

export function supAtHome(member: DynastyMember, homestead: HomesteadState, minute: number): DynastyMember {
  return heal(cherishMember(member, homestead, minute), 8 + 4 * roomTier(homestead, "kitchen"));
}

function mapMembers(world: WorldState, change: (m: DynastyMember, d: Dynasty) => DynastyMember): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => ({ ...d, members: d.members.map((x) => change(x, d)) })) };
}

/** Before `stepDawnHealth`: a stocked cellar shields the family at this very dawn. */
export function stepCellarDawn(world: WorldState): WorldState {
  if (seasonOf(world.minute) !== "winter") return world;
  return mapMembers(world, (x, d) => (d.homestead.winterCellarStocked ? cherishMember(x, d.homestead, world.minute) : x));
}

/** After `stepDawnHealth`: cold-house chill exposure and nursery care. */
export function stepHomeDawn(world: WorldState): WorldState {
  const winter = seasonOf(world.minute) === "winter";
  return mapMembers(world, (member, d) => {
    const home = d.homestead;
    let out = member;
    if (
      winter &&
      !home.winterCellarStocked &&
      home.homeCondition < SOUND_HOME_CONDITION &&
      !hasCategory(out, ["illness"]) &&
      hiddenRoll(world.secret, `home:chill:${d.id}:${out.id}:${world.minute}`) < WORN_HOME_CHILL_CHANCE
    ) {
      const chilled = addCondition(out, "chill", world.minute);
      const sick = withComfort(chilled, home, chilled.maxEnergy);
      out = { ...sick, energy: sick.maxEnergy };
    }
    return out.ageYears < CHILD_AGE_LIMIT ? heal(out, 4 * soundTier(home, "nursery")) : out;
  });
}

/** At each new season: wear, an emptied cellar in spring, room renown for sound houses, and heirloom renown. */
export function stepHomeSeason(world: WorldState): WorldState {
  const season = seasonOf(world.minute);
  const decay = season === "winter" ? WINTER_DECAY : SEASON_DECAY;
  return {
    ...world,
    dynasties: world.dynasties.map((d) => {
      const homestead: HomesteadState = {
        ...d.homestead,
        homeCondition: Math.max(0, Math.min(100, d.homestead.homeCondition - decay)),
        winterCellarStocked: season === "spring" ? false : d.homestead.winterCellarStocked,
      };
      const heirloomRenown =
        (hasHeirloom(d, "silver_fair_cup") ? HEIRLOOM_BONUS.cupSeasonRenown : 0) +
        (hasHeirloom(d, "elder_chain") ? HEIRLOOM_BONUS.chainSeasonRenown : 0);
      const renown =
        heirloomRenown + homestead.rooms.reduce((sum, r) => sum + (SEASON_RENOWN[r.id] ?? 0) * soundTier(homestead, r.id), 0);
      return { ...d, homestead, renown: d.renown + renown };
    }),
  };
}
