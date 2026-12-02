/** Counter-loan garnish (Sprint 04 §3): a share of every borrower sale goes straight to the lender. */
import type { WorldState } from "../world/types";
import { fulfillPact, isActivePact, replacePact } from "./pacts";

/** Mutable per-minute view of an active counter loan; see `stepEconomy.ts`. */
export interface LoanCut {
  readonly pactId: string;
  readonly borrowerId: string;
  readonly lenderId: string;
  readonly rate: number;
  readonly totalGold: number;
  repaidGold: number;
  readonly repaidAtOpen: number;
}

export function openLoanCuts(world: WorldState): LoanCut[] {
  const cuts: LoanCut[] = [];
  for (const p of world.pacts) {
    const c = p.clause;
    if (!isActivePact(p) || c?.kind !== "counter_loan" || c.repaidGold >= c.repayTotalGold) continue;
    // Both houses must be on the ledger, so a garnish always moves gold between two chests.
    if (!world.dynasties.some((d) => d.id === c.lenderDynastyId) || !world.dynasties.some((d) => d.id === c.borrowerDynastyId)) continue;
    cuts.push({ pactId: p.id, borrowerId: c.borrowerDynastyId, lenderId: c.lenderDynastyId, rate: c.revenueCutRate, totalGold: c.repayTotalGold, repaidGold: c.repaidGold, repaidAtOpen: c.repaidGold });
  }
  return cuts;
}

/** Share of `revenueGold` owed to the first open loan of `ownerId` (mutates its `repaidGold`); `null` when none applies. */
export function takeLoanCut(cuts: LoanCut[], ownerId: string, revenueGold: number): { lenderId: string; cut: number } | null {
  const loan = cuts.find((l) => l.borrowerId === ownerId && l.repaidGold < l.totalGold);
  if (!loan || revenueGold <= 0) return null;
  const cut = Math.min(revenueGold, loan.totalGold - loan.repaidGold, Math.max(1, Math.floor(revenueGold * loan.rate)));
  loan.repaidGold += cut;
  return { lenderId: loan.lenderId, cut };
}

/** Writes repayments back onto the pacts and fulfils fully repaid loans. */
export function closeLoanCuts(world: WorldState, cuts: readonly LoanCut[]): WorldState {
  let out = world;
  for (const l of cuts) {
    if (l.repaidGold === l.repaidAtOpen) continue;
    const p = out.pacts.find((x) => x.id === l.pactId)!;
    if (p.clause?.kind !== "counter_loan") continue;
    out = replacePact(out, { ...p, clause: { ...p.clause, repaidGold: l.repaidGold } });
    if (l.repaidGold >= l.totalGold) out = fulfillPact(out, l.pactId);
  }
  return out;
}
