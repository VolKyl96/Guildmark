import { promises as fsp } from "node:fs";
import path from "node:path";

export const APP_ORIGIN = "app://guildmark";
export const APP_CSP =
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

const SECURITY_HEADERS = {
  "Content-Security-Policy": APP_CSP,
  "X-Content-Type-Options": "nosniff",
} as const;

/** Resolves a request path inside `uiRoot`, or `null` when it would escape it. */
export function resolveUiFile(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const rel = decoded === "/" || decoded === "" ? "index.html" : decoded.replace(/^\/+/, "");
  const resolvedRoot = path.resolve(root);
  const full = path.resolve(resolvedRoot, rel);
  const fromRoot = path.relative(resolvedRoot, full);
  if (fromRoot === "" || fromRoot.startsWith("..") || path.isAbsolute(fromRoot)) return null;
  return full;
}

/**
 * Serves static UI bundle assets over `app://guildmark`. Supports `GET` and zero-copy `HEAD`
 * (via `stat`) so renderer `HEAD` probes for optional 4K canvases never read whole files.
 */
export async function serveAppRequest(
  uiRoot: string,
  request: Request,
  fsImpl: Pick<typeof fsp, "stat" | "readFile"> = fsp
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { ...SECURITY_HEADERS, Allow: "GET, HEAD" },
    });
  }

  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  }

  const file = url.protocol === "app:" && url.host === "guildmark" ? resolveUiFile(uiRoot, url.pathname) : null;
  if (!file) return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });

  const contentType = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";

  try {
    if (method === "HEAD") {
      const st = await fsImpl.stat(file);
      if (!st.isFile()) return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
      return new Response(null, {
        status: 200,
        headers: {
          ...SECURITY_HEADERS,
          "Content-Type": contentType,
          "Content-Length": String(st.size),
        },
      });
    }
    const body = await fsImpl.readFile(file);
    return new Response(body, {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        "Content-Type": contentType,
        "Content-Length": String(body.byteLength),
      },
    });
  } catch {
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  }
}

/** Resolves the initial `app://` URL from CLI launch flags (`--gallery`, `--editor`). */
export function initialAppUrl(argv: readonly string[]): string {
  if (argv.includes("--gallery")) return `${APP_ORIGIN}/index.html#gallery`;
  if (argv.includes("--editor")) return `${APP_ORIGIN}/index.html#editor`;
  return `${APP_ORIGIN}/index.html`;
}
