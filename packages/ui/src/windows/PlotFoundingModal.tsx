import {
  canDynastyOperateKind,
  getTownGraph,
  guildOfWorkshop,
  resolveMsg,
  t,
  WORKSHOP_GUILD,
  workshopFoundingCost,
  type WorkshopKind,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { buildableKinds, PLOT_ACTIVITIES } from "../play";
import { viewerOf } from "../selectors";
import { useSelector, useStore } from "../store/store";
import { ActivityList } from "./ActivityList";

const ALL_KINDS = Object.keys(WORKSHOP_GUILD) as WorkshopKind[];

/** A vacant plot: what may rise here, and which guild charter it takes. */
export function PlotFoundingModal() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const plotId = useSelector((s) => s.selectedPlotId);
  const plot = getTownGraph(view.townId).plots.find((p) => p.id === plotId);
  const me = viewerOf(view);
  if (!plot || !me || !view) return null;
  const kinds = buildableKinds(plot.id, ALL_KINDS, view.townId);
  // A guild quota statute may double the fee for some crafts.
  const cost = (kind: WorkshopKind) => workshopFoundingCost(view, me, kind);
  const poor = kinds.length > 0 && kinds.every((kind) => me.gold < cost(kind));
  const lacking = kinds.some((kind) => !canDynastyOperateKind(me, kind));

  return (
    <aside class="gm-window gm-card gm-side" data-window="founding">
      <header class="gm-window-head">
        <div>
          <div class="gm-aux">{t("found.title", locale)}</div>
          <h2 class="gm-title">{resolveMsg(plot.name, locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={store.closeOverlays} />
      </header>
      {lacking && <p class="gm-note">{t("found.train", locale)}</p>}
      {poor && <p class="gm-note">{t("found.gold", locale)}</p>}
      <ul class="gm-list">
        {kinds.map((kind) => (
          <li key={kind} data-found={kind}>
            <div>
              <strong>{t(`workshop.${kind}`, locale)}</strong>
              <div class="gm-aux">{t("found.needs", locale, { guild: t(`guild.${guildOfWorkshop(kind)}`, locale) })}</div>
            </div>
            <CodexButton
              variant="primary"
              disabled={me.gold < cost(kind) || !canDynastyOperateKind(me, kind)}
              onClick={() => {
                if (store.dispatchCommand({ type: "foundWorkshop", plotId: plot.id, kind })) playFoley("anvil");
              }}
            >
              {t("found.build", locale, { cost: cost(kind) })}
            </CodexButton>
          </li>
        ))}
      </ul>
      {Object.hasOwn(PLOT_ACTIVITIES, plot.id) && (
        <>
          <Rubric>{t("act.title", locale)}</Rubric>
          <ActivityList plotId={plot.id} kinds={PLOT_ACTIVITIES[plot.id]} />
        </>
      )}
    </aside>
  );
}
