import { humanSeatCount, seatOfMember, setSeatPocket, VOTE_GOLD_THRESHOLD } from "../dynasty/houseSeats";
import {
  addCondition,
  cureAtClinic,
  hasCategory,
  hasCondition,
  MAX_HEALTH,
  nextDawnMinute,
  removeConditionsByCategory,
  rollNaturalRecovery,
} from "../dynasty/health";
import type { DynastyMember } from "../dynasty/traits";
import { gainHonor } from "../economy/guildmark";
import { consumeMerchantStock, stockCount } from "../economy/market";
import type { Workshop } from "../economy/workshops";
import { dist } from "../nav/spline";
import { byId } from "../rng/prng";
import { MINUTES_PER_DAY, seasonOf } from "../time/clock";
import { sealPhysicianEvidence } from "../politics/court";
import { THERIAC_APOTHECARY_HONOR, THERIAC_BONUS_HEALTH } from "./activities";
import { plotDoorway } from "./create";
import { RECENT_SALES_CAP, type Dynasty, type WorldState } from "./types";

export const HERBALIST_FEE_GOLD = 18;
export const WINTER_CLINIC_SURCHARGE_GOLD = 4;
export const CLINIC_HEAL_HEALTH = 30;
export const HOME_REST_HEALTH = 10;
/** How close to the manor doorway a pawn must stand to rest. */
export const HOME_REACH_PX = 40;

const needsCare = (mem: DynastyMember) =>
  mem.health < MAX_HEALTH || hasCategory(mem, ["illness", "injury", "fatigue"]);

function replaceMember(world: WorldState, dynastyId: string, next: DynastyMember): WorldState {
  return {
    ...world,
    dynasties: world.dynasties.map((d) =>
      d.id === dynastyId ? { ...d, members: d.members.map((mem) => (mem.id === next.id ? next : mem)) } : d
    ),
  };
}

function addGold(world: WorldState, dynastyId: string, amount: number): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === dynastyId ? { ...d, gold: d.gold + amount } : d)) };
}

/**
 * Cures illness, injury and fatigue at an apothecary (one remedy, paid to its owner), or at
 * the town herbalist (paid to the treasury) when no apothecary has stock.
 * Mountain root in the apothecary's or patient's stock brews Theriac (potent antidote + extra healing).
 */
export function healMember(
  world: WorldState,
  actor: Dynasty,
  callerMemberId: string,
  memberId: string,
  workshopId?: string
): WorldState {
  const patient = actor.members.find((mem) => mem.id === memberId);
  if (!patient || !needsCare(patient)) return world;

  const apothecaries = world.workshops.filter((w) => w.kind === "apothecary");
  const stocked = apothecaries
    .filter((w) => w.finishedStock >= 1)
    .sort((a, b) => b.finishedStock - a.finishedStock || byId(a, b));
  let shop: Workshop | null = stocked[0] ?? null;
  if (workshopId !== undefined) {
    const named = apothecaries.find((w) => w.id === workshopId);
    if (!named || (named.finishedStock < 1 && shop)) return world;
    if (shop) shop = named;
  }
  const surcharge = seasonOf(world.minute) === "winter" ? WINTER_CLINIC_SURCHARGE_GOLD : 0;
  const cost = shop ? shop.priceGold + surcharge : HERBALIST_FEE_GOLD;

  const seat = seatOfMember(world, actor.id, callerMemberId);
  const pocket = seat !== null && seat.pocketGold >= cost ? seat : null;
  // shortcut: a vote-sized clinic fee is refused for shared chests, add a `heal` HouseVoteAction if prices get that high.
  const needsVote = cost >= VOTE_GOLD_THRESHOLD && humanSeatCount(world, actor.id) >= 2;
  if (!pocket && (needsVote || actor.gold < cost)) return world;

  let out = pocket ? setSeatPocket(world, pocket.seatId, pocket.pocketGold - cost) : addGold(world, actor.id, -cost);
  if (!shop) {
    out = { ...out, townTreasuryGold: out.townTreasuryGold + cost };
  } else {
    const sold: Workshop = { ...shop, finishedStock: shop.finishedStock - 1, lastSaleMinute: world.minute, lastSaleAmountGold: cost };
    out = addGold(out, shop.ownerDynastyId, cost);
    out = {
      ...out,
      workshops: out.workshops.map((w) => (w.id === sold.id ? sold : w)),
      recentSales: [
        ...out.recentSales,
        // Patients are not townsfolk customers; "burghers" fills the required stratum.
        { id: `heal:${world.minute}:${patient.id}`, minute: world.minute, workshopId: sold.id, buyerId: patient.id, stratum: "burghers" as const, goldPaid: cost },
      ].slice(-RECENT_SALES_CAP),
    };
  }
  const clinicOwner = shop ? out.dynasties.find((d) => d.id === shop.ownerDynastyId) : undefined;
  const clinicHasRoot = !!clinicOwner && stockCount(clinicOwner.merchantStock, "mountain_root") >= 1;
  const ownHouse = out.dynasties.find((d) => d.id === actor.id)!;
  const ownHasRoot = !clinicHasRoot && stockCount(ownHouse.merchantStock, "mountain_root") >= 1;
  const theriac = clinicHasRoot || ownHasRoot;
  if (clinicHasRoot && clinicOwner) {
    out = {
      ...out,
      dynasties: out.dynasties.map((d) =>
        d.id === clinicOwner.id
          ? gainHonor({ ...d, merchantStock: consumeMerchantStock(d.merchantStock, "mountain_root", 1) }, THERIAC_APOTHECARY_HONOR, out.workshops)
          : d
      ),
    };
  } else if (ownHasRoot) {
    out = {
      ...out,
      dynasties: out.dynasties.map((d) =>
        d.id === actor.id ? { ...d, merchantStock: consumeMerchantStock(d.merchantStock, "mountain_root", 1) } : d
      ),
    };
  }
  // A stocked apothecary's physician OR mountain-root Theriac lifts poison and seals `physician_seal`.
  const liftsPoison = shop !== null || theriac;
  const healPoints = CLINIC_HEAL_HEALTH + (theriac ? THERIAC_BONUS_HEALTH : 0);
  const cured = cureAtClinic(patient, ["illness", "injury", "fatigue"], liftsPoison);
  out = replaceMember(out, actor.id, { ...cured, health: Math.min(MAX_HEALTH, cured.health + healPoints) });
  return liftsPoison && hasCondition(patient, "poisoned") ? sealPhysicianEvidence(out, actor.id, patient.id) : out;
}

/**
 * Free rest at the manor, once per day: clears fatigue, +10 health, one seeded
 * recovery roll per illness/injury, and "rested" through the next dawn.
 * A member without a pawn (a child) is already at home.
 */
export function homeRest(world: WorldState, actor: Dynasty, memberId: string): WorldState {
  const member = actor.members.find((mem) => mem.id === memberId);
  if (!member || !needsCare(member)) return world;
  const pawn = actor.pawns.find((p) => p.memberId === memberId);
  if (pawn && (pawn.travel || pawn.activeTask || dist(pawn.position, plotDoorway(actor.manorPlotId, world.townId)) > HOME_REACH_PX)) {
    return world;
  }
  const dawn = nextDawnMinute(world.minute);
  const restedToday = member.conditions.some(
    (c) => c.id === "rested" && c.appliedAtMinute >= dawn - MINUTES_PER_DAY
  );
  if (restedToday) return world;

  let next = removeConditionsByCategory(member, ["fatigue"]);
  next = rollNaturalRecovery(next, world.secret, `health:home:${actor.id}:${member.id}:${dawn}`);
  // Expires at the dawn after next, so the boon counts at the coming dawn.
  next = addCondition(next, "rested", world.minute, dawn + MINUTES_PER_DAY - world.minute);
  return replaceMember(world, actor.id, { ...next, health: Math.min(MAX_HEALTH, next.health + HOME_REST_HEALTH) });
}
