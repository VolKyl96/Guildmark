import { randomBytes } from "node:crypto";
import path from "node:path";
import {
  GUILDMARK_VERSION,
  PLAYER_DYNASTY_ID,
  applyPlayerCommand,
  createInitialWorld,
  ensureHouseSeats,
  stepWorld,
  stripHousePrefix,
  viewFor,
  type ClientCommand,
  type HouseSeatCount,
  type OriginId,
  type PlayerWorldView,
  type TableHouseCount,
  type TownId,
  type VictoryRule,
  type WorldState,
} from "@guildmark/core";
import { LocalHostMessageSchema, type LocalHostMessage, type LocalHostOutbound } from "./messages";
import { SaveStore } from "./saveStore";
import { buildInviteUri, spawnTunnel, type TunnelHandle } from "./tunnel";
import { GameWsServer, type GameTable, type GameWsServerOptions } from "./wsServer";

export const HOST_VERSION = GUILDMARK_VERSION;
/** Real milliseconds per tick; one tick advances `pace` game minutes. */
export const HOST_TICK_MS = 500;
/** Snapshot fan-out cap: a burst of guest commands coalesces into one trailing publish. */
export const PUBLISH_MIN_INTERVAL_MS = 200;

/** The local host channel: Electron `parentPort` or a Node `MessagePort`. */
export interface HostTransport {
  post(message: LocalHostOutbound): void;
  /** Returns an unsubscribe function. */
  onMessage(handler: (data: unknown) => void): () => void;
}

export interface GuildmarkHostOptions {
  readonly savesDir: string;
  readonly transport: HostTransport;
  /** `0` disables the internal timer (tests drive `tickOnce()` directly). */
  readonly tickMs?: number;
  readonly ws?: GameWsServerOptions;
  readonly tunnel?: (localPort: number) => Promise<TunnelHandle>;
  readonly createSecret?: () => number;
}

/**
 * Host utility process core: sole owner of the `WorldState`, its secret, the
 * tick loop, the `SaveStore`, and the game socket. Messages on `transport` are
 * the ONLY path with `isLocalHost === true`.
 */
export class GuildmarkHost implements GameTable {
  readonly hostSeatId = PLAYER_DYNASTY_ID;
  readonly saves: SaveStore;
  private world: WorldState | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = true;
  private ws: GameWsServer | null = null;
  private tunnel: Promise<TunnelHandle> | null = null;
  private lastPublishAt = Number.NEGATIVE_INFINITY;
  private publishTimer: ReturnType<typeof setTimeout> | null = null;
  private wsStarting: Promise<GameWsServer> | null = null;
  private readonly unsubscribe: () => void;

  constructor(private readonly options: GuildmarkHostOptions) {
    this.saves = new SaveStore(options.savesDir);
    this.unsubscribe = options.transport.onMessage((data) => {
      void this.handleLocal(data).catch((error) => console.error("[guildmark:host] local message failed", error));
    });
    this.schedule();
  }

  // ------------------------------------------------------------ GameTable

  seatIds(): readonly string[] {
    return this.world ? this.world.tableSeats.map((s) => s.seatId) : [];
  }

  markSeatHuman(seatId: string): void {
    const world = this.world;
    if (!world) return;
    const target = world.tableSeats.find((s) => s.seatId === seatId);
    if (!target) return;
    const needSeat = !target.isHuman;
    const needDyn = world.dynasties.some((d) => d.id === target.dynastyId && d.isBot);
    if (!needSeat && !needDyn) return;
    this.commit({
      ...world,
      tableSeats: needSeat ? world.tableSeats.map((s) => (s.seatId === seatId ? { ...s, isHuman: true } : s)) : world.tableSeats,
      dynasties: needDyn ? world.dynasties.map((d) => (d.id === target.dynastyId ? { ...d, isBot: false } : d)) : world.dynasties,
    });
  }

  viewFor(seatId: string): PlayerWorldView | null {
    return this.world ? viewFor(this.world, seatId) : null;
  }

  applyRemote(seatId: string, command: ClientCommand): void {
    if (!this.world) return;
    this.commit(applyPlayerCommand(this.world, seatId, command, false));
  }

  // ------------------------------------------------------------ local channel

  /** Validates and executes one local host-channel message (`isLocalHost === true`). */
  async handleLocal(data: unknown): Promise<void> {
    const parsed = LocalHostMessageSchema.safeParse(data);
    if (!parsed.success) return;
    const msg: LocalHostMessage = parsed.data;
    const reply = async (requestId: number, job: () => Promise<unknown>) => {
      try {
        this.post({ type: "reply", requestId, ok: true, value: await job() });
      } catch (error) {
        this.post({ type: "reply", requestId, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    };
    switch (msg.type) {
      case "command":
        if (this.world) this.commit(applyPlayerCommand(this.world, this.hostSeatId, msg.command, true));
        return;
      case "startGame":
        this.startGame(
          msg.houseName,
          msg.origin,
          msg.houseSeatCount,
          msg.townId,
          msg.houseCount,
          msg.seatsPerRivalHouse,
          msg.victoryRule
        );
        return;
      case "loadGame":
        return reply(msg.requestId, async () => {
          const loaded = await this.saves.loadSave(msg.slot);
          this.setWorld(ensureHouseSeats(loaded.world));
          return { slot: loaded.meta.slot, recoveredFromPrev: loaded.recoveredFromPrev };
        });
      case "saveGame":
        return reply(msg.requestId, async () => {
          if (!this.world) throw new Error("no game in progress");
          return this.saves.save(msg.slot, this.world);
        });
      case "listSaves":
        return reply(msg.requestId, async () =>
          (await this.saves.listSaves()).map((m) => ({
            slot: m.slot,
            houseName: m.houseName,
            year: m.year,
            season: m.season,
            ...(m.townId !== "kronburg" ? { townId: m.townId } : {}),
          }))
        );
      case "getInviteUri":
        return reply(msg.requestId, () => this.inviteUri());
      case "shutdown":
        await this.close();
        this.post({ type: "closed" });
        return;
    }
  }

  private startGame(
    houseNameRaw: string,
    origin: OriginId = "yeomen",
    houseSeatCount: HouseSeatCount = 1,
    townId: TownId = "kronburg",
    houseCount: TableHouseCount = 6,
    seatsPerRivalHouse: 1 | 2 = 1,
    victoryRule?: VictoryRule
  ): void {
    const name = stripHousePrefix(houseNameRaw.trim());
    const secret = this.options.createSecret?.() ?? randomBytes(4).readUInt32BE(0);
    this.setWorld(
      createInitialWorld({
        secret,
        townId,
        playerOrigin: origin,
        playerHouseSeatCount: houseSeatCount,
        houseCount,
        seatsPerRivalHouse,
        ...(victoryRule ? { victoryRule } : {}),
        ...(name ? { playerHouseName: name } : {}),
      })
    );
  }

  private setWorld(world: WorldState): void {
    this.world = world;
    this.ws?.retainSeats(this.seatIds());
    this.publish();
  }

  /** Starts the game socket (and optional tunnel) on demand; returns the invite URI. */
  async inviteUri(): Promise<string> {
    const ws = await this.ensureWs();
    const tunnel = await this.ensureTunnel(ws.port);
    return buildInviteUri(tunnel.publicHost, ws.inviteSecret);
  }

  /** One tunnel per host: concurrent callers share the spawn; a dead tunnel is replaced. */
  private async ensureTunnel(port: number): Promise<TunnelHandle> {
    const pending = this.tunnel;
    if (pending) {
      const handle = await pending;
      if (handle.alive) return handle;
      if (this.tunnel === pending) this.tunnel = null;
    }
    if (!this.running) throw new Error("host closed");
    this.tunnel ??= (this.options.tunnel ?? spawnTunnel)(port).catch((error: unknown) => {
      this.tunnel = null;
      throw error;
    });
    return this.tunnel;
  }

  async ensureWs(): Promise<GameWsServer> {
    if (this.ws) return this.ws;
    this.wsStarting ??= (async () => {
      const server = new GameWsServer(this, this.options.ws);
      await server.listen();
      this.ws = server;
      return server;
    })();
    return this.wsStarting;
  }

  // ------------------------------------------------------------ simulation

  private post(message: LocalHostOutbound): void {
    try {
      this.options.transport.post(message);
    } catch (error) {
      console.error("[guildmark:host] post failed", error);
    }
  }

  /** Leading-edge publish, then at most one trailing publish per interval (reads the world at fire time). */
  private publish(): void {
    if (this.publishTimer !== null || !this.running) return;
    const wait = this.lastPublishAt + PUBLISH_MIN_INTERVAL_MS - performance.now();
    if (wait <= 0) return this.publishNow();
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null;
      this.publishNow();
    }, wait);
  }

  private publishNow(): void {
    if (!this.world || !this.running) return;
    this.lastPublishAt = performance.now();
    this.post({ type: "snapshot", view: viewFor(this.world, this.hostSeatId) });
    try {
      this.ws?.broadcast();
    } catch (error) {
      console.error("[guildmark:host] broadcast failed", error);
    }
  }

  private commit(next: WorldState): void {
    if (next === this.world) return;
    this.world = next;
    this.publish();
  }

  /** One table-clock tick. An exception is logged and never stops the clock. */
  tickOnce(): void {
    const world = this.world;
    if (!world || world.pace === 0) return;
    try {
      this.commit(stepWorld(world, world.pace));
    } catch (error) {
      console.error("[guildmark:host] tick failed", error);
    }
  }

  private schedule(): void {
    const ms = this.options.tickMs ?? HOST_TICK_MS;
    if (ms <= 0) return;
    const loop = () => {
      try {
        this.tickOnce();
      } finally {
        if (this.running) this.timer = setTimeout(loop, ms);
      }
    };
    this.timer = setTimeout(loop, ms);
  }

  async close(): Promise<void> {
    this.running = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.publishTimer !== null) clearTimeout(this.publishTimer);
    this.publishTimer = null;
    this.unsubscribe();
    // A tunnel still starting is closed once it resolves, so no cloudflared outlives the host.
    const tunnel = this.tunnel;
    this.tunnel = null;
    void tunnel?.then((t) => t.close(), () => undefined);
    const ws = this.ws ?? (this.wsStarting ? await this.wsStarting.catch(() => null) : null);
    this.ws = null;
    this.wsStarting = null;
    await ws?.close();
  }
}

// ------------------------------------------------------------ transports

interface NodeLikePort {
  postMessage(message: unknown): void;
  on(event: "message", handler: (data: unknown) => void): unknown;
  off(event: "message", handler: (data: unknown) => void): unknown;
}

/** Node `worker_threads` `MessagePort` (deterministic in-process tests). */
export function messagePortTransport(port: NodeLikePort): HostTransport {
  return {
    post: (message) => port.postMessage(message),
    onMessage(handler) {
      port.on("message", handler);
      return () => void port.off("message", handler);
    },
  };
}

interface ElectronParentPort {
  postMessage(message: unknown): void;
  on(event: "message", handler: (event: { data: unknown }) => void): unknown;
  off(event: "message", handler: (event: { data: unknown }) => void): unknown;
}

/** Electron `utilityProcess` `process.parentPort` (delivers `{ data, ports }`). */
export function parentPortTransport(port: ElectronParentPort): HostTransport {
  return {
    post: (message) => port.postMessage(message),
    onMessage(handler) {
      const wrapped = (event: { data: unknown }) => handler(event?.data);
      port.on("message", wrapped);
      return () => void port.off("message", wrapped);
    },
  };
}

// ------------------------------------------------------------ bootstrap

const parentPort = (process as unknown as { parentPort?: ElectronParentPort }).parentPort;
if (parentPort) {
  const savesDir = process.env.GUILDMARK_SAVES_DIR;
  if (!savesDir || !path.isAbsolute(savesDir)) {
    console.error("[guildmark:host] GUILDMARK_SAVES_DIR must be an absolute path");
    process.exit(1);
  }
  const host = new GuildmarkHost({ savesDir, transport: parentPortTransport(parentPort) });
  process.on("uncaughtException", (error) => console.error("[guildmark:host] uncaught", error));
  process.on("SIGTERM", () => void host.close().finally(() => process.exit(0)));
}
