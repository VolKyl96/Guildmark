import type { ComponentChildren } from "preact";
import { useLayoutEffect, useMemo } from "preact/hooks";
import { MINUTES_PER_DAY, t, type I18nKey, type Locale } from "@guildmark/core";
import { HeroCard } from "../hud/HeroCard";
import { LedgerDock } from "../hud/LedgerDock";
import { TopBar } from "../hud/TopBar";
import { CodexButton, LocaleToggle, Rubric } from "../kit/Buttons";
import { PanelErrorBoundary } from "../kit/ErrorBoundary";
import { SeasonWheel } from "../kit/SeasonWheel";
import { WaxSeal } from "../kit/WaxSeal";
import { StoreContext, useSelector, useStore, type AppStore } from "../store/store";
import { DynastyBook } from "../windows/DynastyBook";
import { WorkshopInspector } from "../windows/WorkshopInspector";
import { createGalleryStores } from "./fixtures";

function Stand({ title, locale, children }: { title: I18nKey; locale: Locale; children: ComponentChildren }) {
  return (
    <section class="gm-stand">
      <Rubric>{t(title, locale)}</Rubric>
      <PanelErrorBoundary locale={locale}>{children}</PanelErrorBoundary>
    </section>
  );
}

/** `#gallery`: every primitive and window state, switchable between UK and EN. */
export function Gallery() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const fixtures = useMemo(() => createGalleryStores(), []);
  const all: readonly AppStore[] = [fixtures.hud, fixtures.working, fixtures.starved, fixtures.pacts];

  // Applied during render too, so a server render already speaks the right language.
  for (const fixture of all) fixture.setLocale(locale);

  useLayoutEffect(() => () => all.forEach((fixture) => fixture.destroy()), [fixtures]);

  const provide = (fixture: AppStore, children: ComponentChildren) => (
    <StoreContext.Provider value={fixture}>{children}</StoreContext.Provider>
  );

  return (
    <main class="gm-gallery">
      <header class="gm-window-head">
        <h1 class="gm-title">{t("lobby.gallery", locale)}</h1>
        <LocaleToggle locale={locale} onChange={store.setLocale} />
        <CodexButton onClick={() => store.setScreen("lobby")}>{t("gallery.back", locale)}</CodexButton>
      </header>

      <Stand title="gallery.kit" locale={locale}>
        <div class="gm-row">
          <CodexButton variant="primary">{t("lobby.new_game", locale)}</CodexButton>
          <CodexButton variant="secondary">{t("lobby.continue", locale)}</CodexButton>
          <CodexButton variant="ghost">{t("panel.close", locale)}</CodexButton>
          {[0, 3, 6, 9].map((day) => (
            <SeasonWheel key={day} minute={day * MINUTES_PER_DAY} locale={locale} size={64} />
          ))}
        </div>
      </Stand>

      <Stand title="gallery.seals" locale={locale}>
        <div class="gm-row vellum-doc">
          {(["sealed", "broken"] as const).map((status) => (
            <figure key={status}>
              <WaxSeal status={status} locale={locale} />
              <figcaption>{t(`pact.${status}`, locale)}</figcaption>
            </figure>
          ))}
        </div>
      </Stand>

      <Stand title="gallery.hud" locale={locale}>
        {provide(
          fixtures.hud,
          <div class="gm-gallery-hud">
            <TopBar />
            <HeroCard />
            <LedgerDock />
          </div>
        )}
      </Stand>

      <div class="gm-gallery-pair">
        <Stand title="gallery.inspector_working" locale={locale}>
          {provide(fixtures.working, <WorkshopInspector />)}
        </Stand>
        <Stand title="gallery.inspector_starved" locale={locale}>
          {provide(fixtures.starved, <WorkshopInspector />)}
        </Stand>
      </div>

      <Stand title="gallery.book" locale={locale}>
        {provide(fixtures.pacts, <DynastyBook />)}
      </Stand>
    </main>
  );
}
