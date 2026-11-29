import { isSafeKey } from "./schemas";

export type DeltaPathSegment = string | number;
export type DeltaPath = readonly DeltaPathSegment[];

export type DeltaOp =
  | { readonly op: "set"; readonly path: DeltaPath; readonly value: unknown }
  | { readonly op: "del"; readonly path: DeltaPath };

export interface WorldDelta {
  readonly v: 1;
  readonly ops: readonly DeltaOp[];
}

export const MAX_DELTA_OPS = 20000;
export const MAX_DELTA_DEPTH = 48;

export class DeltaRejectedError extends Error {
  constructor(reason: string) {
    super(`delta rejected: ${reason}`);
    this.name = "DeltaRejectedError";
  }
}

type PlainObject = Record<string, unknown>;

function isPlainObject(v: unknown): v is PlainObject {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function assertKey(key: string): void {
  if (!isSafeKey(key)) throw new DeltaRejectedError(`forbidden key "${key}"`);
}

/**
 * Deep-validates and copies a JSON-like value: rejects forbidden keys at any depth,
 * non-finite numbers, functions, symbols, bigint, and non-plain objects.
 */
export function sanitizeDeltaValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_DELTA_DEPTH) throw new DeltaRejectedError("too deep");
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new DeltaRejectedError("non-finite number");
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => sanitizeDeltaValue(v, depth + 1));
  if (isPlainObject(value)) {
    const out: PlainObject = {};
    for (const key of Object.keys(value)) {
      assertKey(key);
      const v = value[key];
      if (v === undefined) continue;
      out[key] = sanitizeDeltaValue(v, depth + 1);
    }
    return out;
  }
  throw new DeltaRejectedError(`unsupported value type ${typeof value}`);
}

function diffInto(a: unknown, b: unknown, path: DeltaPathSegment[], ops: DeltaOp[]): void {
  if (Object.is(a, b)) return;
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const key of Object.keys(a)) {
      assertKey(key);
      if (!Object.hasOwn(b, key) || b[key] === undefined) {
        if (a[key] !== undefined) ops.push({ op: "del", path: [...path, key] });
      }
    }
    for (const key of Object.keys(b)) {
      assertKey(key);
      const bv = b[key];
      if (bv === undefined) continue;
      const av = Object.hasOwn(a, key) ? a[key] : undefined;
      if (av === undefined) ops.push({ op: "set", path: [...path, key], value: sanitizeDeltaValue(bv) });
      else diffInto(av, bv, [...path, key], ops);
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    for (let i = 0; i < a.length; i++) diffInto(a[i], b[i], [...path, i], ops);
    return;
  }
  ops.push({ op: "set", path: [...path], value: sanitizeDeltaValue(b) });
}

/** Structural JSON delta between two snapshots. Throws on forbidden keys. */
export function computeDelta(prev: unknown, next: unknown): WorldDelta {
  const ops: DeltaOp[] = [];
  diffInto(prev, next, [], ops);
  return { v: 1, ops };
}

function validatePath(raw: unknown): DeltaPath {
  if (!Array.isArray(raw) || raw.length > MAX_DELTA_DEPTH) throw new DeltaRejectedError("bad path");
  for (const seg of raw) {
    if (typeof seg === "string") assertKey(seg);
    else if (typeof seg !== "number" || !Number.isInteger(seg) || seg < 0 || seg > 1_000_000) {
      throw new DeltaRejectedError("bad path segment");
    }
  }
  return raw as DeltaPath;
}

function cloneContainer(node: unknown, nextSeg: DeltaPathSegment): PlainObject | unknown[] {
  if (Array.isArray(node)) return [...node];
  if (isPlainObject(node)) return { ...node };
  if (node === undefined) return typeof nextSeg === "number" ? [] : {};
  throw new DeltaRejectedError("path through non-container");
}

function writeIn(node: unknown, path: DeltaPath, i: number, value: unknown, del: boolean): unknown {
  if (i === path.length) return value;
  const seg = path[i];
  const container = cloneContainer(node, seg);
  if (Array.isArray(container)) {
    if (typeof seg !== "number" || seg > container.length) throw new DeltaRejectedError("bad array index");
    if (del && i === path.length - 1) {
      container.splice(seg, 1);
      return container;
    }
    container[seg] = writeIn(container[seg], path, i + 1, value, del);
    return container;
  }
  if (typeof seg !== "string") throw new DeltaRejectedError("numeric key on object");
  const child = Object.hasOwn(container, seg) ? container[seg] : undefined;
  if (del && i === path.length - 1) {
    delete container[seg];
    return container;
  }
  container[seg] = writeIn(child, path, i + 1, value, del);
  return container;
}

/**
 * Applies an untrusted delta immutably. Throws `DeltaRejectedError` on any forbidden
 * key (in paths or at any depth of values), non-finite number, or malformed op.
 */
export function applyDelta<T>(base: T, delta: unknown): T {
  if (!isPlainObject(delta) || !Object.hasOwn(delta, "v") || delta.v !== 1) {
    throw new DeltaRejectedError("bad envelope");
  }
  for (const key of Object.keys(delta)) assertKey(key);
  const ops = Object.hasOwn(delta, "ops") ? delta.ops : undefined;
  if (!Array.isArray(ops) || ops.length > MAX_DELTA_OPS) throw new DeltaRejectedError("bad ops");

  let out: unknown = base;
  for (const rawOp of ops) {
    if (!isPlainObject(rawOp)) throw new DeltaRejectedError("bad op");
    for (const key of Object.keys(rawOp)) assertKey(key);
    const path = validatePath(Object.hasOwn(rawOp, "path") ? rawOp.path : undefined);
    if (rawOp.op === "set") {
      const value = sanitizeDeltaValue(Object.hasOwn(rawOp, "value") ? rawOp.value : null);
      out = writeIn(out, path, 0, value, false);
    } else if (rawOp.op === "del") {
      if (path.length === 0) throw new DeltaRejectedError("cannot delete root");
      out = writeIn(out, path, 0, undefined, true);
    } else {
      throw new DeltaRejectedError("unknown op");
    }
  }
  return out as T;
}
