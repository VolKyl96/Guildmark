/** Pure view → visual mappings; no pixi.js, so they run in Node tests. */
import {
  CONDITION_DEFS,
  getSlotOptionById,
  MASTER_SLOT_INDEX,
  minuteOfDay,
  type ActiveCondition,
  type DynastyView,
  type HeroPawnView,
  type PlayerWorldView,
  type YardPropStyle,
} from "@guildmark/core";

export type PawnMark = "self" | "partner" | "none";
export type ConditionBadge = "affliction" | "fatigue" | "boon";

const SUPPER_FROM_MINUTE = 18 * 60;
const SUPPER_UNTIL_MINUTE = 22 * 60;

/** The viewer's own house and the street pawn of their seat (the head's when unseated). */
export function viewerPawnOf(view: PlayerWorldView): { readonly dynasty: DynastyView; readonly pawn: HeroPawnView } | null {
  const dynasty = view.dynasties.find((d) => d.isViewer);
  if (!dynasty) return null;
  const memberId = view.viewerMemberId ?? dynasty.hero.memberId;
  return { dynasty, pawn: dynasty.pawns.find((p) => p.memberId === memberId) ?? dynasty.hero };
}

export function pawnMark(view: PlayerWorldView, dynasty: DynastyView, pawn: HeroPawnView): PawnMark {
  if (!dynasty.isViewer) return "none";
  return pawn.memberId === (view.viewerMemberId ?? dynasty.hero.memberId) ? "self" : "partner";
}

/** The most urgent condition category wins the single overhead badge. */
export function conditionBadge(conditions: readonly ActiveCondition[]): ConditionBadge | null {
  const has = new Set(conditions.map((c) => CONDITION_DEFS[c.id].category));
  if (has.has("illness") || has.has("injury")) return "affliction";
  if (has.has("fatigue")) return "fatigue";
  return has.has("boon") ? "boon" : null;
}

export function isHearthSmoking(house: DynastyView, worldMinute: number): boolean {
  const now = minuteOfDay(worldMinute);
  return (
    house.homestead.winterCellarStocked ||
    (now >= SUPPER_FROM_MINUTE && now < SUPPER_UNTIL_MINUTE) ||
    house.pawns.some((p) => p.busyWith === "family_supper")
  );
}

/** How an installed option is drawn; an unknown id in the master slot still earns the crest. */
export function slotPropStyle(optionId: string, slotIndex: number): YardPropStyle | null {
  return getSlotOptionById(optionId)?.propStyle ?? (slotIndex === MASTER_SLOT_INDEX ? "master_crest" : null);
}
