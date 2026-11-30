import type { DynastyHeraldry, DynastyMember, TraditionId } from "../dynasty/traits";
import type { TownCustomer } from "../economy/customers";
import type { OriginId } from "../economy/guilds";
import type { Workshop } from "../economy/workshops";
import type { TravelState, Vec2 } from "../nav/types";
import type {
  ActiveTask,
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
  /** Full task (with escrow) only for the viewer's own hero. */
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
  readonly gold: number;
  readonly renown: number;
  readonly guildmarkRank: number;
  readonly traditions: readonly TraditionId[];
  readonly members: readonly DynastyMember[];
  readonly hero: HeroPawnView;
  readonly isBot: boolean;
  readonly isViewer: boolean;
  /** Populated ONLY for the viewer's own dynasty; `null` for every rival. */
  readonly ownSecretBag: DynastySecretBag | null;
}

export interface PlayerWorldView {
  readonly id: string;
  readonly townId: "kronburg";
  readonly viewerDynastyId: string | null;
  readonly minute: number;
  readonly pace: WorldPace;
  readonly townTreasuryGold: number;
  readonly dynasties: readonly DynastyView[];
  readonly workshops: readonly Workshop[];
  readonly customers: readonly TownCustomer[];
  readonly pacts: readonly Pact[];
  readonly recentSales: readonly WorldSaleEvent[];
  readonly revealedDisaster: UnrevealedDisaster | null;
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
    ...(mem.assignedWorkshopId !== undefined ? { assignedWorkshopId: mem.assignedWorkshopId } : {}),
  };
}

function viewTask(t: ActiveTask): ActiveTask {
  return {
    id: t.id,
    kind: t.kind,
    ...(t.targetWorkshopId !== undefined ? { targetWorkshopId: t.targetWorkshopId } : {}),
    startMinute: t.startMinute,
    endMinute: t.endMinute,
    durationMinutes: t.durationMinutes,
    escrowGold: t.escrowGold,
    escrowRaw: t.escrowRaw,
  };
}

function viewDynasty(d: Dynasty, viewerDynastyId: string | null): DynastyView {
  const own = viewerDynastyId !== null && d.id === viewerDynastyId;
  const task = d.hero.activeTask;
  return {
    id: d.id,
    houseName: d.houseName,
    heraldry: { primaryHex: d.heraldry.primaryHex, accentHex: d.heraldry.accentHex, sigil: d.heraldry.sigil },
    origin: d.origin,
    manorPlotId: d.manorPlotId,
    gold: d.gold,
    renown: d.renown,
    guildmarkRank: d.guildmarkRank,
    traditions: [...d.traditions],
    members: d.members.map(viewMember),
    hero: {
      memberId: d.hero.memberId,
      position: viewVec(d.hero.position),
      travel: d.hero.travel,
      activeTask: own && task ? viewTask(task) : null,
      busyWith: task ? task.kind : null,
    },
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
    slots: [w.slots[0], w.slots[1], w.slots[2]],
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

/**
 * Explicit-allowlist projection of the world for one viewer (or a spectator when `null`).
 * NEVER includes `world.secret`, unrevealed disasters, or rival secret bags / task escrow.
 */
export function viewFor(world: WorldState, viewerDynastyId: string | null): PlayerWorldView {
  const dis = world.unrevealedDisaster;
  return {
    id: world.id,
    townId: world.townId,
    viewerDynastyId,
    minute: world.minute,
    pace: world.pace,
    townTreasuryGold: world.townTreasuryGold,
    dynasties: world.dynasties.map((d) => viewDynasty(d, viewerDynastyId)),
    workshops: world.workshops.map(viewWorkshop),
    customers: world.customers.map(viewCustomer),
    pacts: world.pacts.map(viewPact),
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
  };
}
