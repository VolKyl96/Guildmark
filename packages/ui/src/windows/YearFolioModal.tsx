import { resolveMsg, t, YEAR_THEME_DEFS } from "@guildmark/core";
import { CloseButton, Rubric } from "../kit/Buttons";
import { WaxSeal } from "../kit/WaxSeal";
import { houseNameOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

/** Annual town chronicle scroll on Aged Vellum (`.vellum-doc`) with WaxSeal. */
export function YearFolioModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const folios = [...view.yearFolios].reverse();
  const house = (id: string | null) => (id ? houseNameOf(view, id, locale) : t("magistrat.vacant", locale));

  return (
    <section class="gm-window gm-card gm-modal" data-window="folio">
      <header class="gm-window-head">
        <div>
          <Rubric>{t("folio.title", locale)}</Rubric>
          <h2 class="gm-title">{t("folio.title", locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>

      {folios.length === 0 ? (
        <p class="gm-note">{t("folio.none", locale)}</p>
      ) : (
        <div class="gm-pacts">
          {folios.map((f) => (
            <article key={f.year} class="vellum-doc gm-pact" data-folio-year={f.year}>
              <div class="gm-pact-text">
                <h3 class="gm-title">
                  {t("folio.year_head", locale, { year: f.year })} · {resolveMsg(YEAR_THEME_DEFS[f.theme].name, locale)}
                </h3>
                <p>
                  {t("folio.leaders", locale, {
                    burgomaster: house(f.burgomasterDynastyId),
                    tribune: house(f.tribuneDynastyId),
                    leader: house(f.leadingRenownDynastyId),
                  })}
                </p>
                <div class="gm-aux gm-num">
                  {t("folio.summary", locale, { pacts: f.pactsSealedCount, convictions: f.convictionsCount })}
                </div>
                {f.disasterSummary.length > 0 && (
                  <div class="gm-aux">
                    {f.disasterSummary
                      .map((d) => `${t(`disaster.${d.kind}`, locale)} (${t(`district.${d.targetDistrict}`, locale)})`)
                      .join(" · ")}
                  </div>
                )}
              </div>
              <WaxSeal status="sealed" locale={locale} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
