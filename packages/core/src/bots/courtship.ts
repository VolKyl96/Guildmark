/**
 * Bot answers to marriage charters (Sprint 03 §2), once a day at 10:00. Like every bot deed it goes
 * through `applyPlayerCommand` and reads only what the house itself can see.
 */
import { hasSealedPactBetween } from "../dynasty/marriage";
import { trustBetween } from "../politics/diplomacy";
import { minuteOfDay } from "../time/clock";
import { applyPlayerCommand } from "../world/commands";
import type { WorldState } from "../world/types";

export const BOT_COURTSHIP_MINUTE_OF_DAY = 600;
/** Dowry a bot accepts for sending one of its own away. */
export const BOT_ACCEPT_DOWRY_GOLD = 60;
/** Lower bar between houses already bound by a sealed pact; below it a bot refuses outright. */
export const BOT_ALLY_DOWRY_GOLD = 30;
/** At or below this trust the bot holds a grudge and wants `BOT_GRUDGE_DOWRY_GOLD`. */
export const BOT_GRUDGE_TRUST = -25;
export const BOT_GRUDGE_DOWRY_GOLD = 140;
/** At or above this trust a friend's charter needs only `BOT_FRIEND_DOWRY_GOLD`. */
export const BOT_FRIEND_TRUST = 30;
export const BOT_FRIEND_DOWRY_GOLD = 20;

/** Accept / decline / keep pondering (`null`) for one proposal addressed to `botId`. */
export function botMarriageAnswer(world: WorldState, botId: string, proposalId: string): boolean | null {
  const mp = world.marriageProposals.find((x) => x.id === proposalId);
  if (!mp || mp.targetDynastyId !== botId) return null;
  const trust = trustBetween(world, botId, mp.proposerDynastyId);
  if (trust <= BOT_GRUDGE_TRUST) return mp.dowryGold >= BOT_GRUDGE_DOWRY_GOLD;
  if (trust >= BOT_FRIEND_TRUST && mp.dowryGold >= BOT_FRIEND_DOWRY_GOLD) return true;
  if (mp.receivingDynastyId === botId || mp.dowryGold >= BOT_ACCEPT_DOWRY_GOLD) return true;
  if (mp.dowryGold >= BOT_ALLY_DOWRY_GOLD && hasSealedPactBetween(world, botId, mp.proposerDynastyId)) return true;
  return mp.dowryGold < BOT_ALLY_DOWRY_GOLD ? false : null;
}

export function stepBotCourtship(world: WorldState): WorldState {
  if (minuteOfDay(world.minute) !== BOT_COURTSHIP_MINUTE_OF_DAY) return world;
  let out = world;
  for (const mp of world.marriageProposals) {
    const bot = out.dynasties.find((d) => d.id === mp.targetDynastyId);
    if (!bot?.isBot) continue;
    const accept = botMarriageAnswer(out, bot.id, mp.id);
    if (accept !== null) out = applyPlayerCommand(out, bot.id, { type: "respondMarriage", proposalId: mp.id, accept }, false);
  }
  return out;
}
