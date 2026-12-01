import { useState } from "preact/hooks";
import {
  CELLAR_GOOD_IDS,
  cellarPayout,
  GOOD_DEFS,
  MAX_CELLAR_UNITS,
  maxCellarBatches,
  resolveMsg,
  t,
  type CellarGoodId,
} from "@guildmark/core";
import { playFoley } from "../../audio/foley";
import { CodexButton, Rubric } from "../../kit/Buttons";
import { Choice } from "../../kit/Choice";
import { Stepper } from "../../kit/Stepper";
import { viewerOf } from "../../selectors";
import { useSelector, useStore } from "../../store/store";

/** Sealed casks laid down for one or two seasons, broached for town gold and renown. */
export function AgedCellars() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const me = useSelector((s) => viewerOf(s.worldView));
  const [goodId, setGood] = useState<CellarGoodId>("ale");
  const [units, setUnits] = useState(4);
  const [seasons, setSeasons] = useState<"1" | "2">("2");
  if (!me) return null;
  const batches = me.cellarBatches ?? [];
  const full = batches.length >= maxCellarBatches(me);
  const goodName = (id: CellarGoodId) => resolveMsg(GOOD_DEFS[id].name, locale);

  return (
    <div>
      <Rubric>{t("cellar.title", locale)}</Rubric>
      <div class="gm-row">
        <Choice label={t("market.good", locale)} value={goodId} options={CELLAR_GOOD_IDS.map((g) => [g, goodName(g)] as const)} onChange={setGood} />
        <Stepper label={t("orders.units", locale)} value={units} max={MAX_CELLAR_UNITS} onChange={setUnits} />
        <Choice label={t("cellar.seasons", locale)} value={seasons} options={[["1", "1"], ["2", "2"]] as const} onChange={setSeasons} />
        <CodexButton
          variant="primary"
          disabled={full}
          onClick={() => {
            const command = { type: "layDownCellar", goodId, units, targetSeasons: seasons === "2" ? 2 : 1 } as const;
            if (store.dispatchCommand(command)) playFoley("seal");
          }}
        >
          {t("cellar.lay", locale)}
        </CodexButton>
      </div>
      {full && <p class="gm-aux">{t("cellar.full", locale)}</p>}
      {batches.length === 0 ? (
        <p class="gm-note">{t("cellar.none", locale)}</p>
      ) : (
        <ul class="gm-sales">
          {batches.map((b) => {
            const pay = cellarPayout(me, b);
            return (
              <li key={b.id} class="gm-row" data-cellar-batch={b.id}>
                <span class="gm-num">
                  {t("cellar.batch", locale, { good: goodName(b.goodId), units: b.units, matured: b.maturedSeasons, target: b.targetSeasons })}
                </span>
                <span class="gm-aux gm-num">{t("cellar.payout", locale, pay)}</span>
                <CodexButton
                  onClick={() => {
                    if (store.dispatchCommand({ type: "broachCellar", batchId: b.id })) playFoley("coin");
                  }}
                >
                  {t("cellar.broach", locale)}
                </CodexButton>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
