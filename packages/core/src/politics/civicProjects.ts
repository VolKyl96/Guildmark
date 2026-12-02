/**
 * Cross-guild civic projects, «Цехова Толока» (Sprint 04 §1.2): each season the town reserves a prize
 * from the treasury surplus and asks the three guild pillars for goods. Contributors share the prize.
 */
import { grantServicePoints, isFreeHouse } from "../economy/freeman";
import { WORKSHOP_RECIPES, type GoodId } from "../economy/goods";
import { hiddenRoll } from "../rng/prng";
import type { Dynasty, WorldState } from "../world/types";
import { recordDiplomacyDaily, DIPLOMACY_DELTAS } from "./diplomacy";
import { spendableTreasury } from "./magistrat";

export const CIVIC_PROJECT_KINDS = ["town_clockwork", "watch_armory", "covered_arcade", "mill_weir"] as const;
export type CivicProjectKind = (typeof CIVIC_PROJECT_KINDS)[number];
export const CIVIC_PILLAR_KEYS = ["yeomen", "craftsmen", "merchants"] as const;
export type CivicPillarKey = (typeof CIVIC_PILLAR_KEYS)[number];

export interface CivicProjectState {
  readonly id: string;
  readonly kind: CivicProjectKind;
  readonly seasonIndex: number;
  /** Conserved gold reserved from `spendableTreasury`; summed in `totalWorldGold(world)`. */
  readonly rewardEscrowGold: number;
  /** Shares per pillar (6 in total). */
  readonly requiredPerPillar: number;
  readonly pillarGoods: Readonly<Record<CivicPillarKey, GoodId>>;
  readonly pillarProgress: Readonly<Record<CivicPillarKey, number>>;
  /** Map of dynastyId -> total shares contributed (`Object.hasOwn`). */
  readonly contributions: Readonly<Record<string, number>>;
  readonly completed: boolean;
}

export const CIVIC_REQUIRED_PER_PILLAR = 2;
export const CIVIC_MAX_REWARD_GOLD = 120;
export const CIVIC_REWARD_SHARE = 0.08;
export const CIVIC_SHARE_UNITS = 3;
export const CIVIC_FREEMAN_SHARE_GOLD = 15;
export const CIVIC_FREEMAN_SERVICE_POINTS = 10;
export const CIVIC_SHARE_RENOWN = 2;
export const CIVIC_COMPLETION_RENOWN = 4;
export const CIVIC_PARTIAL_RENOWN_PER_SHARE = 3;

const PILLAR_GOODS: Readonly<Record<CivicPillarKey, readonly GoodId[]>> = {
  yeomen: ["timber", "ore", "grain"],
  craftsmen: ["tools", "cloth", "ale"],
  merchants: ["remedies"],
};

function pick<T>(secret: number, scope: string, items: readonly T[]): T {
  return items[Math.floor(hiddenRoll(secret, scope) * items.length)];
}

/** Opens the season's project, moving its prize from the treasury surplus into escrow. */
export function openCivicProject(world: WorldState, seasonIndex: number): WorldState {
  const scope = `civic:${seasonIndex}`;
  const rewardEscrowGold = Math.min(CIVIC_MAX_REWARD_GOLD, Math.floor(spendableTreasury(world.townTreasuryGold) * CIVIC_REWARD_SHARE));
  const project: CivicProjectState = {
    id: scope,
    kind: pick(world.secret, scope, CIVIC_PROJECT_KINDS),
    seasonIndex,
    rewardEscrowGold,
    requiredPerPillar: CIVIC_REQUIRED_PER_PILLAR,
    pillarGoods: {
      yeomen: pick(world.secret, `${scope}:yeomen`, PILLAR_GOODS.yeomen),
      craftsmen: pick(world.secret, `${scope}:craftsmen`, PILLAR_GOODS.craftsmen),
      merchants: pick(world.secret, `${scope}:merchants`, PILLAR_GOODS.merchants),
    },
    pillarProgress: { yeomen: 0, craftsmen: 0, merchants: 0 },
    contributions: {},
    completed: false,
  };
  return { ...world, townTreasuryGold: world.townTreasuryGold - rewardEscrowGold, civicProject: project };
}

/** Closed, unfunded project for saves that predate civic projects (no gold moves on load). */
export function dormantCivicProject(seasonIndex: number): CivicProjectState {
  return {
    id: `civic:${seasonIndex}`,
    kind: "town_clockwork",
    seasonIndex,
    rewardEscrowGold: 0,
    requiredPerPillar: CIVIC_REQUIRED_PER_PILLAR,
    pillarGoods: { yeomen: "timber", craftsmen: "tools", merchants: "remedies" },
    pillarProgress: { yeomen: 0, craftsmen: 0, merchants: 0 },
    contributions: {},
    completed: true,
  };
}

/** Pays each contributor its share of the escrow plus renown; rounding remainder returns to the treasury. */
function settleCivicProject(world: WorldState, renownFor: (shares: number) => number): WorldState {
  const p = world.civicProject;
  if (!p || p.completed) return world;
  const total = p.requiredPerPillar * CIVIC_PILLAR_KEYS.length;
  let left = p.rewardEscrowGold;
  const dynasties = world.dynasties.map((d) => {
    const shares = Object.hasOwn(p.contributions, d.id) ? p.contributions[d.id] : 0;
    if (shares <= 0) return d;
    const gold = Math.floor((p.rewardEscrowGold * shares) / total);
    left -= gold;
    return { ...d, gold: d.gold + gold, renown: d.renown + renownFor(shares) };
  });
  return {
    ...world,
    dynasties,
    townTreasuryGold: world.townTreasuryGold + left,
    civicProject: { ...p, rewardEscrowGold: 0, completed: true },
  };
}

/** Season boundary: a partly built project pays pro rata and returns the rest, then the new season's opens. */
export function stepCivicSeason(world: WorldState, seasonIndex: number): WorldState {
  const settled = settleCivicProject(world, (shares) => shares * CIVIC_PARTIAL_RENOWN_PER_SHARE);
  return openCivicProject(settled, seasonIndex);
}

/**
 * One share toward `pillar`: 3 finished units from an own yard, else 3 from merchant stock, else
 * (free houses only) 15 gold to the treasury with civic service. Same world when rejected.
 */
export function contributeCivicProject(world: WorldState, actor: Dynasty, pillar: CivicPillarKey): WorldState {
  const p = world.civicProject;
  if (!p || p.completed || p.pillarProgress[pillar] >= p.requiredPerPillar) return world;
  const good = p.pillarGoods[pillar];
  let out = world;
  const yard = world.workshops.find(
    (w) => w.ownerDynastyId === actor.id && WORKSHOP_RECIPES[w.kind].outputGood === good && w.finishedStock >= CIVIC_SHARE_UNITS
  );
  const held = actor.merchantStock[good] ?? 0;
  const replaceActor = (w: WorldState, patch: (d: Dynasty) => Dynasty): WorldState => ({
    ...w,
    dynasties: w.dynasties.map((d) => (d.id === actor.id ? patch(d) : d)),
  });
  if (yard) {
    out = {
      ...out,
      workshops: out.workshops.map((w) => (w.id === yard.id ? { ...w, finishedStock: w.finishedStock - CIVIC_SHARE_UNITS } : w)),
    };
  } else if (held >= CIVIC_SHARE_UNITS) {
    out = replaceActor(out, (d) => ({ ...d, merchantStock: { ...d.merchantStock, [good]: held - CIVIC_SHARE_UNITS } }));
  } else if (isFreeHouse(world, actor.id) && actor.gold >= CIVIC_FREEMAN_SHARE_GOLD) {
    out = replaceActor(out, (d) => ({ ...d, gold: d.gold - CIVIC_FREEMAN_SHARE_GOLD }));
    out = grantServicePoints(
      { ...out, townTreasuryGold: out.townTreasuryGold + CIVIC_FREEMAN_SHARE_GOLD },
      actor.id,
      CIVIC_FREEMAN_SERVICE_POINTS
    );
  } else return world;

  const prior = Object.hasOwn(p.contributions, actor.id) ? p.contributions[actor.id] : 0;
  const contributions = { ...p.contributions, [actor.id]: prior + 1 };
  const pillarProgress = { ...p.pillarProgress, [pillar]: p.pillarProgress[pillar] + 1 };
  out = replaceActor(out, (d) => ({ ...d, renown: d.renown + CIVIC_SHARE_RENOWN }));
  out = { ...out, civicProject: { ...p, contributions, pillarProgress } };
  for (const other of Object.keys(p.contributions)) {
    if (other !== actor.id) out = recordDiplomacyDaily(out, actor.id, other, "civic_project", DIPLOMACY_DELTAS.civic_project);
  }
  const done = CIVIC_PILLAR_KEYS.every((k) => pillarProgress[k] >= p.requiredPerPillar);
  return done ? settleCivicProject(out, () => CIVIC_COMPLETION_RENOWN) : out;
}
