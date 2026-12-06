import { promises as fsp } from "node:fs";
import path from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  protocol,
  session,
  utilityProcess,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type UtilityProcess,
} from "electron";
import {
  AnyCommandSchema,
  ClientCommandSchema,
  GUILDMARK_VERSION,
  SafeIdSchema,
  type PlayerWorldView,
} from "@guildmark/core";
import { INVITE_URI_PATTERN, LocalHostOutboundSchema, StartGamePayloadSchema } from "../host/messages";
import { SaveSlotSchema } from "../host/saveStore";
import { parseInviteUri, RemoteTable } from "./remoteTable";

/** `--quick`: the renderer jumps straight into the latest (or a new) chronicle. */
const isQuickLaunch = process.argv.includes("--quick");

const APP_ORIGIN = "app://guildmark";
const CSP =
  "default-src 'self' app:; script-src 'self' app:; worker-src 'self' app: blob:; style-src 'self' app: 'unsafe-inline'; img-src 'self' app: data: blob:; font-src 'self' app: data:; connect-src 'self' app: data: blob: ws: wss:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const MIME: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".map": "application/json",
};

// Unpackaged runs would otherwise share Electron's generic `userData` folder.
app.setName("Guildmark");
app.setPath("userData", path.join(app.getPath("appData"), "Guildmark"));

const uiDist = app.isPackaged ? path.join(process.resourcesPath, "ui") : path.resolve(__dirname, "../../ui/dist");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let mainWindow: BrowserWindow | null = null;
let host: UtilityProcess | null = null;
let remote: RemoteTable | null = null;
let pendingInvite: string | null = null;
let nextRequestId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

// ------------------------------------------------------------ app:// protocol

/** Resolves a request path inside `uiDist`, or `null` when it would escape it. */
export function resolveUiFile(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const rel = decoded === "/" || decoded === "" ? "index.html" : decoded.replace(/^\/+/, "");
  const full = path.resolve(root, rel);
  const fromRoot = path.relative(root, full);
  if (fromRoot === "" || fromRoot.startsWith("..") || path.isAbsolute(fromRoot)) return null;
  return full;
}

async function serveApp(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const file = url.host === "guildmark" ? resolveUiFile(uiDist, url.pathname) : null;
  if (!file) return new Response("Not found", { status: 404 });
  try {
    const body = await fsp.readFile(file);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Content-Security-Policy": CSP,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

// ------------------------------------------------------------ host utility process

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function startHost(): UtilityProcess {
  const child = utilityProcess.fork(path.join(__dirname, "host.cjs"), [], {
    serviceName: "Guildmark Host",
    env: { ...process.env, GUILDMARK_SAVES_DIR: path.join(app.getPath("userData"), "saves") },
  });
  child.on("message", (raw: unknown) => {
    const parsed = LocalHostOutboundSchema.safeParse(raw);
    if (!parsed.success) return;
    const msg = parsed.data;
    if (msg.type === "snapshot") {
      if (!remote) sendToRenderer("gm:snapshot", msg.view);
    } else if (msg.type === "reply") {
      const waiter = pending.get(msg.requestId);
      pending.delete(msg.requestId);
      if (!waiter) return;
      if (msg.ok) waiter.resolve(msg.value);
      else waiter.reject(new Error(msg.error ?? "host error"));
    }
  });
  child.on("exit", (code) => {
    for (const waiter of pending.values()) waiter.reject(new Error(`host exited (${code})`));
    pending.clear();
    if (host === child) host = null;
  });
  return child;
}

function hostRequest(message: Record<string, unknown>): Promise<unknown> {
  const child = host;
  if (!child) return Promise.reject(new Error("host not running"));
  const requestId = nextRequestId++;
  return new Promise((resolve, reject) => {
    pending.set(requestId, { resolve, reject });
    child.postMessage({ ...message, requestId });
  });
}

function leaveRemote(): void {
  if (remote) sendToRenderer("gm:remoteStatus", null);
  remote?.close();
  remote = null;
}

// ------------------------------------------------------------ IPC (renderer -> main)

function trusted(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? "";
  return url.startsWith(`${APP_ORIGIN}/`) && event.sender === mainWindow?.webContents;
}

function registerIpc(): void {
  ipcMain.on("gm:command", (event, raw: unknown) => {
    if (!trusted(event)) return;
    if (remote) {
      const cmd = ClientCommandSchema.safeParse(raw);
      if (cmd.success) remote.send(cmd.data);
      return;
    }
    const cmd = AnyCommandSchema.safeParse(raw);
    if (cmd.success) host?.postMessage({ type: "command", command: cmd.data });
  });
  ipcMain.on("gm:startGame", (event, raw: unknown) => {
    const payload = StartGamePayloadSchema.safeParse(raw);
    if (!trusted(event) || !payload.success) return;
    leaveRemote();
    host?.postMessage({ type: "startGame", ...payload.data });
  });
  ipcMain.on("gm:loadGame", (event, raw: unknown) => {
    const slot = SaveSlotSchema.safeParse(raw);
    if (!trusted(event) || !slot.success) return;
    leaveRemote();
    hostRequest({ type: "loadGame", slot: slot.data }).catch((e: Error) => console.error("loadGame failed", e.message));
  });
  ipcMain.handle("gm:listSaves", (event) => (trusted(event) ? hostRequest({ type: "listSaves" }) : []));
  ipcMain.handle("gm:saveGame", async (event, raw: unknown) => {
    const slot = SaveSlotSchema.safeParse(raw);
    if (!trusted(event) || !slot.success) throw new Error("invalid save slot");
    await hostRequest({ type: "saveGame", slot: slot.data });
  });
  ipcMain.handle("gm:getInviteUri", async (event) => {
    if (!trusted(event)) throw new Error("untrusted sender");
    const uri = String(await hostRequest({ type: "getInviteUri" }));
    clipboard.writeText(uri);
    return uri;
  });
  ipcMain.on("gm:joinInvite", (event, raw: unknown, rawSeat: unknown) => {
    const invite = typeof raw === "string" ? parseInviteUri(raw) : null;
    if (!trusted(event) || !invite) return;
    leaveRemote();
    let status: "reconnecting" | "connection_lost" | null = null;
    const setStatus = (next: typeof status) => {
      if (remote !== table || next === status) return;
      status = next;
      sendToRenderer("gm:remoteStatus", next);
    };
    const table = new RemoteTable(
      invite,
      (view: PlayerWorldView) => {
        if (remote !== table) return;
        setStatus(null);
        sendToRenderer("gm:snapshot", view);
      },
      (code) => {
        console.warn("[guildmark] remote table:", code);
        if (code === "reconnecting" || code === "connection_lost") setStatus(code);
      },
      SafeIdSchema.safeParse(rawSeat).data
    );
    remote = table;
    table.connect();
  });
}

// ------------------------------------------------------------ guildmark:// invites

function findInvite(argv: readonly string[]): string | null {
  return argv.find((arg) => INVITE_URI_PATTERN.test(arg)) ?? null;
}

function deliverInvite(uri: string): void {
  if (!INVITE_URI_PATTERN.test(uri)) return;
  if (mainWindow && !mainWindow.webContents.isLoading()) sendToRenderer("gm:invite", uri);
  else pendingInvite = uri;
}

// ------------------------------------------------------------ window

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: "#171310",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      additionalArguments: [
        `--guildmark-version=${GUILDMARK_VERSION}`,
        ...(isQuickLaunch ? ["--guildmark-autostart=1"] : []),
      ],
    },
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.on("did-finish-load", () => {
    if (pendingInvite) sendToRenderer("gm:invite", pendingInvite);
    pendingInvite = null;
  });
  void win.loadURL(`${APP_ORIGIN}/index.html`);
  return win;
}

function hardenWebContents(): void {
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-navigate", (event, url) => {
      if (!url.startsWith(`${APP_ORIGIN}/`)) event.preventDefault();
    });
    contents.on("will-redirect", (event, url) => {
      if (!url.startsWith(`${APP_ORIGIN}/`)) event.preventDefault();
    });
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
  });
}

function registerProtocolClient(): void {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient("guildmark", process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient("guildmark");
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  pendingInvite = findInvite(process.argv);
  app.on("second-instance", (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const uri = findInvite(argv);
    if (uri) deliverInvite(uri);
  });
  app.on("open-url", (event, url) => {
    event.preventDefault();
    deliverInvite(url);
  });
  hardenWebContents();
  registerProtocolClient();

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    protocol.handle("app", serveApp);
    registerIpc();
    host = startHost();
    mainWindow = createWindow();
    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    leaveRemote();
    host?.postMessage({ type: "shutdown" });
    const child = host;
    setTimeout(() => child?.kill(), 1500).unref();
  });
}
