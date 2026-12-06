import { chronicleYearOf, computeTableStandings, t } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { HouseShield } from "../kit/HouseShield";
import { WaxSeal } from "../kit/WaxSeal";
import { houseNameOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

export interface VictoryFolioModalProps {
  readonly onDismiss?: () => void;
}

/** Aged Vellum Chronicle Triumph Folio with full standings and free-play continuation. */
export function VictoryFolioModal({ onDismiss }: VictoryFolioModalProps) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const outcome = view.victoryOutcome;
  const standings = outcome ? outcome.standings : computeTableStandings(view);
  const winnerId = outcome?.winnerDynastyId ?? standings[0]?.dynastyId ?? view.dynasties[0]?.id ?? "";
  const winner = view.dynasties.find((d) => d.id === winnerId);
  const year = outcome?.achievedYear ?? chronicleYearOf(view.minute);

  const close = () => {
    onDismiss?.();
    store.closeOverlays();
  };

  return (
    <section class="gm-window gm-card gm-modal" data-window="victory">
      <header class="gm-window-head">
        <div>
          <Rubric>{t("victory.rubric", locale)}</Rubric>
          <h2 class="gm-title">{t("victory.title", locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={close} />
      </header>

      <article class="vellum-doc gm-pact" data-victory-winner={winnerId}>
        <div class="gm-pact-text">
          <div class="gm-row">
            {winner && <HouseShield primary={winner.heraldry.primaryHex} accent={winner.heraldry.accentHex} />}
            <h3 class="gm-title">
              {t("victory.winner_banner", locale, {
                house: houseNameOf(view, winnerId, locale),
                year,
              })}
            </h3>
          </div>

          <ul class="gm-sales" data-victory-standings>
            {standings.map((s, idx) => (
              <li key={s.dynastyId} data-standing-house={s.dynastyId}>
                <div class="gm-row">
                  <strong class="gm-num">
                    {idx + 1}. {houseNameOf(view, s.dynastyId, locale)}
                  </strong>
                  <span class="gm-num">
                    {t("victory.grandeur", locale)}: <strong>{s.grandeurScore}</strong> · {t("victory.net_worth", locale)}: {s.netWorthGold}
                  </span>
                </div>
                <div class="gm-aux gm-num">
                  {t("victory.breakdown", locale, {
                    liquid: s.liquidGold,
                    workshops: s.workshopsGold,
                    homestead: s.homesteadGold,
                    renown: s.renown,
                  })}
                </div>
              </li>
            ))}
          </ul>

          <div class="gm-pact-actions">
            <CodexButton
              variant="primary"
              data-continue-chronicle
              onClick={() => {
                if (store.dispatchCommand({ type: "continueAfterVictory" })) playFoley("bell");
                close();
              }}
            >
              {t("victory.continue_free_play", locale)}
            </CodexButton>
          </div>
        </div>
        <WaxSeal status="sealed" locale={locale} />
      </article>
    </section>
  );
}
