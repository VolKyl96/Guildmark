import { promises as fsp } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  applyDelta,
  applyPlayerCommand,
  chronicleYearOf,
  computeDelta,
  computeHouseStanding,
  createInitialWorld,
  DAYS_PER_YEAR,
  GUILDMARK_VERSION,
  MAX_WIRE_MESSAGE_BYTES,
  MINUTES_PER_DAY,
  PLAYER_DYNASTY_ID,
  stepWorld,
  totalWorldGold,
  utf8ByteLength,
  viewFor,
  type PlayerWorldView,
} from "@guildmark/core";
import { GuildmarkHost, messagePortTransport } from "../src/host/hostProcess";
import { SAVE_SCHEMA_VERSION, SaveStore } from "../src/host/saveStore";
import { lanTunnel } from "../src/host/tunnel";
import { parseInviteUri } from "../src/main/remoteTable";

const SECRET = 0xcafebabe;

let tmp: string;
let host: GuildmarkHost;
let local: MessagePort;
let other: MessagePort;
const sockets: WebSocket[] = [];

interface TestClient {
  readonly ws: WebSocket;
  readonly seatId: string;
  readonly reconnectToken: string;
  readonly view: PlayerWorldView;
  next(pred?: (m: Record<string, unknown>) => boolean, timeoutMs?: number): Promise<Record<string, unknown>>;
  send(value: unknown): void;
}

function connectRaw(url: string): Promise<{
  ws: WebSocket;
  next(pred?: (m: Record<string, unknown>) => boolean, timeoutMs?: number): Promise<Record<string, unknown>>;
  send(value: unknown): void;
}> {
  const ws = new WebSocket(url);
  sockets.push(ws);
  const received: Record<string, unknown>[] = [];
  const waiters: { pred: (m: Record<string, unknown>) => boolean; resolve: (m: Record<string, unknown>) => void }[] = [];
  let cursor = 0;
  ws.on("message", (data) => {
    const msg = JSON.parse(data.toString()) as Record<string, unknown>;
    received.push(msg);
    for (const w of [...waiters]) {
      if (w.pred(msg)) {
        waiters.splice(waiters.indexOf(w), 1);
        cursor = received.length;
        w.resolve(msg);
      }
    }
  });
  ws.on("error", () => undefined);
  return new Promise((resolve, reject) => {
    ws.once("open", () =>
      resolve({
        ws,
        next(pred = () => true, timeoutMs = 4000) {
          const hit = received.slice(cursor).find(pred);
          if (hit) {
            cursor = received.indexOf(hit) + 1;
            return Promise.resolve(hit);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error("timed out waiting for ws message")), timeoutMs);
            waiters.push({ pred, resolve: (m) => (clearTimeout(timer), res(m)) });
          });
        },
        send: (v) => ws.send(typeof v === "string" ? v : JSON.stringify(v)),
      })
    );
    ws.once("error", reject);
  });
}

async function joinSeat(wsUrl: string, seatId?: string, reconnectToken?: string): Promise<TestClient> {
  const conn = await connectRaw(wsUrl);
  conn.send({
    type: "hello",
    version: GUILDMARK_VERSION,
    ...(seatId ? { seatId } : {}),
    ...(reconnectToken ? { reconnectToken } : {}),
  });
  const msg = await conn.next((m) => m.type === "welcome" || m.type === "error");
  if (msg.type !== "welcome") throw new Error(`unexpected hello reply: ${JSON.stringify(msg)}`);
  return {
    ws: conn.ws,
    seatId: String(msg.seatId),
    reconnectToken: String(msg.reconnectToken),
    view: msg.view as PlayerWorldView,
    next: conn.next,
    send: conn.send,
  };
}

beforeEach(async () => {
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "guildmark-stress16-"));
  const channel = new MessageChannel();
  local = channel.port1;
  other = channel.port2;
  host = new GuildmarkHost({
    savesDir: path.join(tmp, "saves"),
    transport: messagePortTransport(local),
    tickMs: 0,
    ws: { rate: { capacity: 100, refillPerSecond: 100 } },
    tunnel: async (port) => lanTunnel(port),
    createSecret: () => SECRET,
  });
});

afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  await host.close();
  local.close();
  other.close();
  await fsp.rm(tmp, { recursive: true, force: true });
});

describe("8-house tables, 16 simultaneous seats, delta sync, and Victory Chronicle", () => {
  it("runs 16 simultaneous seats across 8 houses in Nebelsteg with reconnect auth, zero delta desync, and bounded payloads", async () => {
    await host.handleLocal({
      type: "startGame",
      houseName: "Velmar",
      townId: "nebelsteg",
      houseCount: 8,
      houseSeatCount: 2,
      seatsPerRivalHouse: 2,
      victoryRule: { mode: "chronicle_years", targetYears: 3 },
    });
    expect(host.seatIds()).toHaveLength(16);

    const invite = parseInviteUri(await host.inviteUri())!;
    expect(invite).not.toBeNull();

    const clients: TestClient[] = [];
    for (let i = 0; i < 15; i++) {
      clients.push(await joinSeat(invite.wsUrl));
    }
    expect(new Set(clients.map((c) => c.seatId)).size).toBe(15);
    expect(clients.some((c) => c.seatId === PLAYER_DYNASTY_ID)).toBe(false);

    // 16th remote client finds the table full.
    const extra = await connectRaw(invite.wsUrl);
    extra.send({ type: "hello", version: GUILDMARK_VERSION });
    expect(await extra.next()).toEqual({ type: "error", code: "table_full" });

    // Rival dynasties occupied by human seats lose AI bot control automatically.
    const fullTableView = clients[clients.length - 1].view;
    expect(fullTableView.dynasties).toHaveLength(8);
    expect(fullTableView.dynasties.every((d) => !d.isBot)).toBe(true);
    expect(host.viewFor(PLAYER_DYNASTY_ID)!.dynasties.every((d) => !d.isBot)).toBe(true);
    expect(fullTableView.townId).toBe("nebelsteg");

    // Reconnect token enforcement + seamless takeover with 4409 on displaced socket.
    const first = clients[0];
    const hijack = await connectRaw(invite.wsUrl);
    hijack.send({ type: "hello", version: GUILDMARK_VERSION, seatId: first.seatId, reconnectToken: "0".repeat(64) });
    expect(await hijack.next()).toEqual({ type: "error", code: "seat_unauthorized" });

    const displacedClosed = new Promise<number>((resolve) => first.ws.once("close", (code) => resolve(code)));
    const resumed = await joinSeat(invite.wsUrl, first.seatId, first.reconnectToken);
    expect(await displacedClosed).toBe(4409);
    clients[0] = resumed;

    // Oversized message (> 16 KB) on an auxiliary socket cannot destabilize host or seated players.
    const fuzzConn = await connectRaw(invite.wsUrl);
    fuzzConn.send("x".repeat(MAX_WIRE_MESSAGE_BYTES + 256));
    await new Promise((r) => setTimeout(r, 30));

    // Track per-seat views and verify computeDelta / applyDelta parity + 16 KB delta cap + secret masking across ticks.
    const prevViews = new Map<string, PlayerWorldView>();
    prevViews.set(PLAYER_DYNASTY_ID, host.viewFor(PLAYER_DYNASTY_ID)!);
    for (const c of clients) prevViews.set(c.seatId, host.viewFor(c.seatId)!);

    await host.handleLocal({ type: "command", command: { type: "setPrice", workshopId: "wk_mill_bakery", priceGold: 7 } });
    const coOwner = clients.find((c) => c.seatId === `${PLAYER_DYNASTY_ID}:s2`)!;
    coOwner.send({ v: 1, seq: 1, command: { type: "setPrice", workshopId: "wk_south_farmstead", priceGold: 6 } });
    expect(await coOwner.next((m) => m.type === "ack")).toEqual({ type: "ack", seq: 1 });

    for (let m = 0; m < 10; m++) host.tickOnce();

    for (const seatId of [PLAYER_DYNASTY_ID, ...clients.map((c) => c.seatId)]) {
      const prev = prevViews.get(seatId)!;
      const next = host.viewFor(seatId)!;
      const delta = computeDelta(prev, next);
      expect(utf8ByteLength(JSON.stringify(delta))).toBeLessThanOrEqual(MAX_WIRE_MESSAGE_BYTES);
      expect(applyDelta(prev, delta)).toEqual(next);
      const wireText = JSON.stringify(next);
      expect(wireText).not.toContain('"secret"');
      expect(wireText).not.toContain(String(SECRET));
      for (const d of next.dynasties) {
        if (d.id !== next.viewerDynastyId) {
          expect(d.merchantStock).toBeNull();
          expect(d.houseVotes).toBeNull();
          expect(d.ownSecretBag).toBeNull();
        }
      }
    }
  });

  it("keeps 8-house tick throughput below 8ms/minute, round-trips SaveStore v5, and scores Chronicle & Ascendancy victories fairly", async () => {
    const w0 = createInitialWorld({
      secret: SECRET,
      townId: "kronburg",
      houseCount: 8,
      playerHouseSeatCount: 2,
      seatsPerRivalHouse: 2,
      victoryRule: { mode: "chronicle_years", targetYears: 3 },
    });
    expect(w0.dynasties).toHaveLength(8);
    expect(w0.tableSeats).toHaveLength(16);
    const total0 = totalWorldGold(w0);

    // Tick throughput stress test (< 8 ms / minute across 120 real simulation ticks).
    let w = w0;
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) {
      w = stepWorld(w, 1);
    }
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs / 120).toBeLessThan(8);
    expect(totalWorldGold(w)).toBe(total0);

    // SaveStore v5 round-trip preserves 8 houses, 16 seats, and victory config cleanly.
    const store = new SaveStore(path.join(tmp, "v5_8houses"));
    const meta = await store.save("eight_houses", w);
    expect(meta.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    const loaded = await store.loadSave("eight_houses");
    expect(loaded.world).toEqual(w);
    expect(totalWorldGold(loaded.world)).toBe(total0);

    // Chronicle Years (3y) crowns highest Grandeur, pauses pace, and allows host-only free-play continuation.
    const endOfYear3 = { ...w, minute: 3 * DAYS_PER_YEAR * MINUTES_PER_DAY - 1 };
    const crowned = stepWorld(endOfYear3, 1);
    expect(crowned.victoryOutcome).not.toBeNull();
    expect(crowned.victoryOutcome!.mode).toBe("chronicle_years");
    expect(crowned.victoryOutcome!.achievedYear).toBe(chronicleYearOf(endOfYear3.minute));
    expect(crowned.victoryOutcome!.continuedFreePlay).toBe(false);
    expect(crowned.pace).toBe(0);
    expect(viewFor(crowned, PLAYER_DYNASTY_ID).victoryOutcome).toEqual(crowned.victoryOutcome);

    expect(applyPlayerCommand(crowned, PLAYER_DYNASTY_ID, { type: "continueAfterVictory" }, false)).toBe(crowned);
    const resumed = applyPlayerCommand(crowned, PLAYER_DYNASTY_ID, { type: "continueAfterVictory" }, true);
    expect(resumed.victoryOutcome!.continuedFreePlay).toBe(true);
    expect(resumed.pace).toBe(1);

    // Ascendancy Race + unified fair scoring for freeman vs guild houses.
    const race0 = createInitialWorld({
      secret: SECRET,
      playerOrigin: "freeman",
      victoryRule: { mode: "ascendancy_race", targetRenown: 150, targetNetWorthGold: 2500 },
    });
    const playerStanding = computeHouseStanding(race0, race0.dynasties[0]);
    const balancedFree = { ...race0.dynasties[0], renown: 155, gold: 2400 };
    const equalGuild = {
      ...race0.dynasties[1],
      renown: 155,
      gold: balancedFree.gold - 120 * race0.workshops.filter((x) => x.ownerDynastyId === race0.dynasties[1].id).length,
      traditions: balancedFree.traditions,
      heirlooms: balancedFree.heirlooms,
    };
    expect(playerStanding.netWorthGold).toBeGreaterThan(0);
    expect(computeHouseStanding({ ...race0, workshops: race0.workshops }, balancedFree).grandeurScore).toBe(
      computeHouseStanding({ ...race0, workshops: race0.workshops }, equalGuild).grandeurScore
    );

    const raceReady: typeof race0 = {
      ...race0,
      dynasties: race0.dynasties.map((d) => (d.id === PLAYER_DYNASTY_ID ? { ...d, renown: 155, gold: 2600 } : d)),
    };
    const raceWon = stepWorld(raceReady, 1);
    expect(raceWon.victoryOutcome?.mode).toBe("ascendancy_race");
    expect(raceWon.victoryOutcome?.winnerDynastyId).toBe(PLAYER_DYNASTY_ID);
  });
});
