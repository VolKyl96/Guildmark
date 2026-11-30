import { STRATUM_PROFILES, scoreShop, type TownCustomer } from "../economy/customers";
import {
  computeWorkshopMetrics,
  deriveYardVisualState,
  MAX_WEAR,
  WORKSHOP_KIND_PROFILES,
  type Workshop,
} from "../economy/workshops";
import { advanceTravel, startTravel } from "../nav/pathfinder";
import { byId, hiddenRoll } from "../rng/prng";
import { isWorkshopShiftMinute, seasonOf, type Season } from "../time/clock";
import { plotToPlotRoute } from "./routes";
import { RECENT_SALES_CAP, type Dynasty, type WorldSaleEvent, type WorldState } from "./types";

/** Mutable per-minute ledger; every transfer debits and credits the same integer. */
interface GoldLedger {
  treasury: number;
  readonly dynastyGold: Map<string, number>;
}

function openLedger(world: WorldState): GoldLedger {
  return { treasury: world.townTreasuryGold, dynastyGold: new Map(world.dynasties.map((d) => [d.id, d.gold])) };
}

function closeLedger(world: WorldState, ledger: GoldLedger): Pick<WorldState, "townTreasuryGold" | "dynasties"> {
  return {
    townTreasuryGold: ledger.treasury,
    dynasties: world.dynasties.map((d) => {
      const g = ledger.dynastyGold.get(d.id)!;
      return g === d.gold ? d : { ...d, gold: g };
    }),
  };
}

/** Dawn (06:00) stipends: treasury -> customer purses, capped by available treasury. */
export function payDawnStipends(world: WorldState): WorldState {
  let treasury = world.townTreasuryGold;
  const customers = world.customers.map((c) => {
    const p = STRATUM_PROFILES[c.stratum];
    const room = Math.max(0, p.maxPriceGold * 3 - c.purseGold);
    const amount = Math.min(p.dawnStipendGold, room, treasury);
    if (amount <= 0) return c;
    treasury -= amount;
    return { ...c, purseGold: c.purseGold + amount };
  });
  return { ...world, townTreasuryGold: treasury, customers };
}

/** Shift production and raw restocking for every workshop. */
export function stepWorkshops(world: WorldState): WorldState {
  const shift = isWorkshopShiftMinute(world.minute);
  const ledger = openLedger(world);
  const owners = new Map<string, Dynasty>(world.dynasties.map((d) => [d.id, d]));

  const workshops = world.workshops.map((ws0): Workshop => {
    let ws = ws0;
    const owner = owners.get(ws.ownerDynastyId);
    if (shift && owner) {
      // Auto-restock: owner gold -> treasury, integer units only.
      if (ws.rawStock <= 1) {
        const cost = WORKSHOP_KIND_PROFILES[ws.kind].rawUnitCostGold;
        const gold = ledger.dynastyGold.get(owner.id)!;
        const units = Math.max(0, Math.min(ws.maxRawStock - ws.rawStock, Math.floor(gold / cost)));
        if (units > 0) {
          const paid = units * cost;
          ledger.dynastyGold.set(owner.id, gold - paid);
          ledger.treasury += paid;
          ws = { ...ws, rawStock: ws.rawStock + units };
        }
      }
      if (ws.rawStock >= 1 && ws.finishedStock < ws.maxFinishedStock) {
        const metrics = computeWorkshopMetrics(ws, owner);
        let progress = ws.progressMinutes + 1;
        let raw = ws.rawStock;
        let finished = ws.finishedStock;
        let wear = ws.wear;
        if (progress >= metrics.batchMinutes) {
          progress -= metrics.batchMinutes;
          const spared = hiddenRoll(world.secret, `save:${ws.id}:${world.minute}`) < metrics.inputSaveChance;
          if (!spared) raw -= 1;
          finished = Math.min(ws.maxFinishedStock, finished + metrics.outputUnits);
          wear = Math.min(MAX_WEAR, wear + metrics.wearPerBatch);
        }
        ws = { ...ws, progressMinutes: progress, rawStock: raw, finishedStock: finished, wear };
      }
    }
    const visualState = deriveYardVisualState(ws, world.minute);
    return visualState === ws.visualState ? ws : { ...ws, visualState };
  });

  return { ...world, ...closeLedger(world, ledger), workshops };
}

function chooseShop(
  shopMap: ReadonlyMap<string, Workshop>,
  c: TownCustomer,
  owners: ReadonlyMap<string, Dynasty>,
  season: Season
): Workshop | null {
  let best: Workshop | null = null;
  let bestScore = -Infinity;
  const shops = [...shopMap.values()].sort(byId);
  for (const shop of shops) {
    if (shop.priceGold > c.purseGold) continue;
    const owner = owners.get(shop.ownerDynastyId);
    if (!owner) continue;
    const route = plotToPlotRoute(c.homePlotId, shop.plotId);
    const s = scoreShop(shop, owner, c.stratum, route.totalLengthPx, season);
    if (s > bestScore) {
      bestScore = s;
      best = shop;
    }
  }
  return bestScore > -Infinity ? best : null;
}

/** Street customers walk to the most attractive shop, buy one unit, and walk home. */
export function stepCustomers(world: WorldState): WorldState {
  const shift = isWorkshopShiftMinute(world.minute);
  const ledger = openLedger(world);
  const owners = new Map<string, Dynasty>(world.dynasties.map((d) => [d.id, d]));
  const shopMap = new Map<string, Workshop>(world.workshops.map((w) => [w.id, w]));
  const sales: WorldSaleEvent[] = [];

  const customers = world.customers.map((c): TownCustomer => {
    if (c.state === "at_home") {
      if (!shift || world.minute < c.cooldownUntilMinute || c.purseGold <= 0) return c;
      const shop = chooseShop(shopMap, c, owners, seasonOf(world.minute));
      if (!shop) return { ...c, cooldownUntilMinute: world.minute + 60 };
      const travel = startTravel(plotToPlotRoute(c.homePlotId, shop.plotId));
      return { ...c, state: "going_to_shop", targetWorkshopId: shop.id, travel, position: travel.position };
    }

    if (!c.travel) return { ...c, state: "at_home", targetWorkshopId: null };
    const travel = advanceTravel(c.travel, 1);
    if (!travel.done) return { ...c, travel, position: travel.position };

    if (c.state === "going_to_shop") {
      let purse = c.purseGold;
      const shop = c.targetWorkshopId !== null ? shopMap.get(c.targetWorkshopId) : undefined;
      if (shop && shop.finishedStock >= 1 && shop.priceGold <= purse && ledger.dynastyGold.has(shop.ownerDynastyId)) {
        const price = shop.priceGold;
        purse -= price;
        ledger.dynastyGold.set(shop.ownerDynastyId, ledger.dynastyGold.get(shop.ownerDynastyId)! + price);
        shopMap.set(shop.id, {
          ...shop,
          finishedStock: shop.finishedStock - 1,
          lastSaleMinute: world.minute,
          lastSaleAmountGold: price,
        });
        sales.push({
          id: `sale:${world.minute}:${c.id}`,
          minute: world.minute,
          workshopId: shop.id,
          buyerId: c.id,
          stratum: c.stratum,
          goldPaid: price,
        });
      }
      const shopPlot = shop?.plotId ?? c.homePlotId;
      const back = startTravel(plotToPlotRoute(shopPlot, c.homePlotId));
      return {
        ...c,
        purseGold: purse,
        state: "returning_home",
        targetWorkshopId: null,
        travel: back,
        position: back.position,
      };
    }

    const rest = 60 + Math.floor(hiddenRoll(world.secret, `cust:rest:${c.id}:${world.minute}`) * 120);
    return { ...c, state: "at_home", travel: null, position: travel.position, cooldownUntilMinute: world.minute + rest };
  });

  const recentSales =
    sales.length === 0 ? world.recentSales : [...world.recentSales, ...sales].slice(-RECENT_SALES_CAP);
  const workshops = world.workshops.map((w) => shopMap.get(w.id) ?? w);
  return { ...world, ...closeLedger(world, ledger), customers, workshops, recentSales };
}
