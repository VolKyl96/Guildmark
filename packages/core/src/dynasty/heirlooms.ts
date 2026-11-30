/** House heirlooms: earned by real milestones, kept forever, each with one systemic bonus. Moves no gold. */
import { isFreeHouse } from "../economy/freeman";
import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";
import type { Dynasty, WorldState } from "../world/types";
import { roomTier } from "./homestead";

export const HEIRLOOM_IDS = [
  "first_master_hammer",
  "silver_fair_cup",
  "elder_chain",
  "guildmark_matrix",
  "herbal_codex",
  "free_banner",
] as const;
export type HeirloomId = (typeof HEIRLOOM_IDS)[number];

export interface HeirloomDefinition {
  readonly id: HeirloomId;
  readonly name: Msg;
  readonly desc: Msg;
}

/** Bonus sizes, read by the systems they boost. */
export const HEIRLOOM_BONUS = {
  matrixQuality: 3,
  hammerQuality: 2,
  cupSeasonRenown: 1,
  chainSeasonRenown: 3,
  codexRestHeal: 4,
  bannerCivicGold: 3,
} as const;

export const SILVER_CUP_GOLD = 450;

export const HEIRLOOM_DEFS: Readonly<Record<HeirloomId, HeirloomDefinition>> = {
  first_master_hammer: {
    id: "first_master_hammer",
    name: m("Молот Першого Майстра", "Hammer of the First Master"),
    desc: m(
      "Здобутий, коли родич став майстром ремісничого цеху. +2 до якості клейма ремісничих дворів.",
      "Earned when a kinsman became a master of the craftsmen's guild. +2 quality stamp on craft yards."
    ),
  },
  silver_fair_cup: {
    id: "silver_fair_cup",
    name: m("Срібний Кубок Ярмарку", "Silver Fair Cup"),
    desc: m(
      "Багатий дім із торговим двором чи шинком. +1 слави щосезону.",
      "A wealthy house with a trading house or tavern. +1 renown each season."
    ),
  },
  elder_chain: {
    id: "elder_chain",
    name: m("Ланцюг Старійшини", "Elder's Chain"),
    desc: m(
      "Родина звела Патриціанську Садибу. +3 слави щосезону.",
      "The family raised a patrician manor. +3 renown each season."
    ),
  },
  guildmark_matrix: {
    id: "guildmark_matrix",
    name: m("Матриця Золотого Клейма", "Guildmark Matrix"),
    desc: m(
      "Клеймо дому сягнуло IV ступеня. +3 до якості клейма всіх дворів.",
      "The house's Guildmark reached rank IV. +3 quality stamp on every yard."
    ),
  },
  herbal_codex: {
    id: "herbal_codex",
    name: m("Травник Св. Зебальда", "Herbal of St. Sebald"),
    desc: m(
      "Аптека або досконала кухня чи дитяча. Спочинок удома лікує на 4 більше.",
      "An apothecary, or a perfected kitchen or nursery. Resting at home heals 4 more."
    ),
  },
  free_banner: {
    id: "free_banner",
    name: m("Хоругва Вільної Громади", "Banner of the Free Commons"),
    desc: m(
      "Вільний дім, шанований громадою. +3 золота за міські доручення й варту.",
      "A free house honoured by the commons. +3 gold for town errands and the watch."
    ),
  },
};

export function hasHeirloom(dynasty: Partial<Pick<Dynasty, "heirlooms">>, id: HeirloomId): boolean {
  return dynasty.heirlooms?.includes(id) ?? false;
}

function ownsKind(world: Pick<WorldState, "workshops">, dynastyId: string, kinds: readonly WorkshopKind[]): boolean {
  return world.workshops.some((w) => w.ownerDynastyId === dynastyId && kinds.includes(w.kind));
}

/** Whether `dyn` currently meets the milestone of `id`. */
export function earnsHeirloom(world: Pick<WorldState, "workshops">, dyn: Dynasty, id: HeirloomId): boolean {
  switch (id) {
    case "first_master_hammer":
      return dyn.members.some((x) => x.guild === "craftsmen" && x.guildRank >= 2);
    case "silver_fair_cup":
      return dyn.gold >= SILVER_CUP_GOLD && ownsKind(world, dyn.id, ["trading_house", "tavern"]);
    case "elder_chain":
      return dyn.homestead.level >= 4;
    case "guildmark_matrix":
      return dyn.guildmarkRank >= 4;
    case "herbal_codex":
      return (
        ownsKind(world, dyn.id, ["apothecary"]) ||
        roomTier(dyn.homestead, "kitchen") === 3 ||
        roomTier(dyn.homestead, "nursery") === 3
      );
    case "free_banner":
      return isFreeHouse(world, dyn.id) && dyn.civicRank >= 2;
  }
}

/** Pure and idempotent: grants every newly earned heirloom; once earned, never lost. Same reference when nothing changes. */
export function awardEarnedHeirlooms(world: WorldState): WorldState {
  let changed = false;
  const dynasties = world.dynasties.map((d) => {
    const owned = d.heirlooms ?? [];
    const fresh = HEIRLOOM_IDS.filter((id) => !owned.includes(id) && earnsHeirloom(world, d, id));
    if (fresh.length === 0) return d;
    changed = true;
    return { ...d, heirlooms: HEIRLOOM_IDS.filter((id) => owned.includes(id) || fresh.includes(id)) };
  });
  return changed ? { ...world, dynasties } : world;
}
