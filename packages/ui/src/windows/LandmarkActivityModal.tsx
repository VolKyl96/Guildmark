import { getTownGraph, resolveMsg, t } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { PLOT_ACTIVITIES } from "../play";
import { useSelector, useStore } from "../store/store";
import { ActivityList } from "./ActivityList";

/** House of Guilds, Town Hall, Cathedral, wharf: the deeds a townsman can do there. */
export function LandmarkActivityModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const townId = useSelector((s) => s.worldView.townId);
  const plotId = useSelector((s) => s.selectedPlotId);
  const plot = getTownGraph(townId).plots.find((p) => p.id === plotId);
  if (!plot || !Object.hasOwn(PLOT_ACTIVITIES, plot.id)) return null;

  return (
    <aside class="gm-window gm-card gm-side" data-window="landmark">
      <header class="gm-window-head">
        <div>
          <div class="gm-aux">{t(`district.${plot.district}`, locale)}</div>
          <h2 class="gm-title">{resolveMsg(plot.name, locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>
      {plot.id === "plot_wharf_store" && (
        <CodexButton
          variant="primary"
          onClick={() => {
            playFoley("parchment");
            store.openModal("syndicate");
          }}
        >
          {t("syndicate.title", locale)}
        </CodexButton>
      )}
      {(plot.id === "plot_magistrat" || plot.id === "plot_customs_quay") && (
        <div class="gm-row">
          <CodexButton
            variant="primary"
            onClick={() => {
              playFoley("parchment");
              store.openBook("magistrat");
            }}
          >
            {t("book.tab.magistrat", locale)}
          </CodexButton>
          <CodexButton
            onClick={() => {
              playFoley("parchment");
              store.openModal("scenes");
            }}
          >
            {t("scene.title", locale)}
          </CodexButton>
        </div>
      )}
      {plot.id === "plot_crossroads_inn" && (
        <CodexButton
          onClick={() => {
            playFoley("parchment");
            store.openModal("scenes");
          }}
        >
          {t("scene.title", locale)}
        </CodexButton>
      )}
      <Rubric>{t("act.title", locale)}</Rubric>
      <ActivityList plotId={plot.id} kinds={PLOT_ACTIVITIES[plot.id]} />
    </aside>
  );
}
