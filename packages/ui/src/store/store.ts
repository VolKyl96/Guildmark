import { createContext } from "preact";
import { useContext, useLayoutEffect, useReducer, useRef } from "preact/hooks";
import { createSimSession } from "./simSession";
import type { AppState, AppStore, AppStoreOptions, GuildmarkDesktopBridge } from "./types";

export * from "./types";

const INVITE_PATTERN = /^guildmark:\/\/join\/[A-Za-z0-9.\-]{1,253}(?::\d{1,5})?\?t=[0-9a-f]{32}$/;

function detectBridge(): GuildmarkDesktopBridge | null {
  const host = globalThis as { guildmarkDesktop?: GuildmarkDesktopBridge };
  return host.guildmarkDesktop ?? null;
}

export function createAppStore(options: AppStoreOptions = {}): AppStore {
  const candidate = options.bridge !== undefined ? options.bridge : detectBridge();
  const bridge =
    typeof candidate?.sendCommand === "function" && typeof candidate.onSnapshot === "function"
      ? candidate
      : null;

  const listeners = new Set<() => void>();
  const cleanups: (() => void)[] = [];
  let state: AppState;

  const setState = (patch: Partial<AppState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };

  // Also the placeholder view in desktop mode until the host's first snapshot.
  const session = createSimSession(
    (worldView) => setState({ worldView }),
    () => state.screen === "game",
    options.world
  );

  state = {
    screen: options.screen ?? "lobby",
    locale: options.locale ?? "uk",
    worldView: session.view(),
    selectedWorkshopId: null,
    selectedPlotId: null,
    openBookTab: null,
    connectionInfo: { mode: bridge ? "desktop" : "standalone" },
    savedGames: [],
    inviteUri: "",
    hasActiveGame: false,
  };

  const closed = { selectedWorkshopId: null, selectedPlotId: null, openBookTab: null };

  if (bridge) {
    cleanups.push(bridge.onSnapshot!((worldView) => setState({ worldView })));
    if (bridge.onInvite) cleanups.push(bridge.onInvite((inviteUri) => setState({ inviteUri, screen: "lobby" })));
    bridge.listSaves?.().then(
      (savedGames) => setState({ savedGames }),
      (error: unknown) => console.error("listSaves failed", error)
    );
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispatchCommand(command) {
      if (!bridge) return session.apply(command);
      bridge.sendCommand!(command);
      return true;
    },
    setLocale(locale) {
      if (locale !== state.locale) setState({ locale });
    },
    setScreen(screen) {
      if (screen !== state.screen) setState({ ...closed, screen });
    },
    startNewGame(houseName) {
      setState({ ...closed, screen: "game", hasActiveGame: true });
      if (bridge) bridge.startGame?.({ houseName });
      else session.startNewGame(houseName);
    },
    loadGame(slot) {
      if (!bridge?.loadGame) return;
      bridge.loadGame(slot);
      setState({ ...closed, screen: "game", hasActiveGame: true });
    },
    setInviteUri(inviteUri) {
      setState({ inviteUri });
    },
    joinInvite(uri) {
      const trimmed = uri.trim();
      if (!INVITE_PATTERN.test(trimmed)) return "invalid";
      if (!bridge?.joinInvite) return "desktop_only";
      bridge.joinInvite(trimmed);
      setState({ ...closed, screen: "game", hasActiveGame: true });
      return "sent";
    },
    openWorkshop(workshopId) {
      const workshop = state.worldView.workshops.find((w) => w.id === workshopId);
      if (!workshop) return;
      setState({ selectedWorkshopId: workshop.id, selectedPlotId: workshop.plotId, openBookTab: null });
    },
    selectPlot(selectedPlotId) {
      setState({ selectedPlotId, selectedWorkshopId: null });
    },
    openBook(openBookTab) {
      setState({ ...closed, openBookTab });
    },
    closeOverlays() {
      setState(closed);
    },
    destroy() {
      session.stop();
      for (const cleanup of cleanups.splice(0)) cleanup();
      listeners.clear();
    },
  };
}

export const appStore: AppStore = createAppStore();

/** Action helpers bound to the default singleton (store methods are closures). */
export const {
  dispatchCommand,
  setLocale,
  setScreen,
  startNewGame,
  loadGame,
  joinInvite,
  openWorkshop,
  openBook,
  closeOverlays,
} = appStore;

export const StoreContext = createContext<AppStore>(appStore);

export function useStore(): AppStore {
  return useContext(StoreContext);
}

/**
 * Re-renders only when the selected value changes identity, so selectors must
 * return primitives or references that already live in the state.
 */
export function useSelector<T>(selector: (state: AppState) => T, store?: AppStore): T {
  const contextStore = useStore();
  const source = store ?? contextStore;
  const selected = selector(source.getState());
  const [, rerender] = useReducer((n: number, _: void) => n + 1, 0);
  const latest = useRef({ selector, selected });
  latest.current = { selector, selected };

  useLayoutEffect(() => {
    const check = () => {
      const { selector: select, selected: previous } = latest.current;
      if (!Object.is(select(source.getState()), previous)) rerender();
    };
    // The state may have moved between render and subscription.
    check();
    return source.subscribe(check);
  }, [source]);

  return selected;
}
