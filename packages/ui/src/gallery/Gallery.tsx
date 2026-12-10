import type { ComponentChildren } from "preact";
import { useLayoutEffect, useMemo } from "preact/hooks";
import { MINUTES_PER_DAY, t, type I18nKey, type Locale } from "@guildmark/core";
import { TownEditor } from "../editor/TownEditor";
import { HeroCard } from "../hud/HeroCard";
import { HouseVoteBanner } from "../hud/HouseVoteBanner";
import { LedgerDock } from "../hud/LedgerDock";
import { RemoteStatusBanner } from "../hud/RemoteStatusBanner";
import { TopBar } from "../hud/TopBar";
import { CodexButton, LocaleToggle, Rubric } from "../kit/Buttons";
import { PanelErrorBoundary } from "../kit/ErrorBoundary";
import { MemberPortrait } from "../kit/MemberPortrait";
import { SeasonWheel } from "../kit/SeasonWheel";
import { WaxSeal } from "../kit/WaxSeal";
import { StoreContext, useSelector, useStore, type AppStore } from "../store/store";
import { BookOfHoursSceneModal } from "../windows/BookOfHoursSceneModal";
import { DynastyBook } from "../windows/DynastyBook";
import { FairAuctionModal } from "../windows/FairAuctionModal";
import { HomesteadWindow } from "../windows/HomesteadWindow";
import { LandmarkActivityModal } from "../windows/LandmarkActivityModal";
import { OutskirtsEncounterModal } from "../windows/OutskirtsEncounterModal";
import { PlotFoundingModal } from "../windows/PlotFoundingModal";
import { SyndicateModal } from "../windows/SyndicateModal";
import { VictoryFolioModal } from "../windows/VictoryFolioModal";
import { WorkshopInspector } from "../windows/WorkshopInspector";
import { YearFolioModal } from "../windows/YearFolioModal";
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
  const all: readonly AppStore[] = Object.values(fixtures);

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

      <Stand title="gallery.remote" locale={locale}>
        <div class="gm-gallery-pair">
          <RemoteStatusBanner status="reconnecting" locale={locale} />
          <RemoteStatusBanner status="connection_lost" locale={locale} />
        </div>
      </Stand>

      <Stand title="gallery.vote" locale={locale}>
        {provide(
          fixtures.vote,
          <div class="gm-gallery-pair">
            <HouseVoteBanner />
            <HeroCard />
          </div>
        )}
      </Stand>

      <div class="gm-gallery-pair">
        <Stand title="gallery.homestead" locale={locale}>
          {provide(fixtures.homestead, <HomesteadWindow />)}
        </Stand>
        <Stand title="gallery.landmark" locale={locale}>
          <div class="gm-stack">
            {provide(fixtures.landmark, <LandmarkActivityModal />)}
            {provide(fixtures.founding, <PlotFoundingModal />)}
          </div>
        </Stand>
      </div>

      <div class="gm-gallery-pair">
        <Stand title="gallery.inspector_working" locale={locale}>
          {provide(fixtures.working, <WorkshopInspector />)}
        </Stand>
        <Stand title="gallery.inspector_starved" locale={locale}>
          {provide(fixtures.starved, <WorkshopInspector />)}
        </Stand>
      </div>

      <div class="gm-gallery-pair">
        <Stand title="gallery.inspector_master" locale={locale}>
          {provide(fixtures.master, <WorkshopInspector initialSlot={3} />)}
        </Stand>
        <Stand title="gallery.inspector_rival" locale={locale}>
          {provide(fixtures.rival, <WorkshopInspector />)}
        </Stand>
      </div>

      <Stand title="gallery.seasons" locale={locale}>
        {provide(fixtures.seasons, <DynastyBook />)}
      </Stand>

      <Stand title="gallery.caravans" locale={locale}>
        {provide(fixtures.caravans, <DynastyBook />)}
      </Stand>

      <Stand title="gallery.lineage" locale={locale}>
        {provide(fixtures.lineage, <DynastyBook />)}
      </Stand>

      <Stand title="gallery.coalitions" locale={locale}>
        {provide(fixtures.coalitions, <DynastyBook />)}
      </Stand>

      <Stand title="gallery.magistrat" locale={locale}>
        {provide(fixtures.magistrat, <DynastyBook />)}
      </Stand>

      <div class="gm-gallery-pair">
        <Stand title="gallery.auction" locale={locale}>
          {provide(fixtures.auction, <FairAuctionModal />)}
        </Stand>
        <Stand title="gallery.syndicate" locale={locale}>
          {provide(fixtures.syndicate, <SyndicateModal />)}
        </Stand>
      </div>

      <Stand title="gallery.portraits" locale={locale}>
        <div class="gm-row">
          <figure class="gm-stack">
            <MemberPortrait
              memberId="gal_youth"
              name="Taras"
              sex="m"
              ageYears={18}
              heraldry={{ primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" }}
              size={64}
            />
            <figcaption class="gm-aux">{t("portrait.stage.youth", locale)}</figcaption>
          </figure>
          <figure class="gm-stack">
            <MemberPortrait
              memberId="gal_prime"
              name="Andriy"
              sex="m"
              ageYears={36}
              heraldry={{ primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" }}
              isHead
              conditions={[{ id: "battle_scar", appliedAtMinute: 0, expiresAtMinute: null }]}
              size={64}
            />
            <figcaption class="gm-aux">{t("portrait.stage.prime", locale)}</figcaption>
          </figure>
          <figure class="gm-stack">
            <MemberPortrait
              memberId="gal_elder"
              name="Olena"
              sex="f"
              ageYears={64}
              heraldry={{ primaryHex: "#1d3a5f", accentHex: "#d8b45a", sigil: "scales" }}
              isHead
              regalia="burgomaster"
              size={64}
            />
            <figcaption class="gm-aux">{t("portrait.stage.elder", locale)}</figcaption>
          </figure>
          <figure class="gm-stack">
            <MemberPortrait
              memberId="gal_tribune"
              name="Erasmus"
              sex="m"
              ageYears={44}
              heraldry={{ primaryHex: "#6b2d1f", accentHex: "#e0c47a", sigil: "scroll" }}
              isHead
              regalia="tribune"
              size={64}
            />
            <figcaption class="gm-aux">{t("magistrat.office.peoples_tribune", locale)}</figcaption>
          </figure>
          <figure class="gm-stack">
            <MemberPortrait
              memberId="gal_ancestor"
              name="Ostap"
              sex="m"
              ageYears={71}
              heraldry={{ primaryHex: "#7a1f1a", accentHex: "#c9a24a", sigil: "wheatsheaf" }}
              isHead
              memorial
              size={64}
            />
            <figcaption class="gm-aux">{t("book.ancestors", locale)}</figcaption>
          </figure>
        </div>
      </Stand>

      <div class="gm-gallery-pair">
        <Stand title="gallery.scenes" locale={locale}>
          {provide(fixtures.scenes, <BookOfHoursSceneModal />)}
        </Stand>
        <Stand title="gallery.folio" locale={locale}>
          {provide(fixtures.folio, <YearFolioModal />)}
        </Stand>
      </div>

      <div class="gm-gallery-pair">
        <Stand title="gallery.encounter" locale={locale}>
          {provide(fixtures.encounter, <OutskirtsEncounterModal />)}
        </Stand>
        <Stand title="gallery.victory" locale={locale}>
          {provide(fixtures.victory, <VictoryFolioModal />)}
        </Stand>
      </div>

      <Stand title="gallery.book" locale={locale}>
        {provide(fixtures.pacts, <DynastyBook />)}
      </Stand>

      <Stand title="gallery.editor" locale={locale}>
        <TownEditor />
      </Stand>
    </main>
  );
}
