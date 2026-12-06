import { z } from "zod";
import { AnyCommandSchema, MAX_DELTA_OPS, MAX_SEQ, OriginIdSchema, SafeIdSchema, TableHouseCountSchema, TownIdSchema, VictoryRuleSchema, type PlayerWorldView, type WorldDelta } from "@guildmark/core";
import { SaveSlotSchema } from "./saveStore";

export const RECONNECT_TOKEN_PATTERN = /^[0-9a-f]{64}$/;
export const INVITE_SECRET_PATTERN = /^[0-9a-f]{32}$/;
/** Same shape the UI store accepts (`packages/ui/src/store/store.ts`). */
export const INVITE_URI_PATTERN = /^guildmark:\/\/join\/([A-Za-z0-9.\-]{1,253}(?::\d{1,5})?)\?t=([0-9a-f]{32})$/;

/** Message types that only the local MessagePort host channel may ever issue. */
export const HOST_ONLY_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  "setPace",
  "advanceTime",
  "startGame",
  "saveGame",
  "loadGame",
  "listSaves",
  "getInviteUri",
  "shutdown",
]);

// ---------------------------------------------------------------- remote wire

/** First (and only non-command) message a remote socket may send. */
export const HelloSchema = z
  .object({
    type: z.literal("hello"),
    version: z.string().min(1).max(32),
    seatId: SafeIdSchema.optional(),
    reconnectToken: z.string().regex(RECONNECT_TOKEN_PATTERN).optional(),
  })
  .strict();
export type Hello = z.infer<typeof HelloSchema>;

export type WireErrorCode =
  | "bad_message"
  | "version_mismatch"
  | "seat_unauthorized"
  | "seat_unknown"
  | "table_full"
  | "no_table"
  | "not_seated"
  | "host_only"
  | "rate_limited";

export type ServerWireMessage =
  | {
      readonly type: "welcome";
      readonly version: string;
      readonly seatId: string;
      /** Private to this socket; never broadcast. */
      readonly reconnectToken: string;
      readonly view: PlayerWorldView;
    }
  | { readonly type: "snapshot"; readonly view: PlayerWorldView }
  /** Changes against the last snapshot/delta this socket was sent (keyframes repair a broken chain). */
  | { readonly type: "delta"; readonly delta: WorldDelta }
  | { readonly type: "ack"; readonly seq: number }
  | { readonly type: "error"; readonly code: WireErrorCode };

/** Loose shape check for messages a guest client receives from a remote host. */
export const ServerWireMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("welcome"),
      version: z.string().max(32),
      seatId: SafeIdSchema,
      reconnectToken: z.string().regex(RECONNECT_TOKEN_PATTERN),
      view: z.object({ id: SafeIdSchema }).passthrough(),
    })
    .strict(),
  z.object({ type: z.literal("snapshot"), view: z.object({ id: SafeIdSchema }).passthrough() }).strict(),
  // Ops are deep-validated by `applyDelta` (forbidden keys, non-finite numbers, depth).
  z
    .object({
      type: z.literal("delta"),
      delta: z.object({ v: z.literal(1), ops: z.array(z.unknown()).max(MAX_DELTA_OPS) }).strict(),
    })
    .strict(),
  z.object({ type: z.literal("ack"), seq: z.number().finite().int().min(0).max(MAX_SEQ) }).strict(),
  z.object({ type: z.literal("error"), code: z.string().max(32) }).strict(),
]);

// ------------------------------------------------------- local host channel

const RequestIdSchema = z.number().finite().int().min(0).max(MAX_SEQ);
export const HouseNameSchema = z.string().max(60);

export const StartGamePayloadSchema = z
  .object({
    houseName: HouseNameSchema,
    origin: OriginIdSchema.optional(),
    houseSeatCount: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
    townId: TownIdSchema.optional(),
    houseCount: TableHouseCountSchema.optional(),
    seatsPerRivalHouse: z.union([z.literal(1), z.literal(2)]).optional(),
    victoryRule: VictoryRuleSchema.optional(),
  })
  .strict();

/** Messages accepted on the local MessagePort (`isLocalHost === true`) only. */
export const LocalHostMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("command"), command: AnyCommandSchema }).strict(),
  StartGamePayloadSchema.extend({ type: z.literal("startGame") }),
  z.object({ type: z.literal("loadGame"), requestId: RequestIdSchema, slot: SaveSlotSchema }).strict(),
  z.object({ type: z.literal("saveGame"), requestId: RequestIdSchema, slot: SaveSlotSchema }).strict(),
  z.object({ type: z.literal("listSaves"), requestId: RequestIdSchema }).strict(),
  z.object({ type: z.literal("getInviteUri"), requestId: RequestIdSchema }).strict(),
  z.object({ type: z.literal("shutdown") }).strict(),
]);
export type LocalHostMessage = z.infer<typeof LocalHostMessageSchema>;

export type LocalHostOutbound =
  | { readonly type: "snapshot"; readonly view: PlayerWorldView }
  | { readonly type: "reply"; readonly requestId: number; readonly ok: true; readonly value: unknown }
  | { readonly type: "reply"; readonly requestId: number; readonly ok: false; readonly error: string }
  | { readonly type: "closed" };

export const LocalHostOutboundSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("snapshot"), view: z.object({ id: z.string() }).passthrough() }),
  z.object({
    type: z.literal("reply"),
    requestId: RequestIdSchema,
    ok: z.boolean(),
    value: z.unknown().optional(),
    error: z.string().optional(),
  }),
  z.object({ type: z.literal("closed") }),
]);
