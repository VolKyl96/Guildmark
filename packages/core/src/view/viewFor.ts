import type { HomesteadState } from "../dynasty/homestead";
import { resolveActor, type HouseVoteAction, type HouseVoteProposal } from "../dynasty/houseSeats";
import type { HeirloomId } from "../dynasty/heirlooms";
import type { MarriageProposal } from "../dynasty/marriage";
import type { AncestorRecord, DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import type { CaravanExpedition } from "../economy/caravans";
import type { AgedCellarBatch } from "../economy/cellars";
import type { YearThemeId } from "../world/yearThemes";
import { GUILD_IDS, type GuildId } from "../economy/guilds";
import type { GuildCoalitionState, GuildCoalitions } from "../politics/coalitions";
import type { HouseRelation } from "../politics/diplomacy";
import { isSafeKey } from "../protocol/schemas";
import type { TownCustomer } from "../economy/customers";
import type { CivicRank } from "../economy/freeman";
import type { OriginId } from "../economy/guilds";
import { GOOD_IDS } from "../economy/goods";
import type { MerchantStock, SeasonalOrder, TownMarketState } from "../economy/market";
import type { Workshop } from "../economy/workshops";
import type { TravelState, Vec2 } from "../nav/types";
import type {
  ActiveTask,
  HeroPawn,
  Dynasty,
  DynastySecretBag,
  HeroTaskKind,
  Pact,
  UnrevealedDisaster,
  WorldPace,
  WorldSaleEvent,
  WorldState,
} from "../world/types";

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
  /** ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly seasonalOrders: readonly SeasonalOrder[] | null;
  readonly merchantStock: MerchantStock | null;
  /** Sealed cellar batches ONLY for the viewer's own house; `null` for rivals and spectators. */
  readonly cellarBatches: readonly AgedCellarBatch[] | null;
  /** Public: the town sees which free company marched this season. */
  readonly lastFreeCompanySeason?: number;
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
}

export interface TableSeatView {
  readonly seatId: string;
  readonly dynastyId: string;
  readonly memberId: string;
  readonly isHuman: boolean;
  /** Visible only for seats of the viewer's own house; `null` otherwise. */
  readonly pocketGold: number | null;
}

type CaravanManifest = Pick<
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
  readonly townId: "kronburg";
  readonly viewerDynastyId: string | null;
  readonly viewerSeatId: string | null;
  readonly viewerMemberId: string | null;
  readonly tableSeats: readonly TableSeatView[];
  readonly minute: number;
  readonly pace: WorldPace;
  readonly townTreasuryGold: number;
  readonly dynasties: readonly DynastyView[];
  readonly workshops: readonly Workshop[];
  readonly market: TownMarketState;
  readonly caravans: readonly CaravanView[];
  readonly customers: readonly TownCustomer[];
  readonly pacts: readonly Pact[];
  /** ONLY proposals where the viewer's house is proposer or target; empty for spectators. */
  readonly marriageProposals: readonly MarriageProposal[];
  readonly recentSales: readonly WorldSaleEvent[];
  readonly revealedDisaster: UnrevealedDisaster | null;
  readonly yearTheme: YearThemeId;
  readonly relations: readonly HouseRelation[];
  readonly coalitions: GuildCoalitions;
}

function viewVec(v: Vec2): Vec2 {
  return { x: v.x, y: v.y };
}

function viewMember(mem: DynastyMember): DynastyMember {
  return {
    id: mem.id,
    name: mem.name,
    sex: mem.sex,
    ageYears: mem.ageYears,
    role: mem.role,
    traits: [...mem.traits],
    isHead: mem.isHead,
    guild: mem.guild,
    guildRank: mem.guildRank,
    tradeXp: mem.tradeXp,
    health: mem.health,
    energy: mem.energy,
    maxEnergy: mem.maxEnergy,
    conditions: mem.conditions.map((c) => ({ id: c.id, appliedAtMinute: c.appliedAtMinute, expiresAtMinute: c.expiresAtMinute })),
    ...(mem.assignedWorkshopId !== undefined ? { assignedWorkshopId: mem.assignedWorkshopId } : {}),
    ...(mem.spouseMemberId !== undefined ? { spouseMemberId: mem.spouseMemberId } : {}),
    ...(mem.parentIds !== undefined ? { parentIds: [...mem.parentIds] } : {}),
  };
}

function viewAncestor(r: AncestorRecord): AncestorRecord {
  return {
    id: r.id,
    name: r.name,
    sex: r.sex,
    diedAtYear: r.diedAtYear,
    ageAtDeath: r.ageAtDeath,
    role: r.role,
    guild: r.guild,
    guildRank: r.guildRank,
    traits: [...r.traits],
    wasHead: r.wasHead,
  };
}

/** Copies only known goods. */
function viewGoods(goods: MerchantStock): MerchantStock {
  return Object.fromEntries(GOOD_IDS.filter((g) => Object.hasOwn(goods, g)).map((g) => [g, goods[g]]));
}

function viewTask(t: ActiveTask): ActiveTask {
  return {
    id: t.id,
    kind: t.kind,
    ...(t.targetWorkshopId !== undefined ? { targetWorkshopId: t.targetWorkshopId } : {}),
    ...(t.targetGuild !== undefined ? { targetGuild: t.targetGuild } : {}),
    startMinute: t.startMinute,
    endMinute: t.endMinute,
    durationMinutes: t.durationMinutes,
    escrowGold: t.escrowGold,
    escrowRaw: t.escrowRaw,
    ...(t.paidFromSeatId !== undefined ? { paidFromSeatId: t.paidFromSeatId } : {}),
  };
}

function viewPawn(p: HeroPawn, own: boolean): HeroPawnView {
  return {
    memberId: p.memberId,
    position: viewVec(p.position),
    travel: p.travel,
    activeTask: own && p.activeTask ? viewTask(p.activeTask) : null,
    busyWith: p.activeTask ? p.activeTask.kind : null,
  };
}

function viewAction(a: HouseVoteAction): HouseVoteAction {
  switch (a.kind) {
    case "foundWorkshop":
      return { kind: a.kind, plotId: a.plotId, workshopKind: a.workshopKind };
    case "equipSlot":
      return { kind: a.kind, workshopId: a.workshopId, slotIndex: a.slotIndex, optionId: a.optionId };
    case "breakPact":
      return { kind: a.kind, pactId: a.pactId };
    case "upgradeHome":
      return { kind: a.kind, targetLevel: a.targetLevel };
    case "buildHomeRoom":
      return { kind: a.kind, roomId: a.roomId };
    case "dispatchCaravan":
      return {
        kind: a.kind,
        tradingHouseId: a.tradingHouseId,
        cityId: a.cityId,
        cargoGood: a.cargoGood,
        units: a.units,
        armedGuard: a.armedGuard,
      };
    case "treasurySpend":
      return { kind: a.kind, amountGold: a.amountGold, reason: a.reason };
    case "electHouseHead":
      return { kind: a.kind, memberId: a.memberId };
    case "proposeMarriage":
      return {
        kind: a.kind,
        targetDynastyId: a.targetDynastyId,
        proposerMemberId: a.proposerMemberId,
        targetMemberId: a.targetMemberId,
        receivingDynastyId: a.receivingDynastyId,
        dowryGold: a.dowryGold,
      };
    case "acceptMarriage":
      return { kind: a.kind, proposalId: a.proposalId };
    case "adoptTradition":
      return { kind: a.kind, traditionId: a.traditionId };
    case "buildHomesteadYard":
      return { kind: a.kind, upgradeId: a.upgradeId };
    case "relocateManor":
      return { kind: a.kind, plotId: a.plotId };
  }
}

function viewVote(v: HouseVoteProposal): HouseVoteProposal {
  return {
    id: v.id,
    proposerMemberId: v.proposerMemberId,
    action: viewAction(v.action),
    escrowGold: v.escrowGold,
    createdAtMinute: v.createdAtMinute,
    expiresAtMinute: v.expiresAtMinute,
    yesMemberIds: [...v.yesMemberIds],
    noMemberIds: [...v.noMemberIds],
  };
}

function viewDynasty(d: Dynasty, viewerDynastyId: string | null): DynastyView {
  const own = viewerDynastyId !== null && d.id === viewerDynastyId;
  return {
    id: d.id,
    houseName: d.houseName,
    heraldry: { primaryHex: d.heraldry.primaryHex, accentHex: d.heraldry.accentHex, sigil: d.heraldry.sigil },
    origin: d.origin,
    manorPlotId: d.manorPlotId,
    homestead: {
      level: d.homestead.level,
      rooms: d.homestead.rooms.map((r) => ({ id: r.id, tier: r.tier })),
      homeCondition: d.homestead.homeCondition,
      winterCellarStocked: d.homestead.winterCellarStocked,
      yardUpgrades: [...d.homestead.yardUpgrades],
      leasedPlotIds: [...d.homestead.leasedPlotIds],
    },
    gold: d.gold,
    renown: d.renown,
    servicePoints: d.servicePoints,
    civicRank: d.civicRank,
    guildmarkRank: d.guildmarkRank,
    guildmarkHonor: d.guildmarkHonor,
    seasonalOrders: own
      ? d.seasonalOrders.map((o) => ({ goodId: o.goodId, buySeason: o.buySeason, sellSeason: o.sellSeason, targetUnits: o.targetUnits }))
      : null,
    merchantStock: own ? viewGoods(d.merchantStock) : null,
    cellarBatches: own
      ? d.cellarBatches.map((b) => ({
          id: b.id,
          goodId: b.goodId,
          units: b.units,
          laidAtMinute: b.laidAtMinute,
          targetSeasons: b.targetSeasons,
          maturedSeasons: b.maturedSeasons,
        }))
      : null,
    ...(d.lastFreeCompanySeason !== undefined ? { lastFreeCompanySeason: d.lastFreeCompanySeason } : {}),
    traditions: [...d.traditions],
    members: d.members.map(viewMember),
    ancestors: d.ancestors.map(viewAncestor),
    heirlooms: [...d.heirlooms],
    hero: viewPawn(d.hero, own),
    pawns: d.pawns.map((p) => viewPawn(p, own)),
    houseVotes: own ? d.houseVotes.map(viewVote) : null,
    isBot: d.isBot,
    isViewer: own,
    ownSecretBag: own
      ? {
          smuggledGoods: d.secretBag.smuggledGoods,
          secretPlotTargetId: d.secretBag.secretPlotTargetId,
          nightStamina: d.secretBag.nightStamina,
        }
      : null,
  };
}

function viewWorkshop(w: Workshop): Workshop {
  return {
    id: w.id,
    plotId: w.plotId,
    kind: w.kind,
    ownerDynastyId: w.ownerDynastyId,
    name: { uk: w.name.uk, en: w.name.en },
    slots: [w.slots[0], w.slots[1], w.slots[2], w.slots[3]],
    policy: w.policy,
    priceGold: w.priceGold,
    rawStock: w.rawStock,
    maxRawStock: w.maxRawStock,
    finishedStock: w.finishedStock,
    maxFinishedStock: w.maxFinishedStock,
    progressMinutes: w.progressMinutes,
    wear: w.wear,
    visualState: w.visualState,
    lastSaleMinute: w.lastSaleMinute,
    lastSaleAmountGold: w.lastSaleAmountGold,
  };
}

function viewCaravan(c: CaravanExpedition, viewerDynastyId: string | null): CaravanView {
  return {
    id: c.id,
    ownerDynastyId: c.ownerDynastyId,
    tradingHouseId: c.tradingHouseId,
    phase: c.phase,
    position: viewVec(c.position),
    travel: c.travel,
    armedGuard: c.armedGuard,
    ownManifest:
      c.ownerDynastyId === viewerDynastyId
        ? {
            cityId: c.cityId,
            cargoGood: c.cargoGood,
            units: c.units,
            payoutEscrowGold: c.payoutEscrowGold,
            tollEscrowGold: c.tollEscrowGold,
            abroadRemainingMinutes: c.abroadRemainingMinutes,
            ambushed: c.ambushed,
          }
        : null,
  };
}

function viewCustomer(c: TownCustomer): TownCustomer {
  return {
    id: c.id,
    name: c.name,
    stratum: c.stratum,
    homePlotId: c.homePlotId,
    purseGold: c.purseGold,
    position: viewVec(c.position),
    travel: c.travel,
    targetWorkshopId: c.targetWorkshopId,
    state: c.state,
    cooldownUntilMinute: c.cooldownUntilMinute,
  };
}

function viewRelation(r: HouseRelation): HouseRelation {
  return {
    houseAId: r.houseAId,
    houseBId: r.houseBId,
    trust: r.trust,
    memories: r.memories.map((x) => ({ kind: x.kind, delta: x.delta, minute: x.minute })),
  };
}

function viewCoalition(c: GuildCoalitionState): GuildCoalitionState {
  const votes: Record<string, string> = {};
  for (const voter of Object.keys(c.votes)) {
    if (Object.hasOwn(c.votes, voter) && isSafeKey(voter)) votes[voter] = c.votes[voter];
  }
  return { guildId: c.guildId, aldermanDynastyId: c.aldermanDynastyId, statute: c.statute, votes };
}

function viewCoalitions(cs: GuildCoalitions): GuildCoalitions {
  const out = {} as Record<GuildId, GuildCoalitionState>;
  for (const g of GUILD_IDS) if (Object.hasOwn(cs, g)) out[g] = viewCoalition(cs[g]);
  return out;
}

function viewPact(p: Pact): Pact {
  return {
    id: p.id,
    title: { uk: p.title.uk, en: p.title.en },
    partyADynastyId: p.partyADynastyId,
    partyBDynastyId: p.partyBDynastyId,
    terms: { uk: p.terms.uk, en: p.terms.en },
    status: p.status,
    sealedAtMinute: p.sealedAtMinute,
    ...(p.brokenByDynastyId !== undefined ? { brokenByDynastyId: p.brokenByDynastyId } : {}),
    ...(p.brokenAtMinute !== undefined ? { brokenAtMinute: p.brokenAtMinute } : {}),
  };
}

function viewMarriageProposal(mp: MarriageProposal): MarriageProposal {
  return {
    id: mp.id,
    proposerDynastyId: mp.proposerDynastyId,
    targetDynastyId: mp.targetDynastyId,
    proposerMemberId: mp.proposerMemberId,
    targetMemberId: mp.targetMemberId,
    receivingDynastyId: mp.receivingDynastyId,
    dowryGold: mp.dowryGold,
    escrowGold: mp.escrowGold,
    createdAtMinute: mp.createdAtMinute,
    expiresAtMinute: mp.expiresAtMinute,
  };
}

/**
 * Explicit-allowlist projection of the world for one seat or dynasty id (or a spectator when `null`).
 * Co-owners of a house share its secrets; NEVER includes `world.secret`, unrevealed
 * disasters, or rival secret bags / task escrow / house votes / pockets / other houses' marriage proposals.
 */
export function viewFor(world: WorldState, viewerSeatOrDynastyId: string | null): PlayerWorldView {
  const dis = world.unrevealedDisaster;
  const viewer = viewerSeatOrDynastyId === null ? null : resolveActor(world, viewerSeatOrDynastyId);
  const viewerDynastyId = viewer?.dynasty.id ?? null;
  return {
    id: world.id,
    townId: world.townId,
    viewerDynastyId,
    viewerSeatId: viewer?.seat?.seatId ?? null,
    viewerMemberId: viewer?.memberId ?? null,
    tableSeats: world.tableSeats.map((s) => ({
      seatId: s.seatId,
      dynastyId: s.dynastyId,
      memberId: s.memberId,
      isHuman: s.isHuman,
      pocketGold: s.dynastyId === viewerDynastyId ? s.pocketGold : null,
    })),
    minute: world.minute,
    pace: world.pace,
    townTreasuryGold: world.townTreasuryGold,
    dynasties: world.dynasties.map((d) => viewDynasty(d, viewerDynastyId)),
    workshops: world.workshops.map(viewWorkshop),
    market: { stocks: viewGoods(world.market.stocks) as TownMarketState["stocks"] },
    caravans: world.caravans.map((c) => viewCaravan(c, viewerDynastyId)),
    customers: world.customers.map(viewCustomer),
    pacts: world.pacts.map(viewPact),
    marriageProposals:
      viewerDynastyId === null
        ? []
        : world.marriageProposals
            .filter((mp) => mp.proposerDynastyId === viewerDynastyId || mp.targetDynastyId === viewerDynastyId)
            .map(viewMarriageProposal),
    recentSales: world.recentSales.map((s) => ({
      id: s.id,
      minute: s.minute,
      workshopId: s.workshopId,
      buyerId: s.buyerId,
      stratum: s.stratum,
      goldPaid: s.goldPaid,
    })),
    revealedDisaster: dis.revealed
      ? {
          id: dis.id,
          season: dis.season,
          kind: dis.kind,
          targetDistrict: dis.targetDistrict,
          strikeMinute: dis.strikeMinute,
          revealed: true,
        }
      : null,
    yearTheme: world.yearTheme,
    relations: world.relations.map(viewRelation),
    coalitions: viewCoalitions(world.coalitions),
  };
}
