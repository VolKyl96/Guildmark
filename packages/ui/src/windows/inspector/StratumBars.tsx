import { t, type DynastyView, type Locale, type PlayerWorldView, type Workshop } from "@guildmark/core";
import { stratumDraw } from "../../selectors";

export interface StratumBarsProps {
  readonly view: PlayerWorldView;
  readonly shop: Workshop;
  readonly owner: DynastyView;
  readonly locale: Locale;
}

export function StratumBars({ view, shop, owner, locale }: StratumBarsProps) {
  return (
    <ul class="gm-strata">
      {stratumDraw(view, shop, owner).map(({ stratum, pull, visits, reason }) => {
        const percent = Math.round(pull * 100);
        return (
          <li key={stratum} data-stratum={stratum} class={visits ? undefined : "gm-stratum-absent"}>
            <span>{t(`stratum.${stratum}`, locale)}</span>
            <span class="gm-aux gm-num">{visits ? `${percent}%` : t("inspector.wont_visit", locale)}</span>
            <div class="gm-meter-track">
              <div class="gm-meter-fill" style={{ width: `${percent}%` }} />
            </div>
            <span class="gm-aux" data-reason={reason}>
              {t(`inspector.reason.${reason}`, locale)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
