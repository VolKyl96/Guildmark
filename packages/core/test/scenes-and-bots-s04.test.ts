import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand, balanceFailures, createInitialWorld, hasCondition, MIN_TREASURY_RESERVE_GOLD, MINUTES_PER_DAY, openFairAuction,
  PLAYER_DYNASTY_ID, runBalanceScenario, runBotTurn, scoreSceneRound, seasonIndexOf, stepBotPolitics, stepWorld, totalWorldGold,
  trustBetween, viewFor, type Dynasty, type SceneMoveId, type WorldState,
} from "../src/index";

const PLAYER = PLAYER_DYNASTY_ID;
const BRUNO = "dyn_bruno";
const HOLTZ = "dyn_holtz";
const RAVEN = "dyn_raven";
const ERASMUS = "dyn_erasmus";
const GOLDSCALE = "dyn_goldscale";

const house = (w: WorldState, id: string): Dynasty => w.dynasties.find((d) => d.id === id)!;
const key = (w: WorldState, id: string) => `${id}:${w.tableSeats.find((s) => s.seatId === id)!.memberId}`;
/** Day 2, 10:00, every house rich; `humans` turns every bot house into a human one so tests drive each move. */
const table = (humans = true): WorldState => {
  const w0 = createInitialWorld({ secret: 7 });
  const dynasties = w0.dynasties.map((d) => ({ ...d, gold: 400, isBot: humans ? false : d.isBot }));
  return { ...w0, dynasties, minute: MINUTES_PER_DAY + 10 * 60 };
};
const cmd = (w: WorldState, id: string, c: object) => applyPlayerCommand(w, id, c);
const open = (w: WorldState, c: object) => cmd(w, PLAYER, { type: "openBookScene", teamSize: 1, stakeGold: 10, ...c });
const join = (w: WorldState, id: string, side: "A" | "B") => cmd(w, id, { type: "joinBookScene", sceneId: w.activeScene!.id, side });
const move = (w: WorldState, id: string, m: SceneMoveId) => cmd(w, id, { type: "chooseSceneMove", sceneId: w.activeScene!.id, move: m });
/** Plays every round with fixed moves per house. */
function play(w0: WorldState, moves: Readonly<Record<string, SceneMoveId>>): WorldState {
  let w = w0;
  for (let r = 0; r < 3 && w.activeScene!.phase === "playing"; r++) for (const [id, m] of Object.entries(moves)) w = move(w, id, m);
  return w;
}

describe("Book of Hours scenes", () => {
  it("1v1 PvP tafl: escrows both stakes, masks the rival's sealed move, pays the winner and builds trust", () => {
    const w0 = table();
    const total = totalWorldGold(w0);
    const lobby = open(w0, { kind: "tafl_board", opponentDynastyId: BRUNO });
    expect(lobby.activeScene).toMatchObject({ phase: "lobby", stakeEscrowGold: 10, maxRounds: 3 });
    const w1 = join(lobby, BRUNO, "B");
    expect(w1.activeScene).toMatchObject({ phase: "playing", stakeEscrowGold: 20 });
    expect(house(w1, BRUNO).gold).toBe(390);

    const sealed = move(w1, PLAYER, "press");
    const rival = viewFor(sealed, BRUNO).activeScene!;
    expect(rival).not.toHaveProperty("committedMoves");
    expect(rival.ownCommittedMoves).toEqual({});
    expect(rival.committedSeatKeys).toEqual([key(w1, PLAYER)]);
    expect(viewFor(sealed, null).activeScene!.ownCommittedMoves).toEqual({});
    expect(viewFor(sealed, PLAYER).activeScene!.ownCommittedMoves).toEqual({ [key(w1, PLAYER)]: "press" });
    expect(move(sealed, PLAYER, "ward")).toBe(sealed);

    const round1 = move(sealed, BRUNO, "feint");
    expect(round1.activeScene).toMatchObject({ round: 2, committedMoves: {} });
    expect(viewFor(round1, BRUNO).activeScene!.lastRoundMoves).toEqual({ [key(w1, PLAYER)]: "press", [key(w1, BRUNO)]: "feint" });

    const done = play(round1, { [PLAYER]: "press", [BRUNO]: "feint" });
    expect(done.activeScene).toMatchObject({ phase: "resolved", winnerSide: "A", stakeEscrowGold: 0 });
    expect(house(done, PLAYER).gold).toBe(410);
    expect(trustBetween(done, PLAYER, BRUNO)).toBe(trustBetween(w0, PLAYER, BRUNO) + 10);
    expect(totalWorldGold(done)).toBe(total);
  });

  it("solo vs the town seats a bot at once; bots auto-pick and the scene resolves to the coin", () => {
    const w0 = table(false);
    const total = totalWorldGold(w0);
    let w = open(w0, { kind: "tavern_dice" });
    const s = w.activeScene!;
    expect(s.phase).toBe("playing");
    expect(s.participants.filter((p) => p.side === "B" && p.isBot)).toHaveLength(1);
    expect(s.stakeEscrowGold).toBe(20);
    w = play(w, { [PLAYER]: "ward" });
    expect(w.activeScene).toMatchObject({ phase: "resolved", stakeEscrowGold: 0 });
    expect(totalWorldGold(w)).toBe(total);
    // Free sparring: a broke bot still takes the field in public contests.
    const broke = { ...w0, dynasties: w0.dynasties.map((d) => (d.isBot ? { ...d, gold: 0 } : d)) };
    expect(open(broke, { kind: "archery_tourney" }).activeScene!.participants[1]).toMatchObject({ stakePaidGold: 0, isBot: true });
    expect(open(broke, { kind: "tavern_dice" }).activeScene!.phase).toBe("lobby");
  });

  it("tavern dice winners scout this season's disaster", () => {
    const w = play(join(open(table(), { kind: "tavern_dice", opponentDynastyId: RAVEN }), RAVEN, "B"), { [PLAYER]: "feint", [RAVEN]: "ward" });
    expect(w.activeScene).toMatchObject({ winnerSide: "A", maxRounds: 2 });
    expect(house(w, PLAYER).secretBag.scoutedDisasterSeason).toBe(seasonIndexOf(w.minute));
    expect(house(w, RAVEN).secretBag.scoutedDisasterSeason).toBeUndefined();
  });

  it("2v2 and 3v3 teams earn synergy for complementary moves", () => {
    let w = open(table(), { kind: "public_disputation", teamSize: 3 });
    for (const [id, side] of [[HOLTZ, "A"], [ERASMUS, "A"], [BRUNO, "B"], [GOLDSCALE, "B"]] as const) w = join(w, id, side);
    expect(w.activeScene!.phase).toBe("lobby");
    w = join(w, RAVEN, "B");
    const s = w.activeScene!;
    expect(s).toMatchObject({ phase: "playing", stakeEscrowGold: 60 });
    const at = (a: SceneMoveId[], b: SceneMoveId[]) => {
      const keys = s.participants.map((p) => p.seatKey);
      return scoreSceneRound(w, s, Object.fromEntries([...a, ...b].map((m, i) => [keys[i], m])));
    };
    // Every matchup is a tie, so only synergy (and fixed trait edges) differ.
    expect(at(["press", "feint", "ward"], ["press", "feint", "ward"]).a - at(["press", "press", "press"], ["press", "press", "press"]).a).toBe(4);

    const total = totalWorldGold(w);
    const renown = house(w, HOLTZ).renown;
    const done = play(w, { [PLAYER]: "press", [HOLTZ]: "feint", [ERASMUS]: "ward", [BRUNO]: "ward", [GOLDSCALE]: "press", [RAVEN]: "feint" });
    expect(done.activeScene!.phase).toBe("resolved");
    expect(totalWorldGold(done)).toBe(total);
    if (done.activeScene!.winnerSide === "A") expect(house(done, HOLTZ).renown).toBe(renown + 8);

    let duo = open(table(), { kind: "tafl_board", teamSize: 2 });
    for (const [id, side] of [[HOLTZ, "A"], [BRUNO, "B"], [GOLDSCALE, "B"]] as const) duo = join(duo, id, side);
    const d = duo.activeScene!;
    const k = d.participants.map((p) => p.seatKey);
    const pair = (a: SceneMoveId) => scoreSceneRound(duo, d, { [k[0]]: "press", [k[1]]: a, [k[2]]: "press", [k[3]]: a });
    expect(pair("ward").a - pair("press").a).toBe(2);
  });

  it("cancels a lobby (or lets it lapse) with every stake and the archery cup returned", () => {
    const w0 = table();
    const lobby = open(w0, { kind: "archery_tourney", teamSize: 2, stakeGold: 30 });
    expect(lobby.activeScene!.stakeEscrowGold).toBe(54);
    expect(lobby.townTreasuryGold).toBe(w0.townTreasuryGold - 24);
    const joined = join(lobby, BRUNO, "B");
    expect(cmd(joined, BRUNO, { type: "cancelBookScene", sceneId: joined.activeScene!.id })).toBe(joined);
    const cancelled = cmd(joined, PLAYER, { type: "cancelBookScene", sceneId: joined.activeScene!.id });
    expect(cancelled.activeScene).toMatchObject({ phase: "resolved", stakeEscrowGold: 0 });
    expect(cancelled.townTreasuryGold).toBe(w0.townTreasuryGold);
    expect([house(cancelled, PLAYER).gold, house(cancelled, BRUNO).gold]).toEqual([400, 400]);
    const lapsed = stepWorld(joined, 30);
    expect(lapsed.activeScene!.phase).toBe("resolved");
    expect(totalWorldGold(lapsed)).toBe(totalWorldGold(w0));
    // One open scene at a time; hostile keys never reach the simulation.
    expect(open(lobby, { kind: "tafl_board" })).toBe(lobby);
    expect(open(w0, { kind: "tafl_board", opponentDynastyId: "__proto__" })).toBe(w0);
    expect(open(w0, { kind: "tafl_board", stakeGold: 101 })).toBe(w0);
    expect(open(w0, { kind: "tafl_board", stakeGold: Number.NaN })).toBe(w0);
  });

  it("an honour duel between feuding houses doubles the stake, scars the victor and ends the vendetta", () => {
    const w0 = { ...table(), vendettas: [{ id: "vd:1", aggrievedDynastyId: BRUNO, culpritDynastyId: PLAYER, startedAtMinute: 0 }] };
    const w1 = join(open(w0, { kind: "honor_duel", opponentDynastyId: BRUNO, stakeGold: 15 }), BRUNO, "B");
    expect(w1.activeScene).toMatchObject({ stakePerMemberGold: 30, stakeEscrowGold: 60 });
    const renown = house(w1, BRUNO).renown;
    const done = play(w1, { [PLAYER]: "press", [BRUNO]: "ward" });
    expect(done.activeScene!.winnerSide).toBe("B");
    expect(done.vendettas).toEqual([]);
    expect(house(done, BRUNO).renown).toBe(renown + 6);
    const victor = house(done, BRUNO).members.find((m) => m.id === done.tableSeats.find((s) => s.seatId === BRUNO)!.memberId)!;
    expect(hasCondition(victor, "battle_scar")).toBe(true);
    expect(victor.maxEnergy).toBeGreaterThan(house(w1, BRUNO).members.find((m) => m.id === victor.id)!.maxEnergy);
    expect(house(done, BRUNO).gold).toBe(370 + 60);
  });

  it("a stalled round resolves at its deadline with hidden auto-picks", () => {
    const w1 = move(join(open(table(), { kind: "tafl_board", opponentDynastyId: BRUNO }), BRUNO, "B"), PLAYER, "press");
    expect(stepWorld(w1, 29).activeScene!.round).toBe(1);
    const due = stepWorld(w1, 30).activeScene!;
    expect(due.round).toBe(2);
    expect(due.lastRoundMoves[key(w1, PLAYER)]).toBe("press");
  });
});

describe("Sprint 04 bots act only through applyPlayerCommand", () => {
  it("bid at a live blitz every 5 minutes, capped at 45", () => {
    const w0 = openFairAuction({ ...table(false), minute: MINUTES_PER_DAY + 600 });
    const a = w0.activeAuction!;
    const bid = stepBotPolitics(w0);
    expect(bid).toEqual(applyPlayerCommand(w0, GOLDSCALE, { type: "placeAuctionBid", auctionId: a.id, bidGold: a.minNextBidGold }));
    expect(stepBotPolitics({ ...w0, minute: w0.minute + 1 })).toEqual({ ...w0, minute: w0.minute + 1 });
    const dear = { ...w0, activeAuction: { ...a, minNextBidGold: 50 } };
    expect(stepBotPolitics(dear)).toBe(dear);
  });

  it("Erasmus runs for Tribune, a Burgomaster decrees and the bench votes on open cases", () => {
    const w0 = table(false);
    const w = runBotTurn(w0, ERASMUS);
    expect(w.magistrat.offices.peoples_tribune.votes[ERASMUS]).toBe(ERASMUS);
    const mayor = w0.magistrat.offices.burgomaster.holderDynastyId!;
    expect(runBotTurn(w0, mayor).magistrat.decree).not.toBe("standard_charter");

    const ev = { id: "ev:1", kind: "neglected_weights", culpritDynastyId: PLAYER, victimDynastyId: ERASMUS, fineGold: 25, issuedAtMinute: 0 } as const;
    const filed = applyPlayerCommand({ ...w0, dynasties: w0.dynasties.map((d) => (d.id === ERASMUS ? { ...d, ownEvidence: [ev] } : d)) }, ERASMUS, { type: "fileCourtCase", evidenceId: "ev:1" });
    const voted = runBotTurn(filed, GOLDSCALE);
    expect(voted.courtCases[0].voterDynastyIds).toContain(GOLDSCALE);
    expect(totalWorldGold(voted)).toBe(totalWorldGold(filed));
  });

  it("Holtz offers Bruno an ore supply route and Bruno seals it", () => {
    const w0 = table(false);
    const offered = runBotTurn(w0, HOLTZ);
    const pp = offered.pactProposals.find((x) => x.proposerDynastyId === HOLTZ)!;
    expect(pp.clause).toMatchObject({ kind: "supply_route", goodId: "ore", buyerDynastyId: BRUNO });
    const sealed = runBotTurn(offered, BRUNO);
    expect(sealed.pactProposals).toEqual([]);
    expect(sealed.pacts.some((p) => p.clause?.kind === "supply_route" && p.partyBDynastyId === BRUNO)).toBe(true);
    expect(runBotTurn(sealed, HOLTZ).pactProposals).toEqual([]);
  });
});

describe("2-year balance with Sprint 04 bots", () => {
  it("stays deterministic to the coin and healthy for the yeomen and freeman tables", () => {
    for (const playerOrigin of ["yeomen", "freeman"] as const) {
      const a = runBalanceScenario({ years: 2, playerOrigin, drivePlayerWithAi: true });
      const b = runBalanceScenario({ years: 2, playerOrigin, drivePlayerWithAi: true });
      expect(a).toEqual(b);
      expect(balanceFailures(a)).toEqual([]);
      expect(a.treasuryGold).toBeGreaterThanOrEqual(MIN_TREASURY_RESERVE_GOLD);
    }
  }, 60_000);
});
