import { useState } from "preact/hooks";
import {
  canDynastyOperateKind,
  caravanDispatchQuote,
  DISTANT_CITIES,
  DISTANT_CITY_IDS,
  GOOD_DEFS,
  GOOD_IDS,
  MAX_CARAVAN_UNITS,
  OVERSEAS_GOOD_DEFS,
  OVERSEAS_GOOD_IDS,
  quoteCaravanSpread,
  resolveMsg,
  resolveSignatureWare,
  seasonOf,
  stockCount,
  t,
  type DistantCityId,
  type GoodId,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { Choice } from "../../kit/Choice";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { Stepper } from "../../kit/Stepper";
import { viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";
import { CaravanTracker } from "./CaravanTracker";
import { SpreadBar } from "./SpreadBar";

export function CaravansTab() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const [cityId, setCity] = useState<DistantCityId>("sonnvik");
  const [cargoGood, setCargo] = useState<GoodId>("grain");
  const [units, setUnits] = useState(4);
  const [armedGuard, setGuard] = useState(false);
  const me = viewerOf(view);
  if (!me) return null;

  const house = view.workshops.find((w) => w.ownerDynastyId === me.id && w.kind === "trading_house");
  const city = DISTANT_CITIES[cityId];
  const signatureWare = resolveSignatureWare(me, view.workshops);
  const quote = quoteCaravanSpread({
    market: view.market,
    season: seasonOf(view.minute),
    cityId,
    cargoGood,
    units,
    armedGuard,
    guildmarkRank: me.guildmarkRank,
    gateTariff: view.magistrat.gateTariff,
    signatureWare,
  });
  const open = house !== undefined && canDynastyOperateKind(me, "trading_house");
  const order = { tradingHouseId: house?.id ?? "", cityId, cargoGood, units, armedGuard };
  const allowed = open && caravanDispatchQuote(view, me, order) !== null;
  const poor = me.gold < quote.totalOutlayGold;
  const heldStock = me.merchantStock ?? {};
  const overseasHeld = OVERSEAS_GOOD_IDS.filter((g) => stockCount(heldStock, g) > 0);

  return (
    <div class="gm-caravans">
      <div class="gm-cities" role="group" aria-label={t("caravan.city", locale)}>
        {DISTANT_CITY_IDS.map((id) => (
          <CodexButton key={id} data-city={id} aria-pressed={cityId === id} onClick={() => setCity(id)}>
            {resolveMsg(DISTANT_CITIES[id].name, locale)}
          </CodexButton>
        ))}
      </div>
      <div class="gm-aux">
        {t("caravan.days", locale, { days: city.daysAbroad, risk: Math.round(city.banditRisk * 100) })}
        {" · "}
        {t("caravan.return_cargo", locale, {
          units: city.returnCargoUnits,
          good: resolveMsg(OVERSEAS_GOOD_DEFS[city.returnCargo].name, locale),
        })}
      </div>
      <div class="gm-row">
        <Choice
          label={t("caravan.cargo", locale)}
          value={cargoGood}
          options={GOOD_IDS.map((g) => [g, resolveMsg(GOOD_DEFS[g].name, locale)] as const)}
          onChange={setCargo}
        />
        <Stepper label={t("orders.units", locale)} value={units} max={MAX_CARAVAN_UNITS} onChange={setUnits} />
        <label class="gm-check">
          <input type="checkbox" checked={armedGuard} onChange={(e) => setGuard(e.currentTarget.checked)} />
          <span>{t("caravan.guard", locale)}</span>
        </label>
      </div>

      <Rubric>{t("caravan.spread", locale)}</Rubric>
      <SpreadBar quote={quote} locale={locale} />

      <CodexButton
        variant="primary"
        data-dispatch
        disabled={!allowed || poor}
        onClick={() => {
          if (store.dispatchCommand({ type: "dispatchCaravan", ...order })) playFoley("seal");
        }}
      >
        {t("caravan.send", locale, { cost: quote.totalOutlayGold })}
      </CodexButton>
      <p class="gm-aux gm-reason">
        {!open ? t("caravan.locked", locale) : !allowed ? t("caravan.blocked", locale) : poor ? t("found.gold", locale) : ""}
      </p>

      <Rubric>{t("caravan.overseas_stock", locale)}</Rubric>
      {overseasHeld.length === 0 ? (
        <p class="gm-aux">{t("caravan.overseas_empty", locale)}</p>
      ) : (
        <div class="gm-row" data-overseas-stock>
          {overseasHeld.map((g) => (
            <span key={g} class="gm-aux gm-num">
              {resolveMsg(OVERSEAS_GOOD_DEFS[g].name, locale)}: <strong>{stockCount(heldStock, g)}</strong>
            </span>
          ))}
        </div>
      )}

      <Rubric>{t("caravan.active", locale)}</Rubric>
      <CaravanTracker caravans={view.caravans.filter((c) => c.ownerDynastyId === me.id)} locale={locale} />
    </div>
  );
}
