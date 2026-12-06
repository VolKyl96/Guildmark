import { WebSocket } from "ws";
import { GUILDMARK_VERSION, MAX_SEQ, applyDelta, type ClientCommand, type PlayerWorldView } from "@guildmark/core";
import { INVITE_URI_PATTERN, ServerWireMessageSchema } from "../host/messages";

export interface ParsedInvite {
  readonly host: string;
  readonly secret: string;
  readonly wsUrl: string;
}

/** Ports, IPv4 and `localhost` use plain `ws://`; public tunnel hosts use `wss://`. */
export function parseInviteUri(uri: string): ParsedInvite | null {
  const match = INVITE_URI_PATTERN.exec(uri.trim());
  if (!match) return null;
  const [, host, secret] = match;
  const plain = /:\d+$/.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host === "localhost";
  return { host, secret, wsUrl: `${plain ? "ws" : "wss"}://${host}/ws?t=${secret}` };
}

interface Seat {
  readonly seatId: string;
  readonly reconnectToken: string;
}

/**
 * Guest-side connection to a remote host's table. Only client commands are ever
 * sent; the private reconnect token is kept in main-process memory per invite.
 */
export class RemoteTable {
  private static readonly seats = new Map<string, Seat>();
  /** First reconnect delay; doubles per failed attempt up to `RETRY_MAX_MS`. Tests shorten it. */
  static retryBaseMs = 1000;
  static readonly RETRY_MAX_MS = 30_000;
  static readonly MAX_RETRIES = 10;
  private socket: WebSocket | null = null;
  private seq = 0;
  private stopped = false;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  /** Last full view; `null` until a welcome/snapshot, or after a delta failed (wait for the next keyframe). */
  private view: PlayerWorldView | null = null;

  constructor(
    private readonly invite: ParsedInvite,
    private readonly onView: (view: PlayerWorldView) => void,
    private readonly onError: (code: string) => void,
    /** Chair to ask for on the first join; a stored seat token always wins. */
    private preferredSeatId?: string
  ) {}

  private get key(): string {
    return `${this.invite.host}?${this.invite.secret}`;
  }

  connect(): void {
    if (this.stopped) return;
    const ws = new WebSocket(this.invite.wsUrl, { maxPayload: 4 * 1024 * 1024, handshakeTimeout: 15_000 });
    this.socket = ws;
    // Bad invite (403) or no game socket (404): retrying cannot help.
    ws.on("unexpected-response", (_req, res) => {
      if (this.socket !== ws) return;
      this.onError(`http_${res.statusCode ?? 0}`);
      this.stopped = true;
      res.resume();
      ws.terminate();
    });
    const hello = () => {
      const seat = RemoteTable.seats.get(this.key);
      const wanted = this.preferredSeatId ? { seatId: this.preferredSeatId } : {};
      ws.send(
        JSON.stringify({
          type: "hello",
          version: GUILDMARK_VERSION,
          ...(seat ? { seatId: seat.seatId, reconnectToken: seat.reconnectToken } : wanted),
        })
      );
    };
    ws.on("open", hello);
    ws.on("message", (data, isBinary) => {
      if (isBinary || this.socket !== ws) return;
      let json: unknown;
      try {
        json = JSON.parse(data.toString());
      } catch {
        return;
      }
      const parsed = ServerWireMessageSchema.safeParse(json);
      if (!parsed.success) return;
      const msg = parsed.data;
      if (msg.type === "welcome") {
        RemoteTable.seats.set(this.key, { seatId: msg.seatId, reconnectToken: msg.reconnectToken });
        this.retries = 0;
        this.setView(msg.view as unknown as PlayerWorldView);
      } else if (msg.type === "snapshot") {
        this.setView(msg.view as unknown as PlayerWorldView);
      } else if (msg.type === "delta") {
        if (!this.view) return;
        try {
          this.setView(applyDelta(this.view, msg.delta));
        } catch {
          this.view = null;
          this.onError("delta_rejected");
        }
      } else if (msg.type === "error") {
        this.onError(msg.code);
        // A taken or missing chair: ask once more for any free one (the HUD shows which was given).
        // A stored seat is refused when the host loaded another chronicle while we were away.
        const refused = msg.code === "seat_unknown" || msg.code === "seat_unauthorized";
        if (refused && (this.preferredSeatId || RemoteTable.seats.has(this.key))) {
          this.preferredSeatId = undefined;
          RemoteTable.seats.delete(this.key);
          hello();
        }
      }
    });
    ws.on("error", (error) => {
      if (this.socket === ws) this.onError(error.message);
    });
    // `close` always follows `error`, so reconnects are scheduled only here.
    ws.on("close", (code) => {
      if (this.socket !== ws) return;
      this.socket = null;
      this.view = null; // the next socket starts a new delta chain with its welcome
      // 4409: our seat resumed elsewhere (retrying would make two clients evict each other); 4400: version mismatch.
      if (this.stopped || code === 4409 || code === 4400 || this.retries >= RemoteTable.MAX_RETRIES) {
        return this.onError("connection_lost");
      }
      if (code === 4410) RemoteTable.seats.delete(this.key); // our seat left the table: rejoin for any free one
      this.onError("reconnecting");
      const delay = Math.min(RemoteTable.RETRY_MAX_MS, RemoteTable.retryBaseMs * 2 ** this.retries++);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.connect();
      }, delay);
    });
  }

  private setView(view: PlayerWorldView): void {
    this.view = view;
    this.onView(view);
  }

  send(command: ClientCommand): void {
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    this.seq = this.seq >= MAX_SEQ ? 0 : this.seq + 1;
    ws.send(JSON.stringify({ v: 1, seq: this.seq, command }));
  }

  close(): void {
    this.stopped = true;
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const ws = this.socket;
    this.socket = null;
    ws?.close();
  }
}
