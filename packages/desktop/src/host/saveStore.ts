import { z } from "zod";
import { promises as fsp } from "node:fs";
import path from "node:path";
import { GUILDMARK_VERSION, chronicleYearOf, seasonOf, type WorldState } from "@guildmark/core";
import { SAVE_SCHEMA_VERSION, SaveMetaSchema, SavedWorldSchema, SaveSlotSchema, type SaveMeta } from "./saveWorldSchema";

export { SAVE_SCHEMA_VERSION, SaveMetaSchema, SavedWorldSchema, SaveSlotSchema, type SaveMeta };

export interface LoadedSave {
  readonly meta: SaveMeta;
  readonly world: WorldState;
  /** True when the primary world file was unusable and `.prev` was used. */
  readonly recoveredFromPrev: boolean;
}

const RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const MAX_RENAME_ATTEMPTS = 8;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function errCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null ? (error as { code?: string }).code : undefined;
}

/** `rename` with bounded exponential backoff for transient Windows locks. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await fsp.rename(from, to);
      return;
    } catch (error) {
      if (!RETRY_CODES.has(errCode(error) ?? "") || attempt >= MAX_RENAME_ATTEMPTS - 1) throw error;
      await sleep(10 * 2 ** attempt);
    }
  }
}

/** Writes `<file>.tmp` (fsynced), rotates the current file to `.prev`, renames into place. */
async function writeAtomic(file: string, contents: string): Promise<void> {
  const tmp = `${file}.tmp`;
  const handle = await fsp.open(tmp, "w");
  try {
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await renameWithRetry(file, `${file}.prev`);
  } catch (error) {
    if (errCode(error) !== "ENOENT") throw error;
  }
  await renameWithRetry(tmp, file);
}

async function readValidated<T>(file: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(JSON.parse(await fsp.readFile(file, "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads `file`, falling back to `file.prev` when missing, truncated, or invalid. */
async function readWithFallback<T>(
  file: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
): Promise<{ value: T; fromPrev: boolean } | null> {
  const primary = await readValidated(file, schema);
  if (primary !== null) return { value: primary, fromPrev: false };
  const prev = await readValidated(`${file}.prev`, schema);
  return prev !== null ? { value: prev, fromPrev: true } : null;
}

export function metaFor(slot: string, world: WorldState, now: Date = new Date()): SaveMeta {
  const head = world.dynasties.find((d) => !d.isBot) ?? world.dynasties[0];
  return {
    slot,
    townId: world.townId,
    houseName: head?.houseName ?? "—",
    year: chronicleYearOf(world.minute),
    season: seasonOf(world.minute),
    minute: world.minute,
    version: GUILDMARK_VERSION,
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAtIso: now.toISOString(),
  };
}

/**
 * Single-owner save store. Only the host process may construct one; every write
 * for the directory is serialized through one promise chain.
 */
export class SaveStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly dir: string) {}

  private paths(slotRaw: string): { meta: string; world: string; slot: string } {
    const slot = SaveSlotSchema.parse(slotRaw);
    return {
      slot,
      meta: path.join(this.dir, `${slot}.meta.json`),
      world: path.join(this.dir, `${slot}.world.json`),
    };
  }

  private serialize<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** World first, meta last: a meta header never points at an unwritten world. */
  async save(slotRaw: string, world: WorldState, now: Date = new Date()): Promise<SaveMeta> {
    const p = this.paths(slotRaw);
    const meta = metaFor(p.slot, world, now);
    return this.serialize(async () => {
      await fsp.mkdir(this.dir, { recursive: true });
      await writeAtomic(p.world, JSON.stringify(world));
      await writeAtomic(p.meta, JSON.stringify(meta));
      return meta;
    });
  }

  /** Reads ONLY the lightweight `.meta.json` headers, newest first. */
  async listSaves(): Promise<SaveMeta[]> {
    let names: string[];
    try {
      names = await fsp.readdir(this.dir);
    } catch (error) {
      if (errCode(error) === "ENOENT") return [];
      throw error;
    }
    const out: SaveMeta[] = [];
    for (const name of names) {
      if (!name.endsWith(".meta.json")) continue;
      const slot = name.slice(0, -".meta.json".length);
      if (!SaveSlotSchema.safeParse(slot).success) continue;
      const meta = await readWithFallback(path.join(this.dir, name), SaveMetaSchema);
      if (meta && meta.value.slot === slot) out.push(meta.value);
    }
    return out.sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  }

  async loadSave(slotRaw: string): Promise<LoadedSave> {
    const p = this.paths(slotRaw);
    return this.serialize(async () => {
      const world = await readWithFallback(p.world, SavedWorldSchema);
      if (!world) throw new Error(`save "${p.slot}" is missing or corrupt`);
      const meta = await readWithFallback(p.meta, SaveMetaSchema);
      const state = world.value as unknown as WorldState;
      return {
        meta: meta?.value ?? metaFor(p.slot, state),
        world: state,
        recoveredFromPrev: world.fromPrev,
      };
    });
  }
}
