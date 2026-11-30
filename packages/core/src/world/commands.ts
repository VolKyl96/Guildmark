import { getSlotOptionById, type Workshop } from "../economy/workshops";
import { findWalkRoute, startTravel } from "../nav/pathfinder";
import { AnyCommandSchema, HOST_COMMAND_TYPES, type AnyCommand } from "../protocol/schemas";
import { KRONBURG_TOWN } from "../towns/kronburg";
import { stepWorld } from "./step";
import { cancelHeroTask, startHeroTask } from "./tasks";
import type { Dynasty, WorldState } from "./types";

function replaceWorkshop(world: WorldState, next: Workshop): WorldState {
  return { ...world, workshops: world.workshops.map((w) => (w.id === next.id ? next : w)) };
}

function replaceDynasty(world: WorldState, next: Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === next.id ? next : d)) };
}

/**
 * Pure command application. Re-validates `command` with Zod (callers may bypass
 * the wire envelope). Host commands require `isHost === true` (local MessagePort).
 * Any rejected command returns the SAME world reference.
 */
export function applyPlayerCommand(
  world: WorldState,
  actorDynastyId: string,
  command: AnyCommand | unknown,
  isHost = false
): WorldState {
  const parsed = AnyCommandSchema.safeParse(command);
  if (!parsed.success) return world;
  const cmd = parsed.data;

  if (HOST_COMMAND_TYPES.has(cmd.type)) {
    if (isHost !== true) return world;
    if (cmd.type === "setPace") return cmd.pace === world.pace ? world : { ...world, pace: cmd.pace };
    if (cmd.type === "advanceTime") return stepWorld(world, cmd.minutes);
    return world;
  }

  const actor = world.dynasties.find((d) => d.id === actorDynastyId);
  if (!actor) return world;
  const ownWorkshop = (id: string): Workshop | null => {
    const ws = world.workshops.find((w) => w.id === id);
    return ws && ws.ownerDynastyId === actor.id ? ws : null;
  };

  switch (cmd.type) {
    case "moveHero": {
      if (actor.hero.activeTask) return world;
      const route = findWalkRoute(KRONBURG_TOWN, actor.hero.position, cmd.target);
      if (route.segments.length === 0) return world;
      return replaceDynasty(world, { ...actor, hero: { ...actor.hero, travel: startTravel(route) } });
    }
    case "setPrice": {
      const ws = ownWorkshop(cmd.workshopId);
      return ws ? replaceWorkshop(world, { ...ws, priceGold: cmd.priceGold }) : world;
    }
    case "setPolicy": {
      const ws = ownWorkshop(cmd.workshopId);
      return ws ? replaceWorkshop(world, { ...ws, policy: cmd.policy }) : world;
    }
    case "equipSlot": {
      const ws = ownWorkshop(cmd.workshopId);
      const opt = getSlotOptionById(cmd.optionId);
      if (!ws || !opt || opt.workshopKind !== ws.kind || opt.slotIndex !== cmd.slotIndex) return world;
      if (ws.slots[cmd.slotIndex] === opt.id || actor.gold < opt.installCostGold) return world;
      const slots = [...ws.slots] as [string | null, string | null, string | null];
      slots[cmd.slotIndex] = opt.id;
      const paid = replaceDynasty(world, { ...actor, gold: actor.gold - opt.installCostGold });
      return replaceWorkshop(
        { ...paid, townTreasuryGold: paid.townTreasuryGold + opt.installCostGold },
        { ...ws, slots }
      );
    }
    case "startHeroTask":
      return startHeroTask(world, actor.id, cmd.kind, cmd.targetWorkshopId);
    case "cancelHeroTask":
      return cancelHeroTask(world, actor.id);
    case "assignMember": {
      const member = actor.members.find((mem) => mem.id === cmd.memberId);
      if (!member) return world;
      if (cmd.workshopId !== null && !ownWorkshop(cmd.workshopId)) return world;
      const members = actor.members.map((mem) => {
        if (mem.id !== member.id) return mem;
        const { assignedWorkshopId: _drop, ...rest } = mem;
        return cmd.workshopId === null ? rest : { ...rest, assignedWorkshopId: cmd.workshopId };
      });
      return replaceDynasty(world, { ...actor, members });
    }
    case "setMemberRole": {
      const member = actor.members.find((mem) => mem.id === cmd.memberId);
      if (!member || member.role === cmd.role) return world;
      const members = actor.members.map((mem) =>
        mem.id === member.id ? { ...mem, role: cmd.role } : mem
      );
      return replaceDynasty(world, { ...actor, members });
    }
    case "breakPact": {
      const pact = world.pacts.find((p) => p.id === cmd.pactId);
      if (
        !pact ||
        pact.status !== "sealed" ||
        (pact.partyADynastyId !== actor.id && pact.partyBDynastyId !== actor.id)
      ) {
        return world;
      }
      const nextPacts = world.pacts.map((p) =>
        p.id === pact.id
          ? {
              ...p,
              status: "broken" as const,
              brokenByDynastyId: actor.id,
              brokenAtMinute: world.minute,
            }
          : p
      );
      const penalized = replaceDynasty(world, {
        ...actor,
        renown: Math.max(0, actor.renown - 5),
      });
      return { ...penalized, pacts: nextPacts };
    }
    default:
      return world;
  }
}
