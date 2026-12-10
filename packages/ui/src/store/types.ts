import type { AnyCommand, HouseSeatCount, Locale, OriginId, PlayerWorldView, Season, TableHouseCount, TownId, VictoryRule, WorldState } from "@guildmark/core";

export type Screen = "lobby" | "game" | "gallery" | "editor";
export type BookTab = "lineage" | "seasons" | "caravans" | "coalitions" | "magistrat" | "pacts";
export type ActiveModal = "auction" | "syndicate" | "scenes" | "folio" | "victory" | "encounter" | null;

export interface StartGamePayload {
  readonly houseName: string;
  readonly origin?: OriginId;
  readonly houseSeatCount?: HouseSeatCount;
  readonly townId?: TownId;
  readonly houseCount?: TableHouseCount;
  readonly seatsPerRivalHouse?: 1 | 2;
  readonly victoryRule?: VictoryRule;
}

export interface ConnectionInfo {
  readonly mode: "standalone" | "desktop";
}

export interface SavedGameSummary {
  readonly slot: string;
  readonly townId?: TownId;
  readonly houseName: string;
  readonly year: number;
  readonly season: Season;
}

export type InviteResult = "invalid" | "desktop_only" | "sent";

/** Guest link to a remote table; `null` while connected or playing locally. */
export type RemoteStatus = "reconnecting" | "connection_lost" | null;

/**
 * What the Electron preload exposes as `window.guildmarkDesktop`. The UI binds to
 * the host only when both `sendCommand` and `onSnapshot` exist; every other
 * member is optional and its control stays inert when missing.
 */
export interface GuildmarkDesktopBridge {
  readonly version: string;
  /** Quick launch (`--quick`): resume the newest chronicle or begin a new one. */
  readonly autoStart?: boolean;
  sendCommand?(command: AnyCommand): void;
  /** Returns an unsubscribe function. */
  onSnapshot?(listener: (view: PlayerWorldView) => void): () => void;
  startGame?(options: StartGamePayload): void;
  listSaves?(): Promise<readonly SavedGameSummary[]>;
  loadGame?(slot: string): void;
  saveGame?(slot: string): Promise<void>;
  getInviteUri?(): Promise<string>;
  joinInvite?(uri: string, seatId?: string): void;
  /** Fired when the OS hands the app a `guildmark://` link. Returns unsubscribe. */
  onInvite?(listener: (uri: string) => void): () => void;
  /** Guest connection state for the HUD banner. Returns unsubscribe. */
  onRemoteStatus?(listener: (status: RemoteStatus) => void): () => void;
}

export interface AppState {
  readonly screen: Screen;
  readonly locale: Locale;
  readonly worldView: PlayerWorldView;
  readonly selectedWorkshopId: string | null;
  readonly selectedPlotId: string | null;
  readonly openBookTab: BookTab | null;
  readonly activeModal: ActiveModal;
  /** The kinsman a solo player commands; `null` = the seat's own member. */
  readonly selectedMemberId: string | null;
  readonly connectionInfo: ConnectionInfo;
  readonly savedGames: readonly SavedGameSummary[];
  readonly inviteUri: string;
  /** Short-lived confirmation shown on the dock buttons. */
  readonly dockNotice: "saved" | "invite_copied" | null;
  /** A chronicle is running in this session and can be returned to. */
  readonly hasActiveGame: boolean;
  readonly isGuest: boolean;
  readonly remoteStatus: RemoteStatus;
}

export interface AppStoreOptions {
  readonly locale?: Locale;
  readonly screen?: Screen;
  /** Initial standalone world (fixtures and tests). Kept private to the store. */
  readonly world?: WorldState;
  readonly bridge?: GuildmarkDesktopBridge | null;
  readonly isGuest?: boolean;
}

export interface AppStore {
  getState(): AppState;
  subscribe(listener: () => void): () => void;
  /** Returns false when the standalone simulation rejected the command. */
  dispatchCommand(command: AnyCommand): boolean;
  setLocale(locale: Locale): void;
  setScreen(screen: Screen): void;
  startNewGame(
    houseName: string,
    origin?: OriginId,
    houseSeatCount?: HouseSeatCount,
    townId?: TownId,
    houseCount?: TableHouseCount,
    victoryRule?: VictoryRule,
    seatsPerRivalHouse?: 1 | 2
  ): void;
  loadGame(slot: string): void;
  /** Resolves false when saving is unavailable or the host refused. */
  saveGame(slot?: string): Promise<boolean>;
  /** Resolves null when no invitation can be issued. */
  requestInviteUri(): Promise<string | null>;
  setInviteUri(uri: string): void;
  joinInvite(uri: string, seatId?: string): InviteResult;
  openWorkshop(workshopId: string): void;
  selectPlot(plotId: string | null): void;
  openBook(tab: BookTab): void;
  openModal(modal: Exclude<ActiveModal, null>): void;
  selectMember(memberId: string): void;
  closeOverlays(): void;
  destroy(): void;
}
