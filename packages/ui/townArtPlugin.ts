import { existsSync, promises as fsp } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const TOWN_ART_PREFIX = "/assets/towns/";
const ART_MIME: Readonly<Record<string, string>> = {
  ".webp": "image/webp",
  ".png": "image/png",
};

function resolveTownArtPath(rootDir: string, reqRelPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(reqRelPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes("\0") || decoded.includes("\\")) return null;
  const cleanRel = decoded.replace(/^\/+/, "");
  const resolvedRoot = path.resolve(rootDir);
  const full = path.resolve(resolvedRoot, cleanRel);
  const rel = path.relative(resolvedRoot, full);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return full;
}

/**
 * Copies optional pre-rendered 4K town plates (`*.webp` / `*.png`) from `<repo>/assets/towns/<townId>/`
 * into `dist/assets/towns/<townId>/` so `vite build` bundles them into Electron `extraResources/ui`.
 */
export async function syncTownArtAssets(repoAssetsTownsDir: string, outTownsDir: string): Promise<number> {
  if (!existsSync(repoAssetsTownsDir)) return 0;
  const entries = await fsp.readdir(repoAssetsTownsDir, { withFileTypes: true });
  let copied = 0;
  for (const townDir of entries) {
    if (!townDir.isDirectory()) continue;
    const srcTown = path.join(repoAssetsTownsDir, townDir.name);
    const dstTown = path.join(outTownsDir, townDir.name);
    const files = await fsp.readdir(srcTown, { withFileTypes: true });
    for (const file of files) {
      if (!file.isFile() || !/\.(webp|png)$/i.test(file.name)) continue;
      await fsp.mkdir(dstTown, { recursive: true });
      await fsp.copyFile(path.join(srcTown, file.name), path.join(dstTown, file.name));
      copied++;
    }
  }
  return copied;
}

/** Serves `<repo>/assets/towns/` in `vite dev` and copies rendered 4K plates into `dist/assets/towns/` on build. */
export function townArtVitePlugin(repoRoot: string): Plugin {
  const sourceDir = path.join(repoRoot, "assets", "towns");
  let outDir = path.join(repoRoot, "packages", "ui", "dist");

  return {
    name: "guildmark-town-art",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const method = (req.method ?? "GET").toUpperCase();
        if (method !== "GET" && method !== "HEAD") return next();
        const urlPath = (req.url ?? "").split("?")[0];
        if (!urlPath.startsWith(TOWN_ART_PREFIX)) return next();

        const file = resolveTownArtPath(sourceDir, urlPath.slice(TOWN_ART_PREFIX.length));
        if (!file) return next();

        const ext = path.extname(file).toLowerCase();
        const mime = ART_MIME[ext];
        if (!mime) return next();

        void fsp
          .stat(file)
          .then(async (st) => {
            if (!st.isFile()) return next();
            res.setHeader("Content-Type", mime);
            res.setHeader("Content-Length", String(st.size));
            if (method === "HEAD") {
              res.statusCode = 200;
              res.end();
              return;
            }
            const data = await fsp.readFile(file);
            res.statusCode = 200;
            res.end(data);
          })
          .catch(() => next());
      });
    },
    async closeBundle() {
      await syncTownArtAssets(sourceDir, path.join(outDir, "assets", "towns"));
    },
  };
}
