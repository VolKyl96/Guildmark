import {
  CARAVAN_AMBUSH_LOSS,
  CARAVAN_IMPORT_UNITS,
  DISTANT_CITIES,
  quoteCaravanSpread,
  type CaravanExpedition,
  type CaravanSpreadQuote,
  type DistantCityId,
} from "../economy/caravans";
import { GOOD_DEFS, type GoodId } from "../economy/goods";
import { resolveSignatureWare } from "../economy/guildmark";
import { canDynastyOperateKind } from "../economy/guilds";
import { addMerchantStock } from "../economy/market";
import { advanceTravel, DEFAULT_WALK_SPEED_PX_PER_MIN, findWalkRoute, startTravel } from "../nav/pathfinder";
import { activeDecree, PAVED_HIGHWAYS_SPEED } from "../politics/magistrat";
import { hasCaravanConvoy } from "../politics/pacts";
import type { TravelState, Vec2 } from "../nav/types";
import { hiddenRoll } from "../rng/prng";
import { MINUTES_PER_DAY, seasonOf } from "../time/clock";
import { getTownGraph, getTownProfile, type TownId } from "../towns/registry";
import { plotDoorway } from "./create";
import type { Dynasty, WorldState } from "./types";

/** Default Kronburg eastern highway edge, kept exported for tests. */
export const CARAVAN_EDGE_POINT: Vec2 = { x: 2240, y: 1340 };
const GATE_TRIGGER_ID = "trig_imperial_gate";
const CARAVAN_YARD_SLOT_ID = "slot:trading_house:caravan_yard";

export interface CaravanOrder {
  readonly tradingHouseId: string;
  readonly cityId: DistantCityId;
  readonly cargoGood: GoodId;
  readonly units: number;
  readonly armedGuard: boolean;
}

/** The quote when `dyn` may send this cart right now; `null` otherwise. Ignores affordability. */
export function caravanDispatchQuote(
  world: Pick<WorldState, "workshops" | "market" | "minute" | "townTreasuryGold"> & Partial<Pick<WorldState, "magistrat" | "pacts">> & {
    readonly caravans: readonly Pick<CaravanExpedition, "ownerDynastyId">[];
  },
  dyn: Pick<Dynasty, "id" | "members" | "guildmarkRank"> & Partial<Pick<Dynasty, "signatureWare">>,
  order: CaravanOrder
): CaravanSpreadQuote | null {
  // Orders also arrive from saved house votes, so the city key is re-checked here.
  if (!Object.hasOwn(DISTANT_CITIES, order.cityId) || !Object.hasOwn(GOOD_DEFS, order.cargoGood)) return null;
  const ws = world.workshops.find((w) => w.id === order.tradingHouseId);
  if (!ws || ws.ownerDynastyId !== dyn.id || ws.kind !== "trading_house") return null;
  if (!canDynastyOperateKind(dyn, "trading_house")) return null;
  if (dyn.guildmarkRank < DISTANT_CITIES[order.cityId].minGuildmarkRank) return null;
  const limit = ws.slots.includes(CARAVAN_YARD_SLOT_ID) ? 2 : 1;
  if (world.caravans.filter((c) => c.ownerDynastyId === dyn.id).length >= limit) return null;
  const quote = quoteCaravanSpread({
    market: world.market,
    season: seasonOf(world.minute),
    cityId: order.cityId,
    cargoGood: order.cargoGood,
    units: order.units,
    armedGuard: order.armedGuard,
    guildmarkRank: dyn.guildmarkRank,
    gateTariff: world.magistrat?.gateTariff,
    convoy: hasCaravanConvoy(world, dyn.id),
    signatureWare: resolveSignatureWare(dyn, world.workshops),
  });
  const backing = world.townTreasuryGold + quote.cargoCostGold + quote.freightGold + quote.guardGold;
  return backing >= quote.grossRevenueGold ? quote : null;
}

function travelBetween(townId: TownId, from: Vec2, to: Vec2): TravelState {
  return startTravel(findWalkRoute(getTownGraph(townId), from, to));
}

/**
 * Loads the cart. The whole outlay must already sit in the treasury (`performHouseAction`);
 * the toll and the future payout move from there into the cart's escrows.
 */
export function launchCaravan(world: WorldState, dyn: Dynasty, order: CaravanOrder, quote: CaravanSpreadQuote): WorldState {
  const ws = world.workshops.find((w) => w.id === order.tradingHouseId)!;
  const edge = getTownProfile(world.townId).caravanEdgePoint;
  const base = `caravan:${dyn.id}:${world.minute}`;
  let n = 0;
  while (world.caravans.some((c) => c.id === `${base}:${n}`)) n++;
  const travel = travelBetween(world.townId, plotDoorway(ws.plotId, world.townId), edge);
  const caravan: CaravanExpedition = {
    id: `${base}:${n}`,
    ownerDynastyId: dyn.id,
    tradingHouseId: ws.id,
    cityId: order.cityId,
    cargoGood: order.cargoGood,
    units: order.units,
    armedGuard: order.armedGuard,
    phase: "departing_to_gate",
    position: travel.position,
    travel,
    abroadRemainingMinutes: 0,
    tollEscrowGold: quote.gateTollGold,
    payoutEscrowGold: quote.grossRevenueGold,
    ambushed: false,
  };
  const stock = world.market.stocks[order.cargoGood];
  return {
    ...world,
    townTreasuryGold: world.townTreasuryGold - quote.gateTollGold - quote.grossRevenueGold,
    market: { stocks: { ...world.market.stocks, [order.cargoGood]: stock - Math.min(stock, order.units) } },
    caravans: [...world.caravans, caravan],
  };
}

/** Pays the owner and unloads the imports: a safe cart fills the house stock (cheap import + overseas cargo), a robbed one only the town market. */
function arrive(world: WorldState, c: CaravanExpedition): WorldState {
  const city = DISTANT_CITIES[c.cityId];
  const owner = world.dynasties.find((d) => d.id === c.ownerDynastyId);
  const good = city.cheapImport;
  const toHouse = owner !== undefined && !c.ambushed;
  const dynasties = world.dynasties.map((d) => {
    if (d !== owner) return d;
    const withImport = toHouse
      ? addMerchantStock(addMerchantStock(d.merchantStock, good, CARAVAN_IMPORT_UNITS), city.returnCargo, city.returnCargoUnits)
      : d.merchantStock;
    return {
      ...d,
      gold: d.gold + c.payoutEscrowGold,
      renown: d.renown + (c.ambushed ? 0 : city.renownBonus),
      merchantStock: withImport,
    };
  });
  return {
    ...world,
    dynasties,
    townTreasuryGold: world.townTreasuryGold + c.tollEscrowGold + (owner ? 0 : c.payoutEscrowGold),
    market: toHouse
      ? world.market
      : { stocks: { ...world.market.stocks, [good]: world.market.stocks[good] + CARAVAN_IMPORT_UNITS } },
  };
}

/** One minute of every expedition. Gold only moves between a cart's escrows, the treasury and its owner. */
export function stepCaravans(world: WorldState): WorldState {
  if (world.caravans.length === 0) return world;
  let out = world;
  const town = getTownGraph(world.townId);
  const edge = getTownProfile(world.townId).caravanEdgePoint;
  const speed = DEFAULT_WALK_SPEED_PX_PER_MIN * (activeDecree(world) === "paved_highways" ? PAVED_HIGHWAYS_SPEED : 1);
  const caravans: CaravanExpedition[] = [];
  for (const c0 of world.caravans) {
    let c = c0;
    const travel = c.travel ? advanceTravel(c.travel, 1, speed, town.triggers) : null;
    const done = !travel || travel.done;
    if (travel) c = { ...c, position: travel.position, travel: travel.done ? null : travel };

    if (c.phase === "departing_to_gate") {
      if (c.tollEscrowGold > 0 && (done || travel?.passedTriggers.includes(GATE_TRIGGER_ID))) {
        out = { ...out, townTreasuryGold: out.townTreasuryGold + c.tollEscrowGold };
        c = { ...c, tollEscrowGold: 0 };
      }
      if (done) c = { ...c, phase: "abroad", abroadRemainingMinutes: DISTANT_CITIES[c.cityId].daysAbroad * MINUTES_PER_DAY };
    } else if (c.phase === "abroad") {
      const city = DISTANT_CITIES[c.cityId];
      const left = c.abroadRemainingMinutes - 1;
      c = { ...c, abroadRemainingMinutes: Math.max(0, left) };
      const midpoint = left === Math.floor((city.daysAbroad * MINUTES_PER_DAY) / 2);
      if (midpoint && !c.armedGuard && hiddenRoll(out.secret, `caravan:bandit:${c.id}`) < city.banditRisk * (hasCaravanConvoy(out, c.ownerDynastyId) ? 0.5 : 1)) {
        const lost = Math.floor(c.payoutEscrowGold * CARAVAN_AMBUSH_LOSS);
        out = { ...out, townTreasuryGold: out.townTreasuryGold + lost };
        c = { ...c, ambushed: true, payoutEscrowGold: c.payoutEscrowGold - lost };
      }
      if (left <= 0) {
        const plotId =
          out.workshops.find((w) => w.id === c.tradingHouseId)?.plotId ??
          out.dynasties.find((d) => d.id === c.ownerDynastyId)?.manorPlotId;
        const back = plotId ? travelBetween(out.townId, edge, plotDoorway(plotId, out.townId)) : null;
        c = { ...c, phase: "returning_from_gate", position: edge, travel: back };
      }
    } else if (done) {
      out = arrive(out, c);
      continue;
    }
    caravans.push(c);
  }
  return { ...out, caravans };
}
