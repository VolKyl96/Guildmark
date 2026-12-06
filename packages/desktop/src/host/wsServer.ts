import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import {
  GUILDMARK_VERSION,
  HOST_COMMAND_TYPES,
  MAX_DELTA_OPS,
  MAX_WIRE_MESSAGE_BYTES,
  computeDelta,
  parseWireClientMessage,
  type ClientCommand,
  type PlayerWorldView,
} from "@guildmark/core";
import {
  HelloSchema,
  HOST_ONLY_MESSAGE_TYPES,
  INVITE_SECRET_PATTERN,
  type ServerWireMessage,
  type WireErrorCode,
} from "./messages";
import { TokenBucket } from "./rateLimit";
import { SeatTable } from "./seats";

export const MAX_BUFFERED_BYTES = 512_000;
export const HELLO_TIMEOUT_MS = 10_000;
export const WS_PATH = "/ws";
/** Every Nth broadcast frame is a full snapshot, so a guest whose delta chain broke re-syncs (~10 s at 2 ticks/s). */
export const KEYFRAME_EVERY = 20;

/** What the socket server needs from the table that owns the world. */
export interface GameTable {
  readonly hostSeatId: string;
  /** Table seat ids of the current world (`dyn_x`, co-op `dyn_x:s2`..), or `[]` before a game starts. */
  seatIds(): readonly string[];
  /** `viewFor(world, seatId)` — the ONLY world data that may cross the wire. */
  viewFor(seatId: string): PlayerWorldView | null;
  /** Remote commands are always applied with `isHost === false`. */
  applyRemote(seatId: string, command: ClientCommand): void;
  /** A guest now holds this seat: it counts as human (e.g. for House Votes). */
  markSeatHuman?(seatId: string): void;
}

export interface GameWsServerOptions {
  readonly bindHost?: string;
  readonly port?: number;
  readonly rate?: { readonly capacity: number; readonly refillPerSecond: number };
}

interface Conn {
  seatId: string | null;
  readonly bucket: TokenBucket;
  helloTimer: ReturnType<typeof setTimeout> | null;
  /** The view this socket was last sent; deltas are computed against it. */
  base: PlayerWorldView | null;
  framesSinceKeyframe: number;
}

function rejectUpgrade(socket: Duplex, status: "403 Forbidden" | "404 Not Found"): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

function isHostOnlyAttempt(json: unknown): boolean {
  if (typeof json !== "object" || json === null) return false;
  const obj = json as { type?: unknown; command?: { type?: unknown } };
  if (typeof obj.type === "string" && HOST_ONLY_MESSAGE_TYPES.has(obj.type)) return true;
  const t = typeof obj.command === "object" && obj.command !== null ? obj.command.type : undefined;
  return typeof t === "string" && (HOST_COMMAND_TYPES.has(t) || HOST_ONLY_MESSAGE_TYPES.has(t));
}

/**
 * Game-only WebSocket table. There is NO static file serving: every plain HTTP
 * request is answered 404 and only `/ws?t=<inviteSecret>` may upgrade.
 */
export class GameWsServer {
  readonly inviteSecret = randomBytes(16).toString("hex");
  private readonly secretBuf = Buffer.from(this.inviteSecret, "hex");
  readonly seats: SeatTable;
  private readonly http: http.Server;
  private readonly wss: WebSocketServer;
  private readonly conns = new Map<WebSocket, Conn>();

  constructor(
    private readonly table: GameTable,
    private readonly options: GameWsServerOptions = {}
  ) {
    this.seats = new SeatTable(table.hostSeatId);
    this.wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WIRE_MESSAGE_BYTES, perMessageDeflate: false });
    this.http = http.createServer((_req, res) => {
      res.writeHead(404, { "Content-Length": "0" });
      res.end();
    });
    this.http.on("upgrade", (req, socket, head) => this.onUpgrade(req, socket, head));
    this.wss.on("connection", (ws) => this.onConnection(ws));
  }

  async listen(): Promise<number> {
    const { bindHost = "127.0.0.1", port = 0 } = this.options;
    await new Promise<void>((resolve, reject) => {
      this.http.once("error", reject);
      this.http.listen(port, bindHost, () => {
        this.http.off("error", reject);
        resolve();
      });
    });
    return this.port;
  }

  get port(): number {
    const addr = this.http.address() as AddressInfo | null;
    return addr?.port ?? 0;
  }

  private secretMatches(presented: string | null): boolean {
    if (presented === null || !INVITE_SECRET_PATTERN.test(presented)) return false;
    return timingSafeEqual(Buffer.from(presented, "hex"), this.secretBuf);
  }

  private onUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
    } catch {
      rejectUpgrade(socket, "404 Not Found");
      return;
    }
    if (url.pathname !== WS_PATH) return rejectUpgrade(socket, "404 Not Found");
    if (!this.secretMatches(url.searchParams.get("t"))) return rejectUpgrade(socket, "403 Forbidden");
    this.wss.handleUpgrade(req, socket, head, (ws) => this.wss.emit("connection", ws, req));
  }

  private onConnection(ws: WebSocket): void {
    const rate = this.options.rate ?? { capacity: 20, refillPerSecond: 10 };
    const conn: Conn = {
      seatId: null,
      bucket: new TokenBucket(rate.capacity, rate.refillPerSecond),
      helloTimer: setTimeout(() => ws.close(4408, "hello timeout"), HELLO_TIMEOUT_MS),
      base: null,
      framesSinceKeyframe: 0,
    };
    conn.helloTimer?.unref?.();
    this.conns.set(ws, conn);
    ws.on("message", (data, isBinary) => {
      try {
        this.onMessage(ws, conn, data, isBinary);
      } catch (error) {
        console.error("[guildmark:ws] message handler failed", error);
      }
    });
    ws.on("close", () => this.drop(ws, conn));
    ws.on("error", () => this.drop(ws, conn));
  }

  private drop(ws: WebSocket, conn: Conn): void {
    if (conn.helloTimer) clearTimeout(conn.helloTimer);
    conn.helloTimer = null;
    if (conn.seatId !== null) this.seats.release(conn.seatId, ws);
    this.conns.delete(ws);
  }

  private send(ws: WebSocket, msg: ServerWireMessage, droppable = false): boolean {
    if (ws.readyState !== WebSocket.OPEN) return false;
    if (droppable && ws.bufferedAmount > MAX_BUFFERED_BYTES) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }

  /** Smaller of delta vs full snapshot; a keyframe when the chain is new or due. */
  private frameFor(conn: Conn, view: PlayerWorldView): ServerWireMessage {
    const snapshot: ServerWireMessage = { type: "snapshot", view };
    if (conn.base === null || conn.framesSinceKeyframe + 1 >= KEYFRAME_EVERY) return snapshot;
    const delta = computeDelta(conn.base, view);
    if (delta.ops.length > MAX_DELTA_OPS) return snapshot;
    // Arrays diff index-wise, so a shifted list can make the delta larger than the view itself.
    const deltaBytes = JSON.stringify(delta).length;
    return deltaBytes < JSON.stringify(view).length ? { type: "delta", delta } : snapshot;
  }

  private fail(ws: WebSocket, code: WireErrorCode): void {
    // Droppable: a guest that floods and never reads must not grow the host's send buffer.
    this.send(ws, { type: "error", code }, true);
  }

  private onMessage(ws: WebSocket, conn: Conn, data: RawData, isBinary: boolean): void {
    if (!conn.bucket.take()) return this.fail(ws, "rate_limited");
    if (isBinary) return this.fail(ws, "bad_message");
    const raw = Array.isArray(data) ? Buffer.concat(data).toString("utf8") : Buffer.from(data as ArrayBuffer).toString("utf8");
    if (conn.seatId === null) return this.onHello(ws, conn, raw);
    if (!this.seats.isOwner(conn.seatId, ws)) {
      ws.close(4409, "seat taken over");
      return;
    }

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return this.fail(ws, "bad_message");
    }
    // Remote sockets are never the host, whatever they send.
    if (isHostOnlyAttempt(json)) return this.fail(ws, "host_only");
    const parsed = parseWireClientMessage(raw);
    if (!parsed.ok) return this.fail(ws, "bad_message");
    this.table.applyRemote(conn.seatId, parsed.envelope.command);
    this.send(ws, { type: "ack", seq: parsed.envelope.seq }, true);
  }

  private onHello(ws: WebSocket, conn: Conn, raw: string): void {
    let hello;
    try {
      hello = HelloSchema.safeParse(JSON.parse(raw));
    } catch {
      return this.fail(ws, "bad_message");
    }
    if (!hello.success) return this.fail(ws, isHostOnlyAttemptSafe(raw) ? "host_only" : "bad_message");
    if (hello.data.version !== GUILDMARK_VERSION) {
      this.fail(ws, "version_mismatch");
      ws.close(4400, "version mismatch");
      return;
    }
    const seatIds = this.table.seatIds();
    if (seatIds.length === 0) return this.fail(ws, "no_table");
    const available = seatIds.filter((id) => id !== this.table.hostSeatId);
    const claim = this.seats.claim(hello.data, available, ws);
    if (!claim.ok) return this.fail(ws, claim.code);
    this.table.markSeatHuman?.(claim.seatId);
    const view = this.table.viewFor(claim.seatId);
    if (!view) return this.fail(ws, "no_table");

    if (conn.helloTimer) clearTimeout(conn.helloTimer);
    conn.helloTimer = null;
    conn.seatId = claim.seatId;
    if (claim.displaced instanceof WebSocket) claim.displaced.close(4409, "seat resumed elsewhere");
    const sent = this.send(ws, {
      type: "welcome",
      version: GUILDMARK_VERSION,
      seatId: claim.seatId,
      reconnectToken: claim.reconnectToken,
      view,
    });
    conn.base = sent ? view : null;
    conn.framesSinceKeyframe = 0;
  }

  /** Per-seat `viewFor` snapshots; slow sockets skip frames (backpressure). */
  broadcast(): void {
    for (const [ws, conn] of this.conns) {
      if (conn.seatId === null || !this.seats.isOwner(conn.seatId, ws)) continue;
      // Skip before building the view: a backlogged socket would drop the frame anyway.
      if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > MAX_BUFFERED_BYTES) continue;
      const view = this.table.viewFor(conn.seatId);
      if (!view) continue;
      let frame: ServerWireMessage;
      try {
        frame = this.frameFor(conn, view);
      } catch {
        // computeDelta rejects NaN/non-plain values that JSON.stringify would null out; never starve the socket.
        frame = { type: "snapshot", view };
      }
      // The base moves only with a frame that was actually queued: a dropped delta must not advance it.
      if (!this.send(ws, frame, true)) continue;
      conn.base = view;
      conn.framesSinceKeyframe = frame.type === "delta" ? conn.framesSinceKeyframe + 1 : 0;
    }
  }

  /** Forget seats that no longer exist (e.g. after loading another chronicle). */
  retainSeats(seatIds: readonly string[]): void {
    this.seats.retain(seatIds);
    // 4410: the guest forgets its seat token and rejoins for a free chair instead of watching a dead seat.
    for (const [ws, conn] of this.conns) {
      if (conn.seatId === null) continue;
      if (!seatIds.includes(conn.seatId)) ws.close(4410, "seat removed");
      // A new world starts its seats as bots: a guest who stays seated must take its house back.
      else this.table.markSeatHuman?.(conn.seatId);
    }
  }

  async close(): Promise<void> {
    for (const ws of this.conns.keys()) ws.terminate();
    this.conns.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await new Promise<void>((resolve) => {
      this.http.close(() => resolve());
      this.http.closeAllConnections?.();
    });
  }
}

function isHostOnlyAttemptSafe(raw: string): boolean {
  try {
    return isHostOnlyAttempt(JSON.parse(raw));
  } catch {
    return false;
  }
}
