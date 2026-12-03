import { MAX_HEALTH } from "../dynasty/health";
import type { DynastyMember } from "../dynasty/traits";
import { grantServicePoints } from "../economy/freeman";
import type { StockGoodId } from "../economy/goods";
import { loseGuildmarkHonor } from "../economy/guildmark";
import { addMerchantStock } from "../economy/market";
import { m, type Msg } from "../i18n/types";
import { hiddenRoll } from "../rng/prng";
import type { ActivityKind, Dynasty, WorldState } from "./types";

export const OUTSKIRTS_ACTIVITY_KINDS = ["forage_herbs", "woodcut_fuel", "river_fish"] as const;
export type OutskirtsActivityKind = (typeof OUTSKIRTS_ACTIVITY_KINDS)[number];

export const OUTSKIRTS_ENCOUNTER_IDS = ["wounded_courier", "rare_mountain_root", "old_coin_cache"] as const;
export type OutskirtsEncounterId = (typeof OUTSKIRTS_ENCOUNTER_IDS)[number];

export const OUTSKIRTS_CHOICE_IDS = ["bold", "careful", "pragmatic"] as const;
export type OutskirtsChoiceId = (typeof OUTSKIRTS_CHOICE_IDS)[number];

export const OUTSKIRTS_ENCOUNTER_TTL_MINUTES = 360;
export const OUTSKIRTS_ENCOUNTER_CHANCE = 0.45;

export interface OutskirtsEncounter {
  readonly id: string;
  readonly encounterId: OutskirtsEncounterId;
  readonly memberId: string;
  readonly activityKind: OutskirtsActivityKind;
  readonly createdAtMinute: number;
  readonly expiresAtMinute: number;
}

export interface OutskirtsChoiceDef {
  readonly id: OutskirtsChoiceId;
  readonly label: Msg;
  readonly hint: Msg;
}

export interface OutskirtsEncounterDef {
  readonly id: OutskirtsEncounterId;
  readonly title: Msg;
  readonly story: Msg;
  readonly choices: readonly [OutskirtsChoiceDef, OutskirtsChoiceDef, OutskirtsChoiceDef];
}

export const OUTSKIRTS_ENCOUNTER_DEFS: Readonly<Record<OutskirtsEncounterId, OutskirtsEncounterDef>> = {
  wounded_courier: {
    id: "wounded_courier",
    title: m("Поранений гонець на узліссі", "Wounded Courier on the Verge"),
    story: m(
      "Край стежки прихилився до верби поранений міський гонець із сургучевою сумкою на плечі.",
      "Beside the path leans a wounded municipal courier clutching a wax-sealed dispatch bag."
    ),
    choices: [
      {
        id: "bold",
        label: m("Перев'язати й довести до Ратуші", "Bind wounds & escort to Magistrat"),
        hint: m("Витримка й здоров'я підвищують шанс щедрої винагороди та слави.", "Health and Iron Will boost odds of high reward and renown."),
      },
      {
        id: "careful",
        label: m("Передати пакунок міській варті", "Hand sealed pouch to the Watch"),
        hint: m("Безпечна громадська служба: чесна платня й очки служби.", "Safe civic duty: steady coin, renown, and service points."),
      },
      {
        id: "pragmatic",
        label: m("Виміняти рідкісні прянощі з дорожньої торби", "Barter rare spices from his saddlebag"),
        hint: m("Шанс здобути заморські прянощі у сховище Дому.", "Chance to bring Overseas Spices into the house stock."),
      },
    ],
  },
  rare_mountain_root: {
    id: "rare_mountain_root",
    title: m("Рідкісний гірський корінь на кручі", "Rare Mountain Root on the Crag"),
    story: m(
      "На вологому кам'яному уступі над водою проріс цілющий гірський корінь — основа аптечного теріаку.",
      "High on a slick limestone ledge grows a prized mountain root — the prime ingredient of apothecary theriac."
    ),
    choices: [
      {
        id: "bold",
        label: m("Видертися на уступ по цілий корінь", "Scale the ledge for the whole root"),
        hint: m("Сила й бадьорість дають 2 корені та славу; зрив забирає трохи здоров'я.", "Vigor yields 2 roots and renown; a slip bruises health slightly."),
      },
      {
        id: "careful",
        label: m("Зрізати верхнє коріння серпом", "Cut the upper root safely"),
        hint: m("Надійно: 1 гірський корінь і ремісничий досвід без ризику.", "Guaranteed: 1 Mountain Root and trade XP with zero risk."),
      },
      {
        id: "pragmatic",
        label: m("Зібрати цілющі трави біля підніжжя", "Gather rich herbs at the base"),
        hint: m("Приносить 2 в'язки трав у комору та монети зі скарбниці.", "Adds 2 Herbs to house stock and municipal coin."),
      },
    ],
  },
  old_coin_cache: {
    id: "old_coin_cache",
    title: m("Стара схованка монет під корінням", "Old Coin Cache Beneath the Roots"),
    story: m(
      "Під замшілим каменем біля переправи блиснула кована скринька старого купецького обозу.",
      "Beneath a mossy stone near the crossing gleams an ironbound coffer left by an old merchant train."
    ),
    choices: [
      {
        id: "bold",
        label: m("Підважити важку скриньку цілком", "Pry out the deep ironbound coffer"),
        hint: m("Майстерність і кмітливість дають великий куш і кармін.", "Skill and shrewdness yield rich coin and Carmine Dye."),
      },
      {
        id: "careful",
        label: m("Здати знахідку Магістрату за винагороду", "Report the find to the Magistrat"),
        hint: m("Чесна винагорода золотом, слава Роду та очки служби.", "Honest municipal bounty, House renown, and service points."),
      },
      {
        id: "pragmatic",
        label: m("Забрати верхні монети без галасу", "Pocket the loose silver quietly"),
        hint: m("Надійний гаманець монет без зайвого ризику.", "Guaranteed purse of coin with no strain."),
      },
    ],
  },
};

export function isOutskirtsActivity(kind: ActivityKind): kind is OutskirtsActivityKind {
  return (OUTSKIRTS_ACTIVITY_KINDS as readonly string[]).includes(kind);
}

function clearPending(d: Dynasty): Dynasty {
  const { pendingEncounter: _drop, ...rest } = d;
  return rest;
}

function memberAdvantage(member: DynastyMember): number {
  let bonus = (member.health >= 75 ? 0.12 : member.health < 45 ? -0.1 : 0) + (member.energy >= 2 ? 0.08 : 0);
  if (member.traits.includes("iron_will")) bonus += 0.12;
  if (member.traits.includes("keen_merchant")) bonus += 0.1;
  if (member.traits.includes("golden_hands")) bonus += 0.08;
  if (member.traits.includes("sharp_tongue")) bonus += 0.06;
  return bonus;
}

/** Deterministic encounter check on completing an outskirts expedition for a human house. */
export function maybeSpawnOutskirtsEncounter(
  world: WorldState,
  dynastyId: string,
  memberId: string,
  kind: ActivityKind
): WorldState {
  if (!isOutskirtsActivity(kind)) return world;
  const dyn = world.dynasties.find((d) => d.id === dynastyId);
  if (!dyn || dyn.isBot || dyn.pendingEncounter !== undefined) return world;
  const rollSpawn = hiddenRoll(world.secret, `outskirts:spawn:${dynastyId}:${memberId}:${world.minute}`);
  if (rollSpawn >= OUTSKIRTS_ENCOUNTER_CHANCE) return world;

  const rollPick = hiddenRoll(world.secret, `outskirts:pick:${dynastyId}:${memberId}:${world.minute}`);
  const favored: OutskirtsEncounterId =
    kind === "forage_herbs" ? "rare_mountain_root" : kind === "woodcut_fuel" ? "wounded_courier" : "old_coin_cache";
  const encounterId: OutskirtsEncounterId =
    rollPick < 0.5 ? favored : OUTSKIRTS_ENCOUNTER_IDS[Math.floor(rollPick * OUTSKIRTS_ENCOUNTER_IDS.length) % OUTSKIRTS_ENCOUNTER_IDS.length];

  const encounter: OutskirtsEncounter = {
    id: `enc_${dynastyId}_${world.minute}`,
    encounterId,
    memberId,
    activityKind: kind,
    createdAtMinute: world.minute,
    expiresAtMinute: world.minute + OUTSKIRTS_ENCOUNTER_TTL_MINUTES,
  };
  return {
    ...world,
    dynasties: world.dynasties.map((d) => (d.id === dynastyId ? { ...d, pendingEncounter: encounter } : d)),
  };
}

/** Expires unanswered outskirts encounters cleanly with zero gold drift. */
export function expireOutskirtsEncounters(world: WorldState): WorldState {
  if (!world.dynasties.some((d) => d.pendingEncounter && world.minute >= d.pendingEncounter.expiresAtMinute)) {
    return world;
  }
  return {
    ...world,
    dynasties: world.dynasties.map((d) =>
      d.pendingEncounter && world.minute >= d.pendingEncounter.expiresAtMinute ? clearPending(d) : d
    ),
  };
}

/** Resolves the house's active outskirts encounter; all coin rewards come strictly from `townTreasuryGold`. */
export function resolveOutskirtsEncounter(
  world: WorldState,
  dynastyId: string,
  encounterInstanceId: string,
  choice: OutskirtsChoiceId
): WorldState {
  const dyn0 = world.dynasties.find((d) => d.id === dynastyId);
  const enc = dyn0?.pendingEncounter;
  if (!dyn0 || !enc || enc.id !== encounterInstanceId || world.minute >= enc.expiresAtMinute) return world;
  if (!Object.hasOwn(OUTSKIRTS_ENCOUNTER_DEFS, enc.encounterId)) return world;
  if (!(OUTSKIRTS_CHOICE_IDS as readonly string[]).includes(choice)) return world;

  const member = dyn0.members.find((x) => x.id === enc.memberId) ?? dyn0.members[0];
  if (!member) return world;

  const r = hiddenRoll(world.secret, `outskirts:resolve:${enc.id}:${choice}`);
  const success = r + memberAdvantage(member) >= 0.42;

  let wantedGold = 0;
  let renownDelta = 0;
  let serviceDelta = 0;
  let healthDelta = 0;
  let xpDelta = 0;
  let honorLoss = 0;
  let stockAdd: { readonly good: StockGoodId; readonly units: number } | null = null;

  if (enc.encounterId === "wounded_courier") {
    if (choice === "bold") {
      wantedGold = success ? 18 : 8;
      renownDelta = success ? 4 : 2;
      serviceDelta = success ? 10 : 5;
      healthDelta = success ? 0 : -8;
    } else if (choice === "careful") {
      wantedGold = 10;
      renownDelta = 2;
      serviceDelta = 8;
    } else {
      if (success) stockAdd = { good: "spices", units: 1 };
      else {
        wantedGold = 8;
        honorLoss = 2;
      }
    }
  } else if (enc.encounterId === "rare_mountain_root") {
    if (choice === "bold") {
      stockAdd = { good: "mountain_root", units: success ? 2 : 1 };
      renownDelta = success ? 2 : 0;
      healthDelta = success ? 0 : -10;
    } else if (choice === "careful") {
      stockAdd = { good: "mountain_root", units: 1 };
      xpDelta = 15;
    } else {
      stockAdd = { good: "herbs", units: 2 };
      wantedGold = 6;
    }
  } else {
    if (choice === "bold") {
      wantedGold = success ? 24 : 10;
      if (success) stockAdd = { good: "carmine", units: 1 };
      else healthDelta = -8;
    } else if (choice === "careful") {
      wantedGold = 14;
      renownDelta = 3;
      serviceDelta = 10;
    } else {
      wantedGold = 12;
    }
  }

  const paidGold = Math.min(world.townTreasuryGold, wantedGold);
  let nextDyn = clearPending(dyn0);
  if (honorLoss > 0) nextDyn = loseGuildmarkHonor(nextDyn, honorLoss);
  nextDyn = {
    ...nextDyn,
    gold: nextDyn.gold + paidGold,
    renown: nextDyn.renown + renownDelta,
    merchantStock: stockAdd ? addMerchantStock(nextDyn.merchantStock, stockAdd.good, stockAdd.units) : nextDyn.merchantStock,
    members: nextDyn.members.map((x) =>
      x.id !== member.id
        ? x
        : {
            ...x,
            health: Math.max(15, Math.min(MAX_HEALTH, x.health + healthDelta)),
            tradeXp: x.tradeXp + xpDelta,
          }
    ),
  };

  const updated: WorldState = {
    ...world,
    townTreasuryGold: world.townTreasuryGold - paidGold,
    dynasties: world.dynasties.map((d) => (d.id === dynastyId ? nextDyn : d)),
  };
  return serviceDelta > 0 ? grantServicePoints(updated, dynastyId, serviceDelta) : updated;
}
