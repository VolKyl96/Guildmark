import { randomBytes, timingSafeEqual } from "node:crypto";
import { RECONNECT_TOKEN_PATTERN, type WireErrorCode } from "./messages";

interface Seat {
  readonly seatId: string;
  readonly token: Buffer;
  /** Live connection holding the seat, or `null` while disconnected. */
  owner: object | null;
}

export type SeatClaimResult =
  | {
      readonly ok: true;
      readonly seatId: string;
      readonly reconnectToken: string;
      readonly resumed: boolean;
      /** Stale connection displaced by a valid reconnect (caller closes it). */
      readonly displaced: object | null;
    }
  | { readonly ok: false; readonly code: WireErrorCode };

export interface SeatClaimRequest {
  readonly seatId?: string;
  readonly reconnectToken?: string;
}

/** Constant-time comparison of a hex token with the stored 256-bit token. */
export function tokenMatches(presentedHex: string | undefined, stored: Buffer): boolean {
  if (typeof presentedHex !== "string" || !RECONNECT_TOKEN_PATTERN.test(presentedHex)) return false;
  const presented = Buffer.from(presentedHex, "hex");
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}

/**
 * Seat ownership. A public `seatId` is never a credential: once a seat is
 * claimed, only its private 256-bit `reconnectToken` can take it again.
 * The host seat is reserved at construction with a token that never leaves
 * this process, so no remote socket can ever occupy it.
 */
export class SeatTable {
  private readonly seats = new Map<string, Seat>();

  constructor(readonly hostSeatId: string) {
    this.seats.set(hostSeatId, { seatId: hostSeatId, token: randomBytes(32), owner: null });
  }

  claim(request: SeatClaimRequest, available: readonly string[], owner: object): SeatClaimResult {
    const { seatId, reconnectToken } = request;
    if (seatId === undefined) {
      if (reconnectToken !== undefined) return { ok: false, code: "seat_unauthorized" };
      const free = available.find((id) => !this.seats.has(id));
      return free === undefined ? { ok: false, code: "table_full" } : this.mint(free, owner);
    }
    if (!available.includes(seatId) && seatId !== this.hostSeatId) return { ok: false, code: "seat_unknown" };
    const seat = this.seats.get(seatId);
    if (!seat) {
      // An unclaimed seat has no token yet; presenting one is a forgery.
      return reconnectToken === undefined ? this.mint(seatId, owner) : { ok: false, code: "seat_unauthorized" };
    }
    if (seatId === this.hostSeatId || !tokenMatches(reconnectToken, seat.token)) {
      return { ok: false, code: "seat_unauthorized" };
    }
    const displaced = seat.owner !== owner ? seat.owner : null;
    seat.owner = owner;
    return { ok: true, seatId, reconnectToken: seat.token.toString("hex"), resumed: true, displaced };
  }

  private mint(seatId: string, owner: object): SeatClaimResult {
    const token = randomBytes(32);
    this.seats.set(seatId, { seatId, token, owner });
    return { ok: true, seatId, reconnectToken: token.toString("hex"), resumed: false, displaced: null };
  }

  /** Marks the seat disconnected; it stays reserved for its token holder. */
  release(seatId: string, owner: object): void {
    const seat = this.seats.get(seatId);
    if (seat && seat.owner === owner) seat.owner = null;
  }

  isOwner(seatId: string, owner: object): boolean {
    return this.seats.get(seatId)?.owner === owner;
  }

  /** Drops claims for seats that no longer exist in the current world. */
  retain(seatIds: readonly string[]): void {
    for (const id of [...this.seats.keys()]) {
      if (id !== this.hostSeatId && !seatIds.includes(id)) this.seats.delete(id);
    }
  }
}
