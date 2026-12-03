/** Pure rules the windows share: who is being commanded, what a plot opens, why a deed is unavailable. */
import {
  ACTIVITY_DEFS,
  getTownGraph,
  GUILD_ADULT_AGE,
  GUILD_RANK_DEFS,
  hasCondition,
  mentorPupil,
  PARLOUR_SUPPER_GOLD,
  planActivity,
  roomTier,
  t,
  type ActivityKind,
  type DynastyMember,
  type DynastyView,
  type GuildId,
  type GuildRank,
  type HeroPawnView,
  type Locale,
  type PlayerWorldView,
  type TownId,
  type WorkshopKind,
} from "@guildmark/core";
import { viewerOf } from "./selectors";

/** The house's seats that live players hold (or are reserved for them). */
export function humanSeatsOf(view: PlayerWorldView, dynastyId: string) {
  return view.tableSeats.filter((s) => s.dynastyId === dynastyId && s.isHuman);
}

export interface ActiveKinsman {
  readonly me: DynastyView;
  readonly member: DynastyMember;
  readonly pawn: HeroPawnView;
  /** A lone player may command any adult; co-owners only their own. */
  readonly solo: boolean;
}

export function activeKinsman(view: PlayerWorldView, selectedMemberId: string | null): ActiveKinsman | null {
  const me = viewerOf(view);
  if (!me) return null;
  const solo = humanSeatsOf(view, me.id).length <= 1;
  const own = view.viewerMemberId ?? me.hero.memberId;
  const picked = solo ? me.pawns.find((p) => p.memberId === selectedMemberId) : undefined;
  const pawn = picked ?? me.pawns.find((p) => p.memberId === own);
  const member = me.members.find((x) => x.id === pawn?.memberId);
  return pawn && member ? { me, member, pawn, solo } : null;
}

/** The member's seat pocket when it covers the whole cost, else the house chest (the host's rule). */
export function canPay(view: PlayerWorldView, me: DynastyView, memberId: string, cost: number): boolean {
  const pocket = view.tableSeats.find((s) => s.dynastyId === me.id && s.memberId === memberId)?.pocketGold ?? 0;
  return pocket >= cost || me.gold >= cost;
}

/** Personal deeds offered at a town plot. */
export const PLOT_ACTIVITIES: Readonly<Record<string, readonly ActivityKind[]>> = {
  plot_guildhall: ["guild_schooling", "guild_exam"],
  plot_magistrat: ["town_errand", "watch_patrol", "square_speech"],
  plot_customs_quay: ["town_errand", "watch_patrol"],
  plot_cathedral: ["cathedral_prayer"],
  plot_wharf_store: ["river_fish"],
  plot_east_pasture: ["forage_herbs"],
  ws_vacant_valley: ["forage_herbs"],
  plot_ne_mine: ["woodcut_fuel"],
  ws_south_farmstead: ["woodcut_fuel"],
  plot_crossroads_inn: ["tavern_toast"],
  ws_upper_apothecary: ["visit_physician"],
};

/** Workshop kinds a vacant plot accepts; empty when nothing may be built there. */
export function buildableKinds(plotId: string, allKinds: readonly WorkshopKind[], townId: TownId = "kronburg"): readonly WorkshopKind[] {
  const plot = getTownGraph(townId).plots.find((p) => p.id === plotId);
  if (!plot) return [];
  if (plot.kind === "workshop") return allKinds;
  return plot.defaultWorkshopType ? [plot.defaultWorkshopType] : [];
}

/** A manor plot no house lives in or lets out (the view twin of core `isVacantManor`). */
export function isVacantManor(view: PlayerWorldView, plotId: string): boolean {
  const plot = getTownGraph(view.townId).plots.find((p) => p.id === plotId);
  return (
    plot?.kind === "manor" &&
    !view.dynasties.some((d) => d.manorPlotId === plotId || d.homestead.leasedPlotIds.includes(plotId))
  );
}

export type PlotWindow = "homestead" | "founding" | "landmark";

/** Which window a plot without a selected workshop opens. */
export function plotWindow(view: PlayerWorldView, plotId: string | null): PlotWindow | null {
  if (plotId === null || view.workshops.some((w) => w.plotId === plotId)) return null;
  if (viewerOf(view)?.manorPlotId === plotId) return "homestead";
  const plot = getTownGraph(view.townId).plots.find((p) => p.id === plotId);
  if (!plot) return null;
  if (plot.kind === "manor") return isVacantManor(view, plotId) ? "homestead" : null;
  if (plot.kind === "workshop" || plot.defaultWorkshopType) return "founding";
  return Object.hasOwn(PLOT_ACTIVITIES, plotId) ? "landmark" : null;
}

export interface DeedStatus {
  readonly costGold: number;
  /** `null` when the deed can start now. */
  readonly blocker: string | null;
  readonly away: boolean;
}

export function deedStatus(
  view: PlayerWorldView,
  who: ActiveKinsman,
  kind: ActivityKind,
  request: { readonly targetWorkshopId?: string; readonly targetGuild?: GuildId },
  locale: Locale
): DeedStatus {
  const { me, member, pawn } = who;
  const nextRank = GUILD_RANK_DEFS[Math.min(3, member.guildRank + 1) as GuildRank];
  const hosted = kind === "family_supper" && roomTier(me.homestead, "parlour") > 0;
  const costGold =
    kind === "guild_exam" ? nextRank.examCostGold : hosted ? PARLOUR_SUPPER_GOLD : ACTIVITY_DEFS[kind].escrowGold;
  const need = ACTIVITY_DEFS[kind].energyCost;
  const lessons = kind === "guild_schooling" || kind === "guild_exam";
  const blocked = (blocker: string, away = false): DeedStatus => ({ costGold, blocker, away });

  if (pawn.activeTask) return blocked(t("act.busy", locale));
  if (kind === "home_rest" && hasCondition(member, "rested")) return blocked(t("act.rested", locale));
  if (lessons && member.ageYears < GUILD_ADULT_AGE) return blocked(t("act.child", locale));
  if (kind === "mentor_heir" && mentorPupil(me.members) === null) return blocked(t("act.no_youth", locale));
  if (kind === "guild_schooling" && member.guild === request.targetGuild && member.guildRank >= 1) {
    return blocked(t("act.known", locale));
  }
  if (kind === "guild_exam") {
    if (member.guild === null) return blocked(t("act.no_guild", locale));
    if (member.guildRank >= 3) return blocked(t("act.max_rank", locale));
    if (member.tradeXp < nextRank.requiredTradeXp) {
      return blocked(t("act.xp", locale, { need: nextRank.requiredTradeXp }));
    }
  }
  if (member.energy < need) return blocked(t("act.energy", locale, { need }));
  if (!canPay(view, me, member.id, costGold)) return blocked(t("act.gold", locale, { need: costGold }));
  return planActivity(view, me.id, member, pawn.position, kind, request)
    ? { costGold, blocker: null, away: false }
    : blocked(t("act.away", locale), true);
}
