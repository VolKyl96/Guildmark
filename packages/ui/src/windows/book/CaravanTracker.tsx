import { DISTANT_CITIES, GOOD_DEFS, resolveMsg, t, type CaravanView, type Locale } from "@guildmark/core";

/** The house's own carts; rivals' manifests never reach the client. */
export function CaravanTracker({ caravans, locale }: { readonly caravans: readonly CaravanView[]; readonly locale: Locale }) {
  if (caravans.length === 0) return <p class="gm-note">{t("caravan.none", locale)}</p>;
  return (
    <ul class="gm-list">
      {caravans.map((cart) => {
        const load = cart.ownManifest;
        if (!load) return null;
        return (
          <li key={cart.id} data-caravan={cart.phase}>
            <span>
              {resolveMsg(DISTANT_CITIES[load.cityId].name, locale)} · {resolveMsg(GOOD_DEFS[load.cargoGood].name, locale)} ×{" "}
              {load.units}
              {load.ambushed && ` · ${t("caravan.ambushed", locale)}`}
            </span>
            <span class="gm-aux gm-num">
              {t(`caravan.phase.${cart.phase}`, locale, { minutes: load.abroadRemainingMinutes })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
