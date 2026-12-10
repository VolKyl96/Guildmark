import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { ambientLightAt, minuteOfDay, seasonOf } from "@guildmark/core";
import type { StageEngine } from "@guildmark/renderer";
import { syncTownAmbience } from "./audio/audioBus";
import { TownEditor } from "./editor/TownEditor";
import { Gallery } from "./gallery/Gallery";
import { HeroCard } from "./hud/HeroCard";
import { HouseVoteBanner } from "./hud/HouseVoteBanner";
import { LedgerDock } from "./hud/LedgerDock";
import { RemoteStatusBanner } from "./hud/RemoteStatusBanner";
import { StageViewport } from "./hud/StageViewport";
import { TopBar } from "./hud/TopBar";
import { useGameHotkeys } from "./hud/useGameHotkeys";
import { PanelErrorBoundary } from "./kit/ErrorBoundary";
import { plotWindow } from "./play";
import { viewerOf } from "./selectors";
import { useSelector, useStore } from "./store/store";
import type { Screen } from "./store/types";
import { BookOfHoursSceneModal } from "./windows/BookOfHoursSceneModal";
import { DynastyBook } from "./windows/DynastyBook";
import { FairAuctionModal } from "./windows/FairAuctionModal";
import { HomesteadWindow } from "./windows/HomesteadWindow";
import { LandmarkActivityModal } from "./windows/LandmarkActivityModal";
import { OutskirtsEncounterModal } from "./windows/OutskirtsEncounterModal";
import { PlotFoundingModal } from "./windows/PlotFoundingModal";
import { SyndicateModal } from "./windows/SyndicateModal";
import { TitleLobby } from "./windows/TitleLobby";
import { VictoryFolioModal } from "./windows/VictoryFolioModal";
import { WorkshopInspector } from "./windows/WorkshopInspector";
import { YearFolioModal } from "./windows/YearFolioModal";

/** Screens reachable by URL hash; leaving them clears the hash. */
const HASH_SCREENS: Readonly<Record<string, Screen>> = { "#gallery": "gallery", "#editor": "editor" };
const hashScreen = (): Screen | undefined => (Object.hasOwn(HASH_SCREENS, location.hash) ? HASH_SCREENS[location.hash] : undefined);
const screenHash = (screen: Screen) => Object.keys(HASH_SCREENS).find((hash) => HASH_SCREENS[hash] === screen);

const PLOT_WINDOWS = { homestead: HomesteadWindow, founding: PlotFoundingModal, landmark: LandmarkActivityModal };

/** Keeps the `#gallery` / `#editor` routes, document language and Escape key in step with the store. */
function useShellBindings(): void {
  const store = useStore();
  const locale = useSelector((s) => s.locale);

  useEffect(() => {
    const fromHash = () => {
      const target = hashScreen();
      if (target) store.setScreen(target);
      else if (screenHash(store.getState().screen)) store.setScreen("lobby");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Escape") store.closeOverlays();
    };
    // The URL wins on first load.
    if (hashScreen()) fromHash();
    let previous = store.getState().screen;
    const unsubscribe = store.subscribe(() => {
      const next = store.getState().screen;
      if (next === previous) return;
      previous = next;
      const hash = screenHash(next);
      if (hash) {
        if (location.hash !== hash) location.hash = hash;
      } else if (hashScreen()) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    });
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("keydown", onKey);
    return () => {
      unsubscribe();
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("keydown", onKey);
    };
  }, [store]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
}

function GameScreen() {
  const store = useStore();
  const locale = useSelector((s) => s.locale);
  const townId = useSelector((s) => s.worldView.townId);
  const season = useSelector((s) => seasonOf(s.worldView.minute));
  const darknessBucket = useSelector((s) => Math.round(ambientLightAt(minuteOfDay(s.worldView.minute)).darkness * 10) / 10);
  const workshopId = useSelector((s) => s.selectedWorkshopId);
  const bookOpen = useSelector((s) => s.openBookTab !== null);
  const activeModal = useSelector((s) => s.activeModal);
  const remoteStatus = useSelector((s) => s.remoteStatus);
  const victoryOutcome = useSelector((s) => s.worldView.victoryOutcome);
  const activeEncounterId = useSelector((s) => {
    const enc = viewerOf(s.worldView)?.ownEncounter;
    return enc && s.worldView.minute < enc.expiresAtMinute ? enc.id : null;
  });
  const [dismissedOutcomeMinute, setDismissedOutcomeMinute] = useState<number | null>(null);
  const [dismissedEncounterId, setDismissedEncounterId] = useState<string | null>(null);
  const plotId = useSelector((s) => s.selectedPlotId);
  const plotKind = useSelector((s) => plotWindow(s.worldView, s.selectedPlotId));
  const PlotPanel = plotKind && PLOT_WINDOWS[plotKind];
  const engine = useRef<StageEngine | null>(null);
  useGameHotkeys(engine);

  useEffect(() => {
    syncTownAmbience({ active: true, townId, season, darkness: darknessBucket });
    return () => syncTownAmbience({ active: false, townId, season, darkness: 0 });
  }, [townId, season, darknessBucket]);

  const dismissVictory = () => {
    if (victoryOutcome !== null) setDismissedOutcomeMinute(victoryOutcome.achievedAtMinute);
  };
  const dismissEncounter = () => {
    if (activeEncounterId !== null) setDismissedEncounterId(activeEncounterId);
  };

  const autoShowVictory =
    activeModal === null &&
    victoryOutcome !== null &&
    !victoryOutcome.continuedFreePlay &&
    dismissedOutcomeMinute !== victoryOutcome.achievedAtMinute;

  const autoShowEncounter =
    activeModal === null &&
    !autoShowVictory &&
    activeEncounterId !== null &&
    dismissedEncounterId !== activeEncounterId;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Escape") return;
      if (autoShowVictory || activeModal === "victory") dismissVictory();
      if (autoShowEncounter || activeModal === "encounter") dismissEncounter();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeModal, autoShowVictory, autoShowEncounter, activeEncounterId, victoryOutcome]);

  const closeActiveModal = () => {
    if (activeModal === "victory") dismissVictory();
    else if (activeModal === "encounter") dismissEncounter();
    store.closeOverlays();
  };

  const renderActiveModal = () => {
    switch (activeModal) {
      case "auction":
        return <FairAuctionModal />;
      case "syndicate":
        return <SyndicateModal />;
      case "scenes":
        return <BookOfHoursSceneModal />;
      case "folio":
        return <YearFolioModal />;
      case "victory":
        return <VictoryFolioModal onDismiss={dismissVictory} />;
      case "encounter":
        return <OutskirtsEncounterModal onDismiss={dismissEncounter} />;
      case null:
        return null;
    }
  };

  const activeModalNode = renderActiveModal();

  return (
    <div class="gm-game">
      <StageViewport onEngine={(live) => (engine.current = live)} />
      <TopBar />
      <HeroCard onCenter={() => engine.current?.centerOnViewerHero()} />
      <LedgerDock />
      <RemoteStatusBanner status={remoteStatus} locale={locale} />
      <PanelErrorBoundary key="votes" locale={locale}>
        <HouseVoteBanner />
      </PanelErrorBoundary>
      {PlotPanel && (
        <PanelErrorBoundary key={`plot:${plotId}`} locale={locale} onClose={store.closeOverlays}>
          <PlotPanel />
        </PanelErrorBoundary>
      )}
      {workshopId !== null && (
        <PanelErrorBoundary key={workshopId} locale={locale} onClose={store.closeOverlays}>
          <WorkshopInspector />
        </PanelErrorBoundary>
      )}
      {bookOpen && (
        <PanelErrorBoundary key="book" locale={locale} onClose={store.closeOverlays}>
          <DynastyBook />
        </PanelErrorBoundary>
      )}
      {activeModalNode && (
        <PanelErrorBoundary key={`modal:${activeModal}`} locale={locale} onClose={closeActiveModal}>
          {activeModalNode}
        </PanelErrorBoundary>
      )}
      {autoShowEncounter && (
        <PanelErrorBoundary key={`encounter-auto:${activeEncounterId}`} locale={locale} onClose={dismissEncounter}>
          <OutskirtsEncounterModal onDismiss={dismissEncounter} />
        </PanelErrorBoundary>
      )}
      {autoShowVictory && (
        <PanelErrorBoundary key="victory-auto" locale={locale} onClose={dismissVictory}>
          <VictoryFolioModal onDismiss={dismissVictory} />
        </PanelErrorBoundary>
      )}
    </div>
  );
}

export function App() {
  useShellBindings();
  const store = useStore();
  const screen = useSelector((s) => s.screen);
  const locale = useSelector((s) => s.locale);

  if (screen === "game") return <GameScreen />;
  if (screen === "editor") {
    return (
      <PanelErrorBoundary key="editor" locale={locale} onClose={() => store.setScreen("lobby")}>
        <TownEditor />
      </PanelErrorBoundary>
    );
  }
  if (screen === "gallery") {
    return (
      <PanelErrorBoundary key="gallery" locale={locale} onClose={() => store.setScreen("lobby")}>
        <Gallery />
      </PanelErrorBoundary>
    );
  }
  return (
    <PanelErrorBoundary key="lobby" locale={locale}>
      <TitleLobby />
    </PanelErrorBoundary>
  );
}

export function mountApp(root: HTMLElement | null): void {
  if (!root) return;
  render(<App />, root);
}
