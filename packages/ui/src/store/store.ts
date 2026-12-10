import { createContext } from "preact";
import { useContext, useLayoutEffect, useReducer, useRef } from "preact/hooks";
import { createSimSession } from "./simSession";
import type { AppState, AppStore, AppStoreOptions, GuildmarkDesktopBridge, SavedGameSummary } from "./types";

export * from "./types";

const NOTICE_MS = 2500;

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
    activeModal: null,
    selectedMemberId: null,
    connectionInfo: { mode: bridge ? "desktop" : "standalone" },
    savedGames: [],
    inviteUri: "",
    dockNotice: null,
    hasActiveGame: false,
    isGuest: options.isGuest ?? false,
    remoteStatus: null,
  };

  const closed = { selectedWorkshopId: null, selectedPlotId: null, openBookTab: null, activeModal: null };

  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;
  const clearNoticeTimer = () => {
    if (noticeTimer !== null) clearTimeout(noticeTimer);
    noticeTimer = null;
  };
  const showNotice = (dockNotice: "saved" | "invite_copied", patch: Partial<AppState> = {}) => {
    if (destroyed) return;
    clearNoticeTimer();
    setState({ ...patch, dockNotice });
    noticeTimer = setTimeout(() => setState({ dockNotice: null }), NOTICE_MS);
  };

  const api: AppStore = {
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
    startNewGame(houseName, origin, houseSeatCount, townId, houseCount, victoryRule, seatsPerRivalHouse) {
      setState({ ...closed, selectedMemberId: null, screen: "game", hasActiveGame: true, isGuest: false });
      const payload = {
        houseName,
        ...(origin ? { origin } : {}),
        ...(houseSeatCount ? { houseSeatCount } : {}),
        ...(townId ? { townId } : {}),
        ...(houseCount ? { houseCount } : {}),
        ...(seatsPerRivalHouse ? { seatsPerRivalHouse } : {}),
        ...(victoryRule ? { victoryRule } : {}),
      };
      if (bridge) bridge.startGame?.(payload);
      else session.startNewGame(payload);
    },
    loadGame(slot) {
      if (!bridge?.loadGame) return;
      bridge.loadGame(slot);
      setState({ ...closed, selectedMemberId: null, screen: "game", hasActiveGame: true, isGuest: false });
    },
    async saveGame(slot = "quicksave") {
      if (state.isGuest || !bridge?.saveGame) return false;
      try {
        await bridge.saveGame(slot);
      } catch (error) {
        console.error("saveGame failed", error);
        return false;
      }
      let refreshed: Partial<AppState> = {};
      try {
        if (bridge.listSaves) refreshed = { savedGames: await bridge.listSaves() };
      } catch (error) {
        // The chronicle is written; only the list is stale.
        console.error("listSaves failed", error);
      }
      showNotice("saved", refreshed);
      return true;
    },
    async requestInviteUri() {
      if (!bridge?.getInviteUri) return null;
      try {
        const uri = await bridge.getInviteUri();
        showNotice("invite_copied", { inviteUri: uri });
        return uri;
      } catch (error) {
        console.error("getInviteUri failed", error);
        return null;
      }
    },
    setInviteUri(inviteUri) {
      setState({ inviteUri });
    },
    joinInvite(uri, seatId) {
      const trimmed = uri.trim();
      if (!INVITE_PATTERN.test(trimmed)) return "invalid";
      if (!bridge?.joinInvite) return "desktop_only";
      bridge.joinInvite(trimmed, seatId);
      setState({
        ...closed,
        selectedMemberId: null,
        screen: "game",
        hasActiveGame: true,
        isGuest: true,
        inviteUri: trimmed,
        remoteStatus: null,
      });
      return "sent";
    },
    openWorkshop(workshopId) {
      const workshop = state.worldView.workshops.find((w) => w.id === workshopId);
      if (!workshop) return;
      setState({ ...closed, selectedWorkshopId: workshop.id, selectedPlotId: workshop.plotId });
    },
    selectPlot(selectedPlotId) {
      if (selectedPlotId === "plaza_market") {
        setState({ ...closed, activeModal: "auction" });
        return;
      }
      const workshop = state.worldView.workshops.find((w) => w.plotId === selectedPlotId);
      setState({ ...closed, selectedPlotId, selectedWorkshopId: workshop?.id ?? null });
    },
    selectMember(selectedMemberId) {
      setState({ selectedMemberId });
    },
    openBook(openBookTab) {
      setState({ ...closed, openBookTab });
    },
    openModal(activeModal) {
      setState({ ...closed, activeModal });
    },
    closeOverlays() {
      setState(closed);
    },
    destroy() {
      destroyed = true;
      clearNoticeTimer();
      session.stop();
      for (const cleanup of cleanups.splice(0)) cleanup();
      listeners.clear();
    },
  };

  if (bridge) {
    cleanups.push(bridge.onSnapshot!((worldView) => setState({ worldView })));
    if (bridge.onInvite) cleanups.push(bridge.onInvite((inviteUri) => setState({ inviteUri, screen: "lobby" })));
    if (bridge.onRemoteStatus) {
      cleanups.push(
        bridge.onRemoteStatus((remoteStatus) =>
          setState(remoteStatus !== null ? { remoteStatus, isGuest: true } : { remoteStatus })
        )
      );
    }
    const autoStart = (savedGames: readonly SavedGameSummary[]) => {
      if (!bridge.autoStart || destroyed || state.hasActiveGame || state.inviteUri) return;
      if (savedGames.length > 0) api.loadGame(savedGames[0].slot);
      else api.startNewGame("Velmar");
    };
    if (bridge.listSaves) {
      bridge.listSaves().then(
        (savedGames) => {
          setState({ savedGames });
          autoStart(savedGames);
        },
        (error: unknown) => console.error("listSaves failed", error)
      );
    } else {
      autoStart([]);
    }
  }

  return api;
}

export const appStore: AppStore = createAppStore();

/** Action helpers bound to the default singleton (store methods are closures). */
export const {
  dispatchCommand,
  setLocale,
  setScreen,
  startNewGame,
  loadGame,
  saveGame,
  requestInviteUri,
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
