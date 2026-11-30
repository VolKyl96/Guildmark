import { render } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { StageEngine } from "@guildmark/renderer";
import { Gallery } from "./gallery/Gallery";
import { HeroCard } from "./hud/HeroCard";
import { HouseVoteBanner } from "./hud/HouseVoteBanner";
import { LedgerDock } from "./hud/LedgerDock";
import { StageViewport } from "./hud/StageViewport";
import { TopBar } from "./hud/TopBar";
import { useGameHotkeys } from "./hud/useGameHotkeys";
import { PanelErrorBoundary } from "./kit/ErrorBoundary";
import { plotWindow } from "./play";
import { useSelector, useStore } from "./store/store";
import { DynastyBook } from "./windows/DynastyBook";
import { HomesteadWindow } from "./windows/HomesteadWindow";
import { LandmarkActivityModal } from "./windows/LandmarkActivityModal";
import { PlotFoundingModal } from "./windows/PlotFoundingModal";
import { TitleLobby } from "./windows/TitleLobby";
import { WorkshopInspector } from "./windows/WorkshopInspector";

const GALLERY_HASH = "#gallery";

const PLOT_WINDOWS = { homestead: HomesteadWindow, founding: PlotFoundingModal, landmark: LandmarkActivityModal };

/** Keeps the `#gallery` route, document language and Escape key in step with the store. */
function useShellBindings(): void {
  const store = useStore();
  const locale = useSelector((s) => s.locale);

  useEffect(() => {
    const fromHash = () => {
      if (location.hash === GALLERY_HASH) store.setScreen("gallery");
      else if (store.getState().screen === "gallery") store.setScreen("lobby");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Escape") store.closeOverlays();
    };
    // The URL wins on first load.
    if (location.hash === GALLERY_HASH) fromHash();
    let previous = store.getState().screen;
    const unsubscribe = store.subscribe(() => {
      const next = store.getState().screen;
      if (next === previous) return;
      previous = next;
      if (next === "gallery") {
        if (location.hash !== GALLERY_HASH) location.hash = GALLERY_HASH;
      } else if (location.hash === GALLERY_HASH) {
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
  const workshopId = useSelector((s) => s.selectedWorkshopId);
  const bookOpen = useSelector((s) => s.openBookTab !== null);
  const plotId = useSelector((s) => s.selectedPlotId);
  const plotKind = useSelector((s) => plotWindow(s.worldView, s.selectedPlotId));
  const PlotPanel = plotKind && PLOT_WINDOWS[plotKind];
  const engine = useRef<StageEngine | null>(null);
  useGameHotkeys(engine);

  return (
    <div class="gm-game">
      <StageViewport onEngine={(live) => (engine.current = live)} />
      <TopBar />
      <HeroCard onCenter={() => engine.current?.centerOnViewerHero()} />
      <LedgerDock />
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
    </div>
  );
}

export function App() {
  useShellBindings();
  const store = useStore();
  const screen = useSelector((s) => s.screen);
  const locale = useSelector((s) => s.locale);

  if (screen === "game") return <GameScreen />;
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
