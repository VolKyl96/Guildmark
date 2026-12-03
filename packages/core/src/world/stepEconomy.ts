import { STRATUM_PROFILES, scoreShop, type TownCustomer } from "../economy/customers";
import {
  computeWorkshopMetrics,
  deriveYardVisualState,
  MAX_WEAR,
  type Workshop,
} from "../economy/workshops";
import { WORKSHOP_RECIPES, type GoodId } from "../economy/goods";
import { gainHonor, recordSaleGuildmarkProgress } from "../economy/guildmark";
import { guildOfWorkshop } from "../economy/guilds";
import { buyFromMarket, consumeMerchantStock, MARKET_ABUNDANT_ABOVE, sellToMarket, stockCount } from "../economy/market";
import { advanceTravel, startTravel } from "../nav/pathfinder";
import type { WorkshopKind } from "../nav/types";
import { byId, hiddenRoll } from "../rng/prng";
import { isWorkshopShiftMinute, seasonOf, type Season } from "../time/clock";
import { HALLMARK_FEAST_HONOR, JOINT_SUPPLY_INPUT_SAVE, statuteFor } from "../politics/coalitions";
import { seasonIndexOf } from "./disaster";
import { plotToPlotRoute } from "./routes";
import { GRAND_FAIR_CARAVAN_STIPEND_GOLD } from "./yearThemes";
import { closeLoanCuts, openLoanCuts, takeLoanCut, type LoanCut } from "../politics/counterLoans";
import { boycottsAgainst } from "../politics/pacts";
import { RECENT_SALES_CAP, type Dynasty, type WorldSaleEvent, type WorldState } from "./types";

export const CARMINE_CLOTH_BONUS = 1;
export const CARMINE_DYE_HONOR = 8;

/** Mutable per-minute ledger; every transfer debits and credits the same integer. */
interface GoldLedger {
  treasury: number;
  readonly dynastyGold: Map<string, number>;
  /** Active counter loans: a share of each borrower sale goes to the lender. */
  readonly loans: LoanCut[];
}

function openLedger(world: WorldState): GoldLedger {
  return { treasury: world.townTreasuryGold, dynastyGold: new Map(world.dynasties.map((d) => [d.id, d.gold])), loans: openLoanCuts(world) };
}

/** Credits a workshop sale to its owner, minus any counter-loan garnish paid straight to the lender. */
function creditSale(ledger: GoldLedger, ownerId: string, revenueGold: number): void {
  const loan = takeLoanCut(ledger.loans, ownerId, revenueGold);
  const cut = loan?.cut ?? 0;
  if (loan) ledger.dynastyGold.set(loan.lenderId, ledger.dynastyGold.get(loan.lenderId)! + cut);
  ledger.dynastyGold.set(ownerId, ledger.dynastyGold.get(ownerId)! + revenueGold - cut);
}

function closeLedger(dynasties: readonly Dynasty[], ledger: GoldLedger): Pick<WorldState, "townTreasuryGold" | "dynasties"> {
  return {
    townTreasuryGold: ledger.treasury,
    dynasties: dynasties.map((d) => {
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
    const fair = c.stratum === "caravans" && world.yearTheme === "grand_fair_year" ? GRAND_FAIR_CARAVAN_STIPEND_GOLD : 0;
    const amount = Math.min(p.dawnStipendGold + fair, room, treasury);
    if (amount <= 0) return c;
    treasury -= amount;
    return { ...c, purseGold: c.purseGold + amount };
  });
  return { ...world, townTreasuryGold: treasury, customers };
}

export const STALL_FEE_GOLD = 2;
export const WEALTH_TITHE_FLOOR_GOLD = 260;
export const WEALTH_TITHE_RATE = 0.06;

/**
 * Dawn municipal recirculation (house chest -> treasury, before stipends): a stall fee per
 * owned workshop (only when the chest covers it) plus a 6% tithe on gold above 260. A tax-immunity charter waives both for its season.
 */
export function stepDawnTithes(world: WorldState): WorldState {
  let treasury = world.townTreasuryGold;
  const season = seasonIndexOf(world.minute);
  const dynasties = world.dynasties.map((d) => {
    if (d.taxImmuneSeason === season) return d;
    const fees = STALL_FEE_GOLD * world.workshops.filter((w) => w.ownerDynastyId === d.id).length;
    const stall = d.gold >= fees ? fees : 0;
    const due = stall + Math.floor(Math.max(0, d.gold - stall - WEALTH_TITHE_FLOOR_GOLD) * WEALTH_TITHE_RATE);
    if (due === 0) return d;
    treasury += due;
    return { ...d, gold: d.gold - due };
  });
  return { ...world, townTreasuryGold: treasury, dynasties };
}

/** Units a supplier keeps on its own counter when feeding a sister workshop. */
const TRANSFER_RESERVE_UNITS = 2;
/** A yard wholesales once at most this many output places are free. */
const WHOLESALE_HEADROOM_UNITS = 2;
/** Yards that resell bought wares never dump them back on the exchange. */
const NO_WHOLESALE_KINDS: ReadonlySet<WorkshopKind> = new Set<WorkshopKind>(["trading_house", "tavern"]);

/**
 * Shift production and supply for every workshop. Extraction yards renew their raw
 * stock for free; the rest draw inputs from a sister workshop of the same guild (free),
 * else buy them on the market. Nearly full yards (not taverns/trading houses) wholesale surplus.
 */
export function stepWorkshops(world: WorldState): WorldState {
  const shift = isWorkshopShiftMinute(world.minute);
  const season = seasonOf(world.minute);
  const bountiful = world.yearTheme === "bountiful_harvest";
  const ledger = openLedger(world);
  const owners = new Map<string, Dynasty>(world.dynasties.map((d) => [d.id, d]));
  // Mutable: a transfer changes both yards within the same minute.
  const shops = new Map<string, Workshop>(world.workshops.map((w) => [w.id, w]));
  let market = world.market;

  /** Moves up to `wanted` input units from the owner's same-guild yards; returns the units moved. */
  const transfer = (to: Workshop, good: GoodId, wanted: number): number => {
    let moved = 0;
    for (const { id } of world.workshops) {
      const src = shops.get(id)!;
      if (src.id === to.id || src.ownerDynastyId !== to.ownerDynastyId) continue;
      if (guildOfWorkshop(src.kind) !== guildOfWorkshop(to.kind) || WORKSHOP_RECIPES[src.kind].outputGood !== good) continue;
      const n = Math.max(0, Math.min(wanted - moved, src.finishedStock - TRANSFER_RESERVE_UNITS));
      if (n === 0) continue;
      shops.set(id, { ...src, finishedStock: src.finishedStock - n });
      moved += n;
    }
    return moved;
  };

  for (const { id } of world.workshops) {
    let ws = shops.get(id)!;
    const owner = owners.get(ws.ownerDynastyId);
    if (!shift || !owner) continue;

    if (ws.rawStock <= 1) {
      const { inputGood } = WORKSHOP_RECIPES[ws.kind];
      const room = ws.maxRawStock - ws.rawStock;
      let units = inputGood === null ? room : transfer(ws, inputGood, room);
      if (inputGood !== null && units === 0) {
        const gold = ledger.dynastyGold.get(owner.id)!;
        const bought = buyFromMarket(market, inputGood, season, room, gold);
        market = bought.market;
        ledger.dynastyGold.set(owner.id, gold - bought.goldTotal);
        ledger.treasury += bought.goldTotal;
        units = bought.units;
      }
      if (units > 0) ws = { ...ws, rawStock: ws.rawStock + units };
    }
    if (ws.rawStock >= 1 && ws.finishedStock < ws.maxFinishedStock) {
      const metrics = computeWorkshopMetrics(ws, owner, world.townId);
      const harvest = bountiful && (ws.kind === "farmstead" || ws.kind === "pasture") ? 1 : 0;
      let progress = ws.progressMinutes + 1;
      let raw = ws.rawStock;
      let finished = ws.finishedStock;
      let wear = ws.wear;
      if (progress >= metrics.batchMinutes) {
        progress -= metrics.batchMinutes;
        const jointSupply = statuteFor(world, ws.kind) === "joint_supply" ? JOINT_SUPPLY_INPUT_SAVE : 0;
        const spared = hiddenRoll(world.secret, `save:${ws.id}:${world.minute}`) < Math.min(0.5, metrics.inputSaveChance + jointSupply);
        if (!spared) raw -= 1;
        const dyed = ws.kind === "weavery" && stockCount(owner.merchantStock, "carmine") >= 1;
        if (dyed) {
          owners.set(
            owner.id,
            gainHonor({ ...owner, merchantStock: consumeMerchantStock(owner.merchantStock, "carmine", 1) }, CARMINE_DYE_HONOR, world.workshops)
          );
        }
        finished = Math.min(ws.maxFinishedStock, finished + metrics.outputUnits + harvest + (dyed ? CARMINE_CLOTH_BONUS : 0));
        wear = Math.min(MAX_WEAR, wear + metrics.wearPerBatch);
      }
      ws = { ...ws, progressMinutes: progress, rawStock: raw, finishedStock: finished, wear };
    }
    shops.set(ws.id, ws);
  }

  // Wholesale after every transfer, so sister workshops are fed first.
  if (shift) {
    /** The town buys only up to abundance, so treasury gold never piles into stock nobody draws. */
    const wholesale = (ownerId: string, good: GoodId, wanted: number): number => {
      const units = Math.min(wanted, Math.max(0, MARKET_ABUNDANT_ABOVE - market.stocks[good]));
      const sold = sellToMarket(market, good, season, units, ledger.treasury);
      market = sold.market;
      ledger.treasury -= sold.goldTotal;
      creditSale(ledger, ownerId, sold.goldTotal);
      return sold.units;
    };
    for (const { id } of world.workshops) {
      const ws = shops.get(id)!;
      if (NO_WHOLESALE_KINDS.has(ws.kind) || !ledger.dynastyGold.has(ws.ownerDynastyId)) continue;
      if (ws.finishedStock < ws.maxFinishedStock - WHOLESALE_HEADROOM_UNITS) continue;
      const { outputGood, secondaryGood } = WORKSHOP_RECIPES[ws.kind];
      const half = Math.floor(ws.maxFinishedStock / 2);
      const sold = wholesale(ws.ownerDynastyId, outputGood, ws.finishedStock - half);
      // A full pasture/mine also yields its by-product (herbs/timber) straight to the exchange.
      if (secondaryGood !== undefined) wholesale(ws.ownerDynastyId, secondaryGood, half);
      shops.set(id, { ...ws, finishedStock: ws.finishedStock - sold });
    }
  }

  const workshops = world.workshops.map((w0) => {
    const ws = shops.get(w0.id)!;
    const visualState = deriveYardVisualState(ws, world.minute);
    return visualState === ws.visualState ? ws : { ...ws, visualState };
  });
  const updatedDynasties = world.dynasties.map((d) => owners.get(d.id)!);

  return closeLoanCuts({ ...world, ...closeLedger(updatedDynasties, ledger), market, workshops }, ledger.loans);
}

/**
 * Max size of a customer's secret errand whim for one craft on one outing: demand spreads
 * across the trades, while shops of the same craft still compete on merit.
 */
export const CUSTOMER_WHIM_SCORE = 4;

function chooseShop(
  world: WorldState,
  shopMap: ReadonlyMap<string, Workshop>,
  c: TownCustomer,
  owners: ReadonlyMap<string, Dynasty>,
  season: Season,
  boycotts: ReadonlyMap<string, number>
): Workshop | null {
  let best: Workshop | null = null;
  let bestScore = -Infinity;
  const shops = [...shopMap.values()].sort(byId);
  for (const shop of shops) {
    if (shop.priceGold > c.purseGold) continue;
    const owner = owners.get(shop.ownerDynastyId);
    if (!owner) continue;
    const route = plotToPlotRoute(c.homePlotId, shop.plotId, world.townId);
    const whim = hiddenRoll(world.secret, `cust:whim:${c.id}:${shop.kind}:${world.minute}`) * CUSTOMER_WHIM_SCORE;
    const fakeRank = shop.counterfeitTargetDynastyId === undefined ? 0 : (owners.get(shop.counterfeitTargetDynastyId)?.guildmarkRank ?? 0);
    const s = scoreShop(shop, owner, c.stratum, route.totalLengthPx, season, world.yearTheme, statuteFor(world, shop.kind), boycotts.get(owner.id), fakeRank) + whim;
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
  const boycotts = new Map(world.dynasties.map((d) => [d.id, boycottsAgainst(world, d.id)]));

  const customers = world.customers.map((c): TownCustomer => {
    if (c.state === "at_home") {
      if (!shift || world.minute < c.cooldownUntilMinute || c.purseGold <= 0) return c;
      const shop = chooseShop(world, shopMap, c, owners, seasonOf(world.minute), boycotts);
      if (!shop) return { ...c, cooldownUntilMinute: world.minute + 60 };
      const travel = startTravel(plotToPlotRoute(c.homePlotId, shop.plotId, world.townId));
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
        const owner = owners.get(shop.ownerDynastyId)!;
        const feast = statuteFor(world, shop.kind) === "hallmark_feast" ? HALLMARK_FEAST_HONOR : 0;
        owners.set(owner.id, recordSaleGuildmarkProgress(owner, shop, computeWorkshopMetrics(shop, owner, world.townId), feast, world.workshops));
        creditSale(ledger, shop.ownerDynastyId, price);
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
      const back = startTravel(plotToPlotRoute(shopPlot, c.homePlotId, world.townId));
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
  const dynasties = world.dynasties.map((d) => owners.get(d.id)!);
  return closeLoanCuts({ ...world, ...closeLedger(dynasties, ledger), customers, workshops, recentSales }, ledger.loans);
}
