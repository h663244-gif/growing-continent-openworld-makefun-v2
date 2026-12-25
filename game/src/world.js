// world.js — geography: coastlines, terrain rules, bridges and routes.
//
// The catalog says what exists; this module says where you may stand.
// An island is a superellipse with a seeded wobbly coast, a bridge is a
// thick segment between two risen districts, and the sea is everything
// else. Vehicles consult terrainAt() to decide whether they may move,
// seasons freeze the channels, storms flood the bridges — all of those
// rules meet here so movement code stays one honest check.

import {
  DISTRICT_W,
  DISTRICT_H,
  DISTRICT_COLS,
  DISTRICT_ROWS,
} from "./catalog.js";
import { clamp, distance, mulberry32, hashPair } from "./rng.js";

/**
 * Coastline wobble for a district at a given angle: three sine harmonics
 * seeded per district, so no two shores share a silhouette but every
 * shore is stable between frames, saves and screenshots.
 */
export function coastWobble(district, angle) {
  const s = district.coastSeed;
  return (
    1 +
    0.055 * Math.sin(angle * 3 + s * 0.37) +
    0.04 * Math.sin(angle * 5 + s * 0.91) +
    0.025 * Math.sin(angle * 9 + s * 1.73)
  );
}

/**
 * Signed "insideness" of a point in a district: below 1 is land, 1 is the
 * shoreline, above 1 is sea. The painters draw the coast by walking this
 * same function, so what you see is exactly where you can stand.
 */
export function islandField(district, x, y) {
  const dx = (x - district.cx) / (DISTRICT_W / 2);
  const dy = (y - district.cy) / (DISTRICT_H / 2);
  const angle = Math.atan2(dy, dx);
  const wobble = coastWobble(district, angle);
  // Superellipse exponent: squarish islands with soft corners.
  const p = 3.2;
  const field =
    Math.pow(Math.abs(dx / wobble), p) + Math.pow(Math.abs(dy / wobble), p);
  return Math.pow(field, 1 / p);
}

/** Is the point on this district's dry land? */
export function isOnDistrict(district, x, y) {
  return islandField(district, x, y) < 1;
}

/** The district whose land contains the point, or null for open sea. */
export function districtAt(catalog, x, y) {
  // Cheap grid lookup first: only the cell under the point can contain it,
  // plus a margin for the coast wobble spilling into the channel.
  const col = Math.floor((x - 520) / (DISTRICT_W + 320));
  const row = Math.floor((y - 520) / (DISTRICT_H + 300));
  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || r < 0 || c >= DISTRICT_COLS || r >= DISTRICT_ROWS) continue;
      const district = catalog.districts[r * DISTRICT_COLS + c];
      if (isOnDistrict(district, x, y)) return district;
    }
  }
  return null;
}

/** Distance from a point to a segment, and where along it (0..1). */
export function segmentDistance(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0
    ? 0
    : clamp(((x - x1) * dx + (y - y1) * dy) / lengthSq, 0, 1);
  const px = x1 + dx * t;
  const py = y1 + dy * t;
  return { dist: distance(x, y, px, py), t, px, py };
}

/** Half-width of a bridge deck, in world units. */
export const BRIDGE_HALF_WIDTH = 52;

/**
 * The bridge whose deck contains the point, if both its districts have
 * risen (a bridge to an unrisen shore is just a pier into the shallows,
 * and the shallows are not land yet).
 */
export function bridgeAt(catalog, risen, x, y) {
  for (const bridge of catalog.bridges) {
    if (!risen.has(bridge.a) || !risen.has(bridge.b)) continue;
    // Bounding-box reject before the segment maths.
    if (
      x < Math.min(bridge.x1, bridge.x2) - BRIDGE_HALF_WIDTH ||
      x > Math.max(bridge.x1, bridge.x2) + BRIDGE_HALF_WIDTH ||
      y < Math.min(bridge.y1, bridge.y2) - BRIDGE_HALF_WIDTH ||
      y > Math.max(bridge.y1, bridge.y2) + BRIDGE_HALF_WIDTH
    ) {
      continue;
    }
    const { dist } = segmentDistance(x, y, bridge.x1, bridge.y1, bridge.x2, bridge.y2);
    if (dist <= BRIDGE_HALF_WIDTH) return bridge;
  }
  return null;
}

/**
 * Terrain kinds the movement rules understand:
 *   land   — risen island ground
 *   bridge — deck between two risen districts (also the train's rails)
 *   shallows — the drowned outline of a district that has not risen
 *   sea    — open water
 *   ice    — frozen channel in winter (walkable, drivable)
 */
export function terrainAt(catalog, risen, x, y, seasonId) {
  const district = districtAt(catalog, x, y);
  if (district) {
    return risen.has(district.id)
      ? { kind: "land", districtId: district.id }
      : { kind: "shallows", districtId: district.id };
  }
  const bridge = bridgeAt(catalog, risen, x, y);
  if (bridge) return { kind: "bridge", bridgeId: bridge.id };
  if (seasonId === "winter") return { kind: "ice", districtId: null };
  return { kind: "sea", districtId: null };
}

/**
 * May a mover of the given terrain class stand here?
 *   foot  — land, bridge, ice; sea only with the wetsuit (slow swim)
 *   land  — wheels: land and bridge and ice
 *   water — boats and subs: sea and shallows
 *   air   — balloon: anywhere
 *   rail  — train: bridge decks only
 * Storms flood bridges: foot and wheels are refused a flooded deck,
 * which is when the boat earns its keep.
 */
export function canStand(terrainKind, moverClass, options = {}) {
  const { bridgesFlooded = false, canSwim = false } = options;
  if (moverClass === "air") return true;
  if (terrainKind === "bridge" && bridgesFlooded && moverClass !== "rail") {
    return false;
  }
  switch (moverClass) {
    case "foot":
      if (terrainKind === "land" || terrainKind === "bridge" || terrainKind === "ice") return true;
      if ((terrainKind === "sea" || terrainKind === "shallows") && canSwim) return true;
      return false;
    case "land":
      return terrainKind === "land" || terrainKind === "bridge" || terrainKind === "ice";
    case "water":
      return terrainKind === "sea" || terrainKind === "shallows";
    case "rail":
      // Rails run the town streets and stitch across bridge decks.
      return terrainKind === "bridge" || terrainKind === "land";
    default:
      return false;
  }
}

/** Speed multiplier for a mover on a terrain kind (swimming is slow). */
export function terrainSpeedFactor(terrainKind, moverClass) {
  if (moverClass === "foot" && (terrainKind === "sea" || terrainKind === "shallows")) return 0.45;
  if (terrainKind === "ice" && moverClass === "foot") return 1.15;
  if (terrainKind === "shallows" && moverClass === "water") return 0.7;
  return 1;
}

// ------------------------------------------------------------------- routes

/**
 * District-level path between two districts through risen land and
 * bridges (breadth-first). Returns district ids including both ends, or
 * null when the target shore has not risen into reach yet.
 */
export function districtPath(catalog, risen, fromId, toId) {
  if (fromId === toId) return [fromId];
  const prev = new Map([[fromId, null]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const id = queue.shift();
    const col = id % DISTRICT_COLS;
    const row = Math.floor(id / DISTRICT_COLS);
    const next = [
      [col + 1, row], [col - 1, row], [col, row + 1], [col, row - 1],
    ];
    for (const [c, r] of next) {
      if (c < 0 || r < 0 || c >= DISTRICT_COLS || r >= DISTRICT_ROWS) continue;
      const nid = r * DISTRICT_COLS + c;
      if (prev.has(nid) || !risen.has(nid)) continue;
      prev.set(nid, id);
      if (nid === toId) {
        const path = [nid];
        let cur = id;
        while (cur !== null) {
          path.unshift(cur);
          cur = prev.get(cur);
        }
        return path;
      }
      queue.push(nid);
    }
  }
  return null;
}

/**
 * The golden route: world-space waypoints from the player to a target,
 * stitched through bridge midpoints so the line never cuts across the
 * sea. Falls back to a straight dashed hope-line when no land path yet.
 */
export function goldenRoute(catalog, risen, fromX, fromY, toX, toY) {
  const fromDistrict = districtAt(catalog, fromX, fromY);
  const toDistrict = districtAt(catalog, toX, toY);
  if (!fromDistrict || !toDistrict || fromDistrict.id === toDistrict.id) {
    return [{ x: fromX, y: fromY }, { x: toX, y: toY }];
  }
  const path = districtPath(catalog, risen, fromDistrict.id, toDistrict.id);
  if (!path) return [{ x: fromX, y: fromY }, { x: toX, y: toY }];
  const points = [{ x: fromX, y: fromY }];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = catalog.districts[path[i]];
    const b = catalog.districts[path[i + 1]];
    points.push({ x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2 });
    points.push({ x: b.cx, y: b.cy });
  }
  points.push({ x: toX, y: toY });
  return points;
}

// --------------------------------------------------------------- decoration

const decorationCache = new Map();

/**
 * Deterministic decoration for one district: houses, trees, rocks and
 * flower patches placed inside the coastline. Generated once per district
 * from its seed and cached; never saved, because it can always be
 * regenerated identically.
 */
export function decorationsForDistrict(district) {
  const cached = decorationCache.get(district.id);
  if (cached) return cached;
  const rng = mulberry32(hashPair(district.id, 4242));
  const houses = [];
  const trees = [];
  const rocks = [];
  const flowers = [];
  const place = (list, count, margin) => {
    let guard = 0;
    while (list.length < count && guard < count * 40) {
      guard++;
      const x = district.cx + (rng() * 2 - 1) * (DISTRICT_W / 2 - margin);
      const y = district.cy + (rng() * 2 - 1) * (DISTRICT_H / 2 - margin);
      if (islandField(district, x, y) > 0.86) continue;
      list.push({ x, y, seed: Math.floor(rng() * 100000), scale: 0.8 + rng() * 0.55 });
    }
  };
  place(houses, 26, 90);
  place(trees, 64, 60);
  place(rocks, 18, 70);
  place(flowers, 40, 60);
  const decoration = { houses, trees, rocks, flowers };
  decorationCache.set(district.id, decoration);
  return decoration;
}

/** Street grid lines for a district town, as segments the painter strokes. */
export function streetsForDistrict(district) {
  const streets = [];
  for (let i = -2; i <= 2; i++) {
    streets.push({
      x1: district.cx - DISTRICT_W / 2 + 70,
      y1: district.cy + i * 128,
      x2: district.cx + DISTRICT_W / 2 - 70,
      y2: district.cy + i * 128,
    });
    streets.push({
      x1: district.cx + i * 168,
      y1: district.cy - DISTRICT_H / 2 + 60,
      x2: district.cx + i * 168,
      y2: district.cy + DISTRICT_H / 2 - 60,
    });
  }
  return streets;
}

/** The four compass neighbours of a district id that exist on the grid. */
export function adjacentDistrictIds(id) {
  const col = id % DISTRICT_COLS;
  const row = Math.floor(id / DISTRICT_COLS);
  const out = [];
  if (col > 0) out.push(id - 1);
  if (col + 1 < DISTRICT_COLS) out.push(id + 1);
  if (row > 0) out.push(id - DISTRICT_COLS);
  if (row + 1 < DISTRICT_ROWS) out.push(id + DISTRICT_COLS);
  return out;
}

/** Nearest risen district centre to a point (for respawn and hints). */
export function nearestRisenDistrict(catalog, risen, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const district of catalog.districts) {
    if (!risen.has(district.id)) continue;
    const d = distance(x, y, district.cx, district.cy);
    if (d < bestDist) {
      bestDist = d;
      best = district;
    }
  }
  return best;
}

/**
 * Smooth a waypoint route into a flowing curve (Catmull-Rom through the
 * bridge midpoints), so the golden route pours across the continent
 * instead of zig-zagging between district centres.
 */
export function smoothRoute(points, samplesPerSegment = 14) {
  if (points.length < 3) return points;
  const out = [];
  const padded = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i + 2 < padded.length; i++) {
    const p0 = padded[i - 1];
    const p1 = padded[i];
    const p2 = padded[i + 1];
    const p3 = padded[i + 2];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Reef rocks scattered in the channels: pure scenery the boats thread
 * between, placed deterministically so every crossing looks charted.
 */
export function reefsInView(rect) {
  const reefs = [];
  const cell = 620;
  const startX = Math.floor(rect.x / cell);
  const startY = Math.floor(rect.y / cell);
  const endX = Math.floor((rect.x + rect.w) / cell);
  const endY = Math.floor((rect.y + rect.h) / cell);
  for (let gx = startX; gx <= endX; gx++) {
    for (let gy = startY; gy <= endY; gy++) {
      const hash = hashPair(gx * 3 + 11, gy * 5 + 7);
      if (hash % 3 !== 0) continue;
      reefs.push({
        x: gx * cell + (hash % 380),
        y: gy * cell + ((hash >> 8) % 380),
        scale: 0.7 + (hash % 50) / 60,
        seed: hash,
      });
    }
  }
  return reefs;
}

/**
 * The nearest market landmark to a point among risen districts, for
 * "where do I sell this?" hints that respect the risen map.
 */
export function nearestMarket(catalog, risen, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const landmark of catalog.landmarks) {
    if (landmark.typeId !== "market") continue;
    if (!risen.has(landmark.districtId)) continue;
    const d = distance(x, y, landmark.x, landmark.y);
    if (d < bestDist) {
      bestDist = d;
      best = landmark;
    }
  }
  return best;
}
