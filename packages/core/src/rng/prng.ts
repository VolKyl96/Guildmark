const TWO_POW_32 = 4294967296;

/**
 * Deterministic 32-bit FNV-1a + Murmur3 finalizer over UTF-16 code units.
 * Pure, platform-independent, zero Math.random().
 */
export function hashSeed32(seed: string, salt = 0x811c9dc5): number {
  let h = salt >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return avalanche32(h);
}

function avalanche32(x: number): number {
  let z = (x + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/**
 * Deterministic PRNG returning a float in [0, 1).
 */
export function roll(seed: string): number {
  const u32 = hashSeed32(seed);
  return u32 / TWO_POW_32;
}

/**
 * Secret-keyed deterministic PRNG in [0, 1).
 * Mixes host-only `worldSecret` before and after hashing `scope` so clients
 * cannot predict or invert gameplay rolls without knowing `worldSecret`.
 */
export function hiddenRoll(worldSecret: number, scope: string): number {
  const secret32 = avalanche32(Math.trunc(worldSecret) >>> 0);
  const preSalt = avalanche32(secret32 ^ 0xa5a55a5a);
  const mixed = hashSeed32(`gm-hidden:${scope}`, preSalt);
  const out = avalanche32(mixed ^ Math.imul(secret32, 0x9e3779b1));
  return out / TWO_POW_32;
}

/**
 * Deterministic integer in [minInclusive, maxInclusive].
 */
export function rollInt(seed: string, minInclusive: number, maxInclusive: number): number {
  const lo = Math.ceil(Math.min(minInclusive, maxInclusive));
  const hi = Math.floor(Math.max(minInclusive, maxInclusive));
  if (hi <= lo) return lo;
  return lo + Math.floor(roll(seed) * (hi - lo + 1));
}

/**
 * Deterministic element selection from a non-empty array.
 */
export function pickDet<T>(seed: string, items: readonly T[]): T {
  if (items.length === 0) {
    throw new Error("pickDet requires a non-empty array");
  }
  const idx = Math.floor(roll(seed) * items.length);
  return items[idx];
}

/**
 * Canonical locale-independent comparator using UTF-16 code units.
 * Never uses `String.prototype.localeCompare`.
 */
export function byId(
  a: string | { readonly id: string },
  b: string | { readonly id: string }
): number {
  const idA = typeof a === "string" ? a : a.id;
  const idB = typeof b === "string" ? b : b.id;
  return idA < idB ? -1 : idA > idB ? 1 : 0;
}
