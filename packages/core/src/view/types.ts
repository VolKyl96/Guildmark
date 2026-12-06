import type { HomesteadState } from "../dynasty/homestead";
import type { HouseVoteProposal } from "../dynasty/houseSeats";
import type { HeirloomId } from "../dynasty/heirlooms";
import type { MarriageProposal } from "../dynasty/marriage";
import type { PactProposal } from "../politics/pacts";
import type { SupplyCart } from "../world/types";
import type { AncestorRecord, DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import type { CaravanExpedition } from "../economy/caravans";
import type { AgedCellarBatch } from "../economy/cellars";
import type { YearThemeId } from "../world/yearThemes";
import type { GuildCoalitions } from "../politics/coalitions";
import type { HouseRelation } from "../politics/diplomacy";
import type { CivicProjectState } from "../politics/civicProjects";
import type { MagistratState } from "../politics/magistrat";
import type { FairAuctionState } from "../economy/auctions";
import type { TownCustomer } from "../economy/customers";
import type { CivicRank } from "../economy/freeman";
import type { SignatureWareId } from "../economy/guildmark";
import type { OriginId } from "../economy/guilds";
import type { MerchantStock, SeasonalOrder, TownMarketState } from "../economy/market";
import type { Workshop } from "../economy/workshops";
import type { TravelState, Vec2 } from "../nav/types";
import type { CourtCase, CourtEvidence, SyndicateOperative, Vendetta, WergildProposal } from "../politics/syndicateIds";
import type { DistrictId } from "../nav/types";
import type { TownId } from "../towns/registry";
import type { OutskirtsEncounter } from "../world/encounters";
import type { YearFolio } from "../world/yearFolio";
import type { BookSceneState, SceneMoveId } from "../world/sceneIds";
import type { VictoryOutcome, VictoryRule } from "../world/victory";
import type { ActiveTask, DisasterKind, DynastySecretBag, HeroTaskKind, Pact, UnrevealedDisaster, WorldPace, WorldSaleEvent } from "../world/types";

export interface HeroPawnView {
  readonly memberId: string;
  readonly position: Vec2;
  readonly travel: TravelState | null;
  /** Full task (with escrow) only for pawns of the viewer's own house. */
  readonly activeTask: ActiveTask | null;
  /** Publicly visible activity of any hero (the town sees what a hero is doing). */
  readonly busyWith: HeroTaskKind | null;
}

export interface DynastyView {
  readonly id: string;
  readonly houseName: string;
  readonly heraldry: DynastyHeraldry;
  readonly origin: OriginId;
  readonly manorPlotId: string;
  readonly homestead: HomesteadState;
  readonly gold: number;
  readonly renown: number;
  readonly servicePoints: number;
  readonly civicRank: CivicRank;
  readonly guildmarkRank: number;
  readonly guildmarkHonor: number;
  readonly signatureWare?: SignatureWareId;
  /** ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly seasonalOrders: readonly SeasonalOrder[] | null;
  readonly merchantStock: MerchantStock | null;
  /** Sealed cellar batches ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly cellarBatches: readonly AgedCellarBatch[] | null;
  /** Public: the town sees which free company marched this season. */
  readonly lastFreeCompanySeason?: number;
  /** Public: the town knows which house holds a tax-immunity charter. */
  readonly taxImmuneSeason?: number;
  readonly traditions: readonly TraditionId[];
  readonly members: readonly DynastyMember[];
  /** Public lineage: departed members of the house. */
  readonly ancestors: readonly AncestorRecord[];
  /** Public: heirlooms are displayed in the house. */
  readonly heirlooms: readonly HeirloomId[];
  readonly hero: HeroPawnView;
  /** Every adult member's street pawn. */
  readonly pawns: readonly HeroPawnView[];
  /** Open shared-house proposals ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly houseVotes: readonly HouseVoteProposal[] | null;
  readonly isBot: boolean;
  readonly isViewer: boolean;
  /** Populated ONLY for the viewer's own dynasty; `null` for every rival. */
  readonly ownSecretBag: DynastySecretBag | null;
  /** Unfiled court evidence ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly ownEvidence: readonly CourtEvidence[] | null;
  /** Active outskirts encounter ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly ownEncounter?: OutskirtsEncounter | null;
}

/** A workshop as the viewer sees it: a counterfeit mark is known ONLY to the yard's owner. */
export type WorkshopView = Omit<Workshop, "counterfeitTargetDynastyId"> & { readonly ownCounterfeitTargetId: string | null };

export interface ScoutedDisaster {
  readonly season: UnrevealedDisaster["season"];
  readonly kind: DisasterKind;
  readonly targetDistrict: DistrictId;
  readonly strikeMinute: number;
}

/** A scene without host-only `committedMoves`: the viewer sees its own house's picks and who has locked in. */
export interface BookSceneView extends Omit<BookSceneState, "committedMoves"> {
  readonly ownCommittedMoves: Readonly<Record<string, SceneMoveId>>;
  readonly committedSeatKeys: readonly string[];
}

export interface TableSeatView {
  readonly seatId: string;
  readonly dynastyId: string;
  readonly memberId: string;
  readonly isHuman: boolean;
  /** Visible only for seats of the viewer's own house; `null` otherwise. */
  readonly pocketGold: number | null;
}

export type CaravanManifest = Pick<
  CaravanExpedition,
  "cityId" | "cargoGood" | "units" | "payoutEscrowGold" | "tollEscrowGold" | "abroadRemainingMinutes" | "ambushed"
>;

export interface CaravanView
  extends Pick<CaravanExpedition, "id" | "ownerDynastyId" | "tradingHouseId" | "phase" | "position" | "travel" | "armedGuard"> {
  /** ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly ownManifest: CaravanManifest | null;
}

export interface PlayerWorldView {
  readonly id: string;
  readonly townId: TownId;
  readonly viewerDynastyId: string | null;
  readonly viewerSeatId: string | null;
  readonly viewerMemberId: string | null;
  readonly tableSeats: readonly TableSeatView[];
  readonly minute: number;
  readonly pace: WorldPace;
  readonly townTreasuryGold: number;
  readonly dynasties: readonly DynastyView[];
  readonly workshops: readonly WorkshopView[];
  readonly market: TownMarketState;
  readonly caravans: readonly CaravanView[];
  readonly customers: readonly TownCustomer[];
  readonly pacts: readonly Pact[];
  /** ONLY proposals where the viewer's house is proposer or target; empty for spectators. */
  readonly marriageProposals: readonly MarriageProposal[];
  /** ONLY pact offers where the viewer's house is proposer or target; empty for spectators. */
  readonly pactProposals: readonly PactProposal[];
  /** Contract carts are in plain sight on the street. */
  readonly supplyCarts: readonly SupplyCart[];
  readonly recentSales: readonly WorldSaleEvent[];
  readonly revealedDisaster: UnrevealedDisaster | null;
  readonly yearTheme: YearThemeId;
  readonly relations: readonly HouseRelation[];
  readonly coalitions: GuildCoalitions;
  readonly magistrat: MagistratState;
  readonly civicProject: CivicProjectState | null;
  /** Leading seat and pocket/chest split ONLY for the leading house; zeroed for everyone else. */
  readonly activeAuction: FairAuctionState | null;
  readonly lastSpecialAuctionSeason: number;
  /** ONLY the viewer's own Syndicate operatives; empty for spectators and rivals' agents. */
  readonly ownOperatives: readonly SyndicateOperative[];
  readonly districtWatches: readonly DistrictId[];
  readonly courtCases: readonly CourtCase[];
  readonly vendettas: readonly Vendetta[];
  /** ONLY offers where the viewer's house is proposer or target. */
  readonly wergildProposals: readonly WergildProposal[];
  readonly yearFolios: readonly YearFolio[];
  /** ONLY for the house that scouted this season's disaster with `spy_ledger`. */
  readonly scoutedDisaster: ScoutedDisaster | null;
  /** Rival moves of the current round are masked until it resolves. */
  readonly activeScene: BookSceneView | null;
  readonly victoryRule: VictoryRule;
  readonly victoryOutcome: VictoryOutcome | null;
}
