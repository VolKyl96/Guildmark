/** Sealed ageing cellars: lay down ale, remedies or cloth for 1–2 seasons, then broach for town gold. */
import { seasonOf } from "../time/clock";
import type { Dynasty, WorldState } from "../world/types";
import { GOOD_DEFS, WORKSHOP_RECIPES } from "./goods";
import { buyFromMarket } from "./market";

export const CELLAR_GOOD_IDS = ["ale", "remedies", "cloth"] as const;
export type CellarGoodId = (typeof CELLAR_GOOD_IDS)[number];
export const MAX_CELLAR_UNITS = 8;
/** Matured-season counters only grow; the cap keeps saves bounded. */
export const MAX_MATURED_SEASONS = 1_000_000;

export interface AgedCellarBatch {
  readonly id: string;
  readonly goodId: CellarGoodId;
  readonly units: number;
  readonly laidAtMinute: number;
  readonly targetSeasons: 1 | 2;
  readonly maturedSeasons: number;
}

export function maxCellarBatches(d: Pick<Dynasty, "traditions">): number {
  return d.traditions.includes("cellar_guild") ? 3 : 2;
}

/** Gold and renown paid when `batch` is broached now. */
export function cellarPayout(d: Pick<Dynasty, "traditions">, batch: AgedCellarBatch): { gold: number; renown: number } {
  const base = GOOD_DEFS[batch.goodId].basePriceGold * batch.units;
  if (batch.maturedSeasons < batch.targetSeasons) return { gold: Math.max(1, Math.floor(base * 0.9)), renown: 0 };
  const guild = d.traditions.includes("cellar_guild") ? 1.15 : 1;
  return { gold: Math.round(base * (batch.targetSeasons === 2 ? 2 : 1.55) * guild), renown: 2 * batch.targetSeasons };
}

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

/**
 * Draws `units` from the actor's own yards first (free), buys the rest on the market (chest -> treasury).
 * All-or-nothing: unchanged world when stock + market + chest cannot cover every unit.
 */
export function layDownCellar(
  world: WorldState,
  actor: Dynasty,
  goodId: CellarGoodId,
  units: number,
  targetSeasons: 1 | 2
): WorldState {
  if (actor.cellarBatches.length >= maxCellarBatches(actor) || units < 1 || units > MAX_CELLAR_UNITS) return world;
  let need = units;
  const drawn = new Map<string, number>();
  for (const w of [...world.workshops].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (need === 0) break;
    if (w.ownerDynastyId !== actor.id || WORKSHOP_RECIPES[w.kind].outputGood !== goodId || w.finishedStock < 1) continue;
    const n = Math.min(need, Math.floor(w.finishedStock));
    drawn.set(w.id, n);
    need -= n;
  }
  const bought = need > 0 ? buyFromMarket(world.market, goodId, seasonOf(world.minute), need, actor.gold) : null;
  if (bought && bought.units < need) return world;
  const cost = bought?.goldTotal ?? 0;

  const base = `cellar:${world.minute}`;
  let n = 0;
  while (actor.cellarBatches.some((b) => b.id === `${base}:${n}`)) n++;
  const batch: AgedCellarBatch = { id: `${base}:${n}`, goodId, units, laidAtMinute: world.minute, targetSeasons, maturedSeasons: 0 };
  const next: Dynasty = { ...actor, gold: actor.gold - cost, cellarBatches: [...actor.cellarBatches, batch] };
  return replaceDynasty(
    {
      ...world,
      townTreasuryGold: world.townTreasuryGold + cost,
      market: bought?.market ?? world.market,
      workshops: world.workshops.map((w) => (drawn.has(w.id) ? { ...w, finishedStock: w.finishedStock - drawn.get(w.id)! } : w)),
    },
    next
  );
}

/** Removes the batch and pays the town's price for it (capped by the treasury). */
export function broachCellar(world: WorldState, actor: Dynasty, batchId: string): WorldState {
  const batch = actor.cellarBatches.find((b) => b.id === batchId);
  if (!batch) return world;
  const { gold, renown } = cellarPayout(actor, batch);
  const paid = Math.min(world.townTreasuryGold, gold);
  return replaceDynasty(
    { ...world, townTreasuryGold: world.townTreasuryGold - paid },
    {
      ...actor,
      gold: actor.gold + paid,
      renown: actor.renown + renown,
      cellarBatches: actor.cellarBatches.filter((b) => b.id !== batchId),
    }
  );
}

/** At each new season every laid-down batch ages one season; cellared goods never spoil. */
export function stepCellarSeason(world: WorldState): WorldState {
  if (!world.dynasties.some((d) => d.cellarBatches.length > 0)) return world;
  return {
    ...world,
    dynasties: world.dynasties.map((d) =>
      d.cellarBatches.length === 0
        ? d
        : {
            ...d,
            cellarBatches: d.cellarBatches.map((b) => ({ ...b, maturedSeasons: Math.min(MAX_MATURED_SEASONS, b.maturedSeasons + 1) })),
          }
    ),
  };
}
