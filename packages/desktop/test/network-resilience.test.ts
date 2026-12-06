import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { promises as fsp } from "node:fs";
import os from "node:os";
import path from "node:path";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { GUILDMARK_VERSION, PLAYER_DYNASTY_ID, applyDelta, createInitialWorld, stepWorld, viewFor, type PlayerWorldView, type WorldState } from "@guildmark/core";
import { GuildmarkHost, PUBLISH_MIN_INTERVAL_MS, messagePortTransport } from "../src/host/hostProcess";
import { GameWsServer, KEYFRAME_EVERY, WS_PATH } from "../src/host/wsServer";
import { QUICK_TUNNEL_URL, lanTunnel, spawnTunnel, type TunnelHandle } from "../src/host/tunnel";
import { parseInviteUri, RemoteTable } from "../src/main/remoteTable";

let tmp: string;
let local: MessagePort;
let other: MessagePort;
const hosts: GuildmarkHost[] = [];
const tables: RemoteTable[] = [];

function makeHost(tunnel: (port: number) => Promise<TunnelHandle> = async (port) => lanTunnel(port)): GuildmarkHost {
  const host = new GuildmarkHost({ savesDir: path.join(tmp, "saves"), transport: messagePortTransport(local), tickMs: 0, tunnel, createSecret: () => 7 });
  hosts.push(host);
  return host;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(async () => {
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "guildmark-net-"));
  const channel = new MessageChannel();
  local = channel.port1;
  other = channel.port2;
});

afterEach(async () => {
  for (const t of tables.splice(0)) t.close();
  for (const h of hosts.splice(0)) await h.close();
  local.close();
  other.close();
  RemoteTable.retryBaseMs = 1000;
  await fsp.rm(tmp, { recursive: true, force: true });
});

describe("snapshot throttle", () => {
  it("coalesces a command burst into a leading and one trailing snapshot with the final state", async () => {
    const host = makeHost();
    await host.handleLocal({ type: "startGame", houseName: "Velmar" });
    await sleep(PUBLISH_MIN_INTERVAL_MS + 20); // let the start snapshot's window pass
    const paces: number[] = [];
    other.on("message", (m: { type: string; view?: { pace: number } }) => {
      if (m.type === "snapshot") paces.push(m.view!.pace);
    });
    for (let i = 0; i < 20; i++) await host.handleLocal({ type: "command", command: { type: "setPace", pace: i % 2 === 0 ? 2 : 4 } });
    await host.handleLocal({ type: "command", command: { type: "setPace", pace: 1 } });
    await sleep(PUBLISH_MIN_INTERVAL_MS + 100);
    expect(paces.length).toBeGreaterThanOrEqual(2);
    expect(paces.length).toBeLessThanOrEqual(3);
    expect(paces.at(-1)).toBe(1);
  });
});

describe("tunnel lifecycle", () => {
  it("spawns one tunnel for concurrent invites and replaces a dead one", async () => {
    let spawned = 0;
    const handles: { alive: boolean; closed: boolean }[] = [];
    const host = makeHost(async (port) => {
      spawned++;
      const h = { publicHost: `t${spawned}.example:${port}`, kind: "lan" as const, alive: true, closed: false, close: () => void (h.closed = true) };
      handles.push(h);
      return h;
    });
    await host.handleLocal({ type: "startGame", houseName: "Velmar" });
    const [a, b] = await Promise.all([host.inviteUri(), host.inviteUri()]);
    expect(spawned).toBe(1);
    expect(a).toBe(b);

    handles[0].alive = false;
    expect(await host.inviteUri()).toContain("t2.example");
    expect(spawned).toBe(2);

    await host.close();
    expect(handles[1].closed).toBe(true);
  });

  it("never takes cloudflared's API host for a tunnel URL", () => {
    expect(QUICK_TUNNEL_URL.exec('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel"')).toBeNull();
    expect(QUICK_TUNNEL_URL.exec("|  https://brave-otter-12.trycloudflare.com  |")?.[1]).toBe("brave-otter-12.trycloudflare.com");
  });

  it("reports a tunnel whose process exited as dead", async () => {
    const proc = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), exitCode: null, killed: false, kill: () => true });
    const pending = spawnTunnel(4000, { spawnImpl: () => proc as unknown as ChildProcess });
    proc.stderr.emit("data", 'failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel"');
    proc.stderr.emit("data", "INF |  https://brave-ot"); // the URL arrives split across two chunks
    proc.stderr.emit("data", "ter-12.trycloudflare.com  |");
    const handle = await pending;
    expect(handle).toMatchObject({ kind: "cloudflared", publicHost: "brave-otter-12.trycloudflare.com", alive: true });
    proc.emit("exit", 1);
    expect(handle.alive).toBe(false);
  });
});

describe("guest auto-reconnect", () => {
  async function joinTable() {
    const host = makeHost();
    await host.handleLocal({ type: "startGame", houseName: "Velmar" });
    const invite = parseInviteUri(await host.inviteUri())!;
    const views: PlayerWorldView[] = [];
    const errors: string[] = [];
    const table = new RemoteTable(invite, (v) => views.push(v), (e) => errors.push(e));
    tables.push(table);
    table.connect();
    await vi.waitFor(() => expect(views.length).toBeGreaterThan(0));
    return { invite, views, table, errors };
  }
  const socketOf = (t: RemoteTable) => (t as unknown as { socket: { terminate(): void } | null }).socket;

  it("resumes the same seat after a dropped connection and stops after close()", async () => {
    RemoteTable.retryBaseMs = 20;
    const { views, table } = await joinTable();
    const seat = views[0].viewerDynastyId;
    const before = views.length;
    socketOf(table)!.terminate();
    await vi.waitFor(() => expect(views.length).toBeGreaterThan(before));
    expect(views.at(-1)!.viewerDynastyId).toBe(seat);

    socketOf(table)!.terminate(); // drop, then close during the backoff wait
    table.close();
    const settled = views.length;
    await sleep(150);
    expect(views.length).toBe(settled);
    expect(socketOf(table)).toBeNull();
  });

  it("gives up on a rejected invite (403) instead of retrying", async () => {
    RemoteTable.retryBaseMs = 20;
    const { invite } = await joinTable();
    const secret = invite.secret.replace(/^./, (c) => (c === "0" ? "1" : "0"));
    const errors: string[] = [];
    const bad = new RemoteTable({ ...invite, secret, wsUrl: invite.wsUrl.replace(invite.secret, secret) }, () => undefined, (e) => errors.push(e));
    tables.push(bad);
    bad.connect();
    await vi.waitFor(() => expect(errors).toContain("http_403"));
    const settled = errors.length;
    await sleep(150);
    expect(errors.length).toBe(settled);
    expect(socketOf(bad)).toBeNull();
  });

  it("rejoins for a free chair when the host loads a table without its seat (4410)", async () => {
    RemoteTable.retryBaseMs = 20;
    const host = makeHost();
    await host.handleLocal({ type: "startGame", houseName: "Velmar", houseSeatCount: 2 });
    const views: PlayerWorldView[] = [];
    const errors: string[] = [];
    const table = new RemoteTable(parseInviteUri(await host.inviteUri())!, (v) => views.push(v), (e) => errors.push(e));
    tables.push(table);
    table.connect();
    await vi.waitFor(() => expect(views.length).toBe(1));
    expect(views[0].viewerSeatId).toBe(`${PLAYER_DYNASTY_ID}:s2`);

    await host.handleLocal({ type: "startGame", houseName: "Velmar", houseSeatCount: 1 }); // seat :s2 is gone
    await vi.waitFor(() => expect(host.seatIds()).toContain(views.at(-1)!.viewerSeatId));
    expect(views.at(-1)!.viewerSeatId).not.toBe(`${PLAYER_DYNASTY_ID}:s2`);
    expect(errors).toContain("reconnecting");
  });

  it("keeps a still-seated guest's house human after the host starts a new table", async () => {
    const { views } = await joinTable();
    const host = hosts.at(-1)!;
    const seat = views[0].viewerDynastyId!;
    await host.handleLocal({ type: "startGame", houseName: "Velmar" }); // same seat ids, fresh bot flags
    expect(host.viewFor(seat)!.dynasties.find((d) => d.id === seat)!.isBot).toBe(false);
  });

  it("does not fight back when its seat is resumed elsewhere (4409)", async () => {
    RemoteTable.retryBaseMs = 20;
    const { invite, views, table, errors } = await joinTable();
    const views2: PlayerWorldView[] = [];
    const second = new RemoteTable(invite, (v) => views2.push(v), () => undefined);
    tables.push(second);
    second.connect(); // same process → same stored token → displaces the first table
    await vi.waitFor(() => expect(views2.length).toBeGreaterThan(0));
    const settled = views.length;
    await sleep(150);
    expect(views.length).toBe(settled);
    expect(socketOf(table)).toBeNull();
    expect(errors.at(-1)).toBe("connection_lost");
  });
});

describe("delta frames on the wire", () => {
  it("rebuilds the exact view from deltas, with a full keyframe every KEYFRAME_EVERY frames", async () => {
    let world: WorldState = createInitialWorld({ secret: 7 });
    const server = new GameWsServer({
      hostSeatId: PLAYER_DYNASTY_ID,
      seatIds: () => world.tableSeats.map((s) => s.seatId),
      viewFor: (seatId) => viewFor(world, seatId),
      applyRemote: () => undefined,
    });
    const port = await server.listen();
    const ws = new WebSocket(`ws://127.0.0.1:${port}${WS_PATH}?t=${server.inviteSecret}`);
    const frames: { type: string; view?: PlayerWorldView; delta?: unknown }[] = [];
    ws.on("message", (d) => frames.push(JSON.parse(d.toString())));
    try {
      await new Promise((r) => ws.once("open", r));
      ws.send(JSON.stringify({ type: "hello", version: GUILDMARK_VERSION }));
      await vi.waitFor(() => expect(frames[0]?.type).toBe("welcome"));
      const count = KEYFRAME_EVERY + 3;
      for (let i = 0; i < count; i++) {
        world = stepWorld(world, 1);
        server.broadcast();
      }
      await vi.waitFor(() => expect(frames).toHaveLength(count + 1));
      const types = frames.slice(1).map((f) => f.type);
      expect(types.filter((t) => t === "delta").length).toBeGreaterThan(count / 2);
      expect(types[KEYFRAME_EVERY - 1]).toBe("snapshot");
      let view = frames[0].view!;
      for (const f of frames.slice(1)) view = f.type === "delta" ? applyDelta(view, f.delta) : f.view!;
      expect(view).toEqual(viewFor(world, view.viewerSeatId ?? view.viewerDynastyId!));
      const bytes = (t: string) => frames.slice(1).filter((f) => f.type === t).reduce((n, f) => n + JSON.stringify(f).length, 0);
      const perDelta = bytes("delta") / types.filter((t) => t === "delta").length;
      const perSnapshot = bytes("snapshot") / types.filter((t) => t === "snapshot").length;
      console.info(`[delta wire] avg delta ${Math.round(perDelta)} B vs snapshot ${Math.round(perSnapshot)} B`);
      expect(perDelta).toBeLessThan(perSnapshot / 2);
    } finally {
      ws.terminate();
      await server.close();
    }
  });

  it("falls back to a full snapshot when a view cannot be diffed (NaN)", async () => {
    let view: unknown = { id: "w1", n: 1 };
    const server = new GameWsServer({
      hostSeatId: "dyn_host",
      seatIds: () => ["dyn_host", "dyn_guest"],
      viewFor: () => view as PlayerWorldView,
      applyRemote: () => undefined,
    });
    const port = await server.listen();
    const ws = new WebSocket(`ws://127.0.0.1:${port}${WS_PATH}?t=${server.inviteSecret}`);
    const frames: Record<string, unknown>[] = [];
    ws.on("message", (d) => frames.push(JSON.parse(d.toString())));
    try {
      await new Promise((r) => ws.once("open", r));
      ws.send(JSON.stringify({ type: "hello", version: GUILDMARK_VERSION }));
      await vi.waitFor(() => expect(frames[0]?.type).toBe("welcome"));
      view = { id: "w1", n: Number.NaN };
      server.broadcast();
      await vi.waitFor(() => expect(frames[1]).toEqual({ type: "snapshot", view: { id: "w1", n: null } }));
    } finally {
      ws.terminate();
      await server.close();
    }
  });

  it("keeps a RemoteTable guest's view equal to the host's across delta frames", async () => {
    const host = makeHost();
    await host.handleLocal({ type: "startGame", houseName: "Velmar" });
    const views: PlayerWorldView[] = [];
    const table = new RemoteTable(parseInviteUri(await host.inviteUri())!, (v) => views.push(v), () => undefined);
    tables.push(table);
    table.connect();
    await vi.waitFor(() => expect(views.length).toBe(1));
    const seat = views[0].viewerSeatId ?? views[0].viewerDynastyId!;
    for (let i = 0; i < 3; i++) {
      await sleep(PUBLISH_MIN_INTERVAL_MS + 10);
      host.tickOnce();
    }
    await vi.waitFor(() => expect(views.at(-1)).toEqual(host.viewFor(seat)));
  });
});
