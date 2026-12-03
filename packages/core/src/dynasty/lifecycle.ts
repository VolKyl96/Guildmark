/**
 * Generational lifecycle, run once at each new year: aging, coming of age, births with
 * trait heredity, elder passing (escrow refunds first), head succession and seat rebinding.
 * Conserves `totalWorldGold` exactly; every roll mixes the host-only `world.secret`.
 */
import { GUILD_ADULT_AGE, GUILD_RANK_DEFS, ORIGIN_DEFS, type GuildId } from "../economy/guilds";
import type { Sex } from "../i18n/types";
import { byId, hiddenRoll } from "../rng/prng";
import { chronicleYearOf } from "../time/clock";
import { plotDoorway } from "../world/create";
import type { Dynasty, MemberPawn, WorldState } from "../world/types";
import { DEFAULT_HEALTH_FIELDS } from "./health";
import { roomTier, SOUND_HOME_CONDITION } from "./homestead";
import { withPawns, type TableSeat } from "./houseSeats";
import type { AncestorRecord, DynastyMember } from "./traits";

export const MAX_HOUSE_MEMBERS = 8;
export const ELDER_DEATH_START_AGE = 64;
export const FERTILE_MIN_AGE = 18;
export const FERTILE_MAX_AGE_F = 42;
export const FERTILE_MAX_AGE_M = 58;
export const MAX_ANCESTORS = 32;
export const KINSMAN_AGE = 22;
const TEEN_AGE = 13;

const NAMES: Readonly<Record<Sex, readonly string[]>> = {
  m: ["Taras", "Ostap", "Lukas", "Jakob", "Petro", "Wendel", "Mykola", "Emeric", "Bohdan", "Konrad"],
  f: ["Olena", "Greta", "Marta", "Hanna", "Sofia", "Liesl", "Daryna", "Agnes", "Iryna", "Ursula"],
};

/** Hidden-roll scopes (exported so tests can pick secrets that force an outcome). */
export const lifecycleScope = {
  birth: (dynastyId: string, motherId: string, year: number) => `birth:${dynastyId}:${motherId}:${year}`,
  heredity: (dynastyId: string, year: number, idx: number) => `heredity:${dynastyId}:${year}:${idx}`,
  elder: (dynastyId: string, memberId: string, year: number) => `elder:${dynastyId}:${memberId}:${year}`,
};

export function birthChance(dyn: Pick<Dynasty, "homestead">): number {
  const nursery = dyn.homestead.homeCondition >= SOUND_HOME_CONDITION ? roomTier(dyn.homestead, "nursery") : 0;
  return 0.38 + 0.08 * nursery;
}

export function elderDeathChance(member: Pick<DynastyMember, "ageYears" | "traits">): number {
  const ironWill = member.traits.includes("iron_will") ? 0.03 : 0;
  return Math.max(0.02, Math.min(0.45, 0.06 + (member.ageYears - ELDER_DEATH_START_AGE) * 0.035 - ironWill));
}

const isAdult = (x: Pick<DynastyMember, "ageYears">) => x.ageYears >= GUILD_ADULT_AGE;
const roll = (world: WorldState, scope: string) => hiddenRoll(world.secret, scope);
const pick = <T>(r: number, items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(r * items.length))];

function freshId(dyn: Dynasty, base: string): string {
  let n = 0;
  while (dyn.members.some((x) => x.id === `${base}_${n}`)) n++;
  return `${base}_${n}`;
}

function headGuild(dyn: Dynasty): GuildId | null {
  return dyn.members.find((x) => x.isHead)?.guild ?? (Object.hasOwn(ORIGIN_DEFS, dyn.origin) ? ORIGIN_DEFS[dyn.origin].guild : null);
}

import type { TownId } from "../towns/registry";

/** Coming of age: every adult without a pawn gets one at the manor door, and a guildless one joins the head's guild as apprentice. */
function ensureAdultPawns(dyn: Dynasty, guild: GuildId | null, townId: TownId): Dynasty {
  const door = plotDoorway(dyn.manorPlotId, townId);
  const isNew = (x: DynastyMember) => isAdult(x) && !dyn.pawns.some((p) => p.memberId === x.id);
  const missing = dyn.members.filter(isNew);
  if (missing.length === 0) return dyn;
  const members = dyn.members.map((x) => (isNew(x) && x.guild === null && guild !== null ? { ...x, guild, guildRank: 0 as const } : x));
  const pawns: MemberPawn[] = missing.map((x) => ({ memberId: x.id, position: door, travel: null, activeTask: null }));
  return { ...dyn, members, pawns: [...dyn.pawns, ...pawns] };
}

function births(world: WorldState, dyn0: Dynasty, year: number): Dynasty {
  let dyn = dyn0;
  let idx = 0;
  const mothers = dyn0.members.filter((a) => a.sex === "f" && a.ageYears >= FERTILE_MIN_AGE && a.ageYears <= FERTILE_MAX_AGE_F);
  for (const a of mothers) {
    const b = dyn0.members.find((x) => x.id === a.spouseMemberId && x.spouseMemberId === a.id);
    if (!b || b.sex !== "m" || b.ageYears < FERTILE_MIN_AGE || b.ageYears > FERTILE_MAX_AGE_M) continue;
    if (dyn.members.length >= MAX_HOUSE_MEMBERS) break;
    if (roll(world, lifecycleScope.birth(dyn.id, a.id, year)) >= birthChance(dyn)) continue;
    const id = freshId(dyn, `mem_${dyn.id}_y${year}`);
    const sex: Sex = roll(world, `sex:${dyn.id}:${year}:${idx}`) < 0.5 ? "m" : "f";
    const pool = [...new Set([...a.traits, ...b.traits])];
    const inherit = pool.length > 0 && roll(world, lifecycleScope.heredity(dyn.id, year, idx)) < 0.65;
    const child: DynastyMember = {
      id,
      name: pick(roll(world, `name:${dyn.id}:${year}:${idx}`), NAMES[sex]),
      sex,
      ageYears: 0,
      role: "heir",
      traits: inherit ? [pick(roll(world, `trait:${dyn.id}:${year}:${idx}`), pool)] : [],
      isHead: false,
      guild: a.guild ?? b.guild,
      guildRank: 0,
      tradeXp: 0,
      parentIds: [a.id, b.id],
      ...DEFAULT_HEALTH_FIELDS,
    };
    dyn = { ...dyn, members: [...dyn.members, child] };
    idx++;
  }
  return dyn;
}

interface Passing {
  readonly world: WorldState;
  readonly dyn: Dynasty;
}

/** Elders may pass; their task escrow is refunded before the pawn goes. */
function elderPassing(world0: WorldState, dyn0: Dynasty, year: number): Passing {
  const dead = dyn0.members.filter(
    (x) => x.ageYears >= ELDER_DEATH_START_AGE && roll(world0, lifecycleScope.elder(dyn0.id, x.id, year)) < elderDeathChance(x)
  );
  if (dead.length === 0) return { world: world0, dyn: dyn0 };
  const deadIds = new Set(dead.map((x) => x.id));
  let seats: readonly TableSeat[] = world0.tableSeats;
  let workshops = world0.workshops;
  let gold = dyn0.gold;
  for (const p of dyn0.pawns) {
    const task = p.activeTask;
    if (!deadIds.has(p.memberId) || !task) continue;
    const payer = seats.find((s) => s.seatId === task.paidFromSeatId);
    if (payer) seats = seats.map((s) => (s === payer ? { ...s, pocketGold: s.pocketGold + task.escrowGold } : s));
    else gold += task.escrowGold;
    if (task.escrowRaw > 0 && task.targetWorkshopId !== undefined) {
      workshops = workshops.map((w) => (w.id === task.targetWorkshopId ? { ...w, rawStock: w.rawStock + task.escrowRaw } : w));
    }
  }
  const records: AncestorRecord[] = dead.map((x) => ({
    id: x.id,
    name: x.name,
    sex: x.sex,
    diedAtYear: year,
    ageAtDeath: x.ageYears,
    role: x.role,
    guild: x.guild,
    guildRank: x.guildRank,
    traits: [...x.traits],
    wasHead: x.isHead,
  }));
  const members = dyn0.members
    .filter((x) => !deadIds.has(x.id))
    .map((x) => {
      if (x.spouseMemberId === undefined || !deadIds.has(x.spouseMemberId)) return x;
      const { spouseMemberId: _widowed, ...rest } = x;
      return rest;
    });
  const dyn: Dynasty = {
    ...dyn0,
    gold,
    members,
    pawns: dyn0.pawns.filter((p) => !deadIds.has(p.memberId)),
    ancestors: [...(dyn0.ancestors ?? []), ...records].slice(-MAX_ANCESTORS),
  };
  return { world: { ...world0, tableSeats: seats, workshops }, dyn };
}

/**
 * Keeps at least one adult per seat (oldest teen steps up, else a kinsman arrives) and exactly one head:
 * the living head, else the eldest adult heir, else the late head's spouse, else the eldest adult.
 */
function ensureSuccession(world: WorldState, dyn0: Dynasty, year: number, guild: GuildId | null, headSpouseId: string | null): Dynasty {
  let dyn = dyn0;
  const seatCount = Math.max(1, world.tableSeats.filter((s) => s.dynastyId === dyn.id).length);
  while (dyn.members.filter(isAdult).length < seatCount) {
    const teen = dyn.members
      .filter((x) => !isAdult(x) && x.ageYears >= TEEN_AGE)
      .sort((a, b) => b.ageYears - a.ageYears || byId(a, b))[0];
    if (teen) {
      dyn = { ...dyn, members: dyn.members.map((x) => (x.id === teen.id ? { ...x, ageYears: GUILD_ADULT_AGE } : x)) };
      continue;
    }
    const id = freshId(dyn, `mem_${dyn.id}_kin_y${year}`);
    const sex: Sex = roll(world, `kin:${dyn.id}:${id}`) < 0.5 ? "m" : "f";
    const kin: DynastyMember = {
      id,
      name: pick(roll(world, `kin:name:${dyn.id}:${id}`), NAMES[sex]),
      sex,
      ageYears: KINSMAN_AGE,
      role: "warden",
      traits: [],
      isHead: false,
      guild,
      guildRank: guild === null ? 0 : 1,
      tradeXp: guild === null ? 0 : GUILD_RANK_DEFS[1].requiredTradeXp,
      ...DEFAULT_HEALTH_FIELDS,
    };
    dyn = { ...dyn, members: [...dyn.members, kin] };
  }
  dyn = ensureAdultPawns(dyn, guild, world.townId);

  const adults = dyn.members.filter(isAdult);
  const eldest = (xs: readonly DynastyMember[]) => [...xs].sort((a, b) => b.ageYears - a.ageYears || byId(a, b))[0];
  const head =
    adults.find((x) => x.isHead) ??
    eldest(adults.filter((x) => x.role === "heir")) ??
    adults.find((x) => x.id === headSpouseId) ??
    eldest(adults);
  const members = dyn.members.map((x) => (x.isHead === (x.id === head.id) ? x : { ...x, isHead: x.id === head.id }));
  const headPawn = dyn.pawns.filter((p) => p.memberId === head.id);
  return withPawns({ ...dyn, members }, [...headPawn, ...dyn.pawns.filter((p) => p.memberId !== head.id)]);
}

/** Seats whose member passed are rebound to an unbound living adult; `seatId`, `pocketGold`, `isHuman` and open vote ballots follow the seat. */
function rebindSeats(seats: readonly TableSeat[], dyn: Dynasty): { readonly seats: readonly TableSeat[]; readonly dyn: Dynasty } {
  const living = new Set(dyn.members.map((x) => x.id));
  const bound = new Set(seats.filter((s) => s.dynastyId === dyn.id && living.has(s.memberId)).map((s) => s.memberId));
  const order = [...dyn.members.filter((x) => isAdult(x) && x.isHead), ...dyn.members.filter((x) => isAdult(x) && !x.isHead)];
  const rebindMap = new Map<string, string>();
  const nextSeats = seats.map((s) => {
    if (s.dynastyId !== dyn.id || living.has(s.memberId)) return s;
    const heir = order.find((x) => !bound.has(x.id));
    if (!heir) return s;
    bound.add(heir.id);
    rebindMap.set(s.memberId, heir.id);
    return { ...s, memberId: heir.id };
  });
  if (rebindMap.size === 0 || dyn.houseVotes.length === 0) return { seats: nextSeats, dyn };
  const mapId = (id: string) => rebindMap.get(id) ?? id;
  const uniq = (ids: readonly string[]) => [...new Set(ids.map(mapId))];
  const houseVotes = dyn.houseVotes.map((v) => ({
    ...v,
    proposerMemberId: mapId(v.proposerMemberId),
    yesMemberIds: uniq(v.yesMemberIds),
    noMemberIds: uniq(v.noMemberIds),
  }));
  return { seats: nextSeats, dyn: { ...dyn, houseVotes } };
}

/** One new chronicle year for every house. Call when `yearOf(minute)` increases. */
export function stepYearLifecycle(world0: WorldState): WorldState {
  const year = chronicleYearOf(world0.minute);
  let world = world0;
  for (const d0 of world0.dynasties) {
    const guild = headGuild(d0);
    const headSpouseId = d0.members.find((x) => x.isHead)?.spouseMemberId ?? null;
    let dyn: Dynasty = { ...d0, members: d0.members.map((x) => ({ ...x, ageYears: x.ageYears + 1 })) };
    dyn = births(world, ensureAdultPawns(dyn, guild, world.townId), year);
    const passed = elderPassing(world, dyn, year);
    world = passed.world;
    dyn = ensureSuccession(world, passed.dyn, year, guild, headSpouseId);
    const rebound = rebindSeats(world.tableSeats, dyn);
    world = { ...world, dynasties: world.dynasties.map((d) => (d.id === dyn.id ? rebound.dyn : d)), tableSeats: rebound.seats };
  }
  return world;
}
