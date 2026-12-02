import { m, type Msg } from "../i18n/types";
import { hiddenRoll } from "../rng/prng";
import { DAY_START_MINUTE, MINUTES_PER_DAY, seasonOf, type Season } from "../time/clock";
import type { Dynasty, WorldState } from "../world/types";
import type { DynastyMember } from "./traits";

export const MAX_HEALTH = 100;
export const MIN_HEALTH = 1;
export const BASE_MAX_ENERGY = 6;
/** Health regained at dawn when free of illness, injury and exhaustion. */
export const DAWN_RECOVERY_HEALTH = 5;

export type ConditionId =
  | "tired" | "exhausted"
  | "fever" | "flux" | "chill" | "poisoned"
  | "bruised" | "wounded"
  | "rested" | "cherished" | "blessed" | "battle_scar";
export type ConditionCategory = "fatigue" | "illness" | "injury" | "boon";

export interface ConditionDefinition {
  readonly id: ConditionId;
  readonly category: ConditionCategory;
  readonly name: Msg;
  readonly desc: Msg;
  readonly energyDelta: number;
  readonly dawnHealthDelta: number;
  readonly workFactor: number;
  readonly naturalRecoveryChance: number;
  readonly clinicFeeGold: number;
}

export interface ActiveCondition {
  readonly id: ConditionId;
  readonly appliedAtMinute: number;
  /** `null` = lasts until cured or recovered. */
  readonly expiresAtMinute: number | null;
}

export const DEFAULT_HEALTH_FIELDS: Pick<DynastyMember, "health" | "energy" | "maxEnergy" | "conditions"> = {
  health: MAX_HEALTH,
  energy: BASE_MAX_ENERGY,
  maxEnergy: BASE_MAX_ENERGY,
  conditions: [],
};

function def(
  id: ConditionId,
  category: ConditionCategory,
  name: Msg,
  desc: Msg,
  [energyDelta, dawnHealthDelta, workFactor, naturalRecoveryChance, clinicFeeGold]: readonly [number, number, number, number, number]
): ConditionDefinition {
  return { id, category, name, desc, energyDelta, dawnHealthDelta, workFactor, naturalRecoveryChance, clinicFeeGold };
}

/** Numbers: energy, dawn health, work factor, natural recovery chance, clinic fee. */
export const CONDITION_DEFS: Readonly<Record<ConditionId, ConditionDefinition>> = {
  tired: def("tired", "fatigue", m("Втома", "Tired"), m("Менше сил і повільніша праця.", "Less vigour and slower work."), [-1, 0, 0.85, 1, 0]),
  exhausted: def("exhausted", "fatigue", m("Виснаження", "Exhausted"), m("Щоранку підточує здоров'я.", "Saps health every dawn."), [-2, -5, 0.5, 0.5, 6]),
  fever: def("fever", "illness", m("Лихоманка", "Fever"), m("Тяжка гарячка: праця вдвічі повільніша.", "A heavy fever: work at half pace."), [-2, -10, 0.5, 0.25, 14]),
  flux: def("flux", "illness", m("Літня Недуга", "Flux"), m("Недуга спекотної пори.", "A sickness of the hot months."), [-1, -6, 0.5, 0.3, 10]),
  chill: def("chill", "illness", m("Застуда", "Chill"), m("Зимова застуда з холодного дому.", "A winter chill from a cold house."), [-1, -5, 0.5, 0.35, 8]),
  poisoned: def("poisoned", "illness", m("Отруєння", "Poisoned"), m("Повільна отрута: без лікаря майже не минає.", "A slow poison that rarely lifts without a physician."), [-2, -12, 0.45, 0.05, 18]),
  bruised: def("bruised", "injury", m("Забої", "Bruised"), m("Болючі, але неглибокі забої.", "Sore but shallow bruises."), [-1, -2, 0.85, 0.5, 6]),
  wounded: def("wounded", "injury", m("Рана", "Wounded"), m("Відкрита рана, що потребує догляду.", "An open wound that needs care."), [-2, -6, 0.5, 0.2, 16]),
  rested: def("rested", "boon", m("Відпочилість", "Rested"), m("Міцний сон біля домашнього вогнища.", "Sound sleep by the home hearth."), [1, 3, 1.1, 0, 0]),
  cherished: def("cherished", "boon", m("Родинне Тепло", "Cherished"), m("Турбота родини додає сил.", "The family's care lends strength."), [1, 4, 1.1, 0, 0]),
  battle_scar: def("battle_scar", "boon", m("Бойовий Шрам", "Battle Scar"), m("Шрам чесного поєдинку: більше витривалості й певна рука.", "The scar of an honour duel: more stamina and a steady hand."), [1, 0, 1, 0, 0]),
  blessed: def("blessed", "boon", m("Благословення", "Blessed"), m("Молитва зміцнює дух.", "Prayer steadies the spirit."), [1, 0, 1.1, 0, 0]),
};
export const CONDITION_IDS = Object.keys(CONDITION_DEFS) as readonly ConditionId[];

const SEASON_ILLNESS: Readonly<Record<Season, { readonly id: ConditionId; readonly chance: number }>> = {
  spring: { id: "fever", chance: 0.03 },
  summer: { id: "flux", chance: 0.04 },
  autumn: { id: "fever", chance: 0.03 },
  winter: { id: "chill", chance: 0.06 },
};

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function effectiveMaxEnergy(member: Pick<DynastyMember, "conditions">, homeComfortFactor = 1): number {
  const base = member.conditions.reduce((sum, c) => sum + CONDITION_DEFS[c.id].energyDelta, BASE_MAX_ENERGY);
  const factor = Number.isFinite(homeComfortFactor) ? homeComfortFactor : 1;
  return clamp(Math.round(base * factor), 1, 10);
}

export function memberWorkEfficiency(member: Pick<DynastyMember, "conditions">): number {
  return clamp(member.conditions.reduce((f, c) => f * CONDITION_DEFS[c.id].workFactor, 1), 0.4, 1.25);
}

export function hasCondition(member: Pick<DynastyMember, "conditions">, id: ConditionId): boolean {
  return member.conditions.some((c) => c.id === id);
}

export function hasCategory(member: Pick<DynastyMember, "conditions">, categories: readonly ConditionCategory[]): boolean {
  return member.conditions.some((c) => categories.includes(CONDITION_DEFS[c.id].category));
}

/** Replaces the condition list and re-derives `maxEnergy`, never raising current `energy`. */
export function withConditions(member: DynastyMember, conditions: readonly ActiveCondition[]): DynastyMember {
  const maxEnergy = effectiveMaxEnergy({ conditions });
  return { ...member, conditions, maxEnergy, energy: Math.min(member.energy, maxEnergy) };
}

/** Adds (or re-applies) a condition; no duration = open-ended. */
export function addCondition(member: DynastyMember, id: ConditionId, minute: number, durationMinutes?: number): DynastyMember {
  const next: ActiveCondition = {
    id,
    appliedAtMinute: minute,
    expiresAtMinute: durationMinutes === undefined ? null : minute + durationMinutes,
  };
  return withConditions(member, [...member.conditions.filter((c) => c.id !== id), next]);
}

export function removeConditionsByCategory(member: DynastyMember, categories: readonly ConditionCategory[]): DynastyMember {
  return withConditions(member, member.conditions.filter((c) => !categories.includes(CONDITION_DEFS[c.id].category)));
}

/** Clinic cure; `"poisoned"` lifts only when a stocked apothecary's physician treats it. */
export function cureAtClinic(member: DynastyMember, categories: readonly ConditionCategory[], physician: boolean): DynastyMember {
  return withConditions(
    member,
    member.conditions.filter((c) => (c.id === "poisoned" && !physician) || !categories.includes(CONDITION_DEFS[c.id].category))
  );
}

/** First 06:00 strictly after `minute`. */
export function nextDawnMinute(minute: number): number {
  return (Math.floor((minute - DAY_START_MINUTE) / MINUTES_PER_DAY) + 1) * MINUTES_PER_DAY + DAY_START_MINUTE;
}

/** Spending the last point of energy leaves the member tired until dawn. */
export function spendEnergy(member: DynastyMember, cost: number, minute: number): DynastyMember {
  if (cost === 0) return member;
  const spent = { ...member, energy: member.energy - cost };
  return spent.energy > 0 || hasCondition(spent, "tired")
    ? spent
    : addCondition(spent, "tired", minute, nextDawnMinute(minute) - minute);
}

/** One seeded natural-recovery roll for each of the member's illnesses and injuries. */
export function rollNaturalRecovery(member: DynastyMember, secret: number, scope: string): DynastyMember {
  const left = member.conditions.filter((c) => {
    const d = CONDITION_DEFS[c.id];
    if (d.category !== "illness" && d.category !== "injury") return true;
    return hiddenRoll(secret, `${scope}:${c.id}`) >= d.naturalRecoveryChance;
  });
  return left.length === member.conditions.length ? member : withConditions(member, left);
}

function dawnMember(world: WorldState, dynastyId: string, member0: DynastyMember, comfort: number, fluxShield: boolean): DynastyMember {
  let member = withConditions(
    member0,
    member0.conditions.filter((c) => c.expiresAtMinute === null || world.minute < c.expiresAtMinute)
  );
  const afflicted = hasCategory(member, ["illness", "injury"]) || hasCondition(member, "exhausted");
  const delta = member.conditions.reduce(
    (sum, c) => sum + CONDITION_DEFS[c.id].dawnHealthDelta,
    afflicted ? 0 : DAWN_RECOVERY_HEALTH
  );
  member = { ...member, health: clamp(member.health + delta, MIN_HEALTH, MAX_HEALTH) };

  const scope = `${dynastyId}:${member.id}:${world.minute}`;
  member = rollNaturalRecovery(member, world.secret, `health:recover:${scope}`);
  if (!hasCategory(member, ["illness"])) {
    // The scope ignores traits and boons: protection only lowers the threshold.
    const risk = SEASON_ILLNESS[seasonOf(world.minute)];
    const shielded = member.traits.includes("iron_will") || hasCondition(member, "cherished") || hasCondition(member, "rested");
    const roll = hiddenRoll(world.secret, `health:sick:${scope}`);
    if (!(risk.id === "flux" && fluxShield) && roll < risk.chance * (shielded ? 0.5 : 1)) {
      member = addCondition(member, risk.id, world.minute);
    }
  }
  if (!hasCategory(member, ["illness", "injury"])) {
    member = withConditions(member, member.conditions.filter((c) => c.id !== "tired"));
  }
  const maxEnergy = effectiveMaxEnergy(member, comfort);
  return { ...member, maxEnergy, energy: maxEnergy };
}

/** The 06:00 health and energy cycle for every family member. Moves no gold. */
export function stepDawnHealth(
  world: WorldState,
  homeComfortOfDynasty?: (dynastyId: string) => number,
  fluxShieldOf?: (d: Dynasty) => boolean
): WorldState {
  return {
    ...world,
    dynasties: world.dynasties.map((d) => {
      const comfort = homeComfortOfDynasty?.(d.id) ?? 1;
      const shield = fluxShieldOf?.(d) ?? false;
      return { ...d, members: d.members.map((mem) => dawnMember(world, d.id, mem, comfort, shield)) };
    }),
  };
}

/** Backfills saves written before health existed; returns the same world when nothing is missing. */
export function ensureWorldHealth(world: WorldState): WorldState {
  const complete = (mem: Partial<DynastyMember>) =>
    mem.health !== undefined && mem.energy !== undefined && mem.maxEnergy !== undefined && mem.conditions !== undefined;
  if (world.dynasties.every((d) => d.members.every(complete))) return world;
  return {
    ...world,
    dynasties: world.dynasties.map((d) => ({
      ...d,
      members: d.members.map((mem) => (complete(mem) ? mem : { ...DEFAULT_HEALTH_FIELDS, ...mem })),
    })),
  };
}
