import type { GuildId, GuildRank } from "../economy/guilds";
import { m, type Msg, type Sex } from "../i18n/types";
import type { ActiveCondition } from "./health";

export * from "./traditions";

export type TraitId = "golden_hands" | "keen_merchant" | "iron_will" | "sharp_tongue" | "night_fox";
export type FamilyRole = "master" | "factor" | "envoy" | "warden" | "heir";
export type HeraldrySigil = "anvil" | "scales" | "wheatsheaf" | "raven" | "scroll";

export const TRAIT_IDS: readonly TraitId[] = [
  "golden_hands",
  "keen_merchant",
  "iron_will",
  "sharp_tongue",
  "night_fox",
];
export const FAMILY_ROLES: readonly FamilyRole[] = ["master", "factor", "envoy", "warden", "heir"];

export interface DynastyHeraldry {
  readonly primaryHex: string;
  readonly accentHex: string;
  readonly sigil: HeraldrySigil;
}

export interface DynastyMember {
  readonly id: string;
  readonly name: string;
  readonly sex: Sex;
  readonly ageYears: number;
  readonly role: FamilyRole;
  readonly traits: readonly TraitId[];
  readonly isHead: boolean;
  readonly guild: GuildId | null;
  readonly guildRank: GuildRank;
  readonly tradeXp: number;
  readonly assignedWorkshopId?: string;
  /** 1..100 */
  readonly health: number;
  /** 0..10; personal deeds spend it, dawn refills it. */
  readonly energy: number;
  /** 1..10 */
  readonly maxEnergy: number;
  readonly conditions: readonly ActiveCondition[];
  /** Living spouse in the same house (mutual link). */
  readonly spouseMemberId?: string;
  /** Mother and/or father, by member id (they may since have passed). */
  readonly parentIds?: readonly string[];
}

/** A departed member, kept for the lineage tapestry. */
export interface AncestorRecord {
  readonly id: string;
  readonly name: string;
  readonly sex: Sex;
  /** Chronicle year (e.g. 1424). */
  readonly diedAtYear: number;
  readonly ageAtDeath: number;
  readonly role: FamilyRole;
  readonly guild: GuildId | null;
  readonly guildRank: GuildRank;
  readonly traits: readonly TraitId[];
  readonly wasHead: boolean;
}

export interface TraitDefinition {
  readonly id: TraitId;
  readonly name: Msg;
  readonly desc: Msg;
}

export const TRAIT_DEFINITIONS: Readonly<Record<TraitId, TraitDefinition>> = {
  golden_hands: {
    id: "golden_hands",
    name: m("Золоті Руки", "Golden Hands"),
    desc: m(
      "Майстер, приставлений до двору, підвищує якість клейма виробів.",
      "A master assigned to a yard raises the quality stamp of its wares."
    ),
  },
  keen_merchant: {
    id: "keen_merchant",
    name: m("Тямущий Купець", "Keen Merchant"),
    desc: m(
      "Чесна ціна прилавка зростає на десяту частину.",
      "The fair counter price of the assigned yard rises by a tenth."
    ),
  },
  iron_will: {
    id: "iron_will",
    name: m("Залізна Воля", "Iron Will"),
    desc: m(
      "Двір зношується повільніше під наглядом цього родича.",
      "The yard wears more slowly under this kinsman's watch."
    ),
  },
  sharp_tongue: {
    id: "sharp_tongue",
    name: m("Гострий Язик", "Sharp Tongue"),
    desc: m(
      "Посольства й цехові петиції приносять більше слави.",
      "Envoys and guild petitions earn more renown."
    ),
  },
  night_fox: {
    id: "night_fox",
    name: m("Нічний Лис", "Night Fox"),
    desc: m(
      "Вправний у нічних справах: більше нічної витривалості.",
      "Skilled in night dealings: more night stamina."
    ),
  },
};
