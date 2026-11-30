/** Live mentorship (`mentor_heir`): an adult teaches the oldest youth at home. Moves no gold. */
import { GUILD_ADULT_AGE } from "../economy/guilds";
import { byId, hiddenRoll } from "../rng/prng";
import type { Dynasty } from "../world/types";
import { MAX_HEALTH } from "./health";
import { studyTradeXp } from "./homestead";
import type { DynastyMember } from "./traits";

/** Youths a mentor can teach: `MENTOR_MIN_AGE <= age < GUILD_ADULT_AGE`. */
export const MENTOR_MIN_AGE = 6;
export const MENTOR_TRADE_XP = 28;
export const MENTOR_HEAL = 6;
export const MENTOR_TRAIT_CHANCE = 0.35;
const MAX_YOUTH_TRAITS = 2;

const isYouth = (x: Pick<DynastyMember, "ageYears">) => x.ageYears >= MENTOR_MIN_AGE && x.ageYears < GUILD_ADULT_AGE;

/** The youth a mentor teaches: the oldest one (ties by id). */
export function mentorPupil<M extends Pick<DynastyMember, "id" | "ageYears">>(members: readonly M[]): M | null {
  return members.filter(isYouth).sort((a, b) => b.ageYears - a.ageYears || byId(a, b))[0] ?? null;
}

/** Hidden-roll scope for a mentor passing a trait. */
export const mentorScope = (dynastyId: string, youthId: string, minute: number) => `mentor:${dynastyId}:${youthId}:${minute}`;

/** The oldest youth gains trade XP and health, and may pick up the mentor's first trait they lack. */
export function teachYouth(dyn: Dynasty, mentor: DynastyMember, secret: number, minute: number): Dynasty {
  const youth = mentorPupil(dyn.members);
  if (!youth) return dyn;
  const gift = mentor.traits.find((tr) => !youth.traits.includes(tr));
  const passes =
    gift !== undefined &&
    youth.traits.length < MAX_YOUTH_TRAITS &&
    hiddenRoll(secret, mentorScope(dyn.id, youth.id, minute)) < MENTOR_TRAIT_CHANCE;
  const taught: DynastyMember = {
    ...youth,
    tradeXp: youth.tradeXp + studyTradeXp(dyn.homestead, MENTOR_TRADE_XP),
    health: Math.min(MAX_HEALTH, youth.health + MENTOR_HEAL),
    traits: passes ? [...youth.traits, gift] : youth.traits,
  };
  return { ...dyn, members: dyn.members.map((x) => (x.id === youth.id ? taught : x)) };
}
