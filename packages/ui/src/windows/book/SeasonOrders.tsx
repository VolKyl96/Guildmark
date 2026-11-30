import { useState } from "preact/hooks";
import {
  canTradeSeasonally,
  GOOD_DEFS,
  GOOD_IDS,
  MAX_ORDER_UNITS,
  MAX_SEASONAL_ORDERS,
  resolveMsg,
  SEASONS,
  t,
  type GoodId,
  type Season,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { Choice } from "../../kit/Choice";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { Stepper } from "../../kit/Stepper";
import { viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

/** Wheel-of-Seasons standing orders of the house's Trading House. */
export function SeasonOrders() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const [goodId, setGood] = useState<GoodId>("grain");
  const [buySeason, setBuy] = useState<Season>("autumn");
  const [sellSeason, setSell] = useState<Season>("winter");
  const [targetUnits, setUnits] = useState(4);
  const me = viewerOf(view);
  if (!me) return null;

  if (!canTradeSeasonally(me, view.workshops)) {
    return (
      <div>
        <Rubric>{t("orders.title", locale)}</Rubric>
        <p class="gm-note">{t("orders.locked", locale)}</p>
      </div>
    );
  }

  const orders = me.seasonalOrders ?? [];
  const goodName = (id: GoodId) => resolveMsg(GOOD_DEFS[id].name, locale);
  const seasons = SEASONS.map((s) => [s, t(`season.${s}`, locale)] as const);
  const full = orders.length >= MAX_SEASONAL_ORDERS && !orders.some((o) => o.goodId === goodId);

  return (
    <div>
      <Rubric>{t("orders.title", locale)}</Rubric>
      <div class="gm-row">
        <Choice label={t("market.good", locale)} value={goodId} options={GOOD_IDS.map((g) => [g, goodName(g)] as const)} onChange={setGood} />
        <Choice label={t("orders.buy_season", locale)} value={buySeason} options={seasons} onChange={setBuy} />
        <Choice label={t("orders.sell_season", locale)} value={sellSeason} options={seasons} onChange={setSell} />
        <Stepper label={t("orders.units", locale)} value={targetUnits} max={MAX_ORDER_UNITS} onChange={setUnits} />
        <CodexButton
          variant="primary"
          disabled={buySeason === sellSeason || full}
          onClick={() => {
            const command = { type: "setSeasonalOrder", goodId, buySeason, sellSeason, targetUnits } as const;
            if (store.dispatchCommand(command)) playFoley("seal");
          }}
        >
          {t("orders.set", locale)}
        </CodexButton>
      </div>
      <ul class="gm-list">
        {orders.map((order) => (
          <li key={order.goodId} data-order={order.goodId}>
            <span class="gm-num">
              {t("orders.line", locale, {
                good: goodName(order.goodId),
                units: order.targetUnits,
                buy: t(`season.${order.buySeason}`, locale),
                sell: t(`season.${order.sellSeason}`, locale),
                held: me.merchantStock?.[order.goodId] ?? 0,
              })}
            </span>
            <CodexButton
              onClick={() => {
                if (store.dispatchCommand({ type: "clearSeasonalOrder", goodId: order.goodId })) playFoley("parchment");
              }}
            >
              {t("orders.clear", locale)}
            </CodexButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
