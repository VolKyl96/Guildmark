/**
 * Magistrat court, blood vendettas and wergild peace (Sprint 04 §4). Evidence is private until filed;
 * cases, verdicts and vendettas are public. Fines and wergild move gold house-to-house (conserved).
 */
import { guildOfWorkshop } from "../economy/guilds";
import { t } from "../i18n/index";
import { m } from "../i18n/types";
import type { Dynasty, Pact, WorldState } from "../world/types";
import { DIPLOMACY_DELTAS, recordDiplomacy } from "./diplomacy";
import { MAGISTRAT_OFFICE_IDS, magistratHolder } from "./magistrat";
import { creditHouse } from "./pacts";
import {
  MAX_OWN_EVIDENCE,
  vendettaBetween,
  type CourtCase,
  type CourtEvidence,
  type CourtVerdict,
  type WergildProposal,
} from "./syndicateIds";

export const COURT_CASE_MINUTES = 180;
export const COURT_GUILTY_RENOWN = 12;
export const COURT_PLAINTIFF_RENOWN = 6;
export const MAX_CLOSED_COURT_CASES = 20;
export const PHYSICIAN_SEAL_FINE_GOLD = 65;
export const COUNTERFEIT_FINE_GOLD = 60;
export const NEGLECTED_WEIGHTS_FINE_GOLD = 25;
export const NEGLECTED_WEAR = 80;
export const WERGILD_TTL_MINUTES = 1440;
const STRONG_EVIDENCE = new Set(["physician_seal", "caught_red_handed", "counterfeit_mark"]);

function nextId(prefix: string, taken: (id: string) => boolean): string {
  let n = 0;
  while (taken(`${prefix}:${n}`)) n++;
  return `${prefix}:${n}`;
}

function patchHouse(world: WorldState, id: string, fn: (d: Dynasty) => Dynasty): WorldState {
  return { ...world, dynasties: world.dynasties.map((d) => (d.id === id ? fn(d) : d)) };
}

/** Puts one shared-id copy of the evidence in each holder's private bag (skipping duplicates of an unfiled claim). */
export function issueEvidence(world: WorldState, holderIds: readonly string[], ev: Omit<CourtEvidence, "id" | "issuedAtMinute">): WorldState {
  const id = nextId(`ev:${world.minute}`, (x) => world.dynasties.some((d) => d.ownEvidence.some((e) => e.id === x)) || world.courtCases.some((c) => c.evidenceId === x));
  const evidence: CourtEvidence = { id, ...ev, issuedAtMinute: world.minute };
  let out = world;
  for (const holder of new Set(holderIds)) {
    out = patchHouse(out, holder, (d) =>
      d.ownEvidence.some((e) => e.kind === ev.kind && e.culpritDynastyId === ev.culpritDynastyId && e.victimDynastyId === ev.victimDynastyId)
        ? d
        : { ...d, ownEvidence: [...d.ownEvidence, evidence].slice(-MAX_OWN_EVIDENCE) }
    );
  }
  return out;
}

export function openVendetta(world: WorldState, aggrievedDynastyId: string, culpritDynastyId: string): WorldState {
  if (aggrievedDynastyId === culpritDynastyId || vendettaBetween(world, aggrievedDynastyId, culpritDynastyId)) return world;
  if (!world.dynasties.some((d) => d.id === aggrievedDynastyId) || !world.dynasties.some((d) => d.id === culpritDynastyId)) return world;
  const id = nextId(`vd:${world.minute}`, (x) => world.vendettas.some((v) => v.id === x));
  return { ...world, vendettas: [...world.vendettas, { id, aggrievedDynastyId, culpritDynastyId, startedAtMinute: world.minute }] };
}

function withdrawWergild(world: WorldState, wp: WergildProposal): WorldState {
  return creditHouse({ ...world, wergildProposals: world.wergildProposals.filter((x) => x.id !== wp.id) }, wp.proposerDynastyId, wp.escrowGold);
}

/** Ends a vendetta and refunds every open wergild offer on it. */
export function endVendetta(world: WorldState, vendettaId: string): WorldState {
  let out: WorldState = { ...world, vendettas: world.vendettas.filter((v) => v.id !== vendettaId) };
  for (const wp of world.wergildProposals) if (wp.vendettaId === vendettaId) out = withdrawWergild(out, wp);
  return out;
}

/** A physician at a stocked apothecary unmasks a poisoner: sealed evidence for the victim's house and an open vendetta. */
export function sealPhysicianEvidence(world: WorldState, victimDynastyId: string, memberId: string): WorldState {
  const rec = world.secretPoisonings.find((p) => p.memberId === memberId);
  if (!rec) return world;
  let out: WorldState = { ...world, secretPoisonings: world.secretPoisonings.filter((p) => p !== rec) };
  if (!out.dynasties.some((d) => d.id === rec.poisonedByDynastyId)) return out;
  out = issueEvidence(out, [victimDynastyId], {
    kind: "physician_seal", culpritDynastyId: rec.poisonedByDynastyId, victimDynastyId, fineGold: PHYSICIAN_SEAL_FINE_GOLD,
  });
  return openVendetta(out, victimDynastyId, rec.poisonedByDynastyId);
}

/** The sitting People's Tribune or the Alderman of the yard's guild inspects a rival yard. */
export function inspectWorkshop(world: WorldState, actor: Dynasty, workshopId: string): WorldState {
  const ws = world.workshops.find((w) => w.id === workshopId);
  if (!ws || ws.ownerDynastyId === actor.id) return world;
  const alderman = world.coalitions[guildOfWorkshop(ws.kind)]?.aldermanDynastyId;
  if (magistratHolder(world, "peoples_tribune") !== actor.id && alderman !== actor.id) return world;
  const victim = ws.counterfeitTargetDynastyId;
  if (victim !== undefined) {
    const { counterfeitTargetDynastyId: _drop, ...honest } = ws;
    let out: WorldState = { ...world, workshops: world.workshops.map((w) => (w.id === ws.id ? honest : w)) };
    out = issueEvidence(out, [actor.id, victim], {
      kind: "counterfeit_mark", culpritDynastyId: ws.ownerDynastyId, victimDynastyId: victim, fineGold: COUNTERFEIT_FINE_GOLD,
    });
    return openVendetta(out, victim, ws.ownerDynastyId);
  }
  if (ws.wear < NEGLECTED_WEAR) return world;
  return issueEvidence(world, [actor.id], {
    kind: "neglected_weights", culpritDynastyId: ws.ownerDynastyId, victimDynastyId: actor.id, fineGold: NEGLECTED_WEIGHTS_FINE_GOLD,
  });
}

export function fileCourtCase(world: WorldState, actor: Dynasty, evidenceId: string): WorldState {
  const ev = actor.ownEvidence.find((e) => e.id === evidenceId);
  if (!ev) return world;
  let out = patchHouse(world, actor.id, (d) => ({ ...d, ownEvidence: d.ownEvidence.filter((e) => e.id !== evidenceId) }));
  // The other copy of shared evidence can never be tried twice.
  if (world.courtCases.some((c) => c.evidenceId === evidenceId)) return out;
  const courtCase: CourtCase = {
    id: nextId(`case:${world.minute}`, (x) => world.courtCases.some((c) => c.id === x)),
    evidenceId,
    kind: ev.kind,
    plaintiffDynastyId: actor.id,
    culpritDynastyId: ev.culpritDynastyId,
    victimDynastyId: ev.victimDynastyId,
    fineGold: ev.fineGold,
    status: "open",
    openedAtMinute: world.minute,
    closesAtMinute: world.minute + COURT_CASE_MINUTES,
    closedAtMinute: null,
    guiltyVotes: 0,
    dismissVotes: 0,
    voterDynastyIds: [],
  };
  out = { ...out, courtCases: [...out.courtCases, courtCase] };
  return out;
}

/** Bench weight of a house on `c`: offices held (+1 on strong evidence); the accused never sits. */
export function courtVoteWeight(world: WorldState, dynastyId: string, c: CourtCase): number {
  if (dynastyId === c.culpritDynastyId) return 0;
  const offices = MAGISTRAT_OFFICE_IDS.filter((id) => magistratHolder(world, id) === dynastyId).length;
  return offices === 0 ? 0 : offices + (STRONG_EVIDENCE.has(c.kind) ? 1 : 0);
}

function benchWeight(world: WorldState, c: CourtCase): number {
  const holders = new Set(MAGISTRAT_OFFICE_IDS.map((id) => magistratHolder(world, id)).filter((x): x is string => x !== null));
  return [...holders].reduce((sum, id) => sum + courtVoteWeight(world, id, c), 0);
}

function replaceCase(world: WorldState, next: CourtCase): WorldState {
  const courtCases = world.courtCases.map((c) => (c.id === next.id ? next : c));
  const closed = courtCases.filter((c) => c.status !== "open");
  const drop = new Set(closed.slice(0, Math.max(0, closed.length - MAX_CLOSED_COURT_CASES)).map((c) => c.id));
  return { ...world, courtCases: courtCases.filter((c) => !drop.has(c.id)) };
}

/** Closes a case; a guilty verdict pays the fine (capped by the culprit's chest), shames the culprit and ends the feud. */
function settleCase(world: WorldState, c: CourtCase, guilty: boolean): WorldState {
  let out = replaceCase(world, { ...c, status: guilty ? "guilty" : "dismissed", closedAtMinute: world.minute });
  if (!guilty) return out;
  const culprit = out.dynasties.find((d) => d.id === c.culpritDynastyId);
  const paid = culprit ? Math.min(culprit.gold, c.fineGold) : 0;
  out = patchHouse(out, c.culpritDynastyId, (d) => ({ ...d, gold: d.gold - paid, renown: Math.max(0, d.renown - COURT_GUILTY_RENOWN) }));
  out = creditHouse(out, c.victimDynastyId, paid);
  out = patchHouse(out, c.plaintiffDynastyId, (d) => ({ ...d, renown: d.renown + COURT_PLAINTIFF_RENOWN }));
  out = recordDiplomacy(out, c.victimDynastyId, c.culpritDynastyId, "court_verdict", DIPLOMACY_DELTAS.court_verdict);
  const feud = vendettaBetween(out, c.victimDynastyId, c.culpritDynastyId);
  return feud ? endVendetta(out, feud.id) : out;
}

/** A Magistrat office holder votes once; a strict majority of the bench settles at once. */
export function voteCourtCase(world: WorldState, actor: Dynasty, caseId: string, verdict: CourtVerdict): WorldState {
  const c = world.courtCases.find((x) => x.id === caseId);
  if (!c || c.status !== "open" || c.voterDynastyIds.includes(actor.id)) return world;
  const weight = courtVoteWeight(world, actor.id, c);
  if (weight <= 0) return world;
  const next: CourtCase = {
    ...c,
    guiltyVotes: c.guiltyVotes + (verdict === "guilty" ? weight : 0),
    dismissVotes: c.dismissVotes + (verdict === "dismiss" ? weight : 0),
    voterDynastyIds: [...c.voterDynastyIds, actor.id],
  };
  const bench = benchWeight(world, c);
  if (next.guiltyVotes * 2 > bench) return settleCase(world, next, true);
  if (next.dismissVotes * 2 >= bench) return settleCase(world, next, false);
  return replaceCase(world, next);
}

/** Proposer (either feuding house) escrows the honour-price from its chest; one open offer per vendetta. */
export function proposeWergild(world: WorldState, actor: Dynasty, vendettaId: string, goldOffered: number): WorldState {
  const v = world.vendettas.find((x) => x.id === vendettaId);
  if (!v || (v.aggrievedDynastyId !== actor.id && v.culpritDynastyId !== actor.id)) return world;
  if (!Number.isInteger(goldOffered) || goldOffered < 0 || actor.gold < goldOffered) return world;
  if (world.wergildProposals.some((wp) => wp.vendettaId === vendettaId)) return world;
  const proposal: WergildProposal = {
    id: nextId(`wg:${world.minute}`, (x) => world.wergildProposals.some((wp) => wp.id === x)),
    vendettaId,
    proposerDynastyId: actor.id,
    targetDynastyId: v.aggrievedDynastyId === actor.id ? v.culpritDynastyId : v.aggrievedDynastyId,
    escrowGold: goldOffered,
    createdAtMinute: world.minute,
    expiresAtMinute: world.minute + WERGILD_TTL_MINUTES,
  };
  const out = patchHouse(world, actor.id, (d) => ({ ...d, gold: d.gold - goldOffered }));
  return { ...out, wergildProposals: [...out.wergildProposals, proposal] };
}

function peaceCharter(world: WorldState, wp: WergildProposal): Pact {
  const name = (id: string) => world.dynasties.find((d) => d.id === id)?.houseName ?? id;
  const params = { a: name(wp.proposerDynastyId), b: name(wp.targetDynastyId), gold: wp.escrowGold };
  return {
    id: nextId(`pact:${world.minute}`, (x) => world.pacts.some((p) => p.id === x)),
    title: m(t("pact.clause.wergild_peace", "uk"), t("pact.clause.wergild_peace", "en")),
    terms: m(t("pact.terms.wergild_peace", "uk", params), t("pact.terms.wergild_peace", "en", params)),
    partyADynastyId: wp.proposerDynastyId,
    partyBDynastyId: wp.targetDynastyId,
    status: "sealed",
    sealedAtMinute: world.minute,
  };
}

/** The other house accepts (gold paid, feud ended, peace charter sealed, trust restored) or refuses (refund). */
export function respondWergild(world: WorldState, actor: Dynasty, proposalId: string, accept: boolean): WorldState {
  const wp = world.wergildProposals.find((x) => x.id === proposalId);
  if (!wp || wp.targetDynastyId !== actor.id) return world;
  if (!accept) return withdrawWergild(world, wp);
  let out = creditHouse({ ...world, wergildProposals: world.wergildProposals.filter((x) => x.id !== wp.id) }, actor.id, wp.escrowGold);
  out = endVendetta(out, wp.vendettaId);
  out = { ...out, pacts: [...out.pacts, peaceCharter(out, wp)] };
  return recordDiplomacy(out, wp.proposerDynastyId, wp.targetDynastyId, "wergild_peace", DIPLOMACY_DELTAS.wergild_peace);
}

/** Closes due cases (a tie dismisses) and refunds expired wergild offers. */
export function stepCourt(world: WorldState): WorldState {
  let out = world;
  for (const c of world.courtCases) {
    if (c.status === "open" && world.minute >= c.closesAtMinute) out = settleCase(out, c, c.guiltyVotes > c.dismissVotes);
  }
  for (const wp of world.wergildProposals) if (world.minute >= wp.expiresAtMinute) out = withdrawWergild(out, wp);
  return out;
}
