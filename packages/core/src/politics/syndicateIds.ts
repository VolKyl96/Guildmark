/**
 * Syndicate & Court ids, record shapes and the vendetta query (Sprint 04 §4). Kept free of runtime imports
 * so protocol schemas, marriage, fostering and carts can read them without import cycles.
 */
import type { TravelState, Vec2 } from "../nav/types";
import type { WorldState } from "../world/types";

export const SYNDICATE_OP_KINDS = ["spy_ledger", "forge_guildmark", "smuggle_cargo", "sabotage_yard", "night_poison"] as const;
export type SyndicateOpKind = (typeof SYNDICATE_OP_KINDS)[number];

export const APPROACH_ROUTES = ["wharf_alley", "mill_bridge", "shadow_climb"] as const;
export type ApproachRouteId = (typeof APPROACH_ROUTES)[number];

export const COURT_EVIDENCE_KINDS = ["caught_red_handed", "physician_seal", "counterfeit_mark", "neglected_weights"] as const;
export type CourtEvidenceKind = (typeof COURT_EVIDENCE_KINDS)[number];

export const COURT_VERDICTS = ["guilty", "dismiss"] as const;
export type CourtVerdict = (typeof COURT_VERDICTS)[number];

/** Night stamina is replenished to this at each dusk (18:00) and dawn (06:00). */
export const DEFAULT_NIGHT_STAMINA = 2;
export const MAX_WERGILD_GOLD = 500;
export const MAX_COURT_FINE_GOLD = 100;
export const MAX_OWN_EVIDENCE = 8;

export interface SyndicateOperative {
  readonly id: string;
  readonly ownerDynastyId: string;
  readonly opKind: SyndicateOpKind;
  readonly approachRoute: ApproachRouteId;
  readonly targetDynastyId: string | null;
  readonly targetWorkshopId: string | null;
  /** Conserved operative fee held in escrow until completion/interception; summed in `totalWorldGold`. */
  readonly escrowGold: number;
  readonly position: Vec2;
  readonly travel: TravelState;
  readonly startedAtMinute: number;
}

/** Host-only: who poisoned whom. NEVER crosses `viewFor`; a physician's seal turns it into evidence. */
export interface SecretPoisoning {
  readonly memberId: string;
  readonly victimDynastyId: string;
  readonly poisonedByDynastyId: string;
  readonly minute: number;
}

/** Private to the holding house until filed with `fileCourtCase`. Copies held by two houses share one id. */
export interface CourtEvidence {
  readonly id: string;
  readonly kind: CourtEvidenceKind;
  readonly culpritDynastyId: string;
  readonly victimDynastyId: string;
  readonly fineGold: number;
  readonly issuedAtMinute: number;
}

export interface CourtCase {
  readonly id: string;
  readonly evidenceId: string;
  readonly kind: CourtEvidenceKind;
  readonly plaintiffDynastyId: string;
  readonly culpritDynastyId: string;
  readonly victimDynastyId: string;
  readonly fineGold: number;
  readonly status: "open" | "guilty" | "dismissed";
  readonly openedAtMinute: number;
  readonly closesAtMinute: number;
  readonly closedAtMinute: number | null;
  readonly guiltyVotes: number;
  readonly dismissVotes: number;
  readonly voterDynastyIds: readonly string[];
}

/** Public blood feud between two houses. */
export interface Vendetta {
  readonly id: string;
  readonly aggrievedDynastyId: string;
  readonly culpritDynastyId: string;
  readonly startedAtMinute: number;
}

/** Offer of honour-price to end a vendetta; its gold is in escrow (summed in `totalWorldGold`). */
export interface WergildProposal {
  readonly id: string;
  readonly vendettaId: string;
  readonly proposerDynastyId: string;
  readonly targetDynastyId: string;
  readonly escrowGold: number;
  readonly createdAtMinute: number;
  readonly expiresAtMinute: number;
}

export function vendettaBetween(world: Partial<Pick<WorldState, "vendettas">>, a: string, b: string): Vendetta | null {
  return (
    (world.vendettas ?? []).find(
      (v) => (v.aggrievedDynastyId === a && v.culpritDynastyId === b) || (v.aggrievedDynastyId === b && v.culpritDynastyId === a)
    ) ?? null
  );
}

/** An active vendetta freezes carts, marriages, fostering and hired shifts between the two houses. */
export const hasVendetta = (world: Partial<Pick<WorldState, "vendettas">>, a: string, b: string): boolean =>
  vendettaBetween(world, a, b) !== null;
