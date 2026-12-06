import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { AnyCommand, PlayerWorldView } from "@guildmark/core";
// Type-only: the bridge shape is owned by the UI store.
import type { GuildmarkDesktopBridge, RemoteStatus, SavedGameSummary, StartGamePayload } from "../../../ui/src/store/types";

// Sandboxed preload: no bundled game code, the version arrives via `additionalArguments`.
const VERSION_FLAG = "--guildmark-version=";
const version = process.argv.find((a) => a.startsWith(VERSION_FLAG))?.slice(VERSION_FLAG.length) ?? "0.0.0";
const autoStart = process.argv.includes("--guildmark-autostart=1");

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => void ipcRenderer.removeListener(channel, handler);
}

const bridge = {
  version,
  autoStart,
  sendCommand(command: AnyCommand): void {
    ipcRenderer.send("gm:command", command);
  },
  onSnapshot(listener: (view: PlayerWorldView) => void): () => void {
    return subscribe("gm:snapshot", listener);
  },
  startGame(options: StartGamePayload): void {
    ipcRenderer.send("gm:startGame", {
      houseName: String(options?.houseName ?? ""),
      origin: options?.origin,
      houseSeatCount: options?.houseSeatCount,
      townId: options?.townId,
      houseCount: options?.houseCount,
      seatsPerRivalHouse: options?.seatsPerRivalHouse,
      victoryRule: options?.victoryRule,
    });
  },
  listSaves(): Promise<readonly SavedGameSummary[]> {
    return ipcRenderer.invoke("gm:listSaves");
  },
  loadGame(slot: string): void {
    ipcRenderer.send("gm:loadGame", String(slot));
  },
  async saveGame(slot: string): Promise<void> {
    await ipcRenderer.invoke("gm:saveGame", String(slot));
  },
  getInviteUri(): Promise<string> {
    return ipcRenderer.invoke("gm:getInviteUri");
  },
  joinInvite(uri: string, seatId?: string): void {
    ipcRenderer.send("gm:joinInvite", String(uri), seatId);
  },
  onInvite(listener: (uri: string) => void): () => void {
    return subscribe("gm:invite", listener);
  },
  onRemoteStatus(listener: (status: RemoteStatus) => void): () => void {
    return subscribe("gm:remoteStatus", listener);
  },
} satisfies GuildmarkDesktopBridge;

contextBridge.exposeInMainWorld("guildmarkDesktop", bridge);
