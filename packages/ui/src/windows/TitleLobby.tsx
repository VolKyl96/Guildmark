import { useState } from "preact/hooks";
import { houseTitle, t } from "@guildmark/core";
import { playFoley } from "../audio/foley";
import { CodexButton, LocaleToggle, Rubric } from "../kit/Buttons";
import { useSelector, useStore, type InviteResult } from "../store/store";

const INVITE_MESSAGES = {
  invalid: "lobby.invite_invalid",
  desktop_only: "lobby.invite_desktop_only",
  sent: "lobby.invite_sent",
} as const;

const DEFAULT_HOUSE = "Velmar";

export function TitleLobby() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const saves = useSelector((s) => s.savedGames);
  const inviteUri = useSelector((s) => s.inviteUri);
  const hasActiveGame = useSelector((s) => s.hasActiveGame);
  const [houseName, setHouseName] = useState(DEFAULT_HOUSE);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);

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
            store.startNewGame(houseName);
          }}
        >
          <label>
            <span>{t("lobby.house_name", locale)}</span>
            <input value={houseName} maxLength={24} onInput={(e) => setHouseName(e.currentTarget.value)} />
          </label>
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
            setInviteResult(store.joinInvite(inviteUri));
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
          <CodexButton type="submit" disabled={inviteUri.trim() === ""}>
            {t("lobby.join_friend", locale)}
          </CodexButton>
        </form>
        {inviteResult && (
          <p class="gm-note" role="status">
            {t(INVITE_MESSAGES[inviteResult], locale)}
          </p>
        )}

        <CodexButton variant="ghost" onClick={() => store.setScreen("gallery")}>
          {t("lobby.gallery", locale)}
        </CodexButton>
      </div>
    </main>
  );
}
