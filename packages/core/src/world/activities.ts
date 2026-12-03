import { addCondition, cureAtClinic, hasCondition, MAX_HEALTH } from "../dynasty/health";
import { sealPhysicianEvidence } from "../politics/court";
import { hasVendetta } from "../politics/syndicateIds";
import { HEIRLOOM_BONUS, hasHeirloom } from "../dynasty/heirlooms";
import { mentorPupil, teachYouth } from "../dynasty/mentorship";
import { restAtHome, roomTier, studyTradeXp, supAtHome, WARM_HEARTH_HEAL } from "../dynasty/homestead";
import { CIVIC_PILLAR_RENOWN } from "../economy/freeCompany";
import { PILGRIM_PRAYER_RENOWN } from "./yearThemes";
import type { DynastyMember } from "../dynasty/traits";
import { grantServicePoints, isFreeHouse } from "../economy/freeman";
import { gainHonor, sealSignatureWare } from "../economy/guildmark";
import { GUILD_ADULT_AGE, GUILD_RANK_DEFS, type GuildId, type GuildRank } from "../economy/guilds";
import { consumeMerchantStock, stockCount } from "../economy/market";
import { computeWorkshopMetrics, type Workshop } from "../economy/workshops";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "../politics/diplomacy";
import { pointInPolygon } from "../nav/polygon";
import { dist } from "../nav/spline";
import type { Vec2 } from "../nav/types";
import { byId } from "../rng/prng";
import { MINUTES_PER_DAY } from "../time/clock";
import { getTownGraph, type TownId } from "../towns/registry";
import { plotDoorway } from "./create";
import { maybeSpawnOutskirtsEncounter } from "./encounters";
import { RECENT_SALES_CAP, type ActiveTask, type ActivityKind, type Dynasty, type WorldState } from "./types";

export const ACTIVITY_REACH_PX = 160;
/** Wider reach for the open-air trades on the outskirts. */
export const OUTSKIRTS_REACH_PX = 180;
export const PARLOUR_SUPPER_GOLD = 6;
export const SPICED_FEAST_RENOWN = 3;
export const SPICED_FEAST_HEAL = 10;
export const THERIAC_BONUS_HEALTH = 25;
export const THERIAC_APOTHECARY_HONOR = 4;

export interface ActivityDefinition {
  readonly kind: ActivityKind;
  readonly durationMinutes: number;
  readonly energyCost: number;
  /** For `guild_exam` the real fee depends on the next rank; this is the first one. */
  readonly escrowGold: number;
}

function activity(kind: ActivityKind, durationMinutes: number, energyCost: number, escrowGold: number): ActivityDefinition {
  return { kind, durationMinutes, energyCost, escrowGold };
}

export const ACTIVITY_DEFS: Readonly<Record<ActivityKind, ActivityDefinition>> = {
  hired_shift: activity("hired_shift", 120, 1, 0),
  town_errand: activity("town_errand", 90, 1, 0),
  watch_patrol: activity("watch_patrol", 120, 1, 0),
  forage_herbs: activity("forage_herbs", 90, 1, 0),
  woodcut_fuel: activity("woodcut_fuel", 100, 1, 0),
  river_fish: activity("river_fish", 90, 1, 0),
  guild_schooling: activity("guild_schooling", 240, 2, 90),
  guild_exam: activity("guild_exam", 120, 1, GUILD_RANK_DEFS[1].examCostGold),
  visit_physician: activity("visit_physician", 60, 0, 14),
  cathedral_prayer: activity("cathedral_prayer", 60, 1, 4),
  tavern_toast: activity("tavern_toast", 75, 1, 10),
  square_speech: activity("square_speech", 75, 1, 5),
  home_rest: activity("home_rest", 90, 0, 0),
  /** A parlour lowers the real price to `PARLOUR_SUPPER_GOLD`. */
  family_supper: activity("family_supper", 75, 0, 10),
  mentor_heir: activity("mentor_heir", 120, 1, 0),
};


export function isActivityKind(kind: string): kind is ActivityKind {
  return Object.hasOwn(ACTIVITY_DEFS, kind);
}

const near = (townId: TownId, pos: Vec2, plotId: string, reach = ACTIVITY_REACH_PX) =>
  dist(pos, plotDoorway(plotId, townId)) <= reach;
const inPlaza = (townId: TownId, pos: Vec2, plazaId: string) =>
  getTownGraph(townId).plazas.some((p) => p.id === plazaId && pointInPolygon(pos, p.polygon));
const nearSpline = (townId: TownId, pos: Vec2, splineId: string, reach: number) =>
  getTownGraph(townId).splines.some((s) => s.id === splineId && s.controlPoints.some((c) => dist(pos, c) <= reach));

/** Where the pawn must stand, for activities tied to fixed places. */
const PLACES: Partial<Record<ActivityKind, (townId: TownId, pos: Vec2) => boolean>> = {
  town_errand: (t, p) => near(t, p, "plot_magistrat"),
  watch_patrol: (t, p) => near(t, p, "plot_magistrat") || inPlaza(t, p, "plaza_market"),
  forage_herbs: (t, p) => near(t, p, "plot_east_pasture", OUTSKIRTS_REACH_PX) || near(t, p, "ws_vacant_valley", OUTSKIRTS_REACH_PX),
  woodcut_fuel: (t, p) => near(t, p, "plot_ne_mine", OUTSKIRTS_REACH_PX) || near(t, p, "ws_south_farmstead", OUTSKIRTS_REACH_PX),
  river_fish: (t, p) => near(t, p, "plot_wharf_store", OUTSKIRTS_REACH_PX) || nearSpline(t, p, "sp_east_ford", OUTSKIRTS_REACH_PX),
  guild_schooling: (t, p) => near(t, p, "plot_guildhall"),
  guild_exam: (t, p) => near(t, p, "plot_guildhall"),
  cathedral_prayer: (t, p) => near(t, p, "plot_cathedral"),
  tavern_toast: (t, p) => near(t, p, "plot_crossroads_inn"),
  square_speech: (t, p) => near(t, p, "plot_magistrat") || inPlaza(t, p, "plaza_upper"),
};

/** What planning reads; a `PlayerWorldView` satisfies it, so the UI shows the rules the host enforces. */
export interface ActivityWorld {
  readonly townId?: TownId;
  readonly workshops: WorldState["workshops"];
  readonly dynasties: readonly (Pick<Dynasty, "id" | "manorPlotId" | "homestead"> & {
    readonly members: readonly Pick<DynastyMember, "id" | "ageYears">[];
  })[];
  readonly vendettas?: WorldState["vendettas"];
}

export interface ActivityRequest {
  readonly targetWorkshopId?: string;
  readonly targetGuild?: GuildId;
}

export interface ActivityPlan extends ActivityRequest {
  readonly escrowGold: number;
}

/** Validates place, target and eligibility; `null` when the activity cannot start. Ignores gold and energy. */
export function planActivity(
  world: ActivityWorld,
  dynastyId: string,
  member: DynastyMember,
  position: Vec2,
  kind: ActivityKind,
  request: ActivityRequest
): ActivityPlan | null {
  const townId = world.townId ?? "kronburg";
  const { targetWorkshopId, targetGuild } = request;
  if ((targetGuild !== undefined) !== (kind === "guild_schooling")) return null;
  const target = targetWorkshopId === undefined ? undefined : world.workshops.find((w) => w.id === targetWorkshopId);
  if (targetWorkshopId !== undefined && (!target || (kind !== "hired_shift" && kind !== "visit_physician"))) return null;
  const { escrowGold } = ACTIVITY_DEFS[kind];

  if (kind === "hired_shift") {
    if (!target || target.ownerDynastyId === dynastyId || !near(townId, position, target.plotId)) return null;
    if (hasVendetta(world, dynastyId, target.ownerDynastyId)) return null;
    return { escrowGold, targetWorkshopId: target.id };
  }
  if (kind === "visit_physician") {
    if (target && target.kind !== "apothecary") return null;
    const clinic = target ?? world.workshops.find((w) => w.plotId === "ws_upper_apothecary" && w.kind === "apothecary");
    if (!near(townId, position, clinic?.plotId ?? "ws_upper_apothecary")) return null;
    return { escrowGold, ...(clinic ? { targetWorkshopId: clinic.id } : {}) };
  }
  if (kind === "home_rest" || kind === "family_supper") {
    if (kind === "home_rest" && hasCondition(member, "rested")) return null;
    const dyn = world.dynasties.find((d) => d.id === dynastyId);
    if (!dyn || !near(townId, position, dyn.manorPlotId)) return null;
    const hosted = kind === "family_supper" && roomTier(dyn.homestead, "parlour") > 0;
    return { escrowGold: hosted ? PARLOUR_SUPPER_GOLD : escrowGold };
  }
  if (kind === "mentor_heir") {
    const dyn = world.dynasties.find((d) => d.id === dynastyId);
    if (member.ageYears < GUILD_ADULT_AGE || !dyn || !near(townId, position, dyn.manorPlotId)) return null;
    return mentorPupil(dyn.members) ? { escrowGold } : null;
  }
  if (!PLACES[kind]?.(townId, position)) return null;

  if (kind === "guild_schooling") {
    if (member.ageYears < GUILD_ADULT_AGE || (member.guild === targetGuild && member.guildRank >= 1)) return null;
    return { escrowGold, targetGuild };
  }
  if (kind === "guild_exam") {
    if (member.ageYears < GUILD_ADULT_AGE || member.guild === null || member.guildRank >= 3) return null;
    const next = GUILD_RANK_DEFS[(member.guildRank + 1) as GuildRank];
    if (member.tradeXp < next.requiredTradeXp) return null;
    return { escrowGold: next.examCostGold };
  }
  return { escrowGold };
}

function patchDynasty(world: WorldState, id: string, change: (d: Dynasty) => Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === id ? change(d) : d)) };
}

function patchMember(world: WorldState, dynastyId: string, memberId: string, change: (m: DynastyMember) => DynastyMember): WorldState {
  return patchDynasty(world, dynastyId, (d) => ({ ...d, members: d.members.map((x) => (x.id === memberId ? change(x) : x)) }));
}

function patchWorkshop(world: WorldState, id: string, change: (w: Workshop) => Workshop): WorldState {
  return { ...world, workshops: world.workshops.map((w) => (w.id === id ? change(w) : w)) };
}

const addGold = (world: WorldState, id: string, amount: number) =>
  patchDynasty(world, id, (d) => ({ ...d, gold: d.gold + amount }));
const addRenown = (world: WorldState, id: string, amount: number) =>
  patchDynasty(world, id, (d) => ({ ...d, renown: d.renown + amount }));

/** The Banner of the Free Commons adds to civic pay (still from the treasury). */
const bannerBonus = (dyn: Dynasty) => (hasHeirloom(dyn, "free_banner") ? HEIRLOOM_BONUS.bannerCivicGold : 0);

/** Municipal pay, capped by what the treasury holds. */
function payFromTreasury(world: WorldState, dynastyId: string, wanted: number): WorldState {
  const paid = Math.min(world.townTreasuryGold, wanted);
  return addGold({ ...world, townTreasuryGold: world.townTreasuryGold - paid }, dynastyId, paid);
}

const toTreasury = (world: WorldState, amount: number): WorldState => ({
  ...world,
  townTreasuryGold: world.townTreasuryGold + amount,
});

function completeShift(world: WorldState, dynastyId: string, memberId: string, task: ActiveTask): WorldState {
  const yard = world.workshops.find((w) => w.id === task.targetWorkshopId);
  const owner = yard && world.dynasties.find((d) => d.id === yard.ownerDynastyId);
  if (!yard || !owner || owner.id === dynastyId) return world;
  const worker = world.dynasties.find((d) => d.id === dynastyId)!;
  const wage = 14 + (isFreeHouse(world, dynastyId) ? 4 + worker.civicRank * 2 : 0);
  // The owner pays in full or not at all; otherwise the town subsidizes the contract.
  let out =
    owner.gold >= wage
      ? addGold(addGold(world, owner.id, -wage), dynastyId, wage)
      : payFromTreasury(world, dynastyId, wage);
  const batch = computeWorkshopMetrics(yard, owner, world.townId).batchMinutes;
  out = patchWorkshop(out, yard.id, (w) => ({ ...w, progressMinutes: w.progressMinutes + batch * 0.5 }));
  const xp = studyTradeXp(worker.homestead, 35);
  return patchMember(out, dynastyId, memberId, (x) => ({ ...x, tradeXp: x.tradeXp + xp }));
}

/** The apothecary owner takes the fee (spending a remedy when stocked); mountain_root brews Theriac. */
function completePhysician(world: WorldState, dynastyId: string, memberId: string, task: ActiveTask): WorldState {
  const fee = task.escrowGold;
  const clinic0 = world.workshops.find((w) => w.id === task.targetWorkshopId && w.kind === "apothecary");
  const clinicOwner0 = clinic0 ? world.dynasties.find((d) => d.id === clinic0.ownerDynastyId) : undefined;
  const clinicHasRoot = !!clinicOwner0 && stockCount(clinicOwner0.merchantStock, "mountain_root") >= 1;
  const patientHouse0 = world.dynasties.find((d) => d.id === dynastyId);
  const ownHasRoot = !clinicHasRoot && !!patientHouse0 && stockCount(patientHouse0.merchantStock, "mountain_root") >= 1;
  const theriac = clinicHasRoot || ownHasRoot;
  const physician = (!!clinic0 && clinic0.finishedStock >= 1 && !!clinicOwner0) || theriac;
  const wasPoisoned = world.dynasties.some((d) => d.id === dynastyId && d.members.some((x) => x.id === memberId && hasCondition(x, "poisoned")));
  let cured = patchMember(world, dynastyId, memberId, (x) => {
    const clean = cureAtClinic(x, ["illness", "injury"], physician);
    return { ...clean, health: Math.min(MAX_HEALTH, clean.health + 35 + (theriac ? THERIAC_BONUS_HEALTH : 0)) };
  });
  if (clinicHasRoot && clinicOwner0) {
    cured = patchDynasty(cured, clinicOwner0.id, (d) =>
      gainHonor({ ...d, merchantStock: consumeMerchantStock(d.merchantStock, "mountain_root", 1) }, THERIAC_APOTHECARY_HONOR, cured.workshops)
    );
  } else if (ownHasRoot) {
    cured = patchDynasty(cured, dynastyId, (d) => ({ ...d, merchantStock: consumeMerchantStock(d.merchantStock, "mountain_root", 1) }));
  }
  if (physician && wasPoisoned) cured = sealPhysicianEvidence(cured, dynastyId, memberId);
  const clinic = cured.workshops.find((w) => w.id === task.targetWorkshopId && w.kind === "apothecary");
  if (!clinic || !cured.dynasties.some((d) => d.id === clinic.ownerDynastyId)) return toTreasury(cured, fee);
  const paid = addGold(cured, clinic.ownerDynastyId, fee);
  if (clinic.finishedStock < 1) return paid;
  const sold = patchWorkshop(paid, clinic.id, (w) => ({
    ...w,
    finishedStock: w.finishedStock - 1,
    lastSaleMinute: world.minute,
    lastSaleAmountGold: fee,
  }));
  // Patients are not townsfolk customers; "burghers" fills the required stratum.
  const sale = { id: `heal:${world.minute}:${memberId}`, minute: world.minute, workshopId: clinic.id, buyerId: memberId, stratum: "burghers" as const, goldPaid: fee };
  return { ...sold, recentSales: [...sold.recentSales, sale].slice(-RECENT_SALES_CAP) };
}

/**
 * Commits a finished activity. The caller has already cleared the task, so every
 * branch with `task.escrowGold > 0` must route it to exactly one wallet.
 */
export function completeActivity(
  world: WorldState,
  dynastyId: string,
  memberId: string,
  task: ActiveTask,
  kind: ActivityKind
): WorldState {
  const dyn = world.dynasties.find((d) => d.id === dynastyId)!;
  const member = dyn.members.find((x) => x.id === memberId)!;
  const fee = task.escrowGold;
  const rank = dyn.civicRank;
  const serve = (w: WorldState, points: number) => grantServicePoints(w, dynastyId, points);
  const pillar = dyn.traditions.includes("civic_pillar") ? CIVIC_PILLAR_RENOWN : 0;
  const hearth = dyn.traditions.includes("warm_hearth") ? WARM_HEARTH_HEAL : 0;
  const boon = (w: WorldState, id: "blessed" | "cherished") =>
    patchMember(w, dynastyId, memberId, (x) => addCondition(x, id, w.minute, MINUTES_PER_DAY));

  switch (kind) {
    case "hired_shift": {
      const owner = world.workshops.find((w) => w.id === task.targetWorkshopId)?.ownerDynastyId;
      const done = completeShift(toTreasury(world, fee), dynastyId, memberId, task);
      return owner ? recordDiplomacy(done, dynastyId, owner, "hired_help", DIPLOMACY_DELTAS.hired_help) : done;
    }
    case "town_errand": {
      const bonus = (isFreeHouse(world, dynastyId) ? 2 : 0) + pillar;
      return addRenown(serve(payFromTreasury(world, dynastyId, 14 + rank * 3 + bannerBonus(dyn)), 15), dynastyId, bonus);
    }
    case "watch_patrol":
      return addRenown(serve(payFromTreasury(world, dynastyId, 18 + rank * 4 + bannerBonus(dyn)), 18), dynastyId, 2 + pillar);
    case "forage_herbs": {
      const shop = world.workshops.filter((w) => w.kind === "apothecary" && w.rawStock < w.maxRawStock).sort(byId)[0];
      const stocked = shop ? patchWorkshop(world, shop.id, (w) => ({ ...w, rawStock: w.rawStock + 1 })) : world;
      return maybeSpawnOutskirtsEncounter(serve(payFromTreasury(stocked, dynastyId, 13), 8), dynastyId, memberId, kind);
    }
    case "woodcut_fuel":
      return maybeSpawnOutskirtsEncounter(serve(payFromTreasury(world, dynastyId, 14), 8), dynastyId, memberId, kind);
    case "river_fish":
      return maybeSpawnOutskirtsEncounter(serve(payFromTreasury(world, dynastyId, 12), 6), dynastyId, memberId, kind);
    case "guild_schooling":
      return patchMember(toTreasury(world, fee), dynastyId, memberId, (x) => ({
        ...x,
        guild: task.targetGuild ?? x.guild,
        guildRank: 1,
        tradeXp: x.tradeXp + studyTradeXp(dyn.homestead, Math.max(0, GUILD_RANK_DEFS[1].requiredTradeXp - x.tradeXp)),
      }));
    case "guild_exam": {
      const guildRank = Math.min(3, member.guildRank + 1) as GuildRank;
      const promoted = patchMember(toTreasury(world, fee), dynastyId, memberId, (x) => ({ ...x, guildRank }));
      const sealed = patchDynasty(promoted, dynastyId, (d) => sealSignatureWare(d, promoted.workshops));
      return addRenown(sealed, dynastyId, 5);
    }
    case "visit_physician":
      return completePhysician(world, dynastyId, memberId, task);
    case "cathedral_prayer":
      return addRenown(boon(toTreasury(world, fee), "blessed"), dynastyId, 2 + (world.yearTheme === "pilgrim_jubilee" ? PILGRIM_PRAYER_RENOWN : 0));
    case "tavern_toast": {
      const inn = world.workshops.find((w) => w.plotId === "plot_crossroads_inn" && w.kind === "tavern");
      const paid =
        inn && world.dynasties.some((d) => d.id === inn.ownerDynastyId)
          ? addGold(world, inn.ownerDynastyId, fee)
          : toTreasury(world, fee);
      const spiced = stockCount(dyn.merchantStock, "spices") >= 1;
      const used = spiced
        ? patchDynasty(paid, dynastyId, (d) => ({ ...d, merchantStock: consumeMerchantStock(d.merchantStock, "spices", 1) }))
        : paid;
      return serve(addRenown(boon(used, "cherished"), dynastyId, 3 + (spiced ? SPICED_FEAST_RENOWN : 0)), 8 + (spiced ? 6 : 0));
    }
    case "home_rest":
      return patchMember(world, dynastyId, memberId, (x) =>
        restAtHome(x, dyn.homestead, world.minute, (hasHeirloom(dyn, "herbal_codex") ? HEIRLOOM_BONUS.codexRestHeal : 0) + hearth)
      );
    case "family_supper": {
      const spiced = stockCount(dyn.merchantStock, "spices") >= 1;
      return patchDynasty(toTreasury(world, fee), dynastyId, (d) => ({
        ...d,
        renown: d.renown + (spiced ? SPICED_FEAST_RENOWN : 0),
        merchantStock: spiced ? consumeMerchantStock(d.merchantStock, "spices", 1) : d.merchantStock,
        members: d.members.map((x) => supAtHome(x, d.homestead, world.minute, hearth + (spiced ? SPICED_FEAST_HEAL : 0))),
      }));
    }
    case "mentor_heir":
      return patchDynasty(world, dynastyId, (d) => teachYouth(d, member, world.secret, world.minute));
    case "square_speech": {
      const renown = member.traits.includes("sharp_tongue") ? 6 : 4;
      return serve(addRenown(toTreasury(world, fee), dynastyId, renown), 12);
    }
  }
}
