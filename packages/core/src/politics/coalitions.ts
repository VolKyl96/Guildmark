/**
 * Guild coalitions (Sprint 03 §4): each guild elects an Alderman by members' weighted votes, and
 * the sitting Alderman enacts one statute with a systemic effect on that guild's trade.
 */
import { GUILD_ADULT_AGE, GUILD_IDS, guildOfWorkshop, type GuildId } from "../economy/guilds";
import type { WorkshopKind } from "../nav/types";
import type { Dynasty, WorldState } from "../world/types";
import { DIPLOMACY_DELTAS, recordDiplomacyDaily } from "./diplomacy";

export const GUILD_STATUTE_IDS = ["open_craft", "competitor_quota", "joint_supply", "hallmark_feast"] as const;
export type GuildStatuteId = (typeof GUILD_STATUTE_IDS)[number];

/** Statute effects. */
export const OPEN_CRAFT_BURGHER_ATTRACTION = 0.3;
export const JOINT_SUPPLY_INPUT_SAVE = 0.12;
export const HALLMARK_FEAST_HONOR = 2;
export const HALLMARK_FEAST_ALDERMAN_RENOWN = 2;

export interface GuildCoalitionState {
  readonly guildId: GuildId;
  readonly aldermanDynastyId: string | null;
  readonly statute: GuildStatuteId;
  /** Map of voter dynastyId -> candidate dynastyId (read with `Object.hasOwn`). */
  readonly votes: Readonly<Record<string, string>>;
}

export type GuildCoalitions = Readonly<Record<GuildId, GuildCoalitionState>>;

const INITIAL_ALDERMEN: Readonly<Record<GuildId, string>> = {
  yeomen: "dyn_holtz",
  craftsmen: "dyn_bruno",
  merchants: "dyn_goldscale",
};

/** Opening coalitions; an authored Alderman missing from `dynasties` leaves the chair empty. */
export function initialCoalitions(dynasties: readonly Pick<Dynasty, "id">[]): GuildCoalitions {
  const make = (guildId: GuildId): GuildCoalitionState => ({
    guildId,
    aldermanDynastyId: dynasties.some((d) => d.id === INITIAL_ALDERMEN[guildId]) ? INITIAL_ALDERMEN[guildId] : null,
    statute: "open_craft",
    votes: {},
  });
  return { yeomen: make("yeomen"), craftsmen: make("craftsmen"), merchants: make("merchants") };
}

/** Sum of guild ranks of the house's living adults in `guildId`, +1 for Guildmark III+ houses with any weight. */
export function guildVotingWeight(dynasty: Pick<Dynasty, "members" | "guildmarkRank">, guildId: GuildId): number {
  const ranks = dynasty.members
    .filter((x) => x.ageYears >= GUILD_ADULT_AGE && x.guild === guildId)
    .reduce((sum, x) => sum + x.guildRank, 0);
  return ranks > 0 && dynasty.guildmarkRank >= 3 ? ranks + 1 : ranks;
}

/** Statute in force for the guild of `kind` (absent on worlds that predate coalitions). */
export function statuteFor(world: Pick<WorldState, "coalitions">, kind: WorkshopKind): GuildStatuteId | undefined {
  return world.coalitions?.[guildOfWorkshop(kind)]?.statute;
}

/**
 * Weighted plurality: every house with weight in the guild backs its explicit vote, or itself.
 * Ties go to higher renown, then the lower id.
 */
export function electAlderman(
  world: Pick<WorldState, "dynasties">,
  guildId: GuildId,
  votes: Readonly<Record<string, string>>
): string | null {
  const tally = new Map<string, number>();
  for (const voter of world.dynasties) {
    const weight = guildVotingWeight(voter, guildId);
    if (weight <= 0) continue;
    const targetId = Object.hasOwn(votes, voter.id) ? votes[voter.id] : voter.id;
    const target = world.dynasties.find((d) => d.id === targetId);
    if (!target || guildVotingWeight(target, guildId) <= 0) continue;
    tally.set(target.id, (tally.get(target.id) ?? 0) + weight);
  }
  const renown = (id: string) => world.dynasties.find((d) => d.id === id)?.renown ?? 0;
  const ranked = [...tally].sort((x, y) => y[1] - x[1] || renown(y[0]) - renown(x[0]) || (x[0] < y[0] ? -1 : 1));
  return ranked[0]?.[0] ?? null;
}

function withCoalition(world: WorldState, next: GuildCoalitionState): WorldState {
  return { ...world, coalitions: { ...world.coalitions, [next.guildId]: next } };
}

/** `actor` backs `candidateId` in `guildId`; both need weight there. Same world when nothing changes. */
export function castGuildVote(world: WorldState, actor: Dynasty, guildId: GuildId, candidateId: string): WorldState {
  const coalition = world.coalitions[guildId];
  const candidate = world.dynasties.find((d) => d.id === candidateId);
  if (!coalition || !candidate || guildVotingWeight(actor, guildId) <= 0 || guildVotingWeight(candidate, guildId) <= 0) return world;
  const current = Object.hasOwn(coalition.votes, actor.id) ? coalition.votes[actor.id] : actor.id;
  if (current === candidate.id) return world;
  const votes = { ...coalition.votes, [actor.id]: candidate.id };
  const voted = withCoalition(world, { ...coalition, votes, aldermanDynastyId: electAlderman(world, guildId, votes) });
  return candidate.id === actor.id
    ? voted
    : recordDiplomacyDaily(voted, actor.id, candidate.id, "coalition_support", DIPLOMACY_DELTAS.coalition_support);
}

/** Only the sitting Alderman changes the guild statute. */
export function enactGuildStatute(world: WorldState, actor: Dynasty, guildId: GuildId, statute: GuildStatuteId): WorldState {
  const coalition = world.coalitions[guildId];
  if (!coalition || coalition.aldermanDynastyId !== actor.id || coalition.statute === statute) return world;
  return withCoalition(world, { ...coalition, statute });
}

/** Seasonal renown for Aldermen presiding over a Hallmark Feast. */
export function hallmarkFeastRenown(world: Pick<WorldState, "coalitions">, dynastyId: string): number {
  return GUILD_IDS.filter((g) => {
    const c = world.coalitions?.[g];
    return c?.statute === "hallmark_feast" && c.aldermanDynastyId === dynastyId;
  }).length * HALLMARK_FEAST_ALDERMAN_RENOWN;
}
