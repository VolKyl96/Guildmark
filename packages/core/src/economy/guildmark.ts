import type { DynastyMember } from "../dynasty/traits";
import { m, type Msg } from "../i18n/types";
import type { WorkshopKind } from "../nav/types";
import type { Dynasty } from "../world/types";
import type { GoodId } from "./goods";
import type { GuildId } from "./guilds";
import { WORN_THRESHOLD, type Workshop, type WorkshopMetrics } from "./workshops";

export const MAX_GUILDMARK_RANK = 5;
export const GUILDMARK_HONOR_PER_RANK = 100;
export const HONOR_PER_SALE = 4;
export const HONOR_PER_MASTER_SALE = 8;
export const HONOR_MASTER_LINEAGE_BONUS = 2;
export const HONOR_WORN_SALE_PENALTY = 5;
export const HONOR_BROKEN_PACT_PENALTY = 25;
export const HONOR_AFTER_DEMOTION = 60;
export const GUILDMARK_PROMOTION_RENOWN = 6;
export const GUILDMARK_STAMP_THRESHOLD = 4.5;

export const SIGNATURE_WARE_IDS = [
  "blued_steel",
  "imperial_purple",
  "double_aged_mead",
  "gilded_saffron_loaf",
  "sovereign_theriac",
] as const;
export type SignatureWareId = (typeof SIGNATURE_WARE_IDS)[number];

export interface SignatureWareDefinition {
  readonly id: SignatureWareId;
  readonly name: Msg;
  readonly desc: Msg;
  readonly guild: GuildId;
  readonly workshopKinds: readonly WorkshopKind[];
  readonly exportGood: GoodId;
  readonly patricianCeilingBonus: number;
  readonly patricianPullBonus: number;
  readonly exportMultiplierBonus: number;
}

export const SIGNATURE_WARE_DEFS: Readonly<Record<SignatureWareId, SignatureWareDefinition>> = {
  blued_steel: {
    id: "blued_steel",
    name: m("Воронена сталь", "Blued Steel"),
    desc: m("Фірмова криця Майстра-коваля на Клеймі IV–V: премія патриціїв і заморського експорту знарядь.", "Master smith's signature tempered steel at Guildmark IV–V: patrician ceiling and tool export premium."),
    guild: "craftsmen",
    workshopKinds: ["smithy"],
    exportGood: "tools",
    patricianCeilingBonus: 5,
    patricianPullBonus: 1.4,
    exportMultiplierBonus: 0.22,
  },
  imperial_purple: {
    id: "imperial_purple",
    name: m("Пурпурове сукно", "Imperial Purple Cloth"),
    desc: m("Іменне сукно Майстра-ткача на Клеймі IV–V: високий попит патриціїв і столичного двору.", "Master weaver's signature broadcloth at Guildmark IV–V: prized by patricians and distant courts."),
    guild: "craftsmen",
    workshopKinds: ["weavery"],
    exportGood: "cloth",
    patricianCeilingBonus: 5,
    patricianPullBonus: 1.4,
    exportMultiplierBonus: 0.22,
  },
  double_aged_mead: {
    id: "double_aged_mead",
    name: m("Медовий ель подвійної витримки", "Double-Aged Mead Ale"),
    desc: m("Славетний трунок Майстра-броваря на Клеймі IV–V: премія в корчмах, у патриціїв і караванах.", "Master brewer's double-matured ale at Guildmark IV–V: patrician and caravan export bonus."),
    guild: "yeomen",
    workshopKinds: ["brewery", "tavern"],
    exportGood: "ale",
    patricianCeilingBonus: 5,
    patricianPullBonus: 1.4,
    exportMultiplierBonus: 0.22,
  },
  gilded_saffron_loaf: {
    id: "gilded_saffron_loaf",
    name: m("Золотий шафрановий коровай", "Gilded Saffron Loaf"),
    desc: m("Іменна випічка Майстра-пекаря на Клеймі IV–V: окраса патриціанських столів і ярмаркових валок.", "Master baker's saffron loaf at Guildmark IV–V: sought after by patricians and fair caravans."),
    guild: "yeomen",
    workshopKinds: ["bakery", "farmstead", "pasture", "mine"],
    exportGood: "bread",
    patricianCeilingBonus: 5,
    patricianPullBonus: 1.4,
    exportMultiplierBonus: 0.22,
  },
  sovereign_theriac: {
    id: "sovereign_theriac",
    name: m("Державний теріак", "Sovereign Theriac"),
    desc: m("Печатка Майстра-аптекаря й купця на Клеймі IV–V: найвища оцінка патриціїв і столичний експорт ліків.", "Master apothecary's sealed theriac at Guildmark IV–V: patrician demand and imperial remedy export bonus."),
    guild: "merchants",
    workshopKinds: ["apothecary", "trading_house"],
    exportGood: "remedies",
    patricianCeilingBonus: 5,
    patricianPullBonus: 1.4,
    exportMultiplierBonus: 0.22,
  },
};

export interface SignatureOwnerLike {
  readonly id?: string;
  readonly guildmarkRank: number;
  readonly signatureWare?: SignatureWareId;
  readonly members?: readonly Pick<DynastyMember, "guild" | "guildRank">[];
}

/** Active Signature House Ware when the house holds Guildmark IV–V and a Master in the craft's guild. */
export function resolveSignatureWare(
  owner: SignatureOwnerLike,
  workshops?: readonly Pick<Workshop, "ownerDynastyId" | "kind">[]
): SignatureWareId | null {
  if (owner.guildmarkRank < 4) return null;
  if (owner.signatureWare && Object.hasOwn(SIGNATURE_WARE_DEFS, owner.signatureWare)) return owner.signatureWare;
  const members = owner.members;
  if (!members || members.length === 0) return null;
  const masterGuilds = new Set<GuildId>();
  for (const mem of members) {
    if (mem.guild !== null && mem.guildRank >= 2) masterGuilds.add(mem.guild);
  }
  if (masterGuilds.size === 0) return null;
  if (workshops && owner.id !== undefined) {
    for (const w of workshops) {
      if (w.ownerDynastyId !== owner.id) continue;
      const match = SIGNATURE_WARE_IDS.find(
        (id) => masterGuilds.has(SIGNATURE_WARE_DEFS[id].guild) && SIGNATURE_WARE_DEFS[id].workshopKinds.includes(w.kind)
      );
      if (match) return match;
    }
  }
  return SIGNATURE_WARE_IDS.find((id) => masterGuilds.has(SIGNATURE_WARE_DEFS[id].guild)) ?? null;
}

/** Stamps `signatureWare` permanently onto a Dynasty once it reaches Guildmark IV+ with a Guild Master. */
export function sealSignatureWare(
  dynasty: Dynasty,
  workshops?: readonly Pick<Workshop, "ownerDynastyId" | "kind">[]
): Dynasty {
  if (dynasty.signatureWare !== undefined || dynasty.guildmarkRank < 4) return dynasty;
  const ware = resolveSignatureWare(dynasty, workshops);
  return ware ? { ...dynasty, signatureWare: ware } : dynasty;
}

export function gainHonor(
  d: Dynasty,
  amount: number,
  workshops?: readonly Pick<Workshop, "ownerDynastyId" | "kind">[]
): Dynasty {
  const honor = d.guildmarkHonor + amount;
  if (honor >= GUILDMARK_HONOR_PER_RANK && d.guildmarkRank < MAX_GUILDMARK_RANK) {
    return sealSignatureWare(
      {
        ...d,
        guildmarkRank: d.guildmarkRank + 1,
        guildmarkHonor: honor - GUILDMARK_HONOR_PER_RANK,
        renown: d.renown + GUILDMARK_PROMOTION_RENOWN,
      },
      workshops
    );
  }
  return sealSignatureWare({ ...d, guildmarkHonor: Math.min(GUILDMARK_HONOR_PER_RANK, honor) }, workshops);
}

/** Honor below zero costs a rank (never below I). */
export function loseGuildmarkHonor(d: Dynasty, amount: number): Dynasty {
  const honor = d.guildmarkHonor - amount;
  return honor < 0 && d.guildmarkRank > 1
    ? { ...d, guildmarkRank: d.guildmarkRank - 1, guildmarkHonor: HONOR_AFTER_DEMOTION }
    : { ...d, guildmarkHonor: Math.max(0, honor) };
}

/** Applies one counter sale of `workshop` (its state at the moment of sale) to its owner. */
export function recordSaleGuildmarkProgress(
  dynasty: Dynasty,
  workshop: Workshop,
  metrics: WorkshopMetrics,
  /** Extra honor on qualifying sales (a guild Hallmark Feast). */
  bonusHonor = 0,
  workshops?: readonly Pick<Workshop, "ownerDynastyId" | "kind">[]
): Dynasty {
  if (workshop.wear >= WORN_THRESHOLD) return loseGuildmarkHonor(dynasty, HONOR_WORN_SALE_PENALTY);
  if (workshop.policy !== "guildmark" && metrics.qualityStamp < GUILDMARK_STAMP_THRESHOLD) return dynasty;
  const masterLed = dynasty.members.some((x) => x.role === "master" && x.assignedWorkshopId === workshop.id);
  const lineage = dynasty.traditions.includes("master_lineage") ? HONOR_MASTER_LINEAGE_BONUS : 0;
  return gainHonor(dynasty, (masterLed ? HONOR_PER_MASTER_SALE : HONOR_PER_SALE) + lineage + bonusHonor, workshops ?? [workshop]);
}
