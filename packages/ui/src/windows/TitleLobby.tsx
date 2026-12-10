import { useState } from "preact/hooks";
import {
  createInitialWorld,
  houseTitle,
  PLAYER_DYNASTY_ID,
  seatIdFor,
  t,
  TOWN_IDS,
  type HouseSeatCount,
  type OriginId,
  type TableHouseCount,
  type TownId,
  type VictoryRule,
} from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, LocaleToggle, Rubric } from "../kit/Buttons";
import { Choice } from "../kit/Choice";
import { useSelector, useStore, type InviteResult } from "../store/store";
import { OriginPicker } from "./OriginPicker";

const INVITE_MESSAGES = {
  invalid: "lobby.invite_invalid",
  desktop_only: "lobby.invite_desktop_only",
  sent: "lobby.invite_sent",
} as const;

const DEFAULT_HOUSE = "Velmar";
const SEAT_COUNTS: readonly HouseSeatCount[] = [1, 2, 3, 4];
const HOUSE_COUNTS: readonly TableHouseCount[] = [5, 6, 7, 8];
const RIVAL_SEAT_COUNTS = [1, 2] as const;
const VICTORY_PRESETS = [
  { id: "endless", labelKey: "victory.mode.endless", rule: { mode: "endless" } },
  { id: "chronicle_3", labelKey: "victory.mode.chronicle_years_3", rule: { mode: "chronicle_years", targetYears: 3 } },
  { id: "chronicle_5", labelKey: "victory.mode.chronicle_years_5", rule: { mode: "chronicle_years", targetYears: 5 } },
  { id: "ascendancy_race", labelKey: "victory.mode.ascendancy_race", rule: { mode: "ascendancy_race" } },
] as const;
type VictoryPresetId = (typeof VICTORY_PRESETS)[number]["id"];
/** Rival houses of an 8-house table; their ids stay consistent across chronicles. */
const ALL_RIVALS = createInitialWorld({ houseCount: 8 }).dynasties.filter((d) => d.id !== PLAYER_DYNASTY_ID);

export function TitleLobby() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const saves = useSelector((s) => s.savedGames);
  const inviteUri = useSelector((s) => s.inviteUri);
  const hasActiveGame = useSelector((s) => s.hasActiveGame);
  const [houseName, setHouseName] = useState(DEFAULT_HOUSE);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const [townId, setTownId] = useState<TownId>("kronburg");
  const [origin, setOrigin] = useState<OriginId>("yeomen");
  const [seatCount, setSeatCount] = useState<HouseSeatCount>(1);
  const [houseCount, setHouseCount] = useState<TableHouseCount>(6);
  const [rivalSeats, setRivalSeats] = useState<1 | 2>(1);
  const [victoryPreset, setVictoryPreset] = useState<VictoryPresetId>("endless");
  const [seatId, setSeatId] = useState("");
  const rivals = ALL_RIVALS.slice(0, Math.max(0, houseCount - 1));
  const selectedVictory: VictoryRule = VICTORY_PRESETS.find((v) => v.id === victoryPreset)?.rule ?? { mode: "endless" };

  return (
    <main class="gm-lobby">
      <div class="gm-card gm-lobby-card">
        <header class="gm-lobby-head">
          <h1 class="gm-display">{t("app.title", locale)}</h1>
          <p class="gm-subtitle">{t("app.subtitle", locale)}</p>
          <LocaleToggle locale={locale} onChange={store.setLocale} />
        </header>

        {hasActiveGame && (
          <CodexButton variant="primary" data-resume onClick={() => store.setScreen("game")}>
            {t("lobby.continue", locale)}
          </CodexButton>
        )}

        <form
          class="gm-form"
          onSubmit={(event) => {
            event.preventDefault();
            playFoley("seal");
            store.startNewGame(houseName, origin, seatCount, townId, houseCount, selectedVictory, rivalSeats);
          }}
        >
          <span class="gm-aux">{t("lobby.town", locale)}</span>
          <div class="gm-segment" role="group" aria-label={t("lobby.town", locale)}>
            {TOWN_IDS.map((id) => (
              <CodexButton key={id} variant="ghost" data-town={id} aria-pressed={townId === id} onClick={() => setTownId(id)}>
                {t(`town.${id}`, locale)}
              </CodexButton>
            ))}
          </div>
          <p class="gm-aux gm-reason">{t(`town.${townId}.desc`, locale)}</p>
          <label>
            <span>{t("lobby.house_name", locale)}</span>
            <input value={houseName} maxLength={24} onInput={(e) => setHouseName(e.currentTarget.value)} />
          </label>
          <OriginPicker origin={origin} locale={locale} onChange={setOrigin} />
          <span class="gm-aux">{t("lobby.house_seats", locale)}</span>
          <div class="gm-segment" role="group" aria-label={t("lobby.house_seats", locale)}>
            {SEAT_COUNTS.map((n) => (
              <CodexButton key={n} variant="ghost" data-seats={n} aria-pressed={seatCount === n} onClick={() => setSeatCount(n)}>
                {n}
              </CodexButton>
            ))}
          </div>
          <span class="gm-aux">{t("lobby.house_count", locale)}</span>
          <div class="gm-segment" role="group" aria-label={t("lobby.house_count", locale)}>
            {HOUSE_COUNTS.map((n) => (
              <CodexButton key={n} variant="ghost" data-houses={n} aria-pressed={houseCount === n} onClick={() => setHouseCount(n)}>
                {n}
              </CodexButton>
            ))}
          </div>
          <span class="gm-aux">{t("lobby.rival_seats", locale)}</span>
          <div class="gm-segment" role="group" aria-label={t("lobby.rival_seats", locale)}>
            {RIVAL_SEAT_COUNTS.map((n) => (
              <CodexButton key={n} variant="ghost" data-rival-seats={n} aria-pressed={rivalSeats === n} onClick={() => setRivalSeats(n)}>
                {n}
              </CodexButton>
            ))}
          </div>
          <span class="gm-aux">{t("lobby.victory_mode", locale)}</span>
          <div class="gm-grid-cards" role="group" aria-label={t("lobby.victory_mode", locale)}>
            {VICTORY_PRESETS.map((preset) => (
              <CodexButton
                key={preset.id}
                variant="ghost"
                data-victory={preset.id}
                aria-pressed={victoryPreset === preset.id}
                onClick={() => setVictoryPreset(preset.id)}
              >
                {t(preset.labelKey, locale)}
              </CodexButton>
            ))}
          </div>
          <p class="gm-aux gm-reason">{seatCount > 1 ? t("lobby.seats_note", locale) : ""}</p>
          <CodexButton variant="primary" type="submit">
            {t("lobby.new_game", locale)}
          </CodexButton>
        </form>

        <Rubric>{t("lobby.saves", locale)}</Rubric>
        {saves.length === 0 ? (
          <p class="gm-note">{t("lobby.no_saves", locale)}</p>
        ) : (
          <ul class="gm-saves">
            {saves.map((save) => (
              <li key={save.slot}>
                <span>
                  {t("lobby.save_entry", locale, {
                    house: houseTitle(save.houseName, locale),
                    year: save.year,
                    season: t(`season.${save.season}`, locale),
                  })}
                  {` · ${t(`town.${save.townId ?? "kronburg"}`, locale)}`}
                </span>
                <CodexButton onClick={() => store.loadGame(save.slot)}>{t("lobby.continue", locale)}</CodexButton>
              </li>
            ))}
          </ul>
        )}

        <form
          class="gm-form"
          onSubmit={(event) => {
            event.preventDefault();
            setInviteResult(store.joinInvite(inviteUri, seatId || undefined));
          }}
        >
          <label>
            <span>{t("lobby.invite", locale)}</span>
            <input
              value={inviteUri}
              placeholder="guildmark://join/…"
              spellcheck={false}
              onInput={(e) => {
                setInviteResult(null);
                store.setInviteUri(e.currentTarget.value);
              }}
            />
          </label>
          <Choice
            label={t("lobby.join_seat", locale)}
            value={seatId}
            options={[
              ["", t("lobby.seat_any", locale)],
              ...SEAT_COUNTS.slice(1).map(
                (n) => [seatIdFor(PLAYER_DYNASTY_ID, n), t("lobby.seat_shared", locale, { n })] as const
              ),
              ...rivals.flatMap((d) => {
                const house = houseTitle(d.houseName, locale);
                return [
                  [d.id, t("lobby.seat_rival", locale, { house })] as const,
                  [seatIdFor(d.id, 2), t("lobby.seat_rival_partner", locale, { house })] as const,
                ];
              }),
            ]}
            onChange={setSeatId}
          />
          <CodexButton type="submit" disabled={inviteUri.trim() === ""}>
            {t("lobby.join_friend", locale)}
          </CodexButton>
        </form>
        {inviteResult && (
          <p class="gm-note" role="status">
            {t(INVITE_MESSAGES[inviteResult], locale)}
          </p>
        )}

        <div class="gm-row">
          <CodexButton variant="ghost" onClick={() => store.setScreen("gallery")}>
            {t("lobby.gallery", locale)}
          </CodexButton>
          <CodexButton variant="ghost" data-editor onClick={() => store.setScreen("editor")}>
            {t("lobby.editor", locale)}
          </CodexButton>
        </div>
      </div>
    </main>
  );
}
