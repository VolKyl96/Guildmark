/**
 * Diplomatic memory between houses (Sprint 03 §4): one canonical relation per pair with a trust
 * score and the last few deeds that shaped it. Public town knowledge, so `viewFor` copies it.
 */
import { MINUTES_PER_DAY } from "../time/clock";
import type { WorldState } from "../world/types";

export const DIPLOMACY_MEMORY_KINDS = [
  "hired_help",
  "marriage_bond",
  "sealed_pact",
  "broken_pact",
  "price_undercut",
  "coalition_support",
  "foster_bond",
  "civic_project",
  "court_verdict",
  "wergild_peace",
] as const;
export type DiplomacyMemoryKind = (typeof DIPLOMACY_MEMORY_KINDS)[number];

export const MAX_TRUST = 100;
export const MAX_DIPLOMACY_MEMORIES = 8;

/** Trust deltas of the automatic triggers. */
export const DIPLOMACY_DELTAS: Readonly<Record<DiplomacyMemoryKind, number>> = {
  hired_help: 6,
  marriage_bond: 25,
  sealed_pact: 20,
  broken_pact: -35,
  price_undercut: -8,
  coalition_support: 8,
  foster_bond: 12,
  civic_project: 10,
  court_verdict: -35,
  wergild_peace: 15,
};

export interface DiplomacyMemory {
  readonly kind: DiplomacyMemoryKind;
  readonly delta: number;
  readonly minute: number;
}

/** Canonical pair: `houseAId < houseBId`. */
export interface HouseRelation {
  readonly houseAId: string;
  readonly houseBId: string;
  /** Integer in -100..100. */
  readonly trust: number;
  /** Newest last, at most `MAX_DIPLOMACY_MEMORIES`. */
  readonly memories: readonly DiplomacyMemory[];
}

function pair(aId: string, bId: string): readonly [string, string] {
  return aId < bId ? [aId, bId] : [bId, aId];
}

function relationOf(world: Pick<WorldState, "relations">, aId: string, bId: string): HouseRelation | null {
  const [a, b] = pair(aId, bId);
  return (world.relations ?? []).find((r) => r.houseAId === a && r.houseBId === b) ?? null;
}

/** Trust between two houses; `0` when they share no history. */
export function trustBetween(world: Pick<WorldState, "relations">, aId: string, bId: string): number {
  return relationOf(world, aId, bId)?.trust ?? 0;
}

/** Adds one memory to the pair (creating it) and moves trust by `delta`. No-op for a house and itself. */
export function recordDiplomacy(
  world: WorldState,
  aId: string,
  bId: string,
  kind: DiplomacyMemoryKind,
  delta: number
): WorldState {
  if (aId === bId || !Number.isFinite(delta)) return world;
  const [houseAId, houseBId] = pair(aId, bId);
  const prev = relationOf(world, aId, bId);
  const step = Math.round(delta);
  const next: HouseRelation = {
    houseAId,
    houseBId,
    trust: Math.max(-MAX_TRUST, Math.min(MAX_TRUST, (prev?.trust ?? 0) + step)),
    memories: [...(prev?.memories ?? []), { kind, delta: step, minute: world.minute }].slice(-MAX_DIPLOMACY_MEMORIES),
  };
  const relations = prev
    ? world.relations.map((r) => (r === prev ? next : r))
    : [...(world.relations ?? []), next];
  return { ...world, relations };
}

/**
 * Like `recordDiplomacy`, but at most once per `MINUTES_PER_DAY` for this pair and kind.
 * shortcut: the check scans only the capped memories, so 8 other deeds in one day re-open it; keep a per-kind stamp if that matters.
 */
export function recordDiplomacyDaily(
  world: WorldState,
  aId: string,
  bId: string,
  kind: DiplomacyMemoryKind,
  delta: number
): WorldState {
  const recent = relationOf(world, aId, bId)?.memories.some((x) => x.kind === kind && world.minute - x.minute < MINUTES_PER_DAY);
  return recent ? world : recordDiplomacy(world, aId, bId, kind, delta);
}
