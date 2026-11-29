import { computeWorkshopMetrics } from "../economy/workshops";
import type { ActiveTask, Dynasty, HeroTaskKind, WorldState } from "./types";

export interface HeroTaskDefinition {
  readonly kind: HeroTaskKind;
  readonly durationMinutes: number;
  readonly escrowGold: number;
  readonly escrowRaw: number;
  readonly needsOwnWorkshop: boolean;
}

export const HERO_TASK_DEFINITIONS: Readonly<Record<HeroTaskKind, HeroTaskDefinition>> = {
  inspect_yard: { kind: "inspect_yard", durationMinutes: 60, escrowGold: 3, escrowRaw: 0, needsOwnWorkshop: true },
  repair_hearth: { kind: "repair_hearth", durationMinutes: 120, escrowGold: 12, escrowRaw: 1, needsOwnWorkshop: true },
  guild_petition: { kind: "guild_petition", durationMinutes: 180, escrowGold: 10, escrowRaw: 0, needsOwnWorkshop: false },
};

export const GUILD_PETITION_RENOWN = 5;

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

/**
 * Starts a hero task, escrowing gold (dynasty -> task) and raw (workshop -> task).
 * Returns the unchanged world when the task cannot start.
 */
export function startHeroTask(
  world: WorldState,
  dynastyId: string,
  kind: HeroTaskKind,
  targetWorkshopId?: string
): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  if (!dyn || dyn.hero.activeTask) return world;
  const def = HERO_TASK_DEFINITIONS[kind];
  if (dyn.gold < def.escrowGold) return world;

  let workshops = world.workshops;
  if (def.needsOwnWorkshop) {
    const ws = targetWorkshopId === undefined ? undefined : world.workshops.find((w) => w.id === targetWorkshopId);
    if (!ws || ws.ownerDynastyId !== dynastyId || ws.rawStock < def.escrowRaw) return world;
    if (def.escrowRaw > 0) {
      workshops = world.workshops.map((w) => (w.id === ws.id ? { ...w, rawStock: w.rawStock - def.escrowRaw } : w));
    }
  } else if (targetWorkshopId !== undefined) {
    return world;
  }

  const task: ActiveTask = {
    id: `task:${dynastyId}:${world.minute}`,
    kind,
    ...(def.needsOwnWorkshop ? { targetWorkshopId } : {}),
    startMinute: world.minute,
    endMinute: world.minute + def.durationMinutes,
    durationMinutes: def.durationMinutes,
    escrowGold: def.escrowGold,
    escrowRaw: def.escrowRaw,
  };
  const next: Dynasty = {
    ...dyn,
    gold: dyn.gold - def.escrowGold,
    hero: { ...dyn.hero, travel: null, activeTask: task },
  };
  return replaceDynasty({ ...world, workshops }, next);
}

/**
 * Cancels before `endMinute`: refunds escrow 100% (gold -> dynasty, raw -> workshop,
 * even above `maxRawStock`) and applies ZERO reward.
 */
export function cancelHeroTask(world: WorldState, dynastyId: string): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const task = dyn?.hero.activeTask;
  if (!dyn || !task || world.minute >= task.endMinute) return world;
  const workshops =
    task.escrowRaw > 0 && task.targetWorkshopId !== undefined
      ? world.workshops.map((w) => (w.id === task.targetWorkshopId ? { ...w, rawStock: w.rawStock + task.escrowRaw } : w))
      : world.workshops;
  const next: Dynasty = { ...dyn, gold: dyn.gold + task.escrowGold, hero: { ...dyn.hero, activeTask: null } };
  return replaceDynasty({ ...world, workshops }, next);
}

/** Commits every task whose `endMinute` has been reached: escrow gold -> treasury, reward applied once. */
export function completeDueHeroTasks(world: WorldState): WorldState {
  let out = world;
  for (const dyn0 of world.dynasties) {
    const task = dyn0.hero.activeTask;
    if (!task || out.minute < task.endMinute) continue;
    const dyn = out.dynasties.find((d) => d.id === dyn0.id)!;
    let renown = dyn.renown;
    let workshops = out.workshops;
    if (task.kind === "guild_petition") {
      renown += GUILD_PETITION_RENOWN;
    } else if (task.targetWorkshopId !== undefined) {
      workshops = workshops.map((w) => {
        if (w.id !== task.targetWorkshopId) return w;
        if (task.kind === "repair_hearth") return { ...w, wear: 0 };
        const metrics = computeWorkshopMetrics(w, dyn);
        return {
          ...w,
          progressMinutes: w.progressMinutes + metrics.batchMinutes * 0.5,
          wear: Math.max(0, w.wear - 5),
        };
      });
    }
    // escrowRaw is consumed by the completed work (intentional sink).
    const next: Dynasty = { ...dyn, renown, hero: { ...dyn.hero, activeTask: null } };
    out = replaceDynasty({ ...out, workshops, townTreasuryGold: out.townTreasuryGold + task.escrowGold }, next);
  }
  return out;
}
