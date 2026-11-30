import type { AnyCommand, Locale, PlayerWorldView, Season, WorldState } from "@guildmark/core";

export type Screen = "lobby" | "game" | "gallery";
export type BookTab = "lineage" | "seasons" | "pacts";

export interface ConnectionInfo {
  readonly mode: "standalone" | "desktop";
}

export interface SavedGameSummary {
  readonly slot: string;
  readonly houseName: string;
  readonly year: number;
  readonly season: Season;
}

export type InviteResult = "invalid" | "desktop_only" | "sent";

/**
 * What the Electron preload exposes as `window.guildmarkDesktop`. The UI binds to
 * the host only when both `sendCommand` and `onSnapshot` exist; every other
 * member is optional and its control stays inert when missing.
 */
export interface GuildmarkDesktopBridge {
  readonly version: string;
  sendCommand?(command: AnyCommand): void;
  /** Returns an unsubscribe function. */
  onSnapshot?(listener: (view: PlayerWorldView) => void): () => void;
  startGame?(options: { houseName: string }): void;
  listSaves?(): Promise<readonly SavedGameSummary[]>;
  loadGame?(slot: string): void;
  saveGame?(slot: string): Promise<void>;
  getInviteUri?(): Promise<string>;
  joinInvite?(uri: string): void;
  /** Fired when the OS hands the app a `guildmark://` link. Returns unsubscribe. */
  onInvite?(listener: (uri: string) => void): () => void;
}

export interface AppState {
  readonly screen: Screen;
  readonly locale: Locale;
  readonly worldView: PlayerWorldView;
  readonly selectedWorkshopId: string | null;
  readonly selectedPlotId: string | null;
  readonly openBookTab: BookTab | null;
  readonly connectionInfo: ConnectionInfo;
  readonly savedGames: readonly SavedGameSummary[];
  readonly inviteUri: string;
  /** A chronicle is running in this session and can be returned to. */
  readonly hasActiveGame: boolean;
}

export interface AppStoreOptions {
  readonly locale?: Locale;
  readonly screen?: Screen;
  /** Initial standalone world (fixtures and tests). Kept private to the store. */
  readonly world?: WorldState;
  readonly bridge?: GuildmarkDesktopBridge | null;
}

export interface AppStore {
  getState(): AppState;
  subscribe(listener: () => void): () => void;
  /** Returns false when the standalone simulation rejected the command. */
  dispatchCommand(command: AnyCommand): boolean;
  setLocale(locale: Locale): void;
  setScreen(screen: Screen): void;
  startNewGame(houseName: string): void;
  loadGame(slot: string): void;
  setInviteUri(uri: string): void;
  joinInvite(uri: string): InviteResult;
  openWorkshop(workshopId: string): void;
  selectPlot(plotId: string | null): void;
  openBook(tab: BookTab): void;
  closeOverlays(): void;
  destroy(): void;
}
