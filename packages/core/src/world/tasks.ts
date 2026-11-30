import { computeWorkshopMetrics } from "../economy/workshops";
import { seatOfMember, setSeatPocket, withPawn } from "../dynasty/houseSeats";
import { addCondition, hasCondition, nextDawnMinute, withConditions } from "../dynasty/health";
import type { DynastyMember } from "../dynasty/traits";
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

function replaceMember(d: Dynasty, next: DynastyMember): Dynasty {
  return { ...d, members: d.members.map((mem) => (mem.id === next.id ? next : mem)) };
}

/** A deed costs 1 energy; spending the last point leaves the member tired until dawn. */
function spendEnergy(member: DynastyMember, minute: number): DynastyMember {
  const spent = { ...member, energy: member.energy - 1 };
  return spent.energy > 0 || hasCondition(spent, "tired")
    ? spent
    : addCondition(spent, "tired", minute, nextDawnMinute(minute) - minute);
}

/** Undoes `spendEnergy`, including the "tired" that this very deed caused. */
function refundEnergy(member: DynastyMember, startMinute: number): DynastyMember {
  const restored = withConditions(
    member,
    member.conditions.filter((c) => c.id !== "tired" || c.appliedAtMinute !== startMinute)
  );
  return { ...restored, energy: Math.min(restored.maxEnergy, restored.energy + 1) };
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
  targetWorkshopId?: string
): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  const pawn = dyn?.pawns.find((p) => p.memberId === memberId);
  const member = dyn?.members.find((mem) => mem.id === memberId);
  if (!dyn || !pawn || !member || member.energy < 1 || pawn.activeTask) return world;
  const def = HERO_TASK_DEFINITIONS[kind];
  const seat = seatOfMember(world, dynastyId, memberId);
  const fromPocket = seat !== null && def.escrowGold > 0 && seat.pocketGold >= def.escrowGold;
  if (!fromPocket && dyn.gold < def.escrowGold) return world;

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
    id: `task:${dynastyId}:${memberId}:${world.minute}`,
    kind,
    ...(def.needsOwnWorkshop ? { targetWorkshopId } : {}),
    startMinute: world.minute,
    endMinute: world.minute + def.durationMinutes,
    durationMinutes: def.durationMinutes,
    escrowGold: def.escrowGold,
    escrowRaw: def.escrowRaw,
    ...(fromPocket ? { paidFromSeatId: seat.seatId } : {}),
  };
  const next = withPawn(
    replaceMember({ ...dyn, gold: fromPocket ? dyn.gold : dyn.gold - def.escrowGold }, spendEnergy(member, world.minute)),
    { ...pawn, travel: null, activeTask: task }
  );
  const paid = fromPocket ? setSeatPocket(world, seat.seatId, seat.pocketGold - def.escrowGold) : world;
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
    replaceMember({ ...dyn, gold: seat ? dyn.gold : dyn.gold + task.escrowGold }, refundEnergy(member, task.startMinute)),
    { ...pawn, activeTask: null }
  );
  return replaceDynasty({ ...refunded, workshops }, next);
}

/** Commits every pawn task whose `endMinute` has been reached: escrow gold -> treasury, reward applied once. */
export function completeDueHeroTasks(world: WorldState): WorldState {
  let out = world;
  for (const dyn0 of world.dynasties) {
    for (const pawn0 of dyn0.pawns) {
      const task = pawn0.activeTask;
      if (!task || out.minute < task.endMinute) continue;
      const dyn = out.dynasties.find((d) => d.id === dyn0.id)!;
      const pawn = dyn.pawns.find((p) => p.memberId === pawn0.memberId)!;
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
