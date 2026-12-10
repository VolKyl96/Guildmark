import { chronicleYearOf, computeTableStandings, dayOf, houseTitle, resolveMsg, t, timeOfDayLabel, YEAR_THEME_DEFS, type WorldPace } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, LocaleToggle } from "../kit/Buttons";
import { SeasonWheel } from "../kit/SeasonWheel";
import { useSelector, useStore } from "../store/store";
import { viewerOf } from "../selectors";
import { AudioControl } from "./AudioControl";
import { HouseShield } from "../kit/HouseShield";

const PACES: readonly { pace: WorldPace; key: "hud.pace.pause" | "hud.pace.1x" | "hud.pace.2x" | "hud.pace.4x" }[] = [
  { pace: 0, key: "hud.pace.pause" },
  { pace: 1, key: "hud.pace.1x" },
  { pace: 2, key: "hud.pace.2x" },
  { pace: 4, key: "hud.pace.4x" },
];

export function TopBar() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const minute = useSelector((s) => s.worldView.minute);
  const pace = useSelector((s) => s.worldView.pace);
  const yearTheme = useSelector((s) => s.worldView.yearTheme);
  const gold = useSelector((s) => viewerOf(s.worldView)?.gold ?? 0);
  const renown = useSelector((s) => viewerOf(s.worldView)?.renown ?? 0);
  const rank = useSelector((s) => viewerOf(s.worldView)?.guildmarkRank ?? 0);
  // Personal wallet exists only in a shared house.
  const pocket = useSelector((s) => {
    const { tableSeats, viewerSeatId, viewerDynastyId } = s.worldView;
    const shared = tableSeats.filter((seat) => seat.dynastyId === viewerDynastyId && seat.isHuman).length > 1;
    return shared ? (tableSeats.find((seat) => seat.seatId === viewerSeatId)?.pocketGold ?? null) : null;
  });
  const houseName = useSelector((s) => viewerOf(s.worldView)?.houseName ?? "");
  const primary = useSelector((s) => viewerOf(s.worldView)?.heraldry.primaryHex ?? "#7a1f1a");
  const accent = useSelector((s) => viewerOf(s.worldView)?.heraldry.accentHex ?? "#c9a24a");
  const auctionSeconds = useSelector((s) => {
    const a = s.worldView.activeAuction;
    return a && !a.settled && s.worldView.minute < a.endsAtMinute
      ? Math.ceil((a.endsAtMinute - s.worldView.minute) * 0.5)
      : null;
  });
  const encounterMinutes = useSelector((s) => {
    const enc = viewerOf(s.worldView)?.ownEncounter;
    return enc && s.worldView.minute < enc.expiresAtMinute
      ? Math.max(1, enc.expiresAtMinute - s.worldView.minute)
      : null;
  });
  const chronicleRank = useSelector((s) => {
    if (s.worldView.victoryOutcome !== null || s.worldView.victoryRule.mode === "endless") return null;
    const standings = computeTableStandings(s.worldView);
    const idx = standings.findIndex((row) => row.dynastyId === s.worldView.viewerDynastyId);
    return idx >= 0 ? idx + 1 : 1;
  });
  const hasVictory = useSelector((s) => s.worldView.victoryOutcome !== null);
  const isGuest = useSelector((s) => s.isGuest);

  return (
    <header class="gm-card gm-topbar">
      <div class="gm-house">
        <HouseShield primary={primary} accent={accent} />
        <strong class="gm-title">{houseTitle(houseName, locale)}</strong>
      </div>
      <dl class="gm-stats">
        <div>
          <dt>{t("hud.gold", locale)}</dt>
          <dd class="gm-num">{gold}</dd>
        </div>
        {pocket !== null && (
          <div>
            <dt>{t("hud.pocket", locale)}</dt>
            <dd class="gm-num">{pocket}</dd>
          </div>
        )}
        <div>
          <dt>{t("hud.renown", locale)}</dt>
          <dd class="gm-num">{renown}</dd>
        </div>
        <div>
          <dt>{t("hud.guildmark", locale)}</dt>
          <dd class="gm-rank" aria-label={`${rank} / 5`}>
            {"★".repeat(rank)}
            <span class="gm-rank-empty">{"★".repeat(Math.max(0, 5 - rank))}</span>
          </dd>
        </div>
      </dl>
      <div class="gm-calendar">
        <SeasonWheel minute={minute} locale={locale} />
        <div>
          <div class="gm-num">
            {t("hud.year", locale, { year: chronicleYearOf(minute) })} · {t("hud.day", locale, { day: dayOf(minute) })}
          </div>
          <div class="gm-aux gm-num">{timeOfDayLabel(minute, locale)}</div>
          <div class="gm-aux" data-year-theme={yearTheme} title={t("year.theme", locale)}>
            {resolveMsg(YEAR_THEME_DEFS[yearTheme].name, locale)}
          </div>
        </div>
      </div>
      {auctionSeconds !== null && (
        <CodexButton
          variant="primary"
          data-live-auction="true"
          onClick={() => {
            playFoley("coin");
            store.openModal("auction");
          }}
        >
          ⚖ {t("auction.live_pill", locale, { seconds: auctionSeconds })}
        </CodexButton>
      )}
      {encounterMinutes !== null && (
        <CodexButton
          variant="primary"
          data-open-encounter="true"
          onClick={() => {
            playFoley("parchment");
            store.openModal("encounter");
          }}
        >
          ✦ {t("encounter.live_pill", locale, { minutes: encounterMinutes })}
        </CodexButton>
      )}
      {chronicleRank !== null && (
        <CodexButton
          variant="secondary"
          data-open-chronicle-progress="true"
          onClick={() => {
            playFoley("parchment");
            store.openModal("victory");
          }}
        >
          ♔ {t("victory.progress_pill", locale, { rank: chronicleRank })}
        </CodexButton>
      )}
      {hasVictory && (
        <CodexButton
          variant="secondary"
          data-open-victory="true"
          onClick={() => {
            playFoley("parchment");
            store.openModal("victory");
          }}
        >
          ♔ {t("victory.open_pill", locale)}
        </CodexButton>
      )}
      <div class="gm-segment" role="group" aria-label={t("hud.speed", locale)}>
        {PACES.map((option) => (
          <CodexButton
            key={option.pace}
            variant="ghost"
            disabled={isGuest}
            data-host-only={isGuest ? "true" : undefined}
            title={isGuest ? t("hud.host_only_pace", locale) : undefined}
            aria-pressed={pace === option.pace}
            aria-label={t(option.key, locale)}
            onClick={() => {
              if (isGuest) return;
              playFoley("parchment");
              store.dispatchCommand({ type: "setPace", pace: option.pace });
            }}
          >
            {option.pace === 0 ? "❚❚" : t(option.key, locale)}
          </CodexButton>
        ))}
      </div>
      <div class="gm-row">
        <AudioControl locale={locale} />
        <LocaleToggle locale={locale} onChange={store.setLocale} />
      </div>
    </header>
  );
}
