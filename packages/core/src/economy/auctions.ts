/**
 * Live Fair Blitz Auctions (Sprint 04 §2): 50 game minutes (25 real seconds at 1x) on the market plaza.
 * The leading bid sits in escrow (part of `totalWorldGold`) and is refunded to its exact sources when outbid.
 */
import { humanSeatCount, type ResolvedActor } from "../dynasty/houseSeats";
import { hiddenRoll } from "../rng/prng";
import { seasonIndexOf, SEASON_MINUTES } from "../world/disaster";
import type { Dynasty, WorldState } from "../world/types";
import { WORKSHOP_RECIPES, type GoodId } from "./goods";
import { gainHonor } from "./guildmark";

export const AUCTION_DURATION_MINUTES = 50;
export const AUCTION_SNIPE_WINDOW_MINUTES = 8;
export const AUCTION_SNIPE_EXTENSION_MINUTES = 10;
export const AUCTION_MIN_INCREMENT_GOLD = 5;
export const AUCTION_COOP_TRUST_GOLD = 80;
export const AUCTION_OPENING_BID_GOLD = 10;
/** Season minute of the automatic auction: day 1, 10:00. */
export const AUCTION_SEASON_OPEN_MINUTE = 600;

export const AUCTION_LOT_KINDS = [
  "imperial_raw_bale",
  "royal_purveyor_seal",
  "seized_masterworks",
  "charter_tax_immunity",
] as const;
export type AuctionLotKind = (typeof AUCTION_LOT_KINDS)[number];

export const RAW_BALE_UNITS = 12;
export const MASTERWORKS_UNITS = 8;
export const PURVEYOR_SEAL_RENOWN = 12;
export const PURVEYOR_SEAL_HONOR = 25;
export const TAX_IMMUNITY_RENOWN = 8;
const RAW_BALE_GOODS: readonly GoodId[] = ["ore", "wool"];
const MASTERWORK_GOODS: readonly GoodId[] = ["tools", "cloth", "remedies"];

export interface FairAuctionState {
  readonly id: string;
  readonly lotKind: AuctionLotKind;
  readonly goodId: GoodId | null;
  readonly units: number;
  readonly minNextBidGold: number;
  readonly leadingDynastyId: string | null;
  /** Seat whose `pocketGold` funded part of the leading bid (for exact source refund). */
  readonly leadingSeatId: string | null;
  readonly leadingFromPocketGold: number;
  readonly leadingFromChestGold: number;
  /** Total conserved bid escrow (`leadingFromPocketGold + leadingFromChestGold`); summed in `totalWorldGold`. */
  readonly leadingBidEscrowGold: number;
  readonly startedAtMinute: number;
  readonly endsAtMinute: number;
  readonly settled: boolean;
}

function pick<T>(secret: number, scope: string, items: readonly T[]): T {
  return items[Math.floor(hiddenRoll(secret, scope) * items.length)];
}

export function isAuctionLive(world: Pick<WorldState, "activeAuction">): boolean {
  return !!world.activeAuction && !world.activeAuction.settled;
}

/** Opens a lot (no-op while one is live) and drops a fast table (2x/4x) to 1x; a paused table stays paused. */
export function openFairAuction(world: WorldState, called = false): WorldState {
  if (isAuctionLive(world)) return world;
  const season = seasonIndexOf(world.minute);
  const id = called ? `auction:${season}:called` : `auction:${season}`;
  const lotKind = pick(world.secret, id, AUCTION_LOT_KINDS);
  const goodId =
    lotKind === "imperial_raw_bale" ? pick(world.secret, `${id}:good`, RAW_BALE_GOODS)
    : lotKind === "seized_masterworks" ? pick(world.secret, `${id}:good`, MASTERWORK_GOODS)
    : null;
  const units = lotKind === "imperial_raw_bale" ? RAW_BALE_UNITS : lotKind === "seized_masterworks" ? MASTERWORKS_UNITS : 1;
  const activeAuction: FairAuctionState = {
    id,
    lotKind,
    goodId,
    units,
    minNextBidGold: AUCTION_OPENING_BID_GOLD,
    leadingDynastyId: null,
    leadingSeatId: null,
    leadingFromPocketGold: 0,
    leadingFromChestGold: 0,
    leadingBidEscrowGold: 0,
    startedAtMinute: world.minute,
    endsAtMinute: world.minute + AUCTION_DURATION_MINUTES,
    settled: false,
  };
  const pace = world.pace > 1 ? 1 : world.pace;
  return { ...world, pace, activeAuction, ...(called ? { lastSpecialAuctionSeason: season } : {}) };
}

/** The sitting Burgomaster or Merchants' Alderman calls one extra auction per season. */
export function callFairAuction(world: WorldState, actor: Dynasty): WorldState {
  const caller =
    world.magistrat?.offices.burgomaster.holderDynastyId === actor.id ||
    world.coalitions?.merchants?.aldermanDynastyId === actor.id;
  if (!caller || isAuctionLive(world) || world.lastSpecialAuctionSeason === seasonIndexOf(world.minute)) return world;
  return openFairAuction(world, true);
}

/**
 * Outbid: the old leader's escrow returns to its exact sources first, then the actor pays from the
 * seat pocket, then the house chest (a co-op partner who is not Head may draw at most 80 from the chest).
 * Any rejection returns `world0` itself.
 */
export function placeAuctionBid(world0: WorldState, actor: ResolvedActor, auctionId: string, bidGold: number): WorldState {
  const a = world0.activeAuction;
  if (!a || a.settled || a.id !== auctionId || world0.minute >= a.endsAtMinute || bidGold < a.minNextBidGold) return world0;
  let seats = world0.tableSeats;
  let dynasties = world0.dynasties;
  const credit = (id: string, gold: number) => {
    if (gold > 0) dynasties = dynasties.map((d) => (d.id === id ? { ...d, gold: d.gold + gold } : d));
  };
  if (a.leadingDynastyId) {
    const seat = a.leadingSeatId ? seats.find((s) => s.seatId === a.leadingSeatId) : undefined;
    if (seat) seats = seats.map((s) => (s === seat ? { ...s, pocketGold: s.pocketGold + a.leadingFromPocketGold } : s));
    else credit(a.leadingDynastyId, a.leadingFromPocketGold);
    credit(a.leadingDynastyId, a.leadingFromChestGold);
  }
  const house = dynasties.find((d) => d.id === actor.dynasty.id);
  const seat = actor.seat ? seats.find((s) => s.seatId === actor.seat!.seatId) : undefined;
  if (!house) return world0;
  const fromPocket = seat ? Math.min(seat.pocketGold, bidGold) : 0;
  const fromChest = bidGold - fromPocket;
  const isHead = house.members.find((x) => x.id === actor.memberId)?.isHead ?? false;
  if (humanSeatCount(world0, house.id) >= 2 && !isHead && fromChest > AUCTION_COOP_TRUST_GOLD) return world0;
  if (house.gold < fromChest) return world0;
  if (seat && fromPocket > 0) seats = seats.map((s) => (s.seatId === seat.seatId ? { ...s, pocketGold: s.pocketGold - fromPocket } : s));
  dynasties = dynasties.map((d) => (d.id === house.id ? { ...d, gold: d.gold - fromChest } : d));
  const sniped = a.endsAtMinute - world0.minute <= AUCTION_SNIPE_WINDOW_MINUTES;
  return {
    ...world0,
    tableSeats: seats,
    dynasties,
    activeAuction: {
      ...a,
      leadingDynastyId: house.id,
      leadingSeatId: seat?.seatId ?? null,
      leadingFromPocketGold: fromPocket,
      leadingFromChestGold: fromChest,
      leadingBidEscrowGold: bidGold,
      minNextBidGold: bidGold + AUCTION_MIN_INCREMENT_GOLD,
      endsAtMinute: sniped ? world0.minute + AUCTION_SNIPE_EXTENSION_MINUTES : a.endsAtMinute,
    },
  };
}

/** Hands the lot to the winning house. */
function grantLot(world: WorldState, a: FairAuctionState, winnerId: string): WorldState {
  let workshops = world.workshops;
  const dynasties = world.dynasties.map((d) => {
    if (d.id !== winnerId) return d;
    switch (a.lotKind) {
      case "imperial_raw_bale": {
        let left = a.units;
        workshops = workshops.map((w) => {
          if (left <= 0 || w.ownerDynastyId !== d.id || WORKSHOP_RECIPES[w.kind].inputGood !== a.goodId) return w;
          const add = Math.min(left, Math.max(0, w.maxRawStock - w.rawStock));
          left -= add;
          return add > 0 ? { ...w, rawStock: w.rawStock + add } : w;
        });
        return left > 0 && a.goodId ? withStock(d, a.goodId, left) : d;
      }
      case "seized_masterworks":
        return a.goodId ? withStock(d, a.goodId, a.units) : d;
      case "royal_purveyor_seal":
        return gainHonor({ ...d, renown: d.renown + PURVEYOR_SEAL_RENOWN }, PURVEYOR_SEAL_HONOR);
      case "charter_tax_immunity":
        return { ...d, renown: d.renown + TAX_IMMUNITY_RENOWN, taxImmuneSeason: seasonIndexOf(world.minute) };
    }
  });
  return { ...world, workshops, dynasties };
}

function withStock(d: Dynasty, good: GoodId, units: number): Dynasty {
  return { ...d, merchantStock: { ...d.merchantStock, [good]: (d.merchantStock[good] ?? 0) + units } };
}

/** Per minute: hammer a due lot (escrow -> treasury), then open the season's lot on day 1 at 10:00. */
export function stepAuction(world0: WorldState): WorldState {
  let world = world0;
  const a = world.activeAuction;
  if (a && !a.settled && world.minute >= a.endsAtMinute) {
    world = {
      ...world,
      townTreasuryGold: world.townTreasuryGold + a.leadingBidEscrowGold,
      activeAuction: { ...a, leadingFromPocketGold: 0, leadingFromChestGold: 0, leadingBidEscrowGold: 0, settled: true },
    };
    if (a.leadingDynastyId) world = grantLot(world, a, a.leadingDynastyId);
  }
  if (world.minute % SEASON_MINUTES === AUCTION_SEASON_OPEN_MINUTE) world = openFairAuction(world);
  return world;
}
