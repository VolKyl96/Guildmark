import { seasonOf, type Season } from "../time/clock";
import type { Dynasty, WorldState } from "../world/types";
import { GOOD_DEFS, GOOD_IDS, type GoodId, type StockGoodId } from "./goods";
import { canDynastyOperateKind } from "./guilds";
import { installedSlotOptions, type Workshop } from "./workshops";

export const MAX_SEASONAL_ORDERS = 4;
export const MAX_ORDER_UNITS = 20;
export const MARKET_SCARCE_BELOW = 6;
export const MARKET_ABUNDANT_ABOVE = 24;
const RAW_GOODS: ReadonlySet<GoodId> = new Set<GoodId>(["grain", "wool", "ore", "herbs", "timber"]);

/*
 * No arbitrage: the stock nudge (0.93..1.07) stays inside the spread (0.92..1.08),
 * so the best bid at any stock level never beats the cheapest ask of the same season.
 */
const ASK_FACTOR = 1.08;
const BID_FACTOR = 0.92;
const MAX_NUDGE = 0.07;
const NUDGE_PER_UNIT = 0.02;

/** Public town reserves. Holds goods only: every payment goes through the town treasury. */
export interface TownMarketState {
  readonly stocks: Readonly<Record<GoodId, number>>;
}

export interface SeasonalOrder {
  readonly goodId: GoodId;
  readonly buySeason: Season;
  readonly sellSeason: Season;
  readonly targetUnits: number;
}

export type MerchantStock = Readonly<Partial<Record<StockGoodId, number>>>;

export function stockCount(stock: MerchantStock, goodId: StockGoodId): number {
  return Object.hasOwn(stock, goodId) ? (stock[goodId] ?? 0) : 0;
}

export function addMerchantStock(stock: MerchantStock, goodId: StockGoodId, units: number): MerchantStock {
  if (units <= 0) return stock;
  return { ...stock, [goodId]: stockCount(stock, goodId) + units };
}

export function consumeMerchantStock(stock: MerchantStock, goodId: StockGoodId, units = 1): MerchantStock {
  const cur = stockCount(stock, goodId);
  if (cur <= 0 || units <= 0) return stock;
  const next = cur - units;
  if (next > 0) return { ...stock, [goodId]: next };
  const copy: Partial<Record<StockGoodId, number>> = { ...stock };
  delete copy[goodId];
  return copy;
}

export function initialMarket(): TownMarketState {
  return {
    stocks: Object.fromEntries(GOOD_IDS.map((g) => [g, RAW_GOODS.has(g) ? 12 : 6])) as Record<GoodId, number>,
  };
}

function midPrice(market: TownMarketState, goodId: GoodId, season: Season): number {
  const stock = market.stocks[goodId];
  const short = Math.max(0, MARKET_SCARCE_BELOW - stock);
  const surplus = Math.max(0, stock - MARKET_ABUNDANT_ABOVE);
  const nudge = 1 + Math.min(MAX_NUDGE, short * NUDGE_PER_UNIT) - Math.min(MAX_NUDGE, surplus * NUDGE_PER_UNIT);
  const def = GOOD_DEFS[goodId];
  return def.basePriceGold * def.seasonalMultiplier[season] * nudge;
}

/** Bid: what a seller receives. */
export function marketSellPriceGold(market: TownMarketState, goodId: GoodId, season: Season): number {
  return Math.max(1, Math.floor(midPrice(market, goodId, season) * BID_FACTOR));
}

/** Ask: what a buyer pays. */
export function marketBuyPriceGold(market: TownMarketState, goodId: GoodId, season: Season): number {
  return Math.max(marketSellPriceGold(market, goodId, season), Math.ceil(midPrice(market, goodId, season) * ASK_FACTOR));
}

export interface MarketTrade {
  readonly market: TownMarketState;
  readonly units: number;
  readonly goldTotal: number;
}

/** Unit by unit, repricing after each. `delta` is the market stock change per unit. */
function trade(
  market: TownMarketState,
  goodId: GoodId,
  season: Season,
  wanted: number,
  goldLimit: number,
  delta: 1 | -1
): MarketTrade {
  const priceOf = delta === 1 ? marketSellPriceGold : marketBuyPriceGold;
  let out = market;
  let units = 0;
  let goldTotal = 0;
  while (units < wanted && out.stocks[goodId] + delta >= 0) {
    const price = priceOf(out, goodId, season);
    if (goldTotal + price > goldLimit) break;
    goldTotal += price;
    units++;
    out = { stocks: { ...out.stocks, [goodId]: out.stocks[goodId] + delta } };
  }
  return { market: out, units, goldTotal };
}

/** A purchase, limited by market stock and the buyer's gold. */
export function buyFromMarket(market: TownMarketState, goodId: GoodId, season: Season, wanted: number, buyerGold: number) {
  return trade(market, goodId, season, wanted, buyerGold, -1);
}

/** A sale, limited by what the town treasury can pay. */
export function sellToMarket(market: TownMarketState, goodId: GoodId, season: Season, wanted: number, treasuryGold: number) {
  return trade(market, goodId, season, wanted, treasuryGold, 1);
}

export function canTradeSeasonally(dynasty: Pick<Dynasty, "id" | "members">, workshops: readonly Workshop[]): boolean {
  return (
    canDynastyOperateKind(dynasty, "trading_house") &&
    workshops.some((w) => w.kind === "trading_house" && w.ownerDynastyId === dynasty.id)
  );
}

/** One order per good (a new one replaces it). Returns the same dynasty when rejected. */
export function withSeasonalOrder(dynasty: Dynasty, order: SeasonalOrder): Dynasty {
  if (order.buySeason === order.sellSeason) return dynasty;
  const others = dynasty.seasonalOrders.filter((o) => o.goodId !== order.goodId);
  return others.length >= MAX_SEASONAL_ORDERS ? dynasty : { ...dynasty, seasonalOrders: [...others, order] };
}

/** Held units stay in `merchantStock`; a new order for the good sells them. */
export function withoutSeasonalOrder(dynasty: Dynasty, goodId: GoodId): Dynasty {
  const seasonalOrders = dynasty.seasonalOrders.filter((o) => o.goodId !== goodId);
  return seasonalOrders.length === dynasty.seasonalOrders.length ? dynasty : { ...dynasty, seasonalOrders };
}

/** Dawn: fills orders in their buy season, sells the holding in their sell season. */
export function executeSeasonalOrders(world: WorldState): WorldState {
  const season = seasonOf(world.minute);
  let market = world.market;
  let treasury = world.townTreasuryGold;
  const dynasties = world.dynasties.map((d) => {
    if (d.seasonalOrders.length === 0 || !canTradeSeasonally(d, world.workshops)) return d;
    let gold = d.gold;
    const held: Partial<Record<StockGoodId, number>> = { ...d.merchantStock };
    for (const o of d.seasonalOrders) {
      const have = held[o.goodId] ?? 0;
      if (season === o.buySeason) {
        const t = buyFromMarket(market, o.goodId, season, o.targetUnits - have, gold);
        market = t.market;
        gold -= t.goldTotal;
        treasury += t.goldTotal;
        if (t.units > 0) held[o.goodId] = have + t.units;
      } else if (season === o.sellSeason && have > 0) {
        const t = sellToMarket(market, o.goodId, season, have, treasury);
        market = t.market;
        gold += t.goldTotal;
        treasury -= t.goldTotal;
        if (t.units === have) delete held[o.goodId];
        else held[o.goodId] = have - t.units;
      }
    }
    return { ...d, gold, merchantStock: held };
  });
  return { ...world, market, townTreasuryGold: treasury, dynasties };
}

/** Season change: half (rounded down) of each perishable holding rots without a shielded cellar or granary. */
export function spoilMerchantStock(world: WorldState): WorldState {
  const dynasties = world.dynasties.map((d) => {
    const shielded = world.workshops.some(
      (w) => w.ownerDynastyId === d.id && installedSlotOptions(w).some((o) => o.spoilageShield)
    );
    if (shielded) return d;
    const held: Partial<Record<StockGoodId, number>> = { ...d.merchantStock };
    let changed = false;
    for (const g of GOOD_IDS) {
      const qty = held[g] ?? 0;
      const lost = GOOD_DEFS[g].perishable ? Math.floor(qty * 0.5) : 0;
      if (lost === 0) continue;
      held[g] = qty - lost;
      changed = true;
    }
    return changed ? { ...d, merchantStock: held } : d;
  });
  return { ...world, dynasties };
}
