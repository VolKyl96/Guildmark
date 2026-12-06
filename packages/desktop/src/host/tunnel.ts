import { spawn, type ChildProcess } from "node:child_process";

export interface TunnelHandle {
  /** Public `host[:port]` that goes into `guildmark://join/<host>?t=...`. */
  readonly publicHost: string;
  readonly kind: "cloudflared" | "lan";
  /** `false` once the tunnel process has exited; the host then spawns a new one. */
  readonly alive: boolean;
  close(): void;
}

export interface SpawnTunnelOptions {
  readonly binary?: string;
  readonly timeoutMs?: number;
  /** Injectable for tests. */
  readonly spawnImpl?: (command: string, args: readonly string[]) => ChildProcess;
}

// `api.trycloudflare.com` appears in cloudflared's own error lines and is never a tunnel host.
export const QUICK_TUNNEL_URL = /https:\/\/((?!api\.)[a-z0-9-]+\.trycloudflare\.com)/i;

export function buildInviteUri(publicHost: string, inviteSecret: string): string {
  return `guildmark://join/${publicHost}?t=${inviteSecret}`;
}

export function lanTunnel(localPort: number): TunnelHandle {
  return { publicHost: `127.0.0.1:${localPort}`, kind: "lan", alive: true, close: () => undefined };
}

/**
 * Spawns an optional `cloudflared` quick tunnel to the local game socket. Falls
 * back to the local `127.0.0.1:<port>` address when the binary is missing, exits
 * early, or does not announce a URL in time. Never rejects.
 */
export function spawnTunnel(localPort: number, options: SpawnTunnelOptions = {}): Promise<TunnelHandle> {
  const { binary = "cloudflared", timeoutMs = 20_000, spawnImpl = (c, a) => spawn(c, [...a], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }) } =
    options;
  return new Promise((resolve) => {
    let child: ChildProcess | null = null;
    let settled = false;
    let exited = false;
    const kill = () => {
      if (child !== null && child.exitCode === null && !child.killed) child.kill();
    };
    const finish = (handle: TunnelHandle) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(handle);
    };
    const fallback = () => {
      kill();
      finish(lanTunnel(localPort));
    };
    const timer = setTimeout(fallback, timeoutMs);
    timer.unref?.();
    let proc: ChildProcess;
    try {
      proc = spawnImpl(binary, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${localPort}`]);
      child = proc;
    } catch {
      fallback();
      return;
    }
    // One rolling tail per stream: the URL may arrive split across two `data` chunks.
    const scanner = () => {
      let tail = "";
      return (chunk: Buffer | string) => {
        tail = (tail + chunk.toString()).slice(-4096);
        scan(tail);
      };
    };
    const scan = (text: string) => {
      const match = QUICK_TUNNEL_URL.exec(text);
      if (!match) return;
      const host = match[1].toLowerCase();
      finish({
        publicHost: host,
        kind: "cloudflared",
        get alive() {
          return !exited && !proc.killed;
        },
        close: kill,
      });
    };
    proc.stdout?.on("data", scanner());
    proc.stderr?.on("data", scanner());
    proc.once("error", fallback); // ENOENT: cloudflared not on PATH
    proc.once("exit", () => {
      exited = true;
      if (!settled) finish(lanTunnel(localPort));
    });
  });
}
