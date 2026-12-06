import { initialMarket, type TownMarketState } from "../economy/market";
import type { SlotIndex, Workshop } from "../economy/workshops";
import type { CaravanExpedition } from "../economy/caravans";
import { deriveCivicRank } from "../economy/freeman";
import { GUILD_ADULT_AGE, ORIGIN_DEFS } from "../economy/guilds";
import type { Vec2, WorkshopKind } from "../nav/types";
import type { CaravanOrder } from "../world/stepCaravans";
import type { Dynasty, MemberPawn, WorldState } from "../world/types";
import { ensureWorldHealth } from "./health";
import { rollYearTheme, type YearThemeId } from "../world/yearThemes";
import { chronicleYearOf } from "../time/clock";
import { initialCoalitions, type GuildCoalitions } from "../politics/coalitions";
import type { HouseRelation } from "../politics/diplomacy";
import { dormantCivicProject } from "../politics/civicProjects";
import { initialMagistrat } from "../politics/magistrat";
import { seasonIndexOf } from "../world/disaster";
import { DEFAULT_HOMESTEAD, type HomeLevel, type HomesteadState, type HomesteadYardId, type RoomId } from "./homestead";
import type { TraditionId } from "./traditions";
import type { MarriageProposal, MarriageTerms } from "./marriage";
import type { PactTerms } from "../politics/pacts";
import type { DynastyMember } from "./traits";

export const MAX_HOUSE_SEATS = 4;
export const MAX_TABLE_SEATS = 16;
export const TABLE_HOUSE_COUNTS = [4, 5, 6, 7, 8] as const;
export type TableHouseCount = (typeof TABLE_HOUSE_COUNTS)[number];
export const VOTE_GOLD_THRESHOLD = 100;
export const MAX_OPEN_HOUSE_VOTES = 3;
export const HOUSE_VOTE_TTL_MINUTES = 1440;
export const DEFAULT_POCKET_GOLD = 20;
/** Extra house capital per additional human seat (drawn from the town treasury). */
export const EXTRA_SEAT_GOLD = 60;

export type HouseSeatCount = 1 | 2 | 3 | 4;

/** One chair at the table, bound to a (dynasty, member) pair. */
export interface TableSeat {
  /** Seat 1 of a house is the dynasty id; co-op seats 2..4 are `${dynastyId}:s2` .. `:s4`. */
  readonly seatId: string;
  readonly dynastyId: string;
  readonly memberId: string;
  /** Personal wallet; part of `totalWorldGold`. */
  readonly pocketGold: number;
  readonly isHuman: boolean;
}

export type HouseVoteAction =
  | { readonly kind: "foundWorkshop"; readonly plotId: string; readonly workshopKind: WorkshopKind }
  | { readonly kind: "equipSlot"; readonly workshopId: string; readonly slotIndex: SlotIndex; readonly optionId: string }
  | { readonly kind: "breakPact"; readonly pactId: string }
  | { readonly kind: "upgradeHome"; readonly targetLevel: HomeLevel }
  | { readonly kind: "buildHomeRoom"; readonly roomId: RoomId }
  | ({ readonly kind: "dispatchCaravan" } & CaravanOrder)
  | { readonly kind: "treasurySpend"; readonly amountGold: number; readonly reason: string }
  | { readonly kind: "electHouseHead"; readonly memberId: string }
  | ({ readonly kind: "proposeMarriage" } & MarriageTerms)
  | { readonly kind: "acceptMarriage"; readonly proposalId: string }
  | ({ readonly kind: "proposePact" } & PactTerms)
  | { readonly kind: "acceptPact"; readonly proposalId: string }
  | { readonly kind: "adoptTradition"; readonly traditionId: TraditionId }
  | { readonly kind: "buildHomesteadYard"; readonly upgradeId: HomesteadYardId }
  | { readonly kind: "relocateManor"; readonly plotId: string };

export interface HouseVoteProposal {
  readonly id: string;
  readonly proposerMemberId: string;
  readonly action: HouseVoteAction;
  /** Gold reserved from the house chest; part of `totalWorldGold`. */
  readonly escrowGold: number;
  readonly createdAtMinute: number;
  readonly expiresAtMinute: number;
  readonly yesMemberIds: readonly string[];
  readonly noMemberIds: readonly string[];
}

export function startingGoldForSeats(baseGold: number, seatCount: number): number {
  return seatCount <= 1 ? baseGold : baseGold + (seatCount - 1) * EXTRA_SEAT_GOLD;
}

export function seatIdFor(dynastyId: string, seatNumber: number): string {
  return seatNumber <= 1 ? dynastyId : `${dynastyId}:s${seatNumber}`;
}

/** Adults in seat-binding order: the head first, then the rest in member order. */
export function adultMembers(members: readonly DynastyMember[]): DynastyMember[] {
  const adults = members.filter((mem) => mem.ageYears >= GUILD_ADULT_AGE);
  return [...adults.filter((mem) => mem.isHead), ...adults.filter((mem) => !mem.isHead)];
}

export function makePawns(members: readonly DynastyMember[], position: Vec2): MemberPawn[] {
  return adultMembers(members).map((mem) => ({ memberId: mem.id, position, travel: null, activeTask: null }));
}

/** Replaces the pawn list and re-syncs `hero` to the head pawn (Sprint 01 callers read `hero`). */
export function withPawns(d: Dynasty, pawns: readonly MemberPawn[]): Dynasty {
  const headId = d.members.find((mem) => mem.isHead)?.id;
  const hero = pawns.find((p) => p.memberId === headId) ?? pawns[0] ?? d.hero;
  return { ...d, pawns, hero };
}

export function withPawn(d: Dynasty, pawn: MemberPawn): Dynasty {
  return withPawns(d, d.pawns.map((p) => (p.memberId === pawn.memberId ? pawn : p)));
}

export function humanSeatCount(world: WorldState, dynastyId: string): number {
  return world.tableSeats.filter((s) => s.dynastyId === dynastyId && s.isHuman).length;
}

/** 1 of 1, 2 of 2, 2 of 3, 3 of 4. */
export function voteMajority(humanSeats: number): number {
  return Math.floor(humanSeats / 2) + 1;
}

export function seatOfMember(world: WorldState, dynastyId: string, memberId: string): TableSeat | null {
  return world.tableSeats.find((s) => s.dynastyId === dynastyId && s.memberId === memberId) ?? null;
}

export function setSeatPocket(world: WorldState, seatId: string, pocketGold: number): WorldState {
  return { ...world, tableSeats: world.tableSeats.map((s) => (s.seatId === seatId ? { ...s, pocketGold } : s)) };
}

export interface ResolvedActor {
  readonly dynasty: Dynasty;
  readonly memberId: string;
  readonly seat: TableSeat | null;
}

/** Resolves a seat id, or a dynasty id falling back to that dynasty's primary seat. */
export function resolveActor(world: WorldState, actorSeatOrDynastyId: string): ResolvedActor | null {
  const seat =
    world.tableSeats.find((s) => s.seatId === actorSeatOrDynastyId) ??
    world.tableSeats.find((s) => s.seatId === s.dynastyId && s.dynastyId === actorSeatOrDynastyId) ??
    null;
  const dynasty = world.dynasties.find((d) => d.id === (seat ? seat.dynastyId : actorSeatOrDynastyId));
  if (!dynasty) return null;
  return { dynasty, memberId: seat?.memberId ?? dynasty.hero.memberId, seat };
}

/**
 * Seats for a fresh table: `playerSeats` human seats for `playerDynastyId`,
 * `seatsPerRivalHouse` seat(s) for each rival house, capped at `MAX_TABLE_SEATS`.
 */
export function makeTableSeats(
  dynasties: readonly Dynasty[],
  playerDynastyId: string,
  playerSeats: HouseSeatCount,
  seatsPerRivalHouse: 1 | 2 = 1
): TableSeat[] {
  return dynasties
    .flatMap((d) => {
      const adults = adultMembers(d.members);
      const count = d.id === playerDynastyId ? playerSeats : seatsPerRivalHouse;
      return adults.slice(0, count).map((mem, i) => ({
        seatId: seatIdFor(d.id, i + 1),
        dynastyId: d.id,
        memberId: mem.id,
        pocketGold: count >= 2 ? DEFAULT_POCKET_GOLD : 0,
        isHuman: d.id === playerDynastyId,
      }));
    })
    .slice(0, MAX_TABLE_SEATS);
}

/** Saves written before civic standing start at their origin's service points. */
function withCivicStanding(d: Dynasty): Dynasty {
  const old = d as Partial<Pick<Dynasty, "servicePoints" | "civicRank">>;
  if (old.servicePoints !== undefined && old.civicRank !== undefined) return d;
  const servicePoints =
    old.servicePoints ?? (Object.hasOwn(ORIGIN_DEFS, d.origin) ? ORIGIN_DEFS[d.origin].startingServicePoints : 0);
  return { ...d, servicePoints, civicRank: deriveCivicRank(servicePoints) };
}

/** Sprint 02 homesteads gain empty courtyard and lease lists; Sprint 02 houses an empty cellar. */
function withHomestead(d: Dynasty): Dynasty {
  const home = (d as { homestead?: Partial<HomesteadState> }).homestead;
  const cellarBatches = (d as Partial<Pick<Dynasty, "cellarBatches">>).cellarBatches;
  if (home?.yardUpgrades && home.leasedPlotIds && cellarBatches) return d;
  const homestead: HomesteadState = home
    ? { ...(home as HomesteadState), yardUpgrades: home.yardUpgrades ?? [], leasedPlotIds: home.leasedPlotIds ?? [] }
    : DEFAULT_HOMESTEAD;
  return { ...d, homestead, cellarBatches: cellarBatches ?? [] };
}

function withTrade(d: Dynasty): Dynasty {
  const old = d as Partial<Pick<Dynasty, "guildmarkHonor" | "seasonalOrders" | "merchantStock">>;
  if (old.guildmarkHonor !== undefined && old.seasonalOrders && old.merchantStock) return d;
  return {
    ...d,
    guildmarkHonor: old.guildmarkHonor ?? 0,
    seasonalOrders: old.seasonalOrders ?? [],
    merchantStock: old.merchantStock ?? {},
  };
}

function withLineage(d: Dynasty): Dynasty {
  const old = d as Partial<Pick<Dynasty, "ancestors" | "heirlooms">>;
  return old.ancestors && old.heirlooms ? d : { ...d, ancestors: old.ancestors ?? [], heirlooms: old.heirlooms ?? [] };
}

function withEvidence(d: Dynasty): Dynasty {
  return (d as Partial<Dynasty>).ownEvidence ? d : { ...d, ownEvidence: [] };
}

/** Three-slot yards gain an empty Master Module slot. */
function withMasterSlot(w: Workshop): Workshop {
  const [a = null, b = null, c = null, d = null] = w.slots;
  return w.slots.length === 4 ? w : { ...w, slots: [a, b, c, d] };
}

/** Fills older saves with the Magistrat, a dormant civic project, no auction, pawns, empty votes, primary seats, civic standing, homesteads (yards, leases, cellars), the year theme, diplomacy and guild coalitions, member health, Guildmark and merchant fields, ancestors and heirlooms, 4-slot yards, the market, caravans marriage proposals, pact proposals and supply carts, the Syndicate, court, vendetta and Year Folio state, and the Book of Hours scene. */
export function ensureHouseSeats(world: WorldState): WorldState {
  const legacy = world as WorldState & { tableSeats?: readonly TableSeat[] };
  const dynasties = world.dynasties.map(withCivicStanding).map(withHomestead).map(withTrade).map(withLineage).map(withEvidence).map((d0) => {
    const d = d0 as Dynasty & { pawns?: readonly MemberPawn[]; houseVotes?: readonly HouseVoteProposal[] };
    if (d.pawns && d.houseVotes) return d0;
    const rest = makePawns(d.members, d.hero.position).filter((p) => p.memberId !== d.hero.memberId);
    return withPawns({ ...d0, houseVotes: d.houseVotes ?? [] }, d.pawns ?? [d.hero, ...rest]);
  });
  const tableSeats =
    legacy.tableSeats ??
    dynasties.map((d) => ({ seatId: d.id, dynastyId: d.id, memberId: d.hero.memberId, pocketGold: 0, isHuman: !d.isBot }));
  const workshops = world.workshops.map(withMasterSlot);
  const market = (world as { market?: TownMarketState }).market ?? initialMarket();
  const caravans = (world as { caravans?: readonly CaravanExpedition[] }).caravans ?? [];
  const marriageProposals = (world as { marriageProposals?: readonly MarriageProposal[] }).marriageProposals ?? [];
  const yearTheme =
    (world as { yearTheme?: YearThemeId }).yearTheme ?? rollYearTheme(world.secret, chronicleYearOf(world.minute));
  const relations = (world as { relations?: readonly HouseRelation[] }).relations ?? [];
  const coalitions = (world as { coalitions?: GuildCoalitions }).coalitions ?? initialCoalitions(dynasties);
  const sprint04 = world as Partial<WorldState>;
  const townId = sprint04.townId ?? "kronburg";
  return ensureWorldHealth({
    ...world, townId, dynasties, tableSeats, workshops, market, caravans, marriageProposals, yearTheme, relations, coalitions,
    magistrat: sprint04.magistrat ?? initialMagistrat({ dynasties, workshops }, townId),
    civicProject: sprint04.civicProject ?? dormantCivicProject(seasonIndexOf(world.minute)),
    activeAuction: sprint04.activeAuction ?? null,
    lastSpecialAuctionSeason: sprint04.lastSpecialAuctionSeason ?? -1,
    pactProposals: sprint04.pactProposals ?? [],
    supplyCarts: sprint04.supplyCarts ?? [],
    operatives: sprint04.operatives ?? [],
    districtWatches: sprint04.districtWatches ?? [],
    secretPoisonings: sprint04.secretPoisonings ?? [],
    courtCases: sprint04.courtCases ?? [],
    vendettas: sprint04.vendettas ?? [],
    wergildProposals: sprint04.wergildProposals ?? [],
    yearFolios: sprint04.yearFolios ?? [],
    activeScene: sprint04.activeScene ?? null,
    victoryRule: sprint04.victoryRule ?? { mode: "endless" },
    victoryOutcome: sprint04.victoryOutcome ?? null,
  });
}
