/** Sprint 04 town politics in `viewFor`: explicit copies of public Magistrat, civic project and auction state. */
import type { FairAuctionState } from "../economy/auctions";
import type { CivicProjectState } from "../politics/civicProjects";
import { MAGISTRAT_OFFICE_IDS, type MagistratOfficeId, type MagistratSeatState, type MagistratState } from "../politics/magistrat";
import { isSafeKey } from "../protocol/primitives";

function copyRecord<T>(r: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of Object.keys(r)) if (Object.hasOwn(r, k) && isSafeKey(k)) out[k] = r[k];
  return out;
}

export function viewMagistrat(mg: MagistratState): MagistratState {
  const offices = {} as Record<MagistratOfficeId, MagistratSeatState>;
  for (const id of MAGISTRAT_OFFICE_IDS) {
    const s = mg.offices[id];
    offices[id] = { officeId: s.officeId, holderDynastyId: s.holderDynastyId, votes: copyRecord(s.votes) };
  }
  return { offices, decree: mg.decree, patrolDistrict: mg.patrolDistrict, gateTariff: mg.gateTariff };
}

export function viewCivicProject(p: CivicProjectState | null): CivicProjectState | null {
  return p && {
    id: p.id,
    kind: p.kind,
    seasonIndex: p.seasonIndex,
    rewardEscrowGold: p.rewardEscrowGold,
    requiredPerPillar: p.requiredPerPillar,
    pillarGoods: { ...p.pillarGoods },
    pillarProgress: { ...p.pillarProgress },
    contributions: copyRecord(p.contributions),
    completed: p.completed,
  };
}

/** The bid and leader are public; which seat pocket funded it is visible only to the leading house. */
export function viewAuction(a: FairAuctionState | null, viewerDynastyId: string | null): FairAuctionState | null {
  if (!a) return null;
  const own = viewerDynastyId !== null && a.leadingDynastyId === viewerDynastyId;
  return {
    id: a.id,
    lotKind: a.lotKind,
    goodId: a.goodId,
    units: a.units,
    minNextBidGold: a.minNextBidGold,
    leadingDynastyId: a.leadingDynastyId,
    leadingSeatId: own ? a.leadingSeatId : null,
    leadingFromPocketGold: own ? a.leadingFromPocketGold : 0,
    leadingFromChestGold: own ? a.leadingFromChestGold : 0,
    leadingBidEscrowGold: a.leadingBidEscrowGold,
    startedAtMinute: a.startedAtMinute,
    endsAtMinute: a.endsAtMinute,
    settled: a.settled,
  };
}
