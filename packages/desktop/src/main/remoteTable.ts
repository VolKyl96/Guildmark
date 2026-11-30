import { WebSocket } from "ws";
import { GUILDMARK_VERSION, MAX_SEQ, type ClientCommand, type PlayerWorldView } from "@guildmark/core";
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
  private socket: WebSocket | null = null;
  private seq = 0;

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
    const ws = new WebSocket(this.invite.wsUrl, { maxPayload: 4 * 1024 * 1024, handshakeTimeout: 15_000 });
    this.socket = ws;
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
      if (isBinary) return;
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
        this.onView(msg.view as unknown as PlayerWorldView);
      } else if (msg.type === "snapshot") {
        this.onView(msg.view as unknown as PlayerWorldView);
      } else if (msg.type === "error") {
        this.onError(msg.code);
        // A taken or missing chair: ask once more for any free one (the HUD shows which was given).
        const refused = msg.code === "seat_unknown" || msg.code === "seat_unauthorized";
        if (refused && this.preferredSeatId && !RemoteTable.seats.has(this.key)) {
          this.preferredSeatId = undefined;
          hello();
        }
      }
    });
    ws.on("error", (error) => this.onError(error.message));
  }

  send(command: ClientCommand): void {
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    this.seq = this.seq >= MAX_SEQ ? 0 : this.seq + 1;
    ws.send(JSON.stringify({ v: 1, seq: this.seq, command }));
  }

  close(): void {
    this.socket?.close();
    this.socket = null;
  }
}
