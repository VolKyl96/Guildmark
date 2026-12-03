import {
  CUSTOMER_STRATA,
  houseTitle,
  plotDoorway,
  boycottsAgainst,
  explainShopAttraction,
  seasonOf,
  statuteFor,
  type CustomerStratum,
  type DynastyView,
  type Locale,
  type PlayerWorldView,
  type ShopAttraction,
  type Workshop,
} from "@guildmark/core";

export function viewerOf(view: PlayerWorldView): DynastyView | undefined {
  return view.dynasties.find((d) => d.isViewer);
}

export function houseNameOf(view: PlayerWorldView, dynastyId: string, locale: Locale): string {
  return houseTitle(view.dynasties.find((d) => d.id === dynastyId)?.houseName ?? "", locale);
}

export interface StratumDraw {
  readonly stratum: CustomerStratum;
  /** 0..1 bar length; 0 when the stratum will not visit at all. */
  readonly pull: number;
  readonly visits: boolean;
  readonly reason: ShopAttraction["dominantReason"];
}

/** Score range the attraction bars are drawn against. */
const SCORE_FLOOR = -2;
const SCORE_CEILING = 7;
const FALLBACK_DISTANCE_PX = 400;

/** `explainShopAttraction` for each stratum, walking from that stratum's average home. */
export function stratumDraw(view: PlayerWorldView, shop: Workshop, owner: DynastyView): StratumDraw[] {
  const door = plotDoorway(shop.plotId, view.townId);
  return CUSTOMER_STRATA.map((stratum) => {
    const walks = view.customers
      .filter((c) => c.stratum === stratum)
      .map((c) => {
        const home = plotDoorway(c.homePlotId, view.townId);
        return Math.hypot(home.x - door.x, home.y - door.y);
      });
    const distance = walks.length > 0 ? walks.reduce((a, b) => a + b, 0) / walks.length : FALLBACK_DISTANCE_PX;
    const why = explainShopAttraction(shop, owner, stratum, distance, seasonOf(view.minute), view.yearTheme, statuteFor(view, shop.kind), boycottsAgainst(view, owner.id));
    const { totalScore: score, dominantReason: reason } = why;
    if (!Number.isFinite(score)) return { stratum, pull: 0, visits: false, reason };
    const pull = (score - SCORE_FLOOR) / (SCORE_CEILING - SCORE_FLOOR);
    return { stratum, pull: Math.max(0.05, Math.min(1, pull)), visits: true, reason };
  });
}
