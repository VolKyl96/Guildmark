import {
  GOOD_DEFS,
  GOOD_IDS,
  marketBuyPriceGold,
  marketSellPriceGold,
  resolveMsg,
  SEASONS,
  seasonOf,
  t,
  type GoodId,
} from "@guildmark/core";
import { Rubric } from "../../kit/Buttons";
import { useSelector } from "../../store/store";

/** The cheapest (harvest) and dearest (peak) seasons of a good. */
function extremes(goodId: GoodId) {
  const curve = GOOD_DEFS[goodId].seasonalMultiplier;
  const sorted = [...SEASONS].sort((a, b) => curve[a] - curve[b]);
  return { harvest: sorted[0], peak: sorted[sorted.length - 1] };
}

export function MarketTable() {
  const locale = useSelector((s) => s.locale);
  const market = useSelector((s) => s.worldView.market);
  const season = useSelector((s) => seasonOf(s.worldView.minute));

  return (
    <div>
      <Rubric>
        {t("market.title", locale)} · {t(`season.${season}`, locale)}
      </Rubric>
      <table class="gm-table gm-num">
        <thead>
          <tr>
            {(["market.good", "market.buy", "market.sell", "market.harvest", "market.peak"] as const).map((key) => (
              <th key={key} scope="col">
                {t(key, locale)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {GOOD_IDS.map((goodId) => {
            const { harvest, peak } = extremes(goodId);
            return (
              <tr key={goodId} data-good={goodId}>
                <th scope="row">{resolveMsg(GOOD_DEFS[goodId].name, locale)}</th>
                <td>{marketBuyPriceGold(market, goodId, season)}</td>
                <td>{marketSellPriceGold(market, goodId, season)}</td>
                <td>{t(`season.${harvest}`, locale)}</td>
                <td>{t(`season.${peak}`, locale)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
