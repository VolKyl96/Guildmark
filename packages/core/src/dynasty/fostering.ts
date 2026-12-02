/**
 * Foster apprenticeship (Sprint 03 §2): a youth of the house spends a season under a master of
 * an allied house (sealed pact) or a house with a parlour, learning that master's guild craft.
 */
import { hasVendetta } from "../politics/syndicateIds";
import { GUILD_ADULT_AGE, GUILD_RANK_DEFS } from "../economy/guilds";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "../politics/diplomacy";
import type { Dynasty, WorldState } from "../world/types";
import { roomTier } from "./homestead";
import { FOSTER_APPRENTICE_COST_GOLD, hasSealedPactBetween } from "./marriage";

export const FOSTER_MIN_AGE = 10;
export const FOSTER_MAX_AGE = 22;

/**
 * Pays `FOSTER_APPRENTICE_COST_GOLD` from `actor`'s chest straight to the mentor house and grants
 * the youth the master's guild. Unchanged world when any requirement fails.
 */
export function fosterApprentice(world: WorldState, actor: Dynasty, memberId: string, mentorDynastyId: string): WorldState {
  const member = actor.members.find((x) => x.id === memberId);
  const mentor = world.dynasties.find((d) => d.id === mentorDynastyId);
  if (!member || !mentor || mentor.id === actor.id || actor.gold < FOSTER_APPRENTICE_COST_GOLD) return world;
  if (hasVendetta(world, actor.id, mentor.id)) return world;
  if (member.ageYears < FOSTER_MIN_AGE || member.ageYears > FOSTER_MAX_AGE) return world;
  if (member.guild !== null && member.guildRank !== 0) return world;
  if (roomTier(mentor.homestead, "parlour") < 1 && !hasSealedPactBetween(world, actor.id, mentor.id)) return world;
  const masters = mentor.members.filter((x) => x.guild !== null && x.guildRank >= 2);
  const master = [...masters].sort((a, b) => b.guildRank - a.guildRank)[0];
  if (!master || master.guild === null) return world;

  const taught = {
    ...member,
    guild: master.guild,
    guildRank: member.ageYears >= GUILD_ADULT_AGE ? (1 as const) : (0 as const),
    tradeXp: Math.max(member.tradeXp, GUILD_RANK_DEFS[1].requiredTradeXp),
  };
  const paid: WorldState = {
    ...world,
    dynasties: world.dynasties.map((d) => {
      if (d.id === actor.id) {
        return {
          ...d,
          gold: d.gold - FOSTER_APPRENTICE_COST_GOLD,
          members: d.members.map((x) => (x.id === taught.id ? taught : x)),
        };
      }
      return d.id === mentor.id ? { ...d, gold: d.gold + FOSTER_APPRENTICE_COST_GOLD } : d;
    }),
  };
  return recordDiplomacy(paid, actor.id, mentor.id, "foster_bond", DIPLOMACY_DELTAS.foster_bond);
}
