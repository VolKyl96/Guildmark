/**
 * Syndicate, court and chronicle state in `viewFor` (Sprint 04 §4/§6). Operatives, evidence, counterfeit marks,
 * wergild offers and scouted disasters reach ONLY the house they belong to; poison records never leave the host.
 */
import type { CourtCase, CourtEvidence, SyndicateOperative, Vendetta, WergildProposal } from "../politics/syndicateIds";
import { seasonIndexOf } from "../world/disaster";
import type { WorldState } from "../world/types";
import type { YearFolio } from "../world/yearFolio";
import type { ScoutedDisaster } from "./types";

export function viewEvidence(e: CourtEvidence): CourtEvidence {
  return {
    id: e.id, kind: e.kind, culpritDynastyId: e.culpritDynastyId, victimDynastyId: e.victimDynastyId,
    fineGold: e.fineGold, issuedAtMinute: e.issuedAtMinute,
  };
}

export function viewOwnOperatives(world: WorldState, viewerDynastyId: string | null): SyndicateOperative[] {
  if (viewerDynastyId === null) return [];
  return world.operatives
    .filter((op) => op.ownerDynastyId === viewerDynastyId)
    .map((op) => ({
      id: op.id, ownerDynastyId: op.ownerDynastyId, opKind: op.opKind, approachRoute: op.approachRoute,
      targetDynastyId: op.targetDynastyId, targetWorkshopId: op.targetWorkshopId, escrowGold: op.escrowGold,
      position: { x: op.position.x, y: op.position.y }, travel: op.travel, startedAtMinute: op.startedAtMinute,
    }));
}

export function viewCourtCase(c: CourtCase): CourtCase {
  return {
    id: c.id, evidenceId: c.evidenceId, kind: c.kind, plaintiffDynastyId: c.plaintiffDynastyId, culpritDynastyId: c.culpritDynastyId,
    victimDynastyId: c.victimDynastyId, fineGold: c.fineGold, status: c.status, openedAtMinute: c.openedAtMinute,
    closesAtMinute: c.closesAtMinute, closedAtMinute: c.closedAtMinute, guiltyVotes: c.guiltyVotes, dismissVotes: c.dismissVotes,
    voterDynastyIds: [...c.voterDynastyIds],
  };
}

export function viewVendetta(v: Vendetta): Vendetta {
  return { id: v.id, aggrievedDynastyId: v.aggrievedDynastyId, culpritDynastyId: v.culpritDynastyId, startedAtMinute: v.startedAtMinute };
}

export function viewWergildProposals(world: WorldState, viewerDynastyId: string | null): WergildProposal[] {
  if (viewerDynastyId === null) return [];
  return world.wergildProposals
    .filter((wp) => wp.proposerDynastyId === viewerDynastyId || wp.targetDynastyId === viewerDynastyId)
    .map((wp) => ({
      id: wp.id, vendettaId: wp.vendettaId, proposerDynastyId: wp.proposerDynastyId, targetDynastyId: wp.targetDynastyId,
      escrowGold: wp.escrowGold, createdAtMinute: wp.createdAtMinute, expiresAtMinute: wp.expiresAtMinute,
    }));
}

export function viewYearFolio(f: YearFolio): YearFolio {
  return { ...f, disasterSummary: f.disasterSummary.map((d) => ({ kind: d.kind, targetDistrict: d.targetDistrict })) };
}

/** The coming disaster, ONLY for the house whose `spy_ledger` scouted this season's (and only before it strikes). */
export function viewScoutedDisaster(world: WorldState, viewerDynastyId: string | null): ScoutedDisaster | null {
  const dis = world.unrevealedDisaster;
  const d = viewerDynastyId === null ? undefined : world.dynasties.find((x) => x.id === viewerDynastyId);
  const season = seasonIndexOf(dis.strikeMinute);
  if (!d || dis.revealed || d.secretBag.scoutedDisasterSeason !== season || seasonIndexOf(world.minute) !== season) return null;
  return { season: dis.season, kind: dis.kind, targetDistrict: dis.targetDistrict, strikeMinute: dis.strikeMinute };
}
