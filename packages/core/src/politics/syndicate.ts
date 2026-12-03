/**
 * Wharfside Syndicate (Sprint 04 §4): day and night operations run by hidden operatives who walk from the
 * Wharf store via a chosen approach route. Fees are escrowed on the operative; interception under a watch
 * lantern, a watch kennel or the Imperial gate hands court evidence to the victim. Owner-only in `viewFor`.
 */
import { addCondition, hasCondition } from "../dynasty/health";
import { hasSoundYard } from "../dynasty/homestead";
import { MAX_WEAR } from "../economy/workshops";
import { advanceTravel, DEFAULT_WALK_SPEED_PX_PER_MIN, findWalkRoute, startTravel } from "../nav/pathfinder";
import { projectOntoSegment } from "../nav/spline";
import type { DistrictId, Vec2, WalkRoute } from "../nav/types";
import { hiddenRoll } from "../rng/prng";
import { minuteOfDay } from "../time/clock";
import { districtsForTown, getTownGraph, getTownProfile, type TownId } from "../towns/registry";
import { plotDoorway } from "../world/create";
import { seasonIndexOf } from "../world/disaster";
import type { Dynasty, WorldState } from "../world/types";
import { issueEvidence, openVendetta } from "./court";
import { magistratHolder, spendableTreasury } from "./magistrat";
import { DEFAULT_NIGHT_STAMINA, type ApproachRouteId, type SyndicateOpKind, type SyndicateOperative } from "./syndicateIds";
import { computeWatchLanterns } from "./watch";

export * from "./syndicateIds";
export * from "./watch";

export const SYNDICATE_OP_FEES: Readonly<Record<SyndicateOpKind, number>> = {
  spy_ledger: 16, forge_guildmark: 20, smuggle_cargo: 18, sabotage_yard: 24, night_poison: 28,
};
export const NIGHT_ONLY_OPS: ReadonlySet<SyndicateOpKind> = new Set(["sabotage_yard", "night_poison"]);
export const APPROACH_WAYPOINTS: Readonly<Record<ApproachRouteId, Vec2>> = getTownProfile("kronburg").approachWaypoints;
export const SYNDICATE_DEN_PLOT = "plot_wharf_store";
/** Default Kronburg smugglers' drop beyond the Imperial gate. */
export const SMUGGLE_DROP: Vec2 = { x: 2240, y: 1340 };
export const STAMINA_REFRESH_MINUTES: readonly number[] = [18 * 60, 6 * 60];
export const LANTERN_CATCH_PX = 68;
export const NIGHT_FOX_CATCH_PX = 42;
export const KENNEL_CATCH_PX = 75;
export const GATE_CATCH_CHANCE = { low: 0.1, normal: 0.25, high: 0.5 } as const;
export const CAUGHT_FINE_GOLD = 40;
export const SPY_RENOWN = 3;
export const SMUGGLED_UNITS_PER_RUN = 2;
export const SMUGGLED_UNIT_GOLD = 22;
export const SABOTAGE_WEAR = 30;
export const DISTRICT_WATCH_GOLD = 25;
export const MAX_OPERATIVES_PER_HOUSE = 3;

/** Dusk and night: 20:00..06:00. */
export function isDuskOrNight(minute: number): boolean {
  const mod = minuteOfDay(minute);
  return mod >= 1200 || mod < 360;
}

export interface SyndicateOrder {
  readonly opKind: SyndicateOpKind;
  readonly approachRoute: ApproachRouteId;
  readonly targetDynastyId?: string;
  readonly targetWorkshopId?: string;
}

/** One walk: den -> approach waypoint -> destination. */
export function routeVia(waypoint: Vec2, dest: Vec2, townId: TownId = "kronburg"): WalkRoute {
  const town = getTownGraph(townId);
  const a = findWalkRoute(town, plotDoorway(SYNDICATE_DEN_PLOT, townId), waypoint);
  const b = findWalkRoute(town, waypoint, dest);
  return {
    ...a,
    requestedTarget: b.requestedTarget,
    snappedTarget: b.snappedTarget,
    points: [...a.points, ...b.points],
    segments: [...a.segments, ...b.segments],
    totalLengthPx: a.totalLengthPx + b.totalLengthPx,
    estimatedMinutes: a.estimatedMinutes + b.estimatedMinutes,
    crossedTriggers: [...new Set([...a.crossedTriggers, ...b.crossedTriggers])],
  };
}

type Plan = { readonly dest: Vec2; readonly targetDynastyId: string | null; readonly targetWorkshopId: string | null };

function planOp(world: WorldState, actor: Dynasty, o: SyndicateOrder): Plan | null {
  const townId = world.townId;
  const rival = o.targetDynastyId !== undefined && o.targetDynastyId !== actor.id ? world.dynasties.find((d) => d.id === o.targetDynastyId) : undefined;
  const ws = o.targetWorkshopId === undefined ? undefined : world.workshops.find((w) => w.id === o.targetWorkshopId);
  switch (o.opKind) {
    case "spy_ledger":
      return rival && !ws ? { dest: plotDoorway(rival.manorPlotId, townId), targetDynastyId: rival.id, targetWorkshopId: null } : null;
    case "forge_guildmark":
      return rival && ws && ws.ownerDynastyId === actor.id && rival.guildmarkRank > actor.guildmarkRank
        ? { dest: plotDoorway(ws.plotId, townId), targetDynastyId: rival.id, targetWorkshopId: ws.id }
        : null;
    case "smuggle_cargo":
      return o.targetDynastyId === undefined && !ws ? { dest: getTownProfile(townId).smuggleDrop, targetDynastyId: null, targetWorkshopId: null } : null;
    case "sabotage_yard":
      return ws && ws.ownerDynastyId !== actor.id && (o.targetDynastyId === undefined || o.targetDynastyId === ws.ownerDynastyId)
        ? { dest: plotDoorway(ws.plotId, townId), targetDynastyId: ws.ownerDynastyId, targetWorkshopId: ws.id }
        : null;
    case "night_poison":
      return rival && !ws && rival.pawns.length > 0 ? { dest: plotDoorway(rival.manorPlotId, townId), targetDynastyId: rival.id, targetWorkshopId: null } : null;
  }
}

/** Spends one night stamina and escrows the fee on a new operative leaving the Wharf store. */
export function launchSyndicateOp(world: WorldState, actor: Dynasty, order: SyndicateOrder): WorldState {
  const fee = SYNDICATE_OP_FEES[order.opKind];
  if (NIGHT_ONLY_OPS.has(order.opKind) && !isDuskOrNight(world.minute)) return world;
  if (actor.secretBag.nightStamina < 1 || actor.gold < fee) return world;
  if (world.operatives.filter((op) => op.ownerDynastyId === actor.id).length >= MAX_OPERATIVES_PER_HOUSE) return world;
  const plan = planOp(world, actor, order);
  if (!plan) return world;
  const waypoint = getTownProfile(world.townId).approachWaypoints[order.approachRoute];
  const travel = startTravel(routeVia(waypoint, plan.dest, world.townId));
  let n = 0;
  while (world.operatives.some((op) => op.id === `op:${world.minute}:${n}`)) n++;
  const op: SyndicateOperative = {
    id: `op:${world.minute}:${n}`, ownerDynastyId: actor.id, opKind: order.opKind, approachRoute: order.approachRoute,
    targetDynastyId: plan.targetDynastyId, targetWorkshopId: plan.targetWorkshopId, escrowGold: fee,
    position: travel.position, travel, startedAtMinute: world.minute,
  };
  const paid = { ...actor, gold: actor.gold - fee, secretBag: { ...actor.secretBag, nightStamina: actor.secretBag.nightStamina - 1 } };
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === actor.id ? paid : d)), operatives: [...world.operatives, op] };
}

/** Neighbourhood watch for the rest of the season: 25 gold to the town treasury. */
export function fundDistrictWatch(world: WorldState, actor: Dynasty, district: DistrictId): WorldState {
  if (!districtsForTown(world.townId).includes(district)) return world;
  if (world.districtWatches.includes(district) || actor.gold < DISTRICT_WATCH_GOLD) return world;
  return {
    ...world,
    townTreasuryGold: world.townTreasuryGold + DISTRICT_WATCH_GOLD,
    districtWatches: [...world.districtWatches, district],
    dynasties: world.dynasties.map((d) => (d.id === actor.id ? { ...d, gold: actor.gold - DISTRICT_WATCH_GOLD } : d)),
  };
}

/** Fences one smuggled bale to the Wharfside buyers, paid from the treasury surplus. */
export function sellSmuggledGoods(world: WorldState, actor: Dynasty): WorldState {
  if (actor.secretBag.smuggledGoods < 1 || spendableTreasury(world.townTreasuryGold) < SMUGGLED_UNIT_GOLD) return world;
  const sold = { ...actor, gold: actor.gold + SMUGGLED_UNIT_GOLD, secretBag: { ...actor.secretBag, smuggledGoods: actor.secretBag.smuggledGoods - 1 } };
  return {
    ...world,
    townTreasuryGold: world.townTreasuryGold - SMUGGLED_UNIT_GOLD,
    dynasties: world.dynasties.map((d) => (d.id === actor.id ? sold : d)),
  };
}

const nearPath = (p: Vec2, a: Vec2, b: Vec2, radius: number) => projectOntoSegment(p, a, b).distanceSq <= radius * radius;

function caught(world: WorldState, op: SyndicateOperative, from: Vec2, to: Vec2, gateCrossed: boolean): boolean {
  const owner = world.dynasties.find((d) => d.id === op.ownerDynastyId);
  const fox = owner?.members.find((mem) => mem.isHead)?.traits.includes("night_fox") ?? false;
  const radius = fox ? NIGHT_FOX_CATCH_PX : LANTERN_CATCH_PX;
  if (isDuskOrNight(world.minute) && computeWatchLanterns(world).some((l) => nearPath(l, from, to, radius))) return true;
  const target = world.dynasties.find((d) => d.id === op.targetDynastyId);
  if (target && hasSoundYard(target.homestead, "watch_kennel")) {
    const ws = world.workshops.find((w) => w.id === op.targetWorkshopId && w.ownerDynastyId === target.id);
    const posts = [plotDoorway(target.manorPlotId, world.townId), ...(ws ? [plotDoorway(ws.plotId, world.townId)] : [])];
    if (posts.some((p) => nearPath(p, from, to, KENNEL_CATCH_PX))) return true;
  }
  if (op.opKind === "smuggle_cargo" && gateCrossed && !isDuskOrNight(world.minute)) {
    return hiddenRoll(world.secret, `syndicate:gate:${op.id}`) < GATE_CATCH_CHANCE[world.magistrat?.gateTariff ?? "normal"];
  }
  return false;
}

/** Caught red-handed: the fee goes to the treasury and the victim (or the Tribune, for smuggling) gets evidence. */
function intercept(world: WorldState, op: SyndicateOperative): WorldState {
  let out: WorldState = { ...world, townTreasuryGold: world.townTreasuryGold + op.escrowGold };
  const witness = op.opKind === "smuggle_cargo" ? magistratHolder(out, "peoples_tribune") : (op.targetDynastyId ?? magistratHolder(out, "peoples_tribune"));
  if (witness && witness !== op.ownerDynastyId) {
    out = issueEvidence(out, [witness], { kind: "caught_red_handed", culpritDynastyId: op.ownerDynastyId, victimDynastyId: witness, fineGold: CAUGHT_FINE_GOLD });
  }
  return (op.opKind === "sabotage_yard" || op.opKind === "night_poison") && op.targetDynastyId
    ? openVendetta(out, op.targetDynastyId, op.ownerDynastyId)
    : out;
}

function patchHouse(world: WorldState, id: string, fn: (d: Dynasty) => Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === id ? fn(d) : d)) };
}

/** Arrived unseen: the fee is paid to the Wharfside underworld (treasury) and the effect fires. */
function complete(world: WorldState, op: SyndicateOperative): WorldState {
  const out: WorldState = { ...world, townTreasuryGold: world.townTreasuryGold + op.escrowGold };
  const workshops = (fn: (w: WorldState["workshops"][number]) => WorldState["workshops"][number]) => ({
    ...out, workshops: out.workshops.map((w) => (w.id === op.targetWorkshopId ? fn(w) : w)),
  });
  switch (op.opKind) {
    case "spy_ledger":
      return patchHouse(out, op.ownerDynastyId, (d) => ({
        ...d, renown: d.renown + SPY_RENOWN, secretBag: { ...d.secretBag, scoutedDisasterSeason: seasonIndexOf(world.minute) },
      }));
    case "forge_guildmark":
      return workshops((w) => (w.ownerDynastyId === op.ownerDynastyId && op.targetDynastyId ? { ...w, counterfeitTargetDynastyId: op.targetDynastyId } : w));
    case "smuggle_cargo":
      return patchHouse(out, op.ownerDynastyId, (d) => ({
        ...d, secretBag: { ...d.secretBag, smuggledGoods: d.secretBag.smuggledGoods + SMUGGLED_UNITS_PER_RUN },
      }));
    case "sabotage_yard":
      return workshops((w) => (w.ownerDynastyId === op.targetDynastyId ? { ...w, wear: Math.min(MAX_WEAR, w.wear + SABOTAGE_WEAR) } : w));
    case "night_poison": {
      const target = out.dynasties.find((d) => d.id === op.targetDynastyId);
      const pawns = target?.pawns.filter((p) => !target.members.some((mem) => mem.id === p.memberId && hasCondition(mem, "poisoned"))) ?? [];
      if (!target || pawns.length === 0) return out;
      const victimId = pawns[Math.floor(hiddenRoll(world.secret, `syndicate:poison:${op.id}`) * pawns.length)].memberId;
      const poisoned = patchHouse(out, target.id, (d) => ({
        ...d, members: d.members.map((mem) => (mem.id === victimId ? addCondition(mem, "poisoned", world.minute) : mem)),
      }));
      const record = { memberId: victimId, victimDynastyId: target.id, poisonedByDynastyId: op.ownerDynastyId, minute: world.minute };
      return { ...poisoned, secretPoisonings: [...poisoned.secretPoisonings.filter((p) => p.memberId !== victimId), record] };
    }
  }
}

/** Refreshes night stamina at dusk and dawn, then walks every operative one minute. */
export function stepSyndicate(world: WorldState): WorldState {
  let out = world;
  if (STAMINA_REFRESH_MINUTES.includes(minuteOfDay(world.minute))) {
    out = {
      ...out,
      dynasties: out.dynasties.map((d) =>
        d.secretBag.nightStamina >= DEFAULT_NIGHT_STAMINA ? d : { ...d, secretBag: { ...d.secretBag, nightStamina: DEFAULT_NIGHT_STAMINA } }
      ),
    };
  }
  if (out.operatives.length === 0) return out;
  const triggers = getTownGraph(out.townId).triggers;
  const ops = out.operatives;
  out = { ...out, operatives: [] };
  for (const op of ops) {
    const travel = advanceTravel(op.travel, 1, DEFAULT_WALK_SPEED_PX_PER_MIN, triggers);
    const gateCrossed = travel.passedTriggers.includes("trig_imperial_gate") && !op.travel.passedTriggers.includes("trig_imperial_gate");
    if (caught(out, op, op.position, travel.position, gateCrossed)) out = intercept(out, op);
    else if (travel.done) out = complete(out, op);
    else out = { ...out, operatives: [...out.operatives, { ...op, travel, position: travel.position }] };
  }
  return out;
}
