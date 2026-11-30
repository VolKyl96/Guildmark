import { describe, expect, it } from "vitest";
import {
  applyPlayerCommand,
  canDynastyOperateKind,
  createInitialWorld,
  DAY_START_MINUTE,
  ensureHouseSeats,
  expireMarriageProposals,
  FOSTER_APPRENTICE_COST_GOLD,
  GUILD_RANK_DEFS,
  MARRIAGE_PROPOSAL_TTL_MINUTES,
  PLAYER_DYNASTY_ID,
  plotDoorway,
  stepWorld,
  totalWorldGold,
  viewFor,
  type Dynasty,
  type DynastyMember,
  type WorldState,
} from "../src/index";

const SECRET = 2654435769;
const P = PLAYER_DYNASTY_ID;
const HEIR = "mem_player_heir";
const GRETA = "mem_bruno_daughter";
const dyn = (w: WorldState, id: string) => w.dynasties.find((d) => d.id === id)!;
const member = (w: WorldState, d: string, id: string) => dyn(w, d).members.find((x) => x.id === id);

function patchDynasty(w: WorldState, id: string, f: (d: Dynasty) => Dynasty): WorldState {
  return { ...w, dynasties: w.dynasties.map((d) => (d.id === id ? f(d) : d)) };
}
function patchMember(w: WorldState, d: string, id: string, patch: Partial<DynastyMember>): WorldState {
  return patchDynasty(w, d, (x) => ({ ...x, members: x.members.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
}

/** Solo yeomen world whose heir has come of age (an unmarried adult to wed). */
function solo(): WorldState {
  return patchMember(createInitialWorld({ secret: SECRET }), P, HEIR, { ageYears: 18 });
}

const proposeGreta = (dowryGold: number, receivingDynastyId = P) =>
  ({ type: "proposeMarriage", targetDynastyId: "dyn_bruno", proposerMemberId: HEIR, targetMemberId: GRETA, receivingDynastyId, dowryGold }) as const;

describe("Marriage charters", () => {
  it("seals a cross-guild marriage: the bride brings her craft, opening the Guild Bridge", () => {
    let w = solo();
    const total = totalWorldGold(w);
    const [gold0, brunoGold0, renown0, pacts0] = [dyn(w, P).gold, dyn(w, "dyn_bruno").gold, dyn(w, P).renown, w.pacts.length];
    expect(canDynastyOperateKind(dyn(w, P), "smithy")).toBe(false);
    expect(applyPlayerCommand(w, P, { type: "foundWorkshop", plotId: "ws_vacant_upper", kind: "smithy" })).toBe(w);

    w = applyPlayerCommand(w, P, proposeGreta(30));
    const mp = w.marriageProposals[0];
    expect(mp).toMatchObject({ proposerDynastyId: P, targetDynastyId: "dyn_bruno", dowryGold: 30, escrowGold: 30 });
    expect(mp.expiresAtMinute - mp.createdAtMinute).toBe(MARRIAGE_PROPOSAL_TTL_MINUTES);
    expect(dyn(w, P).gold).toBe(gold0 - 30);
    expect(totalWorldGold(w)).toBe(total);
    // Only the target house may answer.
    expect(applyPlayerCommand(w, "dyn_raven", { type: "respondMarriage", proposalId: mp.id, accept: true })).toBe(w);
    expect(applyPlayerCommand(w, P, { type: "respondMarriage", proposalId: mp.id, accept: true })).toBe(w);

    w = applyPlayerCommand(w, "dyn_bruno", { type: "respondMarriage", proposalId: mp.id, accept: true });
    expect(totalWorldGold(w)).toBe(total);
    expect(w.marriageProposals).toEqual([]);
    const greta = member(w, P, GRETA)!;
    expect(greta).toMatchObject({ guild: "craftsmen", guildRank: 1, spouseMemberId: HEIR, traits: ["iron_will"] });
    expect(greta.assignedWorkshopId).toBeUndefined();
    expect(member(w, P, HEIR)!.spouseMemberId).toBe(GRETA);
    expect(member(w, "dyn_bruno", GRETA)).toBeUndefined();
    expect(dyn(w, "dyn_bruno").pawns.some((p) => p.memberId === GRETA)).toBe(false);
    expect(dyn(w, P).pawns.find((p) => p.memberId === GRETA)?.position).toEqual(plotDoorway(dyn(w, P).manorPlotId));
    expect(dyn(w, "dyn_bruno").gold).toBe(brunoGold0 + 30);
    expect(dyn(w, P).renown).toBe(renown0 + 4);
    expect(w.pacts).toHaveLength(pacts0 + 1);
    expect(w.pacts.at(-1)).toMatchObject({ status: "sealed", partyADynastyId: P, partyBDynastyId: "dyn_bruno" });
    expect(w.pacts.at(-1)!.title.uk.length).toBeGreaterThan(0);

    expect(canDynastyOperateKind(dyn(w, P), "smithy")).toBe(true);
    const founded = applyPlayerCommand(w, P, { type: "foundWorkshop", plotId: "ws_vacant_upper", kind: "smithy" });
    expect(founded.workshops.some((ws) => ws.plotId === "ws_vacant_upper" && ws.kind === "smithy" && ws.ownerDynastyId === P)).toBe(true);
    expect(totalWorldGold(founded)).toBe(total);
  });

  it("rejects invalid matches with the same world reference", () => {
    const w = solo();
    expect(applyPlayerCommand(w, P, { ...proposeGreta(30), targetMemberId: "mem_bruno_head" })).toBe(w); // same sex, and a head
    expect(applyPlayerCommand(w, P, { ...proposeGreta(30), proposerMemberId: "mem_player_head" })).toBe(w); // already married
    expect(applyPlayerCommand(w, P, proposeGreta(30, "dyn_raven"))).toBe(w);
    expect(applyPlayerCommand(w, P, proposeGreta(501))).toBe(w);
    expect(applyPlayerCommand(w, P, { ...proposeGreta(30), targetMemberId: "__proto__" })).toBe(w);
    // A house never gives away its last adult.
    const lone = patchDynasty(w, "dyn_bruno", (d) => ({ ...d, members: d.members.filter((x) => x.id !== "mem_bruno_head") }));
    expect(applyPlayerCommand(lone, P, proposeGreta(30))).toBe(lone);
    // One betrothal at a time per member.
    const once = applyPlayerCommand(w, P, proposeGreta(30));
    expect(applyPlayerCommand(once, P, proposeGreta(40))).toBe(once);
  });

  it("conserves gold across rejection, cancellation, TTL expiry and a betrothed's death", () => {
    const w0 = solo();
    const total = totalWorldGold(w0);
    const gold0 = dyn(w0, P).gold;
    const open = applyPlayerCommand(w0, P, proposeGreta(45));
    const id = open.marriageProposals[0].id;
    expect(totalWorldGold(open)).toBe(total);

    const rejected = applyPlayerCommand(open, "dyn_bruno", { type: "respondMarriage", proposalId: id, accept: false });
    expect(rejected.marriageProposals).toEqual([]);
    expect(dyn(rejected, P).gold).toBe(gold0);
    expect(totalWorldGold(rejected)).toBe(total);

    expect(applyPlayerCommand(open, "dyn_bruno", { type: "cancelMarriageProposal", proposalId: id })).toBe(open);
    const cancelled = applyPlayerCommand(open, P, { type: "cancelMarriageProposal", proposalId: id });
    expect(cancelled.marriageProposals).toEqual([]);
    expect(dyn(cancelled, P).gold).toBe(gold0);

    const lapsed = expireMarriageProposals({ ...open, minute: open.marriageProposals[0].expiresAtMinute });
    expect(lapsed.marriageProposals).toEqual([]);
    expect(dyn(lapsed, P).gold).toBe(gold0);
    expect(totalWorldGold(lapsed)).toBe(total);
    expect(expireMarriageProposals(open)).toBe(open);

    // The bride dies before the second seal: the next minute returns the dowry.
    const bereaved = patchDynasty(open, "dyn_bruno", (d) => ({
      ...d,
      members: d.members.filter((x) => x.id !== GRETA),
      pawns: d.pawns.filter((p) => p.memberId !== GRETA),
    }));
    const after = expireMarriageProposals(bereaved);
    expect(after.marriageProposals).toEqual([]);
    expect(dyn(after, P).gold).toBe(gold0);
    const stepped = stepWorld(bereaved, 1);
    expect(stepped.marriageProposals).toEqual([]);
    expect(totalWorldGold(stepped)).toBe(total);
  });

  it("lets a pondered proposal lapse after its TTL while gold stays conserved", () => {
    // 40 gold, the bride leaving Bruno and no pact: the bot keeps pondering.
    let w = solo();
    w = { ...w, pacts: w.pacts.filter((p) => p.id !== "pact_iron_supply") };
    const total = totalWorldGold(w);
    w = applyPlayerCommand(w, P, proposeGreta(40));
    expect(w.marriageProposals).toHaveLength(1);
    w = stepWorld(stepWorld(w, 1440), 1440);
    expect(w.marriageProposals).toEqual([]);
    expect(member(w, P, GRETA)).toBeUndefined();
    expect(totalWorldGold(w)).toBe(total);
  });

  it("routes proposals and acceptance through House Votes in a shared house", () => {
    let w = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 4 });
    const total = totalWorldGold(w);
    const terms = {
      type: "proposeMarriage", targetDynastyId: "dyn_goldscale", proposerMemberId: "mem_player_sister",
      targetMemberId: "mem_goldscale_son", receivingDynastyId: P, dowryGold: 40,
    } as const;
    w = applyPlayerCommand(w, P, terms);
    const vote = dyn(w, P).houseVotes[0];
    expect(vote).toMatchObject({ action: { kind: "proposeMarriage", dowryGold: 40 }, escrowGold: 40 });
    expect(w.marriageProposals).toEqual([]);
    expect(totalWorldGold(w)).toBe(total);
    w = applyPlayerCommand(w, `${P}:s2`, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    w = applyPlayerCommand(w, `${P}:s3`, { type: "castHouseVote", voteId: vote.id, vote: "yes" });
    expect(dyn(w, P).houseVotes).toEqual([]);
    expect(w.marriageProposals[0]).toMatchObject({ escrowGold: 40, proposerDynastyId: P });
    expect(totalWorldGold(w)).toBe(total);

    // A bot asks the shared house; sealing needs the family's consent.
    let v = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 4 });
    v = applyPlayerCommand(v, "dyn_goldscale", {
      type: "proposeMarriage", targetDynastyId: P, proposerMemberId: "mem_goldscale_son",
      targetMemberId: "mem_player_sister", receivingDynastyId: P, dowryGold: 25,
    });
    const mp = v.marriageProposals[0];
    expect(mp).toBeDefined();
    v = applyPlayerCommand(v, P, { type: "respondMarriage", proposalId: mp.id, accept: true });
    const accept = dyn(v, P).houseVotes[0];
    expect(accept).toMatchObject({ action: { kind: "acceptMarriage", proposalId: mp.id }, escrowGold: 0 });
    expect(v.marriageProposals).toHaveLength(1);
    expect(applyPlayerCommand(v, P, { type: "respondMarriage", proposalId: mp.id, accept: true })).toBe(v);
    v = applyPlayerCommand(v, `${P}:s2`, { type: "castHouseVote", voteId: accept.id, vote: "yes" });
    v = applyPlayerCommand(v, `${P}:s3`, { type: "castHouseVote", voteId: accept.id, vote: "yes" });
    expect(v.marriageProposals).toEqual([]);
    expect(member(v, P, "mem_goldscale_son")).toMatchObject({ guild: "merchants", spouseMemberId: "mem_player_sister" });
    expect(totalWorldGold(v)).toBe(total);
  });

  it("shows a proposal only to its two houses (viewFor secrecy)", () => {
    const w = applyPlayerCommand(solo(), P, proposeGreta(30));
    const id = w.marriageProposals[0].id;
    expect(viewFor(w, P).marriageProposals.map((x) => x.id)).toEqual([id]);
    expect(viewFor(w, "dyn_bruno").marriageProposals.map((x) => x.id)).toEqual([id]);
    for (const outsider of ["dyn_raven", "dyn_goldscale", "dyn_holtz", null]) {
      const view = viewFor(w, outsider);
      expect(view.marriageProposals).toEqual([]);
      expect(JSON.stringify(view)).not.toContain(id);
    }
  });

  it("survives a save round-trip backfill", () => {
    const w = applyPlayerCommand(solo(), P, proposeGreta(30));
    const { marriageProposals: _drop, ...legacy } = w;
    expect(ensureHouseSeats(legacy as WorldState).marriageProposals).toEqual([]);
    expect(ensureHouseSeats(w).marriageProposals).toEqual(w.marriageProposals);
  });
});

describe("Foster apprenticeship", () => {
  it("sends a youth to an allied master for 55 gold, house to house", () => {
    const w = createInitialWorld({ secret: SECRET });
    const total = totalWorldGold(w);
    const [gold0, bruno0] = [dyn(w, P).gold, dyn(w, "dyn_bruno").gold];
    const out = applyPlayerCommand(w, P, { type: "fosterApprentice", memberId: HEIR, mentorDynastyId: "dyn_bruno" });
    expect(member(out, P, HEIR)).toMatchObject({ guild: "craftsmen", guildRank: 0 });
    expect(member(out, P, HEIR)!.tradeXp).toBeGreaterThanOrEqual(GUILD_RANK_DEFS[1].requiredTradeXp);
    expect(dyn(out, P).gold).toBe(gold0 - FOSTER_APPRENTICE_COST_GOLD);
    expect(dyn(out, "dyn_bruno").gold).toBe(bruno0 + FOSTER_APPRENTICE_COST_GOLD);
    expect(totalWorldGold(out)).toBe(total);
    // An adult youth comes home a journeyman.
    const adult = applyPlayerCommand(solo(), P, { type: "fosterApprentice", memberId: HEIR, mentorDynastyId: "dyn_bruno" });
    expect(member(adult, P, HEIR)).toMatchObject({ guild: "craftsmen", guildRank: 1 });
  });

  it("needs a pact or a parlour, a master, and a young unranked pupil", () => {
    const w = createInitialWorld({ secret: SECRET });
    const toGoldscale = { type: "fosterApprentice", memberId: HEIR, mentorDynastyId: "dyn_goldscale" } as const;
    expect(applyPlayerCommand(w, P, toGoldscale)).toBe(w);
    const parlour = patchDynasty(w, "dyn_goldscale", (d) => ({ ...d, homestead: { ...d.homestead, rooms: [{ id: "parlour", tier: 1 }] } }));
    expect(member(applyPlayerCommand(parlour, P, toGoldscale), P, HEIR)?.guild).toBe("merchants");
    expect(applyPlayerCommand(w, P, { type: "fosterApprentice", memberId: "mem_player_head", mentorDynastyId: "dyn_bruno" })).toBe(w);
    expect(applyPlayerCommand(w, P, { type: "fosterApprentice", memberId: HEIR, mentorDynastyId: P })).toBe(w);
    const poor = patchDynasty(w, P, (d) => ({ ...d, gold: FOSTER_APPRENTICE_COST_GOLD - 1 }));
    expect(applyPlayerCommand(poor, P, { type: "fosterApprentice", memberId: HEIR, mentorDynastyId: "dyn_bruno" })).toBe(poor);
  });
});

describe("Bot courtship", () => {
  const toTen = (w: WorldState) => stepWorld(w, 600 - DAY_START_MINUTE);

  it("accepts an allied 30-gold dowry at 10:00 and declines a 10-gold one", () => {
    const base = solo();
    const total = totalWorldGold(base);
    const accepted = toTen(applyPlayerCommand(base, P, proposeGreta(30)));
    expect(member(accepted, P, GRETA)?.spouseMemberId).toBe(HEIR);
    expect(accepted.marriageProposals).toEqual([]);
    expect(totalWorldGold(accepted)).toBe(total);

    const lowball = applyPlayerCommand(base, P, proposeGreta(10));
    expect(stepWorld(lowball, 600 - DAY_START_MINUTE - 1).marriageProposals).toHaveLength(1);
    const declined = toTen(lowball);
    expect(declined.marriageProposals).toEqual([]);
    expect(member(declined, P, GRETA)).toBeUndefined();
    expect(totalWorldGold(declined)).toBe(total);
  });

  it("accepts any dowry when the newlyweds join the bot house", () => {
    const w = toTen(applyPlayerCommand(solo(), P, proposeGreta(0, "dyn_bruno")));
    expect(member(w, "dyn_bruno", HEIR)?.spouseMemberId).toBe(GRETA);
    expect(member(w, P, HEIR)).toBeUndefined();
  });
});
