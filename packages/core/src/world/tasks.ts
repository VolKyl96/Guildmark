import { computeWorkshopMetrics } from "../economy/workshops";
import { seatOfMember, setSeatPocket, withPawn } from "../dynasty/houseSeats";
import { addCondition, hasCondition, nextDawnMinute, withConditions } from "../dynasty/health";
import type { DynastyMember } from "../dynasty/traits";
import type { GuildId } from "../economy/guilds";
import { ACTIVITY_DEFS, completeActivity, isActivityKind, planActivity } from "./activities";
import { ACTIVITY_KINDS, type ActiveTask, type ActivityKind, type Dynasty, type HeroTaskKind, type WorldState } from "./types";

export interface HeroTaskDefinition {
  readonly kind: HeroTaskKind;
  readonly durationMinutes: number;
  readonly escrowGold: number;
  readonly escrowRaw: number;
  readonly needsOwnWorkshop: boolean;
  readonly energyCost: number;
}

export const HERO_TASK_DEFINITIONS: Readonly<Record<HeroTaskKind, HeroTaskDefinition>> = {
  ...(Object.fromEntries(
    ACTIVITY_KINDS.map((k) => [k, { ...ACTIVITY_DEFS[k], escrowRaw: 0, needsOwnWorkshop: false }])
  ) as Record<ActivityKind, HeroTaskDefinition>),
  inspect_yard: { kind: "inspect_yard", durationMinutes: 60, escrowGold: 3, escrowRaw: 0, needsOwnWorkshop: true, energyCost: 1 },
  repair_hearth: { kind: "repair_hearth", durationMinutes: 120, escrowGold: 12, escrowRaw: 1, needsOwnWorkshop: true, energyCost: 1 },
  guild_petition: { kind: "guild_petition", durationMinutes: 180, escrowGold: 10, escrowRaw: 0, needsOwnWorkshop: false, energyCost: 1 },
};

export const GUILD_PETITION_RENOWN = 5;

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

function replaceMember(d: Dynasty, next: DynastyMember): Dynasty {
  return { ...d, members: d.members.map((mem) => (mem.id === next.id ? next : mem)) };
}

/** Spending the last point of energy leaves the member tired until dawn. */
function spendEnergy(member: DynastyMember, cost: number, minute: number): DynastyMember {
  if (cost === 0) return member;
  const spent = { ...member, energy: member.energy - cost };
  return spent.energy > 0 || hasCondition(spent, "tired")
    ? spent
    : addCondition(spent, "tired", minute, nextDawnMinute(minute) - minute);
}

/** Undoes `spendEnergy`, including the "tired" that this very deed caused. */
function refundEnergy(member: DynastyMember, cost: number, startMinute: number): DynastyMember {
  if (cost === 0) return member;
  const restored = withConditions(
    member,
    member.conditions.filter((c) => c.id !== "tired" || c.appliedAtMinute !== startMinute)
  );
  return { ...restored, energy: Math.min(restored.maxEnergy, restored.energy + cost) };
}

/**
 * Starts a task for one member's pawn, escrowing gold and raw (workshop -> task).
 * Gold comes from the member's seat pocket when it covers the whole cost, else
 * from the house chest. Returns the unchanged world when the task cannot start.
 */
export function startHeroTask(
  world: WorldState,
  dynastyId: string,
  memberId: string,
  kind: HeroTaskKind,
  targetWorkshopId?: string,
  targetGuild?: GuildId
): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const pawn = dyn?.pawns.find((p) => p.memberId === memberId);
  const member = dyn?.members.find((mem) => mem.id === memberId);
  const def = HERO_TASK_DEFINITIONS[kind];
  if (!dyn || !pawn || !member || member.energy < def.energyCost || pawn.activeTask) return world;
  const plan = isActivityKind(kind)
    ? planActivity(world, dynastyId, member, pawn.position, kind, { targetWorkshopId, targetGuild })
    : targetGuild === undefined
      ? { escrowGold: def.escrowGold, targetWorkshopId: def.needsOwnWorkshop ? targetWorkshopId : undefined }
      : null;
  if (!plan) return world;
  const { escrowGold } = plan;
  const seat = seatOfMember(world, dynastyId, memberId);
  const fromPocket = seat !== null && escrowGold > 0 && seat.pocketGold >= escrowGold;
  if (!fromPocket && dyn.gold < escrowGold) return world;

  let workshops = world.workshops;
  if (def.needsOwnWorkshop) {
    const ws = targetWorkshopId === undefined ? undefined : world.workshops.find((w) => w.id === targetWorkshopId);
    if (!ws || ws.ownerDynastyId !== dynastyId || ws.rawStock < def.escrowRaw) return world;
    if (def.escrowRaw > 0) {
      workshops = world.workshops.map((w) => (w.id === ws.id ? { ...w, rawStock: w.rawStock - def.escrowRaw } : w));
    }
  } else if (!isActivityKind(kind) && targetWorkshopId !== undefined) {
    return world;
  }

  const task: ActiveTask = {
    id: `task:${dynastyId}:${memberId}:${world.minute}`,
    kind,
    ...(plan.targetWorkshopId !== undefined ? { targetWorkshopId: plan.targetWorkshopId } : {}),
    ...(targetGuild !== undefined ? { targetGuild } : {}),
    startMinute: world.minute,
    endMinute: world.minute + def.durationMinutes,
    durationMinutes: def.durationMinutes,
    escrowGold,
    escrowRaw: def.escrowRaw,
    ...(fromPocket ? { paidFromSeatId: seat.seatId } : {}),
  };
  const next = withPawn(
    replaceMember({ ...dyn, gold: fromPocket ? dyn.gold : dyn.gold - escrowGold }, spendEnergy(member, def.energyCost, world.minute)),
    { ...pawn, travel: null, activeTask: task }
  );
  const paid = fromPocket ? setSeatPocket(world, seat.seatId, seat.pocketGold - escrowGold) : world;
  return replaceDynasty({ ...paid, workshops }, next);
}

/**
 * Cancels before `endMinute`: refunds escrow 100% to the wallet that paid
 * (gold) and the workshop (raw, even above `maxRawStock`); ZERO reward.
 */
export function cancelHeroTask(world: WorldState, dynastyId: string, memberId: string): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const pawn = dyn?.pawns.find((p) => p.memberId === memberId);
  const task = pawn?.activeTask;
  const member = dyn?.members.find((mem) => mem.id === memberId);
  if (!dyn || !pawn || !member || !task || world.minute >= task.endMinute) return world;
  const workshops =
    task.escrowRaw > 0 && task.targetWorkshopId !== undefined
      ? world.workshops.map((w) => (w.id === task.targetWorkshopId ? { ...w, rawStock: w.rawStock + task.escrowRaw } : w))
      : world.workshops;
  const seat = world.tableSeats.find((s) => s.seatId === task.paidFromSeatId);
  const refunded = seat ? setSeatPocket(world, seat.seatId, seat.pocketGold + task.escrowGold) : world;
  const next = withPawn(
    replaceMember({ ...dyn, gold: seat ? dyn.gold : dyn.gold + task.escrowGold }, refundEnergy(member, HERO_TASK_DEFINITIONS[task.kind].energyCost, task.startMinute)),
    { ...pawn, activeTask: null }
  );
  return replaceDynasty({ ...refunded, workshops }, next);
}

/** Commits every pawn task whose `endMinute` has been reached; reward and escrow gold are settled once. */
export function completeDueHeroTasks(world: WorldState): WorldState {
  let out = world;
  for (const dyn0 of world.dynasties) {
    for (const pawn0 of dyn0.pawns) {
      const task = pawn0.activeTask;
      if (!task || out.minute < task.endMinute) continue;
      const dyn = out.dynasties.find((d) => d.id === dyn0.id)!;
      const pawn = dyn.pawns.find((p) => p.memberId === pawn0.memberId)!;
      if (isActivityKind(task.kind)) {
        const cleared = replaceDynasty(out, withPawn(dyn, { ...pawn, activeTask: null }));
        out = completeActivity(cleared, dyn.id, pawn.memberId, task, task.kind);
        continue;
      }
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
      const next = withPawn({ ...dyn, renown }, { ...pawn, activeTask: null });
      out = replaceDynasty({ ...out, workshops, townTreasuryGold: out.townTreasuryGold + task.escrowGold }, next);
    }
  }
  return out;
}
