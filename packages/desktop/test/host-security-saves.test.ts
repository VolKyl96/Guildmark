import { promises as fsp } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { GUILDMARK_VERSION, PLAYER_DYNASTY_ID, applyPlayerCommand, createInitialWorld, ensureHouseSeats, openFairAuction, stepSupplyCarts, stepWorld, type WorldState } from "@guildmark/core";
import { GuildmarkHost, messagePortTransport } from "../src/host/hostProcess";
import { SAVE_SCHEMA_VERSION, SavedWorldSchema, SaveStore } from "../src/host/saveStore";
import { lanTunnel } from "../src/host/tunnel";
import { APP_ORIGIN, resolveUiFile, serveAppRequest } from "../src/main/appProtocol";
import { parseInviteUri, RemoteTable } from "../src/main/remoteTable";

const SECRET = 0xdeadbeef; // 3735928559 — must never appear on the wire

let tmp: string;
let host: GuildmarkHost;
let local: MessagePort;
let other: MessagePort;
const sockets: WebSocket[] = [];

interface Client {
  readonly ws: WebSocket;
  readonly received: Record<string, unknown>[];
  next(pred?: (m: Record<string, unknown>) => boolean, timeoutMs?: number): Promise<Record<string, unknown>>;
  send(value: unknown): void;
}

function openClient(url: string): Promise<Client> {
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
  const client: Client = {
    ws,
    received,
    next(pred = () => true, timeoutMs = 2000) {
      const hit = received.slice(cursor).find(pred);
      if (hit) {
        cursor = received.indexOf(hit) + 1;
        return Promise.resolve(hit);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timed out waiting for message")), timeoutMs);
        waiters.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
      });
    },
    send: (value) => ws.send(typeof value === "string" ? value : JSON.stringify(value)),
  };
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve(client));
    ws.once("error", reject);
  });
}

/** Resolves the HTTP status a rejected upgrade returned. */
function upgradeStatus(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    sockets.push(ws);
    ws.once("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
    ws.once("open", () => reject(new Error("upgrade unexpectedly accepted")));
    ws.once("error", () => undefined);
  });
}

function nextLocal(pred: (m: Record<string, unknown>) => boolean): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const handler = (m: Record<string, unknown>) => {
      if (!pred(m)) return;
      other.off("message", handler);
      resolve(m);
    };
    other.on("message", handler);
  });
}

async function startTable(): Promise<{ wsUrl: string; port: number; secret: string }> {
  await host.handleLocal({ type: "startGame", houseName: "Velmar" });
  const uri = await host.inviteUri();
  const invite = parseInviteUri(uri);
  if (!invite) throw new Error(`bad invite ${uri}`);
  return { wsUrl: invite.wsUrl, port: Number(invite.host.split(":")[1]), secret: invite.secret };
}

function hello(extra: Record<string, unknown> = {}) {
  return { type: "hello", version: GUILDMARK_VERSION, ...extra };
}

/** Every object key that occurs anywhere in `value`. */
function allKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) allKeys(v, out);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}

beforeEach(async () => {
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "guildmark-host-"));
  const channel = new MessageChannel();
  local = channel.port1;
  other = channel.port2;
  host = new GuildmarkHost({
    savesDir: path.join(tmp, "saves"),
    transport: messagePortTransport(local),
    tickMs: 0,
    tunnel: async (port) => lanTunnel(port),
    createSecret: () => SECRET,
  });
});

afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  await host.close();
  local.close();
  other.close();
  vi.restoreAllMocks();
  await fsp.rm(tmp, { recursive: true, force: true });
});

describe("Test 1: invite secret gates the WebSocket upgrade", () => {
  it("rejects missing / wrong / malformed inviteSecret with 403 and serves no HTTP files", async () => {
    const { port, secret } = await startTable();
    const base = `ws://127.0.0.1:${port}`;
    const wrong = secret.replace(/^./, (c) => (c === "0" ? "1" : "0"));
    expect(await upgradeStatus(`${base}/ws`)).toBe(403);
    expect(await upgradeStatus(`${base}/ws?t=${wrong}`)).toBe(403);
    expect(await upgradeStatus(`${base}/ws?t=abc`)).toBe(403);
    expect(await upgradeStatus(`${base}/ws?t=${secret}00`)).toBe(403);
    expect(await upgradeStatus(`${base}/other?t=${secret}`)).toBe(404);

    const status = await new Promise<number>((resolve) =>
      http.get(`http://127.0.0.1:${port}/index.html`, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      })
    );
    expect(status).toBe(404);

    const ok = await openClient(`${base}/ws?t=${secret}`);
    expect(ok.ws.readyState).toBe(WebSocket.OPEN);
  });
});

describe("Test 2: seats require the private reconnectToken", () => {
  it("never lets a public seatId hijack the host or an occupied seat", async () => {
    const { wsUrl } = await startTable();
    const forged = "a".repeat(64);

    const intruder = await openClient(wsUrl);
    intruder.send(hello({ seatId: PLAYER_DYNASTY_ID }));
    expect(await intruder.next()).toEqual({ type: "error", code: "seat_unauthorized" });
    intruder.send(hello({ seatId: PLAYER_DYNASTY_ID, reconnectToken: forged }));
    expect(await intruder.next()).toEqual({ type: "error", code: "seat_unauthorized" });
    intruder.send(hello({ seatId: PLAYER_DYNASTY_ID, reconnectToken: "abc" }));
    expect(await intruder.next()).toEqual({ type: "error", code: "bad_message" });

    const guestA = await openClient(wsUrl);
    guestA.send(hello());
    const welcome = await guestA.next((m) => m.type === "welcome");
    const seatId = welcome.seatId as string;
    const token = welcome.reconnectToken as string;
    expect(seatId).not.toBe(PLAYER_DYNASTY_ID);
    expect(token).toMatch(/^[0-9a-f]{64}$/);

    intruder.send(hello({ seatId }));
    expect(await intruder.next()).toEqual({ type: "error", code: "seat_unauthorized" });
    intruder.send(hello({ seatId, reconnectToken: forged }));
    expect(await intruder.next()).toEqual({ type: "error", code: "seat_unauthorized" });
    expect(intruder.received.some((m) => JSON.stringify(m).includes(token))).toBe(false);

    // Legitimate owners are untouched: guest A still acts, the host still sees its own seat.
    guestA.send({ v: 1, seq: 7, command: { type: "setPrice", workshopId: "nope", priceGold: 5 } });
    expect(await guestA.next((m) => m.type === "ack")).toEqual({ type: "ack", seq: 7 });
    expect(guestA.ws.readyState).toBe(WebSocket.OPEN);
    expect(host.viewFor(PLAYER_DYNASTY_ID)?.dynasties.find((d) => d.isViewer)?.id).toBe(PLAYER_DYNASTY_ID);

    // The real token resumes the seat (e.g. after a dropped connection).
    const resumed = await openClient(wsUrl);
    const closedA = new Promise<number>((resolve) => guestA.ws.once("close", (code) => resolve(code)));
    resumed.send(hello({ seatId, reconnectToken: token }));
    const again = await resumed.next((m) => m.type === "welcome");
    expect(again.seatId).toBe(seatId);
    expect(again.reconnectToken).toBe(token);
    expect(await closedA).toBe(4409);
  });
});

describe("Test 3: host privileges live only on the local MessagePort", () => {
  it("rejects remote host commands and never leaks secrets", async () => {
    const { wsUrl } = await startTable();

    other.postMessage({ type: "command", command: { type: "setPace", pace: 2 } });
    const snap = await nextLocal((m) => m.type === "snapshot" && (m.view as { pace: number }).pace === 2);
    expect((snap.view as { pace: number }).pace).toBe(2);
    const before = host.viewFor(PLAYER_DYNASTY_ID)!;

    const guestA = await openClient(wsUrl);
    guestA.send(hello());
    const welcomeA = await guestA.next((m) => m.type === "welcome");
    const guestB = await openClient(wsUrl);
    guestB.send(hello());
    const welcomeB = await guestB.next((m) => m.type === "welcome");

    const attempts: unknown[] = [
      { command: { type: "setPace", pace: 0 } },
      { v: 1, seq: 1, command: { type: "setPace", pace: 4 } },
      { v: 1, seq: 2, command: { type: "advanceTime", minutes: 600 } },
      { type: "startGame", houseName: "Usurper" },
      { type: "saveGame", requestId: 1, slot: "pwn" },
      { type: "loadGame", requestId: 1, slot: "pwn" },
    ];
    for (const attempt of attempts) {
      guestA.send(attempt);
      expect(await guestA.next((m) => m.type === "error")).toEqual({ type: "error", code: "host_only" });
    }
    const after = host.viewFor(PLAYER_DYNASTY_ID)!;
    expect(after.pace).toBe(2);
    expect(after.minute).toBe(before.minute);
    expect(after.id).toBe(before.id);
    expect(after.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)?.houseName).toBe("Velmar");
    expect(await host.saves.listSaves()).toEqual([]);

    host.tickOnce();
    const frame = (m: Record<string, unknown>) => m.type === "snapshot" || m.type === "delta";
    await guestA.next(frame);
    await guestB.next(frame);

    for (const [guest, welcome, rivalToken] of [
      [guestA, welcomeA, welcomeB.reconnectToken],
      [guestB, welcomeB, welcomeA.reconnectToken],
    ] as const) {
      const wire = JSON.stringify(guest.received);
      expect(wire).not.toContain(String(SECRET));
      expect(wire).not.toContain(rivalToken as string);
      const keys = allKeys(guest.received.map((m) => m.view ?? m.delta ?? null));
      // Delta paths name fields as array strings, not object keys.
      for (const m of guest.received) {
        for (const op of (m.delta as { ops: { path: unknown[] }[] } | undefined)?.ops ?? []) {
          for (const seg of op.path) if (typeof seg === "string") keys.add(seg);
        }
      }
      for (const banned of ["secret", "secretBag", "unrevealedDisaster", "reconnectToken"]) expect(keys.has(banned)).toBe(false);
      for (const msg of guest.received.filter((m) => m.view)) {
        const view = msg.view as { viewerDynastyId: string; dynasties: { id: string; ownSecretBag: unknown }[] };
        expect(view.viewerDynastyId).toBe(welcome.seatId);
        for (const d of view.dynasties) {
          if (d.id !== welcome.seatId) expect(d.ownSecretBag).toBeNull();
        }
      }
    }
  });
});

describe("Test 4: atomic SaveStore with .prev recovery", () => {
  it("loads pre-homestead saves and in-progress home deeds, rejecting a malformed homestead", async () => {
    const store = new SaveStore(path.join(tmp, "homes"));
    const w = createInitialWorld({ secret: 7 });
    const busy = applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "startHeroTask", kind: "family_supper" });
    expect(busy).not.toBe(w);
    await store.save("deed", busy);
    expect((await store.loadSave("deed")).world).toEqual(busy);

    const legacy = { ...w, dynasties: w.dynasties.map(({ homestead: _h, ...d }) => d) };
    await store.save("legacy", legacy as unknown as typeof w);
    expect((await store.loadSave("legacy")).world.dynasties[0].homestead).toBeUndefined();

    const bad = [{ level: 7 }, { rooms: [{ id: "__proto__", tier: 1 }] }, { rooms: [{ id: "study", tier: 4 }] }, { homeCondition: 101 }];
    for (const [i, patch] of bad.entries()) {
      const dynasties = w.dynasties.map((d) => ({ ...d, homestead: { ...d.homestead, ...patch } }));
      await store.save(`bad${i}`, { ...w, dynasties } as unknown as typeof w);
      await expect(store.loadSave(`bad${i}`)).rejects.toThrow(/corrupt/);
    }
  });

  it("round-trips market and 3-slot saves, rejecting malformed trade state", async () => {
    const store = new SaveStore(path.join(tmp, "trade"));
    const w = createInitialWorld({ secret: 7 });
    const order = { goodId: "ore", buySeason: "summer", sellSeason: "winter", targetUnits: 3 };
    const withDynasties = (patch: object) => ({ ...w, dynasties: w.dynasties.map((d) => ({ ...d, ...patch })) });
    const trading = withDynasties({ seasonalOrders: [order], merchantStock: { ore: 3 } });
    await store.save("trade", trading as unknown as typeof w);
    expect((await store.loadSave("trade")).world).toEqual(trading);

    const { market: _m, ...noMarket } = w;
    const legacy = { ...noMarket, workshops: w.workshops.map((x) => ({ ...x, slots: x.slots.slice(0, 3) })) };
    await store.save("legacy", legacy as unknown as typeof w);
    expect(ensureHouseSeats((await store.loadSave("legacy")).world)).toEqual(w);

    const bad = [
      withDynasties({ seasonalOrders: [{ ...order, goodId: "__proto__" }] }),
      withDynasties({ seasonalOrders: [{ ...order, targetUnits: 21 }] }),
      withDynasties({ merchantStock: { gold: 1 } }),
      { ...w, market: { stocks: { ...w.market.stocks, ore: -1 } } },
      { ...w, workshops: w.workshops.map((x) => ({ ...x, slots: [null] })) },
    ];
    for (const [i, state] of bad.entries()) {
      await store.save(`bad${i}`, state as unknown as typeof w);
      await expect(store.loadSave(`bad${i}`)).rejects.toThrow(/corrupt/);
    }
  });

  it("writes meta+world atomically, recovers from .prev, and lists only .meta.json", async () => {
    const dir = path.join(tmp, "store");
    const store = new SaveStore(dir);
    const w1 = createInitialWorld({ secret: 7, playerHouseName: "Velmar" });
    const w2 = stepWorld(w1, 90);

    await store.save("chronicle1", w1);
    await store.save("chronicle1", w2);
    const files = (await fsp.readdir(dir)).sort();
    expect(files).toEqual([
      "chronicle1.meta.json",
      "chronicle1.meta.json.prev",
      "chronicle1.world.json",
      "chronicle1.world.json.prev",
    ]);
    expect((await store.loadSave("chronicle1")).world.minute).toBe(w2.minute);

    // Third save rotates over an existing `.prev` (the Windows EPERM retry path).
    const w3 = stepWorld(w2, 30);
    await store.save("chronicle1", w3);
    const prev = JSON.parse(await fsp.readFile(path.join(dir, "chronicle1.world.json.prev"), "utf8"));
    expect(prev.minute).toBe(w2.minute);
    expect((await store.loadSave("chronicle1")).world.minute).toBe(w3.minute);

    // Truncated primary world -> automatic fallback to the previous good save.
    const worldFile = path.join(dir, "chronicle1.world.json");
    const full = await fsp.readFile(worldFile, "utf8");
    await fsp.writeFile(worldFile, full.slice(0, Math.floor(full.length / 2)));
    const recovered = await store.loadSave("chronicle1");
    expect(recovered.recoveredFromPrev).toBe(true);
    expect(recovered.world.minute).toBe(w2.minute);
    expect(recovered.world.secret).toBe(7);

    // Schema-invalid (but parseable) primary also falls back.
    await fsp.writeFile(worldFile, JSON.stringify({ ...w2, townId: "elsewhere" }));
    expect((await store.loadSave("chronicle1")).recoveredFromPrev).toBe(true);

    // listSaves never touches the heavy world payloads.
    await store.save("second", w1);
    await fsp.rm(path.join(dir, "second.world.json"));
    await fsp.writeFile(path.join(dir, "junk.meta.json"), "{not json");
    const readSpy = vi.spyOn(fsp, "readFile");
    const list = await store.listSaves();
    const readPaths = readSpy.mock.calls.map(([p]) => String(p));
    expect(readPaths.length).toBeGreaterThan(0);
    expect(readPaths.every((p) => /\.meta\.json(\.prev)?$/.test(p))).toBe(true);
    expect(list.map((m) => m.slot).sort()).toEqual(["chronicle1", "second"]);
    const meta = list.find((m) => m.slot === "chronicle1")!;
    expect(meta).toMatchObject({ townId: "kronburg", houseName: "Velmar", version: GUILDMARK_VERSION, minute: w3.minute });
  });

  it("refuses saves whose health fields would break the tick loop", async () => {
    const store = new SaveStore(path.join(tmp, "store"));
    const w = createInitialWorld({ secret: 1 });
    const bad = [
      { conditions: [{ id: "__proto__", appliedAtMinute: 0, expiresAtMinute: null }] },
      { conditions: "fever" },
      { health: 1000 },
      { energy: -1 },
    ];
    for (const [i, patch] of bad.entries()) {
      const dynasties = w.dynasties.map((d) => ({ ...d, members: d.members.map((m) => ({ ...m, ...patch })) }));
      await store.save(`bad${i}`, { ...w, dynasties } as unknown as typeof w);
      await expect(store.loadSave(`bad${i}`)).rejects.toThrow();
    }
  });

  it("round-trips in-flight caravans and caravan votes, and rejects malformed caravans", async () => {
    const store = new SaveStore(path.join(tmp, "caravans"));
    const base = createInitialWorld({ secret: 1 });
    const rich = { ...base, dynasties: base.dynasties.map((d) => ({ ...d, gold: 900 })) };
    const action = {
      tradingHouseId: "wk_market_trading", cityId: "sonnvik" as const, cargoGood: "ale" as const, units: 4, armedGuard: true,
    };
    const sent = stepWorld(applyPlayerCommand(rich, "dyn_goldscale", { type: "dispatchCaravan", ...action }), 3);
    expect(sent.caravans.length).toBe(1);
    const vote = {
      id: "vote:x:1:0", proposerMemberId: "m", escrowGold: 120, createdAtMinute: 1, expiresAtMinute: 99,
      yesMemberIds: [], noMemberIds: [], action: { kind: "dispatchCaravan" as const, ...action },
    };
    const w = { ...sent, dynasties: sent.dynasties.map((d) => (d.id === "dyn_goldscale" ? { ...d, houseVotes: [vote] } : d)) };
    await store.save("trip", w);
    expect((await store.loadSave("trip")).world).toEqual(w);

    const { caravans: _c, ...old } = base;
    await store.save("old", old as typeof base);
    expect(ensureHouseSeats((await store.loadSave("old")).world).caravans).toEqual([]);

    const bad = [{ cityId: "__proto__" }, { phase: "lost" }, { payoutEscrowGold: -1 }, { travel: { done: false } }, { units: 99 }];
    for (const [i, patch] of bad.entries()) {
      const caravans = w.caravans.map((c) => ({ ...c, ...patch }));
      await store.save(`badcart${i}`, { ...w, caravans } as unknown as typeof w);
      await expect(store.loadSave(`badcart${i}`)).rejects.toThrow();
    }
  });

  it("rejects path-traversal and device-name slot codes", async () => {
    const store = new SaveStore(path.join(tmp, "store"));
    const w = createInitialWorld({ secret: 1 });
    for (const slot of ["../escape", "..", "a/b", "a\\b", "CON", "nul", "com1", "a:b", "__proto__", "", "x".repeat(65)]) {
      await expect(store.save(slot, w)).rejects.toThrow();
      await expect(store.loadSave(slot)).rejects.toThrow();
    }
    await expect(fsp.readdir(tmp)).resolves.not.toContain("escape.meta.json");
  });

  it("is reachable only through the local host channel", async () => {
    await host.handleLocal({ type: "startGame", houseName: "Velmar" });
    const saved = nextLocal((m) => m.type === "reply" && m.requestId === 1);
    await host.handleLocal({ type: "saveGame", requestId: 1, slot: "slot_a" });
    expect((await saved).ok).toBe(true);
    const listed = nextLocal((m) => m.type === "reply" && m.requestId === 2);
    await host.handleLocal({ type: "listSaves", requestId: 2 });
    expect((await listed).value).toEqual([{ slot: "slot_a", houseName: "Velmar", year: 1412, season: "spring" }]);
  });
});

describe("Guest relay (RemoteTable)", () => {
  it("joins via invite, sends client commands, and resumes the same seat with its stored token", async () => {
    const { wsUrl } = await startTable();
    const uri = await host.inviteUri();
    const invite = parseInviteUri(uri)!;
    expect(invite.wsUrl).toBe(wsUrl);

    const join = () => {
      let resolveView: (v: { viewerDynastyId: string | null }) => void = () => undefined;
      const first = new Promise<{ viewerDynastyId: string | null }>((r) => (resolveView = r));
      const table = new RemoteTable(invite, (v) => resolveView(v), () => undefined);
      table.connect();
      return { table, first };
    };

    const a = join();
    const seat = (await a.first).viewerDynastyId;
    expect(seat).toMatch(/^dyn_/);
    expect(seat).not.toBe(PLAYER_DYNASTY_ID);
    const ws = host.viewFor(seat!)!.workshops.find((w) => w.ownerDynastyId === seat)!;
    a.table.send({ type: "setPrice", workshopId: ws.id, priceGold: 42 });
    await vi.waitFor(() => expect(host.viewFor(seat!)!.workshops.find((w) => w.id === ws.id)!.priceGold).toBe(42));
    a.table.close();

    const b = join();
    expect((await b.first).viewerDynastyId).toBe(seat);
    b.table.close();
  });
});

describe("Shared House co-op seats", () => {
  it("lets a guest claim a co-op partner seat, which turns human and shares the house view", async () => {
    await host.handleLocal({ type: "startGame", houseName: "Velmar", origin: "yeomen", houseSeatCount: 2 });
    expect(host.seatIds().slice(0, 2)).toEqual([PLAYER_DYNASTY_ID, `${PLAYER_DYNASTY_ID}:s2`]);
    const { wsUrl } = parseInviteUri(await host.inviteUri())!;
    const guest = await openClient(wsUrl);
    guest.send(hello({ seatId: `${PLAYER_DYNASTY_ID}:s2` }));
    const welcome = await guest.next((m) => m.type === "welcome");
    const view = welcome.view as { viewerDynastyId: string; viewerSeatId: string; tableSeats: { seatId: string; isHuman: boolean }[] };
    expect(view.viewerDynastyId).toBe(PLAYER_DYNASTY_ID);
    expect(view.viewerSeatId).toBe(`${PLAYER_DYNASTY_ID}:s2`);
    expect(view.tableSeats.find((s) => s.seatId === `${PLAYER_DYNASTY_ID}:s2`)?.isHuman).toBe(true);
    expect(JSON.stringify(welcome).includes(String(SECRET))).toBe(false);
  });

  it("saves and reloads a full Sprint 02 v2 chronicle (co-op seats, conditions, homestead, orders, caravan)", async () => {
    const store = new SaveStore(path.join(tmp, "v2full"));
    let w = createInitialWorld({ secret: 11, playerOrigin: "yeomen", playerHouseSeatCount: 2 });
    w = {
      ...w,
      dynasties: w.dynasties.map((d) =>
        d.id === "dyn_goldscale"
          ? {
              ...d,
              gold: 800,
              homestead: { ...d.homestead, level: 3, rooms: [{ id: "study", tier: 2 }], homeCondition: 84, winterCellarStocked: true },
            }
          : d
      ),
    };
    w = applyPlayerCommand(w, "dyn_goldscale", {
      type: "setSeasonalOrder",
      goodId: "grain",
      buySeason: "autumn",
      sellSeason: "spring",
      targetUnits: 5,
    });
    w = stepWorld(
      applyPlayerCommand(w, "dyn_goldscale", {
        type: "dispatchCaravan",
        tradingHouseId: "wk_market_trading",
        cityId: "sonnvik",
        cargoGood: "ale",
        units: 4,
        armedGuard: true,
      }),
      4
    );
    const meta = await store.save("s02_v2", w);
    expect(meta.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    const loaded = await store.loadSave("s02_v2");
    expect(loaded.meta.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(loaded.world).toEqual(w);

    const badVote = {
      id: "vote:dyn_goldscale:1:0",
      proposerMemberId: "mem_goldscale_head",
      escrowGold: 120,
      createdAtMinute: 1,
      expiresAtMinute: 99,
      yesMemberIds: [],
      noMemberIds: [],
      action: { kind: "dispatchCaravan", tradingHouseId: "wk_market_trading", cityId: "sonnvik", cargoGood: "__proto__", units: 4, armedGuard: true },
    };
    const tampered = { ...w, dynasties: w.dynasties.map((d) => (d.id === "dyn_goldscale" ? { ...d, houseVotes: [badVote] } : d)) };
    await store.save("badvote", tampered as unknown as typeof w);
    await expect(store.loadSave("badvote")).rejects.toThrow(/corrupt/);
  });
});

describe("SavedWorldSchema with marriage charters", () => {
  const aged = (w: WorldState): WorldState => ({
    ...w,
    dynasties: w.dynasties.map((d) =>
      d.id !== PLAYER_DYNASTY_ID ? d : { ...d, members: d.members.map((m) => (m.id === "mem_player_heir" ? { ...m, ageYears: 18 } : m)) }
    ),
  });
  const toGreta = {
    type: "proposeMarriage", targetDynastyId: "dyn_bruno", proposerMemberId: "mem_player_heir",
    targetMemberId: "mem_bruno_daughter", receivingDynastyId: PLAYER_DYNASTY_ID, dowryGold: 30,
  } as const;

  it("accepts open proposals, pending marriage votes and sealed charters", () => {
    const open = applyPlayerCommand(aged(createInitialWorld({ secret: SECRET })), PLAYER_DYNASTY_ID, toGreta);
    const sealed = applyPlayerCommand(open, "dyn_bruno", { type: "respondMarriage", proposalId: open.marriageProposals[0].id, accept: true });
    const shared = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 4 });
    const proposeVote = applyPlayerCommand(shared, PLAYER_DYNASTY_ID, {
      ...toGreta, targetDynastyId: "dyn_goldscale", proposerMemberId: "mem_player_sister", targetMemberId: "mem_goldscale_son",
    });
    const asked = applyPlayerCommand(shared, "dyn_goldscale", {
      ...toGreta, targetDynastyId: PLAYER_DYNASTY_ID, proposerMemberId: "mem_goldscale_son", targetMemberId: "mem_player_sister",
    });
    const acceptVote = applyPlayerCommand(asked, PLAYER_DYNASTY_ID, { type: "respondMarriage", proposalId: asked.marriageProposals[0].id, accept: true });

    expect(open.marriageProposals).toHaveLength(1);
    expect(sealed.pacts.some((p) => p.id.startsWith("pact_marriage:"))).toBe(true);
    expect(proposeVote.dynasties[0].houseVotes[0]?.action.kind).toBe("proposeMarriage");
    expect(acceptVote.dynasties[0].houseVotes[0]?.action.kind).toBe("acceptMarriage");
    for (const w of [open, sealed, proposeVote, acceptVote]) {
      const parsed = SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(w)));
      expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))).toBe(true);
    }
  });
});

describe("SavedWorldSchema with smart pacts", () => {
  it("accepts open pact offers, a pending pact vote, sealed clauses and a supply cart on the road", () => {
    const route = {
      kind: "supply_route", supplierDynastyId: PLAYER_DYNASTY_ID, supplierWorkshopId: "wk_south_farmstead",
      buyerDynastyId: "dyn_bruno", buyerWorkshopId: "wk_mill_brewery", goodId: "grain", unitPriceGold: 5, minUnitsPerSeason: 3,
    } as const;
    const base = createInitialWorld({ secret: SECRET });
    const open = applyPlayerCommand(base, PLAYER_DYNASTY_ID, { type: "proposePact", targetDynastyId: "dyn_bruno", clause: route, collateralGold: 20 });
    const sealed = applyPlayerCommand(open, "dyn_bruno", { type: "respondPact", proposalId: open.pactProposals[0].id, accept: true });
    const shift = { ...sealed, minute: sealed.minute - (sealed.minute % 1440) + 600 };
    const rolling = stepSupplyCarts({
      ...shift,
      workshops: shift.workshops.map((w) => (w.id === "wk_south_farmstead" ? { ...w, finishedStock: 5 } : w.id === "wk_mill_brewery" ? { ...w, rawStock: 0 } : w)),
    });
    const shared = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 4 });
    const loan = { kind: "counter_loan", lenderDynastyId: PLAYER_DYNASTY_ID, borrowerDynastyId: "dyn_bruno", principalGold: 120, repayTotalGold: 150, revenueCutRate: 0.25 };
    const vote = applyPlayerCommand(shared, PLAYER_DYNASTY_ID, { type: "proposePact", targetDynastyId: "dyn_bruno", clause: loan, collateralGold: 0 });

    expect(open.pactProposals).toHaveLength(1);
    expect(rolling.supplyCarts).toHaveLength(1);
    expect(vote.dynasties[0].houseVotes[0]?.action.kind).toBe("proposePact");
    for (const w of [open, sealed, rolling, vote]) {
      const parsed = SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(w)));
      expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))).toBe(true);
    }
    const forged = { ...sealed, pacts: sealed.pacts.map((p) => ({ ...p, collateralEscrowGold: -5 })) };
    expect(SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(forged))).success).toBe(false);
  });
});

describe("SavedWorldSchema with the Syndicate and court", () => {
  it("accepts operatives, evidence, cases, vendettas, wergild offers and folios; rejects forged escrows", () => {
    const base = createInitialWorld({ secret: SECRET });
    const day = { ...base, minute: 1440 + 9 * 60 };
    const spying = applyPlayerCommand(day, PLAYER_DYNASTY_ID, { type: "launchSyndicateOp", opKind: "spy_ledger", approachRoute: "mill_bridge", targetDynastyId: "dyn_bruno" });
    const feud: WorldState = { ...spying, vendettas: [{ id: "vd:1:0", aggrievedDynastyId: "dyn_bruno", culpritDynastyId: PLAYER_DYNASTY_ID, startedAtMinute: 1 }] };
    const offered = applyPlayerCommand(feud, PLAYER_DYNASTY_ID, { type: "proposeWergild", vendettaId: "vd:1:0", goldOffered: 30 });
    const ev = { id: "ev:1:0", kind: "counterfeit_mark", culpritDynastyId: PLAYER_DYNASTY_ID, victimDynastyId: "dyn_bruno", fineGold: 60, issuedAtMinute: 1 } as const;
    const full: WorldState = {
      ...offered,
      dynasties: offered.dynasties.map((d) => (d.id === "dyn_bruno" ? { ...d, ownEvidence: [ev] } : d)),
      workshops: offered.workshops.map((w) => (w.id === "wk_mill_bakery" ? { ...w, counterfeitTargetDynastyId: "dyn_bruno" } : w)),
      secretPoisonings: [{ memberId: "m1", victimDynastyId: "dyn_holtz", poisonedByDynastyId: PLAYER_DYNASTY_ID, minute: 1 }],
      districtWatches: ["mill_valley"],
    };
    expect(full.operatives).toHaveLength(1);
    expect(full.wergildProposals).toHaveLength(1);
    const parsed = SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(full)));
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3))).toBe(true);
    const forged = [
      { ...full, operatives: full.operatives.map((op) => ({ ...op, escrowGold: 9999 })) },
      { ...full, wergildProposals: full.wergildProposals.map((wp) => ({ ...wp, escrowGold: -1 })) },
      { ...full, dynasties: full.dynasties.map((d) => ({ ...d, ownEvidence: [{ ...ev, fineGold: 1e9 }] })) },
      { ...full, workshops: full.workshops.map((w) => ({ ...w, counterfeitTargetDynastyId: "__proto__!" })) },
    ];
    for (const f of forged) expect(SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(f))).success).toBe(false);
  });
});

describe("SavedWorldSchema with Sprint 03 estates, cellars and year themes", () => {
  it("round-trips yards, leases, cellars, a tradition vote and the year theme; loads Sprint 02 homesteads", async () => {
    const store = new SaveStore(path.join(tmp, "s03"));
    const base = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 2 });
    let w: WorldState = {
      ...base,
      dynasties: base.dynasties.map((d) =>
        d.id !== PLAYER_DYNASTY_ID
          ? d
          : {
              ...d,
              renown: 40,
              homestead: { ...d.homestead, level: 2, yardUpgrades: ["watch_kennel"], leasedPlotIds: ["manor_mill_house"] },
              cellarBatches: [{ id: "cellar:1:0", goodId: "ale", units: 4, laidAtMinute: 1, targetSeasons: 2, maturedSeasons: 1 }],
              lastFreeCompanySeason: 3,
            }
      ),
    };
    // A shared house votes on a new tradition.
    w = applyPlayerCommand(w, PLAYER_DYNASTY_ID, { type: "adoptTradition", traditionId: "warm_hearth" });
    const me = w.dynasties.find((d) => d.id === PLAYER_DYNASTY_ID)!;
    expect(me.houseVotes[0]?.action.kind).toBe("adoptTradition");
    await store.save("s03", w);
    expect((await store.loadSave("s03")).world).toEqual(w);

    const { yearTheme: _t, ...noTheme } = w;
    const s02 = {
      ...noTheme,
      dynasties: w.dynasties.map(({ cellarBatches: _c, homestead: { yardUpgrades: _y, leasedPlotIds: _l, ...home }, ...d }) => ({ ...d, homestead: home })),
    };
    expect(SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(s02))).success).toBe(true);
    const upgraded = ensureHouseSeats(s02 as unknown as WorldState);
    expect(upgraded.dynasties[0].homestead.yardUpgrades).toEqual([]);
    expect(upgraded.dynasties[0].cellarBatches).toEqual([]);
    expect(upgraded.yearTheme).toBe(w.yearTheme);

    const badCellar = { ...w, dynasties: w.dynasties.map((d) => ({ ...d, cellarBatches: [{ ...me.cellarBatches[0], goodId: "__proto__" }] })) };
    expect(SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(badCellar))).success).toBe(false);
  });

  it("saves and reloads a full Sprint 03 v3 chronicle; v1 and v2 meta headers still load", async () => {
    const store = new SaveStore(path.join(tmp, "v3full"));
    const base = createInitialWorld({ secret: SECRET });
    let w: WorldState = {
      ...base,
      dynasties: base.dynasties.map((d) =>
        d.id !== PLAYER_DYNASTY_ID
          ? d
          : {
              ...d,
              renown: 30,
              traditions: ["steel_stamp"],
              heirlooms: ["elder_chain"],
              ancestors: [
                { id: "anc_player_grandsire", name: "Ostap", sex: "m", diedAtYear: 1418, ageAtDeath: 71, role: "master", guild: "craftsmen", guildRank: 3, traits: ["golden_hands"], wasHead: true },
              ],
              manorPlotId: "manor_upper_patrician",
              homestead: { ...d.homestead, level: 2, yardUpgrades: ["watch_kennel"], leasedPlotIds: ["manor_mill_house"] },
              cellarBatches: [{ id: "cellar:1:0", goodId: "cloth", units: 3, laidAtMinute: 1, targetSeasons: 1, maturedSeasons: 0 }],
              members: d.members.map((m) => (m.id === "mem_player_heir" ? { ...m, ageYears: 18 } : m)),
            }
      ),
    };
    w = applyPlayerCommand(w, PLAYER_DYNASTY_ID, {
      type: "proposeMarriage", targetDynastyId: "dyn_bruno", proposerMemberId: "mem_player_heir",
      targetMemberId: "mem_bruno_daughter", receivingDynastyId: PLAYER_DYNASTY_ID, dowryGold: 40,
    });
    w = applyPlayerCommand(w, "dyn_goldscale", { type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_raven" });
    expect(w.marriageProposals).toHaveLength(1);
    expect(w.relations.length).toBeGreaterThan(0);

    const meta = await store.save("s03_v3", w);
    expect(meta.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    const loaded = await store.loadSave("s03_v3");
    expect(loaded.meta.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(loaded.world).toEqual(w);

    const metaFile = path.join(store.dir, "s03_v3.meta.json");
    const { schemaVersion: _v, ...v1Meta } = meta;
    for (const [header, version] of [[{ ...meta, schemaVersion: 3 }, 3], [{ ...meta, schemaVersion: 2 }, 2], [v1Meta, undefined]] as const) {
      await fsp.writeFile(metaFile, JSON.stringify(header));
      expect((await store.loadSave("s03_v3")).meta.schemaVersion).toBe(version);
      expect((await store.listSaves()).map((s) => s.slot)).toEqual(["s03_v3"]);
    }
  });

  it("validates diplomacy and guild coalitions; older saves without them still load", () => {
    const w = applyPlayerCommand(createInitialWorld({ secret: SECRET }), "dyn_goldscale", {
      type: "castGuildVote", guildId: "merchants", candidateDynastyId: "dyn_raven",
    });
    const ok = (x: unknown) => SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(x))).success;
    expect(ok(w)).toBe(true);
    const { relations: _r, coalitions: _c, ...legacy } = w;
    expect(ok(legacy)).toBe(true);
    expect(ok({ ...w, relations: [{ ...w.relations[0], trust: 101 }] })).toBe(false);
    // The yeomen coalition has no votes yet; a raw `__proto__` voter key must be refused.
    const poisoned = JSON.stringify(w).replace('"votes":{}', '"votes":{"__proto__":"dyn_raven"}');
    expect(poisoned).toContain('"__proto__"');
    expect(SavedWorldSchema.safeParse(JSON.parse(poisoned)).success).toBe(false);
  });

  it("saves the Magistrat, a civic project and a live auction mid-bid; Sprint 03 saves still load", () => {
    const opened = openFairAuction(createInitialWorld({ secret: SECRET }));
    const w = applyPlayerCommand(opened, "dyn_goldscale", { type: "placeAuctionBid", auctionId: opened.activeAuction!.id, bidGold: 40 });
    expect(w.activeAuction!.leadingBidEscrowGold).toBe(40);
    const ok = (x: unknown) => SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(x))).success;
    expect(ok(w)).toBe(true);
    const { magistrat: _m, civicProject: _c, activeAuction: _a, lastSpecialAuctionSeason: _l, ...legacy } = w;
    expect(ok(legacy)).toBe(true);
    expect(ok({ ...w, activeAuction: { ...w.activeAuction!, leadingBidEscrowGold: 41 } })).toBe(false);
    expect(SavedWorldSchema.safeParse(JSON.parse(JSON.stringify(w).replace('"contributions":{}', '"contributions":{"__proto__":1}'))).success).toBe(false);
  });

  it("saves and reloads a full Sprint 04/05 v5 chronicle and keeps v4 compatible (2v2 Book of Hours scene, court case, Year Folio)", async () => {
    expect(SAVE_SCHEMA_VERSION).toBe(5);
    const store = new SaveStore(path.join(tmp, "v5full"));
    let w = createInitialWorld({ secret: SECRET, playerHouseSeatCount: 2 });
    w = applyPlayerCommand(w, PLAYER_DYNASTY_ID, {
      type: "openBookScene",
      kind: "public_disputation",
      teamSize: 2,
      stakeGold: 10,
      opponentDynastyId: "dyn_goldscale",
    });
    w = applyPlayerCommand(w, `${PLAYER_DYNASTY_ID}:s2`, {
      type: "joinBookScene",
      sceneId: w.activeScene!.id,
      side: "A",
    });
    w = {
      ...w,
      yearFolios: [
        {
          year: 1,
          theme: w.yearTheme,
          burgomasterDynastyId: "dyn_goldscale",
          tribuneDynastyId: "dyn_erasmus",
          pactsSealedCount: 3,
          convictionsCount: 1,
          disasterSummary: [{ kind: "flood", targetDistrict: "mill_valley" }],
          leadingRenownDynastyId: PLAYER_DYNASTY_ID,
        },
      ],
    };
    const meta = await store.save("s05_v5", w);
    expect(meta.schemaVersion).toBe(5);
    const loaded = await store.loadSave("s05_v5");
    expect(loaded.meta.schemaVersion).toBe(5);
    expect(loaded.world).toEqual(w);

    const metaFile = path.join(store.dir, "s05_v5.meta.json");
    await fsp.writeFile(metaFile, JSON.stringify({ ...meta, schemaVersion: 4 }));
    expect((await store.loadSave("s05_v5")).meta.schemaVersion).toBe(4);

    const protoScene = JSON.stringify(w).replace('"committedMoves":{}', '"committedMoves":{"__proto__":"press"}');
    expect(SavedWorldSchema.safeParse(JSON.parse(protoScene)).success).toBe(false);
  });
});

describe("app:// protocol asset server", () => {
  it("uses zero-copy stat for HEAD probes, enforces GET/HEAD + CSP/nosniff, and blocks traversal", async () => {
    const uiDir = path.join(tmp, "ui");
    const artDir = path.join(uiDir, "assets", "towns", "kronburg");
    await fsp.mkdir(artDir, { recursive: true });
    await fsp.writeFile(path.join(uiDir, "index.html"), "<!doctype html><html></html>");
    const webpBytes = Buffer.from("RIFF1234WEBP");
    await fsp.writeFile(path.join(artDir, "spring.webp"), webpBytes);

    expect(resolveUiFile(uiDir, "/")).toBe(path.join(uiDir, "index.html"));
    expect(resolveUiFile(uiDir, "/../etc/passwd")).toBeNull();
    expect(resolveUiFile(uiDir, "/%2e%2e/secret")).toBeNull();
    expect(resolveUiFile(uiDir, "/assets\\evil.js")).toBeNull();
    expect(resolveUiFile(uiDir, "/bad\0file")).toBeNull();
    expect(resolveUiFile(uiDir, "/%E0%A4%A")).toBeNull();

    const statCalls: string[] = [];
    const readCalls: string[] = [];
    const trackedFs = {
      stat: (async (filePath: string) => {
        statCalls.push(filePath);
        return fsp.stat(filePath);
      }) as typeof fsp.stat,
      readFile: (async (filePath: string) => {
        readCalls.push(filePath);
        return fsp.readFile(filePath);
      }) as typeof fsp.readFile,
    };

    const headOk = await serveAppRequest(
      uiDir,
      new Request(`${APP_ORIGIN}/assets/towns/kronburg/spring.webp`, { method: "HEAD" }),
      trackedFs
    );
    expect(headOk.status).toBe(200);
    expect(headOk.headers.get("content-type")).toBe("image/webp");
    expect(headOk.headers.get("content-length")).toBe(String(webpBytes.byteLength));
    expect(headOk.headers.get("content-security-policy")).toContain("default-src 'self' app:");
    expect(headOk.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await headOk.text()).toBe("");
    expect(statCalls).toHaveLength(1);
    expect(readCalls).toHaveLength(0);

    const headMissing = await serveAppRequest(
      uiDir,
      new Request(`${APP_ORIGIN}/assets/towns/kronburg/missing.webp`, { method: "HEAD" }),
      trackedFs
    );
    expect(headMissing.status).toBe(404);
    expect(readCalls).toHaveLength(0);

    const headDir = await serveAppRequest(
      uiDir,
      new Request(`${APP_ORIGIN}/assets`, { method: "HEAD" }),
      trackedFs
    );
    expect(headDir.status).toBe(404);
    expect(readCalls).toHaveLength(0);

    const getIndex = await serveAppRequest(uiDir, new Request(`${APP_ORIGIN}/`, { method: "GET" }), trackedFs);
    expect(getIndex.status).toBe(200);
    expect(getIndex.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(getIndex.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await getIndex.text()).toContain("<!doctype html>");
    expect(readCalls).toHaveLength(1);

    const postDenied = await serveAppRequest(
      uiDir,
      new Request(`${APP_ORIGIN}/index.html`, { method: "POST" }),
      trackedFs
    );
    expect(postDenied.status).toBe(405);
    expect(postDenied.headers.get("allow")).toBe("GET, HEAD");

    const badHost = await serveAppRequest(uiDir, new Request("app://other/index.html", { method: "GET" }), trackedFs);
    expect(badHost.status).toBe(404);
    const traversal = await serveAppRequest(uiDir, new Request(`${APP_ORIGIN}/../secret`, { method: "GET" }), trackedFs);
    expect(traversal.status).toBe(404);
  });
});
