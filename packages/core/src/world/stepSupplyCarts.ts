/**
 * Live supply carts, tolling orders and wax-seal breaches (Sprint 04 §3). Every unit and coin is
 * either on a cart, on a pact, or back with its owner: nothing is created or lost.
 */
import { HONOR_BROKEN_PACT_PENALTY, loseGuildmarkHonor } from "../economy/guildmark";
import { WORKSHOP_RECIPES } from "../economy/goods";
import { MAX_WEAR } from "../economy/workshops";
import { advanceTravel, DEFAULT_WALK_SPEED_PX_PER_MIN, startTravel } from "../nav/pathfinder";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "../politics/diplomacy";
import { activeDecree, PAVED_HIGHWAYS_SPEED } from "../politics/magistrat";
import { creditHouse, fulfillPact, isActivePact, replacePact } from "../politics/pacts";
import { hasVendetta } from "../politics/syndicateIds";
import { isWorkshopShiftMinute } from "../time/clock";
import { seasonIndexOf } from "./disaster";
import { plotToPlotRoute } from "./routes";
import type { Pact, SupplyCart, WorldState } from "./types";

export const SUPPLY_CART_MAX_UNITS = 3;
export const SUPPLY_CART_MIN_ROOM = 2;
/** A craftsman works one tolling unit per this many shift minutes. */
export const TOLLING_MINUTES_PER_UNIT = 30;
export const BROKEN_PACT_RENOWN = 5;

function patchWorkshop(world: WorldState, id: string, patch: (w: WorldState["workshops"][number]) => WorldState["workshops"][number]): WorldState {
  return { ...world, workshops: world.workshops.map((w) => (w.id === id ? patch(w) : w)) };
}

/** Puts `units` back on the supplier's counter (overflow into its merchant stock). */
function unloadCart(world: WorldState, cart: SupplyCart, back: boolean): WorldState {
  const [wsId, houseId] = back ? [cart.fromWorkshopId, cart.supplierDynastyId] : [cart.toWorkshopId, cart.buyerDynastyId];
  const ws = world.workshops.find((w) => w.id === wsId && w.ownerDynastyId === houseId);
  const room = ws ? Math.max(0, back ? ws.maxFinishedStock - ws.finishedStock : ws.maxRawStock - ws.rawStock) : 0;
  const placed = Math.min(cart.units, room);
  let out = placed > 0
    ? patchWorkshop(world, wsId, (w) => (back ? { ...w, finishedStock: w.finishedStock + placed } : { ...w, rawStock: w.rawStock + placed }))
    : world;
  out = creditHouse(out, houseId, 0, cart.goodId, cart.units - placed);
  return creditHouse(out, back ? cart.buyerDynastyId : cart.supplierDynastyId, cart.escrowGold);
}

/** Loads a cart when both yards and the buyer's chest allow it (one cart per pact on the road). */
function dispatchCart(world: WorldState, pact: Pact): WorldState {
  const c = pact.clause;
  if (c?.kind !== "supply_route" || world.supplyCarts.some((sc) => sc.pactId === pact.id)) return world;
  // A blood vendetta freezes contract carts between the feuding houses.
  if (hasVendetta(world, c.supplierDynastyId, c.buyerDynastyId)) return world;
  const from = world.workshops.find((w) => w.id === c.supplierWorkshopId && w.ownerDynastyId === c.supplierDynastyId);
  const to = world.workshops.find((w) => w.id === c.buyerWorkshopId && w.ownerDynastyId === c.buyerDynastyId);
  const buyer = world.dynasties.find((d) => d.id === c.buyerDynastyId);
  if (!from || !to || !buyer || WORKSHOP_RECIPES[from.kind].outputGood !== c.goodId || WORKSHOP_RECIPES[to.kind].inputGood !== c.goodId) return world;
  const room = to.maxRawStock - to.rawStock;
  if (from.finishedStock < SUPPLY_CART_MAX_UNITS || room < SUPPLY_CART_MIN_ROOM) return world;
  const units = Math.min(SUPPLY_CART_MAX_UNITS, from.finishedStock, room);
  const gold = units * c.unitPriceGold;
  if (buyer.gold < gold) return world;
  const travel = startTravel(plotToPlotRoute(from.plotId, to.plotId, world.townId));
  const base = `cart:${world.minute}`;
  let n = 0;
  while (world.supplyCarts.some((sc) => sc.id === `${base}:${n}`)) n++;
  const cart: SupplyCart = {
    id: `${base}:${n}`, pactId: pact.id, supplierDynastyId: c.supplierDynastyId, buyerDynastyId: c.buyerDynastyId,
    fromWorkshopId: from.id, toWorkshopId: to.id, goodId: c.goodId, units, escrowGold: gold, position: travel.position, travel,
  };
  const out = patchWorkshop(world, from.id, (w) => ({ ...w, finishedStock: w.finishedStock - units }));
  return {
    ...out,
    dynasties: out.dynasties.map((d) => (d.id === buyer.id ? { ...d, gold: d.gold - gold } : d)),
    supplyCarts: [...out.supplyCarts, cart],
  };
}

/** One tolling unit worked for the client; the last one pays the fee and fulfils the pact. */
function workTollingUnit(world: WorldState, pact: Pact): WorldState {
  const c = pact.clause;
  if (c?.kind !== "tolling_order" || c.deliveredUnits >= c.units) return world;
  const ws = world.workshops.find((w) => w.id === c.craftsmanWorkshopId && w.ownerDynastyId === c.craftsmanDynastyId);
  if (!ws || ws.wear >= MAX_WEAR) return world;
  const deliveredUnits = c.deliveredUnits + 1;
  const done = deliveredUnits >= c.units;
  let out = replacePact(world, { ...pact, clause: { ...c, deliveredUnits, feeEscrowGold: done ? 0 : c.feeEscrowGold } });
  out = creditHouse(out, c.clientDynastyId, 0, c.outputGood, 1);
  return done ? fulfillPact(creditHouse(out, c.craftsmanDynastyId, c.feeEscrowGold), pact.id) : out;
}

/** Dispatch on shift minutes, roll every cart one minute, unload arrivals, and work tolling orders. */
export function stepSupplyCarts(world: WorldState): WorldState {
  let out = world;
  const shift = isWorkshopShiftMinute(world.minute);
  if (shift) for (const p of world.pacts) if (isActivePact(p) && p.clause?.kind === "supply_route") out = dispatchCart(out, p);

  if (out.supplyCarts.length > 0) {
    const speed = DEFAULT_WALK_SPEED_PX_PER_MIN * (activeDecree(out) === "paved_highways" ? PAVED_HIGHWAYS_SPEED : 1);
    const rolling: SupplyCart[] = [];
    const arrived: SupplyCart[] = [];
    for (const cart of out.supplyCarts) {
      const travel = advanceTravel(cart.travel, 1, speed);
      (travel.done ? arrived : rolling).push({ ...cart, travel, position: travel.position });
    }
    out = { ...out, supplyCarts: rolling };
    for (const cart of arrived) {
      out = unloadCart(out, cart, false);
      const p = out.pacts.find((x) => x.id === cart.pactId);
      if (p?.clause?.kind === "supply_route") {
        out = replacePact(out, { ...p, clause: { ...p.clause, deliveredThisSeason: p.clause.deliveredThisSeason + cart.units } });
      }
    }
  }

  if (shift && world.minute % TOLLING_MINUTES_PER_UNIT === 0) {
    for (const p of world.pacts) if (isActivePact(p) && p.clause?.kind === "tolling_order") out = workTollingUnit(out, out.pacts.find((x) => x.id === p.id)!);
  }
  return out;
}

/**
 * Breaks the seal: the defaulter's collateral goes to the other party (a victim's own collateral goes home),
 * a tolling order returns its fee and unworked inputs to the client, carts on the road turn back,
 * and the defaulter loses honour, renown and trust.
 */
export function breachPact(world: WorldState, pactId: string, defaulterDynastyId: string): WorldState {
  const pact = world.pacts.find((p) => p.id === pactId);
  if (!pact || pact.status !== "sealed") return world;
  const victimId = defaulterDynastyId === pact.partyADynastyId ? pact.partyBDynastyId : pact.partyADynastyId;
  const c = pact.clause;
  const collateral = pact.collateralEscrowGold ?? 0;
  let out = replacePact(world, {
    ...pact,
    status: "broken",
    brokenByDynastyId: defaulterDynastyId,
    brokenAtMinute: world.minute,
    ...(pact.collateralEscrowGold !== undefined ? { collateralEscrowGold: 0 } : {}),
    ...(c?.kind === "tolling_order" ? { clause: { ...c, feeEscrowGold: 0 } } : {}),
  });
  if (collateral > 0) {
    const payer = pact.collateralPayerDynastyId ?? defaulterDynastyId;
    out = creditHouse(out, payer === defaulterDynastyId ? victimId : payer, collateral);
  }
  if (c?.kind === "tolling_order") {
    out = creditHouse(out, c.clientDynastyId, c.feeEscrowGold, c.inputGood, Math.max(0, c.units - c.deliveredUnits));
  }
  for (const cart of out.supplyCarts.filter((sc) => sc.pactId === pactId)) {
    out = unloadCart({ ...out, supplyCarts: out.supplyCarts.filter((sc) => sc.id !== cart.id) }, cart, true);
  }
  const d = out.dynasties.find((x) => x.id === defaulterDynastyId);
  if (d) {
    const shamed = { ...loseGuildmarkHonor(d, HONOR_BROKEN_PACT_PENALTY), renown: Math.max(0, d.renown - BROKEN_PACT_RENOWN) };
    out = { ...out, dynasties: out.dynasties.map((x) => (x.id === d.id ? shamed : x)) };
  }
  return recordDiplomacy(out, pact.partyADynastyId, pact.partyBDynastyId, "broken_pact", DIPLOMACY_DELTAS.broken_pact);
}

/**
 * Automatic breach: at a season boundary a supply route sealed before the closing season that missed its quota
 * breaks on the supplier (every other route starts the new season at 0); an overdue tolling order breaks on the craftsman.
 */
export function stepPactDeadlines(world0: WorldState, world: WorldState): WorldState {
  let out = world;
  const closing = seasonIndexOf(world0.minute);
  const boundary = seasonIndexOf(world.minute) > closing;
  for (const p0 of world.pacts) {
    if (!isActivePact(p0)) continue;
    const p = out.pacts.find((x) => x.id === p0.id)!;
    const c = p.clause;
    if (c?.kind === "tolling_order" && world.minute >= c.deadlineMinute) out = breachPact(out, p.id, c.craftsmanDynastyId);
    if (c?.kind !== "supply_route" || !boundary) continue;
    // A route frozen by a vendetta is not the supplier's default.
    const frozen = hasVendetta(out, c.supplierDynastyId, c.buyerDynastyId);
    if (!frozen && seasonIndexOf(p.sealedAtMinute) < closing && c.deliveredThisSeason < c.minUnitsPerSeason) out = breachPact(out, p.id, c.supplierDynastyId);
    else out = replacePact(out, { ...p, clause: { ...c, deliveredThisSeason: 0 } });
  }
  return out;
}
