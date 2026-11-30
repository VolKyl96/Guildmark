import { t, type CaravanSpreadQuote, type Locale } from "@guildmark/core";

const PARTS = ["cargo", "freight", "toll", "guard"] as const;

/** Horizontal Profit Spread: the outlay stacked against the gross revenue on one scale. */
export function SpreadBar({ quote, locale }: { readonly quote: CaravanSpreadQuote; readonly locale: Locale }) {
  const gold: Record<(typeof PARTS)[number], number> = {
    cargo: quote.cargoCostGold,
    freight: quote.freightGold,
    toll: quote.gateTollGold,
    guard: quote.guardGold,
  };
  const scale = Math.max(1, quote.totalOutlayGold, quote.grossRevenueGold);
  const width = (value: number) => ({ width: `${(value / scale) * 100}%` });
  const net = quote.expectedNetProfitGold;

  return (
    <div class="gm-spread gm-num">
      <div>
        {t("caravan.outlay", locale)}: {quote.totalOutlayGold}
      </div>
      <div class="gm-spread-track" aria-hidden="true">
        {PARTS.map((part) => (
          <div key={part} class={`gm-spread-${part}`} style={width(gold[part])} />
        ))}
      </div>
      <ul class="gm-spread-legend">
        {PARTS.map((part) => (
          <li key={part} class={`gm-spread-key gm-spread-key-${part}`}>
            {t(`caravan.part.${part}`, locale)}: {gold[part]}
          </li>
        ))}
      </ul>
      <div>
        {t("caravan.revenue", locale)}: {quote.grossRevenueGold}
      </div>
      <div class="gm-spread-track" aria-hidden="true">
        <div class="gm-spread-revenue" style={width(quote.grossRevenueGold)} />
      </div>
      <strong class={net >= 0 ? "gm-status-working" : "gm-status-worn"} data-net={net}>
        {t("caravan.net", locale)}: {net > 0 ? `+${net}` : net}
      </strong>
    </div>
  );
}
