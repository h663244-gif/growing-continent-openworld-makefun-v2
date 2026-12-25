// rng.js — deterministic randomness for the growing continent.
//
// Everything in the catalog (district names, quest text, landmark spots,
// neighbour homes, collectible scatter) is derived from one master seed with
// the small generators in this file, so every player, every screenshot pose
// and every play-test sees exactly the same world. Nothing here touches
// Math.random: a seeded stream is the only source of chance in the game,
// which is what makes the ?shot= poses reproducible byte for byte.

/** Master seed for the whole world. Changing it reshuffles the continent. */
export const WORLD_SEED = 20261225;

/**
 * mulberry32: a tiny, fast 32-bit seeded generator. Returns a function that
 * yields floats in [0, 1). Good enough for placement and naming, and small
 * enough to audit at a glance.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A named stream: derive an independent generator for one subsystem from the
 * master seed plus a salt, so adding a quest type never reshuffles the
 * landmarks. `salt` is any integer; use the constants below.
 */
export function streamFor(salt) {
  const mixed = (WORLD_SEED ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  return mulberry32(mixed);
}

/** Salts for every subsystem that draws from its own stream. */
export const STREAM = {
  districts: 11,
  landmarks: 23,
  neighbours: 37,
  quests: 41,
  collectibles: 53,
  vehicles: 67,
  guardians: 71,
  trade: 83,
  decoration: 97,
  weather: 103,
  names: 113,
};

/** Integer in [min, max], inclusive on both ends. */
export function intBetween(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Float in [min, max). */
export function floatBetween(rng, min, max) {
  return min + rng() * (max - min);
}

/** One element of a non-empty array, chosen by the stream. */
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

/** A shuffled copy of the list (Fisher-Yates); the input is not mutated. */
export function shuffled(rng, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Weighted pick: entries are [value, weight] pairs with positive weights. */
export function pickWeighted(rng, entries) {
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = rng() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

/**
 * A stable hash of a string to a 32-bit integer (FNV-1a). Used to seed
 * per-object decoration (tree shapes, roof colours) from object ids so the
 * renderer never needs to store decoration in the save file.
 */
export function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Hash two integers into one 32-bit value, for grid-cell decoration. */
export function hashPair(a, b) {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A generator seeded from a string id, for one object's decoration. */
export function rngForId(id) {
  return mulberry32(hashString(String(id)));
}

/** Clamp a number into [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Linear interpolation between a and b by t in [0, 1]. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smoothstep easing, for district-rise and camera work. */
export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Ease-out cubic: fast start, gentle landing. */
export function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/** Ease-in-out quad for panels and banners. */
export function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/** Distance between two points. */
export function distance(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Squared distance, when only comparisons matter. */
export function distanceSquared(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

/** Angle from one point to another, in radians. */
export function angleTo(x1, y1, x2, y2) {
  return Math.atan2(y2 - y1, x2 - x1);
}

/** Shortest signed turn from angle a to angle b, in (-PI, PI]. */
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Format a count with thousands separators, e.g. 1440 -> "1,440". */
export function formatCount(n) {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
