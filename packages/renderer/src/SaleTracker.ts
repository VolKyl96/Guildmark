import type { WorldSaleEvent } from "@guildmark/core";

/** Turns the rolling `recentSales` window into one-shot "a sale just happened" events. */
export class SaleTracker {
  private seen: Set<string> | null = null;

  collect(sales: readonly WorldSaleEvent[]): WorldSaleEvent[] {
    const prev = this.seen;
    // Only ids still in the window are remembered, so the set stays bounded.
    this.seen = new Set(sales.map((s) => s.id));
    return prev === null ? [] : sales.filter((s) => !prev.has(s.id));
  }

  reset(): void {
    this.seen = null;
  }
}
