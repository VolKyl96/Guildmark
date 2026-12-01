/** The 9-node House Tradition Tree: three branches of three tiers around the hearth. Moves no gold. */
import { m, type Msg } from "../i18n/types";
import type { Dynasty } from "../world/types";

export const TRADITION_IDS = [
  "steel_stamp",
  "master_lineage",
  "signature_wares",
  "fair_measure",
  "sealed_word",
  "cellar_guild",
  "brook_guild",
  "warm_hearth",
  "civic_pillar",
] as const;
export type TraditionId = (typeof TRADITION_IDS)[number];
export type TraditionBranch = "craft" | "trade" | "hearth";

export interface TraditionDefinition {
  readonly id: TraditionId;
  readonly name: Msg;
  readonly desc: Msg;
  readonly branch: TraditionBranch;
  readonly tier: 1 | 2 | 3;
  readonly parent: TraditionId | null;
  readonly requiredRenown: number;
}

/** Renown needed for each tier of a branch. */
const TIER_RENOWN = { 1: 10, 2: 22, 3: 38 } as const;

function node(
  id: TraditionId,
  branch: TraditionBranch,
  tier: 1 | 2 | 3,
  parent: TraditionId | null,
  name: Msg,
  desc: Msg
): TraditionDefinition {
  return { id, name, desc, branch, tier, parent, requiredRenown: TIER_RENOWN[tier] };
}

export const TRADITION_DEFINITIONS: Readonly<Record<TraditionId, TraditionDefinition>> = {
  steel_stamp: node("steel_stamp", "craft", 1, null, m("Сталеве Клеймо", "Steel Stamp"), m(
    "Кожен виріб дому несе родове клеймо: +1 до якості клейма.",
    "Every ware of the house bears its stamp: +1 quality stamp."
  )),
  master_lineage: node("master_lineage", "craft", 2, "steel_stamp", m("Майстерський Рід", "Master Lineage"), m(
    "Кожен гідний продаж приносить +2 Честі Клейма.",
    "Every worthy sale earns +2 Guildmark honor."
  )),
  signature_wares: node("signature_wares", "craft", 3, "master_lineage", m("Фірмові Вироби", "Signature Wares"), m(
    "При Клеймі IV–V патриції охочіше йдуть до крамниць дому й платять більше.",
    "At Guildmark IV–V patricians favour the house's shops and pay more."
  )),
  fair_measure: node("fair_measure", "trade", 1, null, m("Чесна Міра", "Fair Measure"), m(
    "Простолюд і міщани довіряють цінам дому.",
    "Folk and burghers trust the house's prices."
  )),
  sealed_word: node("sealed_word", "trade", 2, "fair_measure", m("Запечатане Слово", "Sealed Word"), m(
    "Скріплена угода дає щосезонну славу, а брамне мито вдвічі менше.",
    "A sealed pact earns renown each season, and gate tolls are halved."
  )),
  cellar_guild: node("cellar_guild", "trade", 3, "sealed_word", m("Цех Льохів", "Cellar Guild"), m(
    "Третя бочка в Печатному льосі й дорожчий витриманий крам.",
    "A third cask in the sealed cellar and richer aged wares."
  )),
  brook_guild: node("brook_guild", "hearth", 1, null, m("Цех Струмка", "Brook Guild"), m(
    "Двори дому в Млиновій долині зношуються повільніше.",
    "The house's yards in the Mill Valley wear more slowly."
  )),
  warm_hearth: node("warm_hearth", "hearth", 2, "brook_guild", m("Тепле Вогнище", "Warm Hearth"), m(
    "Відпочинок і вечері вдома лікують краще, а дах зношується повільніше.",
    "Rest and suppers at home heal more, and the roof wears more slowly."
  )),
  civic_pillar: node("civic_pillar", "hearth", 3, "warm_hearth", m("Опора Громади", "Civic Pillar"), m(
    "Більше слави від міських доручень і артелі, вищий чинш з оренди.",
    "More renown from town service and the free company, richer lease rent."
  )),
};

export function hasTradition(d: Pick<Dynasty, "traditions">, id: TraditionId): boolean {
  return d.traditions.includes(id);
}

/** Not yet held, renown reached, and the branch parent already adopted. */
export function canAdoptTradition(dynasty: Pick<Dynasty, "traditions" | "renown">, id: TraditionId): boolean {
  if (!Object.hasOwn(TRADITION_DEFINITIONS, id)) return false;
  const def = TRADITION_DEFINITIONS[id];
  return (
    !dynasty.traditions.includes(id) &&
    dynasty.renown >= def.requiredRenown &&
    (def.parent === null || dynasty.traditions.includes(def.parent))
  );
}
