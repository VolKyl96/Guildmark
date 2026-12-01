import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand,
  createInitialWorld,
  DEFAULT_POCKET_GOLD,
  ensureHouseSeats,
  FOUND_WORKSHOP_COST_GOLD,
  HOUSE_VOTE_TTL_MINUTES,
  PLAYER_DYNASTY_ID,
  startingGoldForSeats,
  stepWorld,
  totalWorldGold,
  viewFor,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const S1 = PLAYER_DYNASTY_ID;
const S2 = `${PLAYER_DYNASTY_ID}:s2`;
const S3 = `${PLAYER_DYNASTY_ID}:s3`;
const FOUND = { type: "foundWorkshop", plotId: "ws_vacant_upper", kind: "farmstead" } as const;

function coop(seats: 1 | 2 | 3 | 4 = 3): WorldState {
  return createInitialWorld({ secret: SECRET, playerHouseSeatCount: seats });
}
const house = (w: WorldState) => w.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
const pawn = (w: WorldState, memberId: string) => house(w).pawns.find((p) => p.memberId === memberId)!;
const seat = (w: WorldState, seatId: string) => w.tableSeats.find((s) => s.seatId === seatId)!;

describe("Shared House seats", () => {
  it("binds 1..4 human seats to adult pawns and keeps world gold identical for every seat count", () => {
    const totals = new Set<number>();
    for (const n of [1, 2, 3, 4] as const) {
      const w = coop(n);
      totals.add(totalWorldGold(w));
      const seats = w.tableSeats.filter((s) => s.dynastyId === PLAYER_DYNASTY_ID);
      expect(seats.map((s) => s.isHuman)).toEqual(Array(n).fill(true));
      expect(new Set(seats.map((s) => s.memberId)).size).toBe(n);
      for (const s of seats) expect(house(w).pawns.some((p) => p.memberId === s.memberId)).toBe(true);
      expect(seats.every((s) => s.pocketGold === (n >= 2 ? DEFAULT_POCKET_GOLD : 0))).toBe(true);
      expect(house(w).gold).toBe(startingGoldForSeats(house(coop(1)).gold, n));
      expect(house(w).hero).toBe(house(w).pawns[0]);
    }
    expect(totals.size).toBe(1);
    expect(coop(3).tableSeats.filter((s) => !s.isHuman).map((s) => s.seatId)).toEqual(["dyn_goldscale", "dyn_bruno", "dyn_raven", "dyn_holtz", "dyn_erasmus"]);
  });

  it("lets 3 partners walk and run deeds on their own pawns without interfering, conserving gold", () => {
    let w = coop(3);
    const total0 = totalWorldGold(w);
    const [m1, m2, m3] = [S1, S2, S3].map((id) => seat(w, id).memberId);

    w = applyPlayerCommand(w, S1, { type: "moveHero", target: { x: 2300, y: 1450 } });
    w = applyPlayerCommand(w, S2, { type: "moveHero", target: { x: 900, y: 700 } });
    w = applyPlayerCommand(w, S3, { type: "startHeroTask", kind: "guild_petition" });
    expect(pawn(w, m1).travel).not.toBeNull();
    expect(pawn(w, m2).travel).not.toBeNull();
    expect(pawn(w, m3).activeTask?.paidFromSeatId).toBe(S3);
    expect(seat(w, S3).pocketGold).toBe(DEFAULT_POCKET_GOLD - pawn(w, m3).activeTask!.escrowGold);

    // A partner may not drive another human partner's pawn.
    expect(applyPlayerCommand(w, S2, { type: "cancelHeroTask", memberId: m3 })).toBe(w);
    expect(applyPlayerCommand(w, S2, { type: "moveHero", target: { x: 10, y: 10 }, memberId: m1 })).toBe(w);

    for (let i = 0; i < 200; i++) {
      w = stepWorld(w, 1);
      expect(totalWorldGold(w)).toBe(total0);
    }
    expect(pawn(w, m1).position).not.toEqual(pawn(w, m2).position);
    expect(pawn(w, m3).activeTask).toBeNull();
    expect(house(w).hero).toBe(pawn(w, m1));

    // Cancelling refunds the pocket that paid, not the house chest.
    const started = applyPlayerCommand(w, S3, { type: "startHeroTask", kind: "guild_petition" });
    const cancelled = applyPlayerCommand(started, S3, { type: "cancelHeroTask" });
    expect(seat(cancelled, S3).pocketGold).toBe(seat(w, S3).pocketGold);
    expect(house(cancelled).gold).toBe(house(w).gold);
  });

  it("gates foundWorkshop behind a House Vote with escrow: majority executes, no-majority / expiry refunds 100%", () => {
    const w0 = coop(3);
    const total0 = totalWorldGold(w0);
    const gold0 = house(w0).gold;

    const proposed = applyPlayerCommand(w0, S1, FOUND);
    const vote = house(proposed).houseVotes[0];
    expect(vote.escrowGold).toBe(FOUND_WORKSHOP_COST_GOLD);
    expect(house(proposed).gold).toBe(gold0 - FOUND_WORKSHOP_COST_GOLD);
    expect(proposed.workshops.some((ws) => ws.plotId === "ws_vacant_upper")).toBe(false);
    expect(totalWorldGold(proposed)).toBe(total0);
    // Double vote by the proposer and votes from rival houses change nothing.
    expect(applyPlayerCommand(proposed, S1, { type: "castHouseVote", voteId: vote.id, vote: "yes" })).toBe(proposed);
    expect(applyPlayerCommand(proposed, "dyn_goldscale", { type: "castHouseVote", voteId: vote.id, vote: "yes" })).toBe(proposed);

    const passed = applyPlayerCommand(proposed, S2, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    expect(house(passed).houseVotes).toHaveLength(0);
    expect(passed.workshops.find((ws) => ws.plotId === "ws_vacant_upper")?.ownerDynastyId).toBe(PLAYER_DYNASTY_ID);
    expect(passed.townTreasuryGold).toBe(proposed.townTreasuryGold + FOUND_WORKSHOP_COST_GOLD);
    expect(totalWorldGold(passed)).toBe(total0);

    const no1 = applyPlayerCommand(proposed, S2, { type: "castHouseVote", voteId: vote.id, vote: "no" });
    expect(house(no1).houseVotes).toHaveLength(1);
    const rejected = applyPlayerCommand(no1, S3, { type: "castHouseVote", voteId: vote.id, vote: "no" });
    expect(house(rejected).houseVotes).toHaveLength(0);
    expect(house(rejected).gold).toBe(gold0);
    expect(rejected.workshops).toEqual(w0.workshops);
    expect(totalWorldGold(rejected)).toBe(total0);

    let expired = proposed;
    for (let i = 0; i < HOUSE_VOTE_TTL_MINUTES; i++) {
      expect(house(expired).houseVotes).toHaveLength(1);
      expired = stepWorld(expired, 1);
      expect(totalWorldGold(expired)).toBe(total0);
    }
    expect(house(expired).houseVotes).toHaveLength(0);
    // Refund proof: escrowed gold is out of the chest at dawn (untithed), so the control house
    // starts without it too; the expired house ends exactly there plus the full refund.
    const without = { ...w0, dynasties: w0.dynasties.map((d) => (d.id === PLAYER_DYNASTY_ID ? { ...d, gold: gold0 - FOUND_WORKSHOP_COST_GOLD } : d)) };
    expect(house(expired).gold).toBe(house(stepWorld(without, HOUSE_VOTE_TTL_MINUTES)).gold + FOUND_WORKSHOP_COST_GOLD);
    expect(expired.workshops.some((ws) => ws.plotId === "ws_vacant_upper")).toBe(false);
    expect(totalWorldGold(expired)).toBe(total0);
  });

  it("gates breakPact behind a House Vote in a shared house", () => {
    const w = coop(3);
    const proposed = applyPlayerCommand(w, S2, { type: "breakPact", pactId: "pact_iron_supply" });
    const vote = house(proposed).houseVotes[0];
    expect(vote.escrowGold).toBe(0);
    expect(proposed.pacts.find((p) => p.id === "pact_iron_supply")?.status).toBe("sealed");
    const passed = applyPlayerCommand(proposed, S3, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    expect(passed.pacts.find((p) => p.id === "pact_iron_supply")?.status).toBe("broken");
  });

  it("solo house executes foundWorkshop and breakPact at once without any vote", () => {
    const w = coop(1);
    const total0 = totalWorldGold(w);
    const founded = applyPlayerCommand(w, S1, FOUND);
    expect(house(founded).houseVotes).toHaveLength(0);
    expect(house(founded).gold).toBe(house(w).gold - FOUND_WORKSHOP_COST_GOLD);
    expect(founded.workshops.some((ws) => ws.plotId === "ws_vacant_upper")).toBe(true);
    expect(totalWorldGold(founded)).toBe(total0);
    // Occupied plot and foreign-guild kinds are rejected.
    expect(applyPlayerCommand(founded, S1, FOUND)).toBe(founded);
    expect(applyPlayerCommand(w, S1, { ...FOUND, plotId: "ws_vacant_valley", kind: "smithy" })).toBe(w);

    const broken = applyPlayerCommand(w, S1, { type: "breakPact", pactId: "pact_iron_supply" });
    expect(house(broken).houseVotes).toHaveLength(0);
    expect(broken.pacts.find((p) => p.id === "pact_iron_supply")?.status).toBe("broken");
  });

  it("viewFor: co-owners share house secrets; rivals and spectators see none", () => {
    const w = applyPlayerCommand(coop(2), S1, FOUND);
    for (const viewer of [S1, S2]) {
      const v = viewFor(w, viewer);
      expect(v.viewerDynastyId).toBe(PLAYER_DYNASTY_ID);
      expect(v.viewerSeatId).toBe(viewer);
      const own = v.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
      expect(own.ownSecretBag).not.toBeNull();
      expect(own.houseVotes).toHaveLength(1);
      expect(v.tableSeats.filter((s) => s.dynastyId === PLAYER_DYNASTY_ID).every((s) => s.pocketGold === DEFAULT_POCKET_GOLD)).toBe(true);
    }
    expect(viewFor(w, S2).viewerMemberId).toBe(seat(w, S2).memberId);
    for (const viewer of ["dyn_goldscale", null]) {
      const v = viewFor(w, viewer);
      const theirs = v.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
      expect(theirs.houseVotes).toBeNull();
      expect(theirs.ownSecretBag).toBeNull();
      expect(v.tableSeats.filter((s) => s.dynastyId === PLAYER_DYNASTY_ID).every((s) => s.pocketGold === null)).toBe(true);
      expect(JSON.stringify(v).includes("vote:")).toBe(false);
    }
  });

  it("upgrades a Sprint 01 save (single hero, no seats) without changing world gold", () => {
    const w = coop(1);
    const legacy = {
      ...w,
      tableSeats: undefined,
      dynasties: w.dynasties.map(({ pawns: _p, houseVotes: _v, ...d }) => d),
    } as unknown as WorldState;
    const up = ensureHouseSeats(legacy);
    expect(up.tableSeats.map((s) => s.seatId)).toEqual(w.dynasties.map((d) => d.id));
    expect(house(up).pawns.map((p) => p.memberId)).toEqual(house(w).pawns.map((p) => p.memberId));
    expect(totalWorldGold(stepWorld(up, 60))).toBe(totalWorldGold(w));
  });
});
