import type { HomesteadState } from "../dynasty/homestead";
import type { HouseVoteProposal, TableSeat } from "../dynasty/houseSeats";
import type { HeirloomId } from "../dynasty/heirlooms";
import type { MarriageProposal } from "../dynasty/marriage";
import type { AncestorRecord, DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import type { CaravanExpedition } from "../economy/caravans";
import type { AgedCellarBatch } from "../economy/cellars";
import type { CustomerStratum, TownCustomer } from "../economy/customers";
import type { CivicRank } from "../economy/freeman";
import type { SignatureWareId } from "../economy/guildmark";
import type { GuildId, OriginId } from "../economy/guilds";
import type { MerchantStock, SeasonalOrder, TownMarketState } from "../economy/market";
import type { Workshop } from "../economy/workshops";
import type { Msg } from "../i18n/types";
import type { DistrictId, TravelState, Vec2 } from "../nav/types";
import type { TownId } from "../towns/registry";
import type { Season } from "../time/clock";
import type { GuildCoalitions } from "../politics/coalitions";
import type { HouseRelation } from "../politics/diplomacy";
import type { CivicProjectState } from "../politics/civicProjects";
import type { MagistratState } from "../politics/magistrat";
import type { FairAuctionState } from "../economy/auctions";
import type { YearThemeId } from "./yearThemes";
import type { PactClause, PactProposal } from "../politics/pacts";
import type { GoodId } from "../economy/goods";
import type { CourtCase, CourtEvidence, SecretPoisoning, SyndicateOperative, Vendetta, WergildProposal } from "../politics/syndicateIds";
import type { YearFolio } from "./yearFolio";
import type { BookSceneState } from "./sceneIds";
import type { OutskirtsEncounter } from "./encounters";
import type { VictoryOutcome, VictoryRule } from "./victory";

/** Sprint 01 deeds: no travel requirement. */
export const YARD_DEED_KINDS = ["inspect_yard", "guild_petition", "repair_hearth"] as const;
/** Place-bound world activities (`world/activities.ts`). */
export const ACTIVITY_KINDS = [
  "hired_shift", "town_errand", "watch_patrol", "forage_herbs", "woodcut_fuel", "river_fish",
  "guild_schooling", "guild_exam", "visit_physician", "cathedral_prayer", "tavern_toast", "square_speech", "home_rest", "family_supper",
  "mentor_heir",
] as const;
export type YardDeedKind = (typeof YARD_DEED_KINDS)[number];
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type HeroTaskKind = YardDeedKind | ActivityKind;
export const HERO_TASK_KINDS = [...YARD_DEED_KINDS, ...ACTIVITY_KINDS] as const;

export interface ActiveTask {
  readonly id: string;
  readonly kind: HeroTaskKind;
  readonly targetWorkshopId?: string;
  /** Guild being learned by `guild_schooling`. */
  readonly targetGuild?: GuildId;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly durationMinutes: number;
  /** Gold held in escrow; part of the conserved world gold. */
  readonly escrowGold: number;
  /** Raw units held in escrow from the target workshop. */
  readonly escrowRaw: number;
  /** Seat whose pocket paid `escrowGold` (refunds go back there); absent = house chest. */
  readonly paidFromSeatId?: string;
}

export interface HeroPawn {
  readonly memberId: string;
  readonly position: Vec2;
  readonly travel: TravelState | null;
  readonly activeTask: ActiveTask | null;
}

/** Street pawn of one adult house member. */
export type MemberPawn = HeroPawn;

export interface DynastySecretBag {
  readonly smuggledGoods: number;
  readonly secretPlotTargetId: string | null;
  readonly nightStamina: number;
  /** Absolute season index whose disaster this house scouted with `spy_ledger`. */
  readonly scoutedDisasterSeason?: number;
}

export interface Dynasty {
  readonly id: string;
  readonly houseName: string;
  readonly heraldry: DynastyHeraldry;
  readonly origin: OriginId;
  readonly manorPlotId: string;
  readonly homestead: HomesteadState;
  /** Non-negative integer. */
  readonly gold: number;
  readonly renown: number;
  /** Civic service earned by the house; see `economy/freeman.ts`. */
  readonly servicePoints: number;
  readonly civicRank: CivicRank;
  /** 1..5 */
  readonly guildmarkRank: number;
  /** 0..100 progress toward the next rank; see `economy/guildmark.ts`. */
  readonly guildmarkHonor: number;
  /** Systemic Signature House Ware sealed at Guildmark IV–V with a Guild Master (public). */
  readonly signatureWare?: SignatureWareId;
  /** Merchant Wheel-of-Seasons orders and the goods they hold; secret to the house. */
  readonly seasonalOrders: readonly SeasonalOrder[];
  readonly merchantStock: MerchantStock;
  /** Sealed ageing cellar batches; secret to the house. */
  readonly cellarBatches: readonly AgedCellarBatch[];
  /** Absolute season index of the last Free Company contract. */
  readonly lastFreeCompanySeason?: number;
  /** Absolute season index in which dawn tithes are waived (won `charter_tax_immunity` lot). */
  readonly taxImmuneSeason?: number;
  readonly traditions: readonly TraditionId[];
  readonly members: readonly DynastyMember[];
  /** Departed members, oldest first (capped; see `dynasty/lifecycle.ts`). */
  readonly ancestors: readonly AncestorRecord[];
  /** Earned house heirlooms; see `dynasty/heirlooms.ts`. */
  readonly heirlooms: readonly HeirloomId[];
  /** Mirror of the head's pawn in `pawns` (kept for Sprint 01 callers; never summed separately). */
  readonly hero: HeroPawn;
  /** One pawn per adult member, head first. */
  readonly pawns: readonly MemberPawn[];
  /** Open shared-house proposals; secret to the house. */
  readonly houseVotes: readonly HouseVoteProposal[];
  readonly isBot: boolean;
  readonly secretBag: DynastySecretBag;
  /** Unfiled court evidence; secret to the house. */
  readonly ownEvidence: readonly CourtEvidence[];
  /** Active outskirts encounter awaiting the house's decision; secret to the house. */
  readonly pendingEncounter?: OutskirtsEncounter;
}

export interface Pact {
  readonly id: string;
  readonly title: Msg;
  readonly partyADynastyId: string;
  readonly partyBDynastyId: string;
  readonly terms: Msg;
  readonly status: "sealed" | "broken";
  readonly sealedAtMinute: number;
  readonly brokenByDynastyId?: string;
  readonly brokenAtMinute?: number;
  /** Sprint 04 smart clause; absent on marriage charters and older pacts. */
  readonly clause?: PactClause;
  /** Collateral of honour held while sealed; part of `totalWorldGold`. */
  readonly collateralEscrowGold?: number;
  readonly collateralPayerDynastyId?: string;
  /** Loan repaid or tolling order delivered; `status` stays `"sealed"` so `WaxSeal` keeps its two states. */
  readonly fulfilled?: boolean;
}

/** A contract cart rolling along the streets for a `supply_route` pact. */
export interface SupplyCart {
  readonly id: string;
  readonly pactId: string;
  readonly supplierDynastyId: string;
  readonly buyerDynastyId: string;
  readonly fromWorkshopId: string;
  readonly toWorkshopId: string;
  readonly goodId: GoodId;
  readonly units: number;
  /** Buyer's payment held while the cart rolls; part of `totalWorldGold`. */
  readonly escrowGold: number;
  readonly position: Vec2;
  readonly travel: TravelState;
}

export type DisasterKind = "fire" | "flood" | "frost";

export interface UnrevealedDisaster {
  readonly id: string;
  readonly season: Season;
  readonly kind: DisasterKind;
  readonly targetDistrict: DistrictId;
  readonly strikeMinute: number;
  readonly revealed: boolean;
}

export interface WorldSaleEvent {
  readonly id: string;
  readonly minute: number;
  readonly workshopId: string;
  readonly buyerId: string;
  readonly stratum: CustomerStratum;
  readonly goldPaid: number;
}

export type WorldPace = 0 | 1 | 2 | 4;
export const RECENT_SALES_CAP = 24;

export interface WorldState {
  readonly id: string;
  readonly townId: TownId;
  readonly minute: number;
  readonly pace: WorldPace;
  /** Host-only 32-bit secret seed. NEVER exposed by `viewFor`. */
  readonly secret: number;
  /** Municipal clearing chest: every gold flow is closed-loop through it. */
  readonly townTreasuryGold: number;
  readonly dynasties: readonly Dynasty[];
  readonly tableSeats: readonly TableSeat[];
  readonly workshops: readonly Workshop[];
  readonly market: TownMarketState;
  /** Distant trade expeditions on the road or abroad. */
  readonly caravans: readonly CaravanExpedition[];
  readonly customers: readonly TownCustomer[];
  readonly pacts: readonly Pact[];
  /** Open marriage charters awaiting the second seal; dowries held in escrow. */
  readonly marriageProposals: readonly MarriageProposal[];
  /** Open pact offers awaiting the second seal; their gold and goods are in escrow. */
  readonly pactProposals: readonly PactProposal[];
  readonly supplyCarts: readonly SupplyCart[];
  readonly recentSales: readonly WorldSaleEvent[];
  readonly unrevealedDisaster: UnrevealedDisaster;
  /** Public theme of the current chronicle year (rolled from `secret` at each new year). */
  readonly yearTheme: YearThemeId;
  /** Diplomatic memory between house pairs (public). */
  readonly relations: readonly HouseRelation[];
  /** Guild coalitions: Aldermen, votes and statutes (public). */
  readonly coalitions: GuildCoalitions;
  /** Elected town offices and their levers (public). */
  readonly magistrat: MagistratState;
  /** This season's civic project; its prize escrow is conserved gold. */
  readonly civicProject: CivicProjectState | null;
  /** Current or last Fair Blitz Auction; its leading bid escrow is conserved gold. */
  readonly activeAuction: FairAuctionState | null;
  /** Absolute season index of the last called (extra) auction; -1 when none. */
  readonly lastSpecialAuctionSeason: number;
  /** Syndicate operatives on the streets; each is visible only to its owner. Fees are escrowed. */
  readonly operatives: readonly SyndicateOperative[];
  /** Districts with a funded neighbourhood watch this season (public). */
  readonly districtWatches: readonly DistrictId[];
  /** Host-only poison records; NEVER exposed by `viewFor`. */
  readonly secretPoisonings: readonly SecretPoisoning[];
  /** Public Magistrat court cases (open and recently closed). */
  readonly courtCases: readonly CourtCase[];
  readonly vendettas: readonly Vendetta[];
  /** Escrowed honour-price offers; visible only to the two houses. */
  readonly wergildProposals: readonly WergildProposal[];
  /** Chronicle of the last finished years, newest last. */
  readonly yearFolios: readonly YearFolio[];
  /** Current (or last resolved) Book of Hours scene; its stake escrow is conserved gold. */
  readonly activeScene: BookSceneState | null;
  /** Table victory condition chosen at creation. */
  readonly victoryRule: VictoryRule;
  /** Crowned chronicle victory outcome, or `null` while the table has not triggered victory. */
  readonly victoryOutcome: VictoryOutcome | null;
}

/**
 * Conserved total: treasury + dynasty gold + pawn task escrow + house-vote escrow
 * + seat pockets + customer purses + caravan escrows + marriage dowry escrows + pact proposal, collateral, tolling fee
 * and supply-cart escrows + civic prize + auction bid escrow + syndicate operative fees + wergild offers + Book of Hours scene stakes. `hero` mirrors a pawn, so it is not summed.
 */
export function totalWorldGold(world: WorldState): number {
  let total = world.townTreasuryGold;
  for (const d of world.dynasties) {
    total += d.gold;
    for (const p of d.pawns) total += p.activeTask?.escrowGold ?? 0;
    for (const v of d.houseVotes) total += v.escrowGold;
  }
  for (const s of world.tableSeats) {
    total += s.pocketGold;
  }
  for (const c of world.customers) {
    total += c.purseGold;
  }
  for (const c of world.caravans) {
    total += c.tollEscrowGold + c.payoutEscrowGold;
  }
  for (const mp of world.marriageProposals) total += mp.escrowGold;
  for (const pp of world.pactProposals) total += pp.escrowGold;
  for (const p of world.pacts) total += (p.collateralEscrowGold ?? 0) + (p.clause?.kind === "tolling_order" ? p.clause.feeEscrowGold : 0);
  for (const sc of world.supplyCarts) total += sc.escrowGold;
  for (const op of world.operatives ?? []) total += op.escrowGold;
  for (const wp of world.wergildProposals ?? []) total += wp.escrowGold;
  return total + (world.civicProject?.rewardEscrowGold ?? 0) + (world.activeAuction?.leadingBidEscrowGold ?? 0) + (world.activeScene?.stakeEscrowGold ?? 0);
}

export function findDynasty(world: WorldState, id: string): Dynasty | null {
  return world.dynasties.find((d) => d.id === id) ?? null;
}

export function findWorkshop(world: WorldState, id: string): Workshop | null {
  return world.workshops.find((w) => w.id === id) ?? null;
}
