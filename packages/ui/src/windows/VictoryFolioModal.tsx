import {
  chronicleYearOf,
  computeTableStandings,
  DEFAULT_ASCENDANCY_NET_WORTH_GOLD,
  DEFAULT_ASCENDANCY_RENOWN,
  t,
  yearOf,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CloseButton, CodexButton, Rubric } from "../kit/Buttons";
import { HouseShield } from "../kit/HouseShield";
import { WaxSeal } from "../kit/WaxSeal";
import { houseNameOf } from "../selectors";
import { useSelector, useStore } from "../store/store";

export interface VictoryFolioModalProps {
  readonly onDismiss?: () => void;
}

/** Smoked Vellum live Chronicle Standings (`in_progress`) or Aged Vellum Folio of Triumph (`sealed`). */
export function VictoryFolioModal({ onDismiss }: VictoryFolioModalProps = {}) {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const isGuest = useSelector((s) => s.isGuest);
  const outcome = view.victoryOutcome;
  const isSealed = outcome !== null;
  const standings = outcome ? outcome.standings : computeTableStandings(view);
  const winnerId = outcome?.winnerDynastyId ?? standings[0]?.dynastyId ?? view.dynasties[0]?.id ?? "";
  const winner = view.dynasties.find((d) => d.id === winnerId);
  const year = outcome?.achievedYear ?? chronicleYearOf(view.minute);

  const close = () => {
    onDismiss?.();
    store.closeOverlays();
  };

  const standingsList = (
    <ul class="gm-sales" data-victory-standings>
      {standings.map((s, idx) => {
        const isViewer = s.dynastyId === view.viewerDynastyId;
        return (
          <li
            key={s.dynastyId}
            class={isViewer ? "gm-standing-viewer" : undefined}
            data-standing-house={s.dynastyId}
            data-standing-viewer={isViewer ? "true" : undefined}
          >
            <div class="gm-row">
              <strong class="gm-num">
                {idx + 1}. {houseNameOf(view, s.dynastyId, locale)}
              </strong>
              <span class="gm-num">
                {t("victory.grandeur", locale)}: <strong>{s.grandeurScore}</strong> · {t("victory.net_worth", locale)}:{" "}
                {s.netWorthGold}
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
        );
      })}
    </ul>
  );

  const leaderHouse = houseNameOf(view, winnerId, locale);
  const goalHeading =
    view.victoryRule.mode === "chronicle_years"
      ? t("victory.goal_years", locale, {
          house: leaderHouse,
          current: Math.min(view.victoryRule.targetYears ?? 3, yearOf(view.minute)),
          target: view.victoryRule.targetYears ?? 3,
        })
      : view.victoryRule.mode === "ascendancy_race"
        ? t("victory.goal_race", locale, {
            house: leaderHouse,
            renown: view.victoryRule.targetRenown ?? DEFAULT_ASCENDANCY_RENOWN,
            worth: view.victoryRule.targetNetWorthGold ?? DEFAULT_ASCENDANCY_NET_WORTH_GOLD,
          })
        : leaderHouse;

  return (
    <section
      class="gm-window gm-card gm-modal"
      data-window="victory"
      data-victory-state={isSealed ? "sealed" : "in_progress"}
    >
      <header class="gm-window-head">
        <div>
          <Rubric>{t(isSealed ? "victory.rubric" : "lobby.victory_mode", locale)}</Rubric>
          <h2 class="gm-title">{t(isSealed ? "victory.title" : "victory.standings_title", locale)}</h2>
        </div>
        <CloseButton locale={locale} onClick={close} />
      </header>

      {isSealed ? (
        <article class="vellum-doc gm-pact" data-victory-winner={winnerId}>
          <div class="gm-pact-text">
            <div class="gm-row">
              {winner && <HouseShield primary={winner.heraldry.primaryHex} accent={winner.heraldry.accentHex} />}
              <h3 class="gm-title">
                {t("victory.winner_banner", locale, {
                  house: leaderHouse,
                  year,
                })}
              </h3>
            </div>

            {standingsList}

            <div class="gm-pact-actions">
              {outcome.continuedFreePlay ? (
                <p class="gm-aux" data-continued-free-play="true">
                  {t("victory.continued_note", locale)}
                </p>
              ) : isGuest ? (
                <p class="gm-aux" data-victory-guest-wait="true">
                  {t("victory.awaiting_host", locale)}
                </p>
              ) : (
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
              )}
            </div>
          </div>
          <WaxSeal status="sealed" locale={locale} />
        </article>
      ) : (
        <div class="gm-stack">
          <div class="gm-row">
            {winner && <HouseShield primary={winner.heraldry.primaryHex} accent={winner.heraldry.accentHex} />}
            <h3 class="gm-title">{goalHeading}</h3>
          </div>
          {standingsList}
        </div>
      )}
    </section>
  );
}
