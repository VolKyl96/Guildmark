/**
 * Book of Hours mini-scenes (Sprint 04 §5): solo, PvP and co-op `1v1`/`2v2`/`3v3` tactical scenes with escrowed
 * stakes and a simultaneous hidden commit. Rival moves of the current round never cross `viewFor`.
 */
import { addCondition, hasCondition } from "../dynasty/health";
import { humanSeatCount, VOTE_GOLD_THRESHOLD, type ResolvedActor } from "../dynasty/houseSeats";
import type { TraitId } from "../dynasty/traits";
import { GUILD_ADULT_AGE } from "../economy/guilds";
import { endVendetta } from "../politics/court";
import { recordDiplomacy } from "../politics/diplomacy";
import { spendableTreasury } from "../politics/magistrat";
import { creditHouse } from "../politics/pacts";
import { vendettaBetween } from "../politics/syndicateIds";
import { hiddenRoll } from "../rng/prng";
import { seasonIndexOf } from "./disaster";
import type { Dynasty, WorldState } from "./types";
import { SCENE_MAX_STAKE_GOLD, SCENE_MOVES, type BookSceneKind, type BookSceneState, type SceneMoveId, type SceneParticipant, type SceneSide } from "./sceneIds";

export * from "./sceneIds";

export const SCENE_WINDOW_MINUTES = 30;
export const VENDETTA_MIN_STAKE_GOLD = 20;
export const ARCHERY_CUP_GOLD = 24;
export const ROUND_WIN_POINTS = 2;
export const SYNERGY_POINTS: Readonly<Record<1 | 2 | 3, number>> = { 1: 0, 2: 2, 3: 4 };
export const SCENE_RENOWN: Readonly<Record<BookSceneKind, number>> = {
  tavern_dice: 0, tafl_board: 0, public_disputation: 8, archery_tourney: 6, honor_duel: 6,
};
export const TAFL_TRUST = 10;
const SPARRING_KINDS: ReadonlySet<BookSceneKind> = new Set(["public_disputation", "archery_tourney"]);
const EDGE_TRAITS: Readonly<Record<BookSceneKind, TraitId>> = {
  tavern_dice: "keen_merchant", tafl_board: "keen_merchant", public_disputation: "sharp_tongue",
  archery_tourney: "iron_will", honor_duel: "iron_will",
};
const BEATS: Readonly<Record<SceneMoveId, SceneMoveId>> = { press: "feint", feint: "ward", ward: "press" };

export const isSceneOpen = (world: Pick<WorldState, "activeScene">): boolean => !!world.activeScene && world.activeScene.phase !== "resolved";
const house = (world: WorldState, id: string): Dynasty | undefined => world.dynasties.find((d) => d.id === id);
const side = (s: BookSceneState, x: SceneSide) => s.participants.filter((p) => p.side === x);
const withScene = (world: WorldState, activeScene: BookSceneState): WorldState => ({ ...world, activeScene });

/** An adult of the actor's house not driven by another human seat. */
function memberFor(world: WorldState, r: ResolvedActor, requested: string | undefined): string | null {
  const id = requested ?? r.memberId;
  const mem = r.dynasty.members.find((x) => x.id === id);
  const held = world.tableSeats.some((s) => s.dynastyId === r.dynasty.id && s.isHuman && s.memberId === id && s.seatId !== r.seat?.seatId);
  return mem && mem.ageYears >= GUILD_ADULT_AGE && !held ? id : null;
}

/** Debits the stake from the seat pocket when it covers it, else the house chest; `null` when unaffordable. */
function payStake(world: WorldState, dynastyId: string, seatId: string | null, gold: number): WorldState | null {
  if (gold === 0) return world;
  const seat = seatId === null ? undefined : world.tableSeats.find((s) => s.seatId === seatId);
  if (seat && seat.pocketGold >= gold) {
    return { ...world, tableSeats: world.tableSeats.map((s) => (s === seat ? { ...s, pocketGold: s.pocketGold - gold } : s)) };
  }
  const d = house(world, dynastyId);
  // shortcut: a vote-sized stake from a shared chest is refused, like wergild; route it through a House Vote if needed.
  if (!d || d.gold < gold || (gold >= VOTE_GOLD_THRESHOLD && humanSeatCount(world, dynastyId) >= 2)) return null;
  return { ...world, dynasties: world.dynasties.map((x) => (x.id === dynastyId ? { ...x, gold: x.gold - gold } : x)) };
}

function addParticipant(world: WorldState, s: BookSceneState, p: Omit<SceneParticipant, "seatKey" | "stakePaidGold">, seatId: string | null, stake: number): WorldState | null {
  const seatKey = `${p.dynastyId}:${p.memberId}`;
  if (s.participants.some((x) => x.seatKey === seatKey || (x.dynastyId === p.dynastyId && x.side !== p.side))) return null;
  if (side(s, p.side).length >= s.teamSize) return null;
  const paid = payStake(world, p.dynastyId, seatId, stake);
  if (!paid) return null;
  return withScene(paid, { ...s, participants: [...s.participants, { ...p, seatKey, stakePaidGold: stake }], stakeEscrowGold: s.stakeEscrowGold + stake });
}

/** Seats bot adults on side B (paying the stake, or sparring for free in public contests). */
function fillWithBots(world0: WorldState, botHouses: readonly Dynasty[]): WorldState {
  let world = world0;
  for (const d of botHouses) {
    for (const mem of d.members) {
      const s = world.activeScene!;
      if (side(s, "B").length >= s.teamSize) return world;
      if (mem.ageYears < GUILD_ADULT_AGE) continue;
      const gold = house(world, d.id)?.gold ?? 0;
      const stake = gold >= s.stakePerMemberGold ? s.stakePerMemberGold : SPARRING_KINDS.has(s.kind) ? 0 : -1;
      if (stake < 0) continue;
      world = addParticipant(world, s, { dynastyId: d.id, memberId: mem.id, side: "B", isBot: true }, null, stake) ?? world;
    }
  }
  return world;
}

const playing = (world: WorldState, s: BookSceneState): WorldState =>
  withScene(world, { ...s, phase: "playing", expiresAtMinute: world.minute + SCENE_WINDOW_MINUTES });

export interface OpenSceneOrder {
  readonly kind: BookSceneKind;
  readonly teamSize: 1 | 2 | 3;
  readonly stakeGold: number;
  readonly opponentDynastyId?: string;
  readonly memberId?: string;
}

export function openBookScene(world: WorldState, r: ResolvedActor, o: OpenSceneOrder): WorldState {
  if (isSceneOpen(world) || !Number.isInteger(o.stakeGold) || o.stakeGold < 0 || o.stakeGold > SCENE_MAX_STAKE_GOLD) return world;
  const opponent = o.opponentDynastyId === undefined ? null : house(world, o.opponentDynastyId);
  if (opponent === undefined || opponent?.id === r.dynasty.id) return world;
  const memberId = memberFor(world, r, o.memberId);
  if (!memberId) return world;
  const feud = o.kind === "honor_duel" && opponent && vendettaBetween(world, r.dynasty.id, opponent.id);
  const stake = feud ? Math.max(VENDETTA_MIN_STAKE_GOLD, o.stakeGold * 2) : o.stakeGold;
  const cup = o.kind === "archery_tourney" ? Math.min(ARCHERY_CUP_GOLD, spendableTreasury(world.townTreasuryGold)) : 0;
  const scene: BookSceneState = {
    id: `scene:${world.minute}`, kind: o.kind, teamSize: o.teamSize, phase: "lobby", stakePerMemberGold: stake,
    stakeEscrowGold: cup, round: 1, maxRounds: o.kind === "tavern_dice" ? 2 : 3, scoreA: 0, scoreB: 0, participants: [],
    committedMoves: {}, lastRoundMoves: {}, winnerSide: null, expiresAtMinute: world.minute + SCENE_WINDOW_MINUTES,
  };
  let out = addParticipant({ ...world, townTreasuryGold: world.townTreasuryGold - cup }, scene, { dynastyId: r.dynasty.id, memberId, side: "A", isBot: false }, r.seat?.seatId ?? null, stake);
  if (!out) return world;
  if (opponent?.isBot || (!opponent && o.teamSize === 1)) {
    const bots = opponent ? [opponent] : out.dynasties.filter((d) => d.isBot && d.id !== r.dynasty.id);
    // The town's champion is drawn from the hidden seed so a table cannot pick its sparring partner.
    const k = bots.length === 0 ? 0 : Math.floor(hiddenRoll(world.secret, scene.id) * bots.length);
    out = fillWithBots(out, [...bots.slice(k), ...bots.slice(0, k)]);
  }
  const s = out.activeScene!;
  return s.teamSize === 1 && side(s, "B").length >= 1 ? playing(out, s) : out;
}

export function joinBookScene(world: WorldState, r: ResolvedActor, sceneId: string, x: SceneSide, requested?: string): WorldState {
  const s = world.activeScene;
  const memberId = memberFor(world, r, requested);
  if (!s || s.id !== sceneId || s.phase !== "lobby" || !memberId) return world;
  const out = addParticipant(world, s, { dynastyId: r.dynasty.id, memberId, side: x, isBot: false }, r.seat?.seatId ?? null, s.stakePerMemberGold);
  if (!out) return world;
  const next = out.activeScene!;
  return side(next, "A").length === next.teamSize && side(next, "B").length === next.teamSize ? playing(out, next) : out;
}

/** Refunds every stake to its house chest and the cup to the treasury: zero coins lost. */
function refundScene(world: WorldState, s: BookSceneState, winnerSide: "draw" | null): WorldState {
  let out = world;
  for (const p of s.participants) out = creditHouse(out, p.dynastyId, p.stakePaidGold);
  const cup = s.stakeEscrowGold - s.participants.reduce((sum, p) => sum + p.stakePaidGold, 0);
  return withScene({ ...out, townTreasuryGold: out.townTreasuryGold + cup }, { ...s, phase: "resolved", stakeEscrowGold: 0, committedMoves: {}, winnerSide });
}

export function cancelBookScene(world: WorldState, r: ResolvedActor, sceneId: string): WorldState {
  const s = world.activeScene;
  if (!s || s.id !== sceneId || s.phase !== "lobby" || s.participants[0]?.dynastyId !== r.dynasty.id) return world;
  return refundScene(world, s, null);
}

const pickFor = (world: WorldState, s: BookSceneState, seatKey: string): SceneMoveId =>
  SCENE_MOVES[Math.floor(hiddenRoll(world.secret, `${s.id}:${s.round}:${seatKey}`) * SCENE_MOVES.length)];

function edge(world: WorldState, s: BookSceneState, p: SceneParticipant): number {
  const mem = house(world, p.dynastyId)?.members.find((x) => x.id === p.memberId);
  if (!mem) return 0;
  const scar = (s.kind === "honor_duel" || s.kind === "archery_tourney") && hasCondition(mem, "battle_scar");
  return mem.traits.includes(EDGE_TRAITS[s.kind]) || scar ? 1 : 0;
}

/** Points of one round: `+2` per won matchup, `+1` per trait edge, team synergy for all-distinct moves. */
export function scoreSceneRound(world: WorldState, s: BookSceneState, moves: Readonly<Record<string, SceneMoveId>>): { a: number; b: number } {
  const A = side(s, "A");
  const B = side(s, "B");
  const mv = (p: SceneParticipant) => moves[p.seatKey];
  let a = 0;
  let b = 0;
  for (let i = 0; i < Math.max(A.length, B.length); i++) {
    const ma = mv(A[i % A.length]);
    const mb = mv(B[i % B.length]);
    if (BEATS[ma] === mb) a += ROUND_WIN_POINTS;
    else if (BEATS[mb] === ma) b += ROUND_WIN_POINTS;
  }
  const team = (ps: readonly SceneParticipant[]) =>
    ps.reduce((sum, p) => sum + edge(world, s, p), 0) + (ps.length >= 2 && new Set(ps.map(mv)).size === ps.length ? SYNERGY_POINTS[ps.length as 2 | 3] : 0);
  return { a: a + team(A), b: b + team(B) };
}

function rewardWinners(world: WorldState, s: BookSceneState, winners: readonly string[], losers: readonly string[]): WorldState {
  let out = world;
  for (const id of winners) {
    out = {
      ...out,
      dynasties: out.dynasties.map((d) => {
        if (d.id !== id) return d;
        const renown = d.renown + SCENE_RENOWN[s.kind];
        if (s.kind === "tavern_dice") return { ...d, renown, secretBag: { ...d.secretBag, scoutedDisasterSeason: seasonIndexOf(world.minute) } };
        if (s.kind !== "honor_duel") return { ...d, renown };
        const scarred = new Set(s.participants.filter((p) => p.dynastyId === id).map((p) => p.memberId));
        return { ...d, renown, members: d.members.map((m) => (scarred.has(m.id) ? addCondition(m, "battle_scar", world.minute) : m)) };
      }),
    };
    for (const loser of losers) {
      if (s.kind === "tafl_board") out = recordDiplomacy(out, id, loser, "sealed_pact", TAFL_TRUST);
      const feud = s.kind === "honor_duel" ? vendettaBetween(out, id, loser) : null;
      if (feud) out = endVendetta(out, feud.id);
    }
  }
  return out;
}

/** Splits the pot among the winning participants (remainder to the treasury); a draw refunds. */
function finishScene(world: WorldState, s: BookSceneState): WorldState {
  if (s.scoreA === s.scoreB) return refundScene(world, s, "draw");
  const win: SceneSide = s.scoreA > s.scoreB ? "A" : "B";
  const winners = side(s, win);
  const share = Math.floor(s.stakeEscrowGold / winners.length);
  let out: WorldState = { ...world, townTreasuryGold: world.townTreasuryGold + (s.stakeEscrowGold - share * winners.length) };
  for (const p of winners) out = creditHouse(out, p.dynastyId, share);
  const houses = (ps: readonly SceneParticipant[]) => [...new Set(ps.map((p) => p.dynastyId))];
  out = rewardWinners(out, s, houses(winners), houses(side(s, win === "A" ? "B" : "A")));
  return withScene(out, { ...s, phase: "resolved", stakeEscrowGold: 0, committedMoves: {}, winnerSide: win });
}

/** Auto-picks for `who`, scores the round, then advances it or finishes the scene. */
function resolveRound(world: WorldState, s0: BookSceneState, who: (p: SceneParticipant) => boolean): WorldState {
  const moves = { ...s0.committedMoves };
  for (const p of s0.participants) if (!Object.hasOwn(moves, p.seatKey) && who(p)) moves[p.seatKey] = pickFor(world, s0, p.seatKey);
  if (!s0.participants.every((p) => Object.hasOwn(moves, p.seatKey))) return withScene(world, { ...s0, committedMoves: moves });
  const pts = scoreSceneRound(world, s0, moves);
  const s: BookSceneState = { ...s0, scoreA: s0.scoreA + pts.a, scoreB: s0.scoreB + pts.b, committedMoves: {}, lastRoundMoves: moves };
  if (s.round >= s.maxRounds) return finishScene(world, s);
  return withScene(world, { ...s, round: (s.round + 1) as 2 | 3, expiresAtMinute: world.minute + SCENE_WINDOW_MINUTES });
}

const humansDone = (s: BookSceneState) => s.participants.every((p) => p.isBot || Object.hasOwn(s.committedMoves, p.seatKey));

export function chooseSceneMove(world0: WorldState, r: ResolvedActor, sceneId: string, move: SceneMoveId, requested?: string): WorldState {
  let world = world0;
  let s = world.activeScene;
  const memberId = memberFor(world, r, requested);
  if (!s || s.id !== sceneId || !memberId) return world0;
  // The opener may start a part-filled lobby once both sides have a champion.
  if (s.phase === "lobby" && s.participants[0]?.dynastyId === r.dynasty.id && side(s, "A").length > 0 && side(s, "B").length > 0) {
    world = playing(world, s);
    s = world.activeScene!;
  }
  const seatKey = `${r.dynasty.id}:${memberId}`;
  const p = s.participants.find((x) => x.seatKey === seatKey);
  if (s.phase !== "playing" || !p || p.isBot || Object.hasOwn(s.committedMoves, seatKey)) return world0;
  const next = { ...s, committedMoves: { ...s.committedMoves, [seatKey]: move } };
  return humansDone(next) ? resolveRound(world, next, (x) => x.isBot) : withScene(world, next);
}

/** Lobby timeout refunds; a playing round resolves once humans are in, or at its deadline with auto-picks. */
export function stepScenes(world: WorldState): WorldState {
  const s = world.activeScene;
  if (!s || s.phase === "resolved") return world;
  const due = world.minute >= s.expiresAtMinute;
  if (s.phase === "lobby") return due ? refundScene(world, s, null) : world;
  if (due) return resolveRound(world, s, () => true);
  return humansDone(s) ? resolveRound(world, s, (x) => x.isBot) : world;
}
