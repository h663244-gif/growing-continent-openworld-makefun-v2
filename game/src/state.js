// state.js — one run of the game: player, progress, quests and saving.
//
// The catalog is the world as designed; the state is the world as this
// player has changed it: which districts have risen, which of the 960
// quests are done, what is in the cargo hold, how the factions feel.
// Completing a quest is the heart of the game, so it lives here:
// finish a job for a neighbour, and the next district in the rise order
// heaves itself out of the sea with foam, waterfalls and a new bridge.

import {
  buildCatalog,
  assertCounts,
  countCatalog,
  HOME_DISTRICT_ID,
  STARTING_RISEN,
  COLLECTIBLE_TYPES,
} from "./catalog.js";
import {
  addReputation,
  journalAdd,
  questCoinMultiplier,
  collectibleValueMultiplier,
  magnetRadius,
} from "./systems.js";
import { distance, clamp } from "./rng.js";
import { riseJournalDetail } from "./lore.js";

const SAVE_KEY = "growing-continent-openworld-v2";

/** Seconds a district takes to rise, foam to first dry street. */
export const RISE_SECONDS = 4.2;

/**
 * Create a fresh run. The home district and its five nearest neighbours
 * start risen so the first minutes already roam; the other 42 districts
 * wait under the shallows for quests to wake them.
 */
export function createState() {
  const catalog = buildCatalog();
  assertCounts(catalog);
  const risen = new Set(catalog.riseOrder.slice(0, STARTING_RISEN));
  const home = catalog.districts[HOME_DISTRICT_ID];
  const state = {
    catalog,
    risen,
    rising: null, // {districtId, t} while a district heaves out of the sea
    pendingRises: 0,
    player: {
      x: home.cx,
      y: home.cy + 60,
      angle: -Math.PI / 2,
      moving: false,
      walkPhase: 0,
    },
    vehicleId: null,
    vehicles: catalog.vehicles.map((v) => ({ ...v })),
    neighbours: catalog.neighbours.map((n) => ({
      x: n.homeX,
      y: n.homeY,
      tx: n.homeX,
      ty: n.homeY,
      wait: (n.id % 7) * 0.6,
      angle: 0,
    })),
    activeQuestId: null,
    completedQuests: new Set(),
    coins: 60,
    materials: {},
    collected: new Set(),
    rep: { tidewardens: 0, emberguild: 0, cartographers: 0, bloomkeepers: 0 },
    upgrades: {},
    cargo: {},
    journal: [],
    journalKeys: new Set(),
    photos: [],
    discoveredLandmarks: new Set(),
    guardiansAwakened: new Set(),
    guardianEvent: null,
    achievements: new Set(),
    fishing: null,
    currentEvent: null,
    eventTimer: 45,
    eventCount: 0,
    settings: { clouds: true, ambient: true, labels: true, minimap: true, route: true },
    photoSubjects: new Set(),
    lastDistrictId: null,
    time: 40, // start mid-morning
    seasonIndex: 1, // summer: long light for first impressions
    seasonT: 30,
    weather: "clear",
    weatherIndex: 0,
    weatherT: 95,
    panel: null, // null | map | journal | craft | trade | help
    panelIndex: 0,
    banner: null, // {text, t}
    toasts: [], // [{text, t}]
    paused: false,
    muted: false,
    shotMode: null,
    coverOverlay: false,
    stats: {
      questsDone: 0,
      districtsRisen: STARTING_RISEN,
      photosTaken: 0,
      tradesDone: 0,
      craftsDone: 0,
      guardiansDone: 0,
      collectiblesTaken: 0,
      fishCaught: 0,
    },
  };
  return state;
}

/** The active quest object, or null. */
export function activeQuest(state) {
  return state.activeQuestId === null
    ? null
    : state.catalog.quests[state.activeQuestId];
}

/** World position a quest wants the player to reach. */
export function questTargetPos(state, quest) {
  if (quest.targetNeighbourId !== null) {
    const runtime = state.neighbours[quest.targetNeighbourId];
    return { x: runtime.x, y: runtime.y };
  }
  const landmark = state.catalog.landmarks[quest.targetLandmarkId];
  return { x: landmark.x, y: landmark.y };
}

/** Quests a neighbour can offer right now (district risen, not done). */
export function availableQuestsFrom(state, neighbourId) {
  return state.catalog.quests.filter(
    (q) =>
      q.giverId === neighbourId &&
      !state.completedQuests.has(q.id) &&
      q.id !== state.activeQuestId &&
      state.risen.has(q.districtId),
  );
}

/** Accept a quest from its giver. One active quest at a time. */
export function acceptQuest(state, questId) {
  const quest = state.catalog.quests[questId];
  state.activeQuestId = questId;
  return [
    { type: "accept", text: `Quest accepted: ${quest.title}` },
    { type: "toast", text: quest.detail },
  ];
}

/**
 * Complete the active quest: pay coins and reputation, then grow the
 * continent. This is the one-sentence mechanic — every quest finished
 * raises the next district — so it is deliberately generous and loud.
 */
export function completeActiveQuest(state) {
  const quest = activeQuest(state);
  if (!quest) return [];
  const events = [];
  state.completedQuests.add(quest.id);
  state.activeQuestId = null;
  state.stats.questsDone++;
  const coins = Math.round(
    quest.rewardCoins * questCoinMultiplier(state) *
      (state.currentEvent && state.currentEvent.kind === "festival" &&
        state.currentEvent.districtId === quest.districtId ? 1.5 : 1),
  );
  state.coins += coins;
  events.push({
    type: "complete",
    text: `Quest complete! +${coins} coins — ${quest.title}`,
  });
  events.push(...addReputation(state, quest.factionId, quest.rewardRep));
  events.push(...queueDistrictRise(state));
  return events;
}

/**
 * Queue the next unrisen district to rise. If one is already heaving out
 * of the sea, the queue remembers — fast questing never loses a shore.
 */
export function queueDistrictRise(state) {
  const nextId = state.catalog.riseOrder.find(
    (id) => !state.risen.has(id) && (!state.rising || state.rising.districtId !== id),
  );
  if (nextId === undefined) {
    return [{ type: "banner", text: "The whole continent has risen — 48 of 48 districts!" }];
  }
  if (state.rising) {
    state.pendingRises++;
    return [{ type: "toast", text: "Another shore stirs beneath the waves…" }];
  }
  state.rising = { districtId: nextId, t: 0 };
  const district = state.catalog.districts[nextId];
  return [{
    type: "rise-start",
    text: `${district.name} is rising from the sea!`,
  }];
}

/**
 * Advance a rising district. At the end of the animation the district
 * joins the risen set, its bridge stitches to its neighbours, and the
 * journal records the new shore.
 */
export function updateRising(state, dt) {
  if (!state.rising) return [];
  state.rising.t += dt / RISE_SECONDS;
  if (state.rising.t < 1) return [];
  const district = state.catalog.districts[state.rising.districtId];
  state.risen.add(district.id);
  state.stats.districtsRisen = state.risen.size;
  state.rising = null;
  const events = [
    {
      type: "rise-done",
      text: `🌍 ${district.name} has risen! ${state.risen.size}/48 districts — new quests, markets and guardians await.`,
    },
    ...journalAdd(
      state,
      "district",
      `${district.name} rises`,
      riseJournalDetail(district, state.risen.size),
    ),
  ];
  if (state.pendingRises > 0) {
    state.pendingRises--;
    events.push(...queueDistrictRise(state));
  }
  return events;
}

/** 0..1 rise progress of a district (1 = fully risen, 0 = still drowned). */
export function riseProgress(state, districtId) {
  if (state.risen.has(districtId)) return 1;
  if (state.rising && state.rising.districtId === districtId) {
    return clamp(state.rising.t, 0, 1);
  }
  return 0;
}

// ------------------------------------------------------------- interactions

/**
 * What pressing E would do right now, nearest first: finish the active
 * quest at its target, take a quest from a neighbour, wake a guardian,
 * or open a market. The HUD shows the label; main.js executes the kind.
 */
export function findInteract(state) {
  const { x, y } = state.player;
  const quest = activeQuest(state);
  if (quest) {
    const target = questTargetPos(state, quest);
    if (distance(x, y, target.x, target.y) < 86) {
      return { kind: "complete-quest", label: `E — Finish: ${quest.title}`, quest };
    }
  }
  let best = null;
  let bestDist = 92;
  for (const neighbour of state.catalog.neighbours) {
    if (!state.risen.has(neighbour.districtId)) continue;
    const runtime = state.neighbours[neighbour.id];
    const d = distance(x, y, runtime.x, runtime.y);
    if (d >= bestDist) continue;
    const offers = availableQuestsFrom(state, neighbour.id);
    if (offers.length === 0) continue;
    bestDist = d;
    best = {
      kind: "accept-quest",
      label: `E — ${neighbour.name} (${neighbour.role}): “${offers[0].title}”`,
      quest: offers[0],
      neighbour,
    };
  }
  if (best) return best;
  for (const guardian of state.catalog.guardians) {
    if (!state.risen.has(guardian.districtId)) continue;
    if (state.guardiansAwakened.has(guardian.id)) continue;
    if (state.guardianEvent) continue;
    if (distance(x, y, guardian.x, guardian.y) < 96) {
      return {
        kind: "guardian",
        label: `E — Wake the ${guardian.name} (${guardian.rings} rings)`,
        guardian,
      };
    }
  }
  for (const landmark of state.catalog.landmarks) {
    if (landmark.typeId !== "market") continue;
    if (!state.risen.has(landmark.districtId)) continue;
    if (distance(x, y, landmark.x, landmark.y) < 104) {
      return {
        kind: "market",
        label: `E — Trade at ${landmark.name} (T)`,
        landmark,
      };
    }
  }
  // No quest, guardian or market in reach: neighbours still talk.
  let talkBest = null;
  let talkDist = 92;
  for (const neighbour of state.catalog.neighbours) {
    if (!state.risen.has(neighbour.districtId)) continue;
    const runtime = state.neighbours[neighbour.id];
    const d = distance(x, y, runtime.x, runtime.y);
    if (d < talkDist) {
      talkDist = d;
      talkBest = {
        kind: "talk",
        label: `E — Talk to ${neighbour.name} (${neighbour.role})`,
        neighbour,
      };
    }
  }
  if (talkBest) return talkBest;
  return null;
}

/** Nearest vehicle the player could enter with F, within reach. */
export function findVehicle(state) {
  let best = null;
  let bestDist = 110;
  for (const vehicle of state.vehicles) {
    const d = distance(state.player.x, state.player.y, vehicle.x, vehicle.y);
    if (d < bestDist) {
      bestDist = d;
      best = vehicle;
    }
  }
  return best;
}

// -------------------------------------------------------------- collectibles

/**
 * Pick up collectibles near the player (magnet radius applies). Each is
 * a crafting material and a few coins of value; autumn and the
 * Bloomkeepers make the same shell worth more.
 */
export function collectNearby(state) {
  const events = [];
  const radius = magnetRadius(state);
  for (const item of state.catalog.collectibles) {
    if (state.collected.has(item.id)) continue;
    if (!state.risen.has(item.districtId)) continue;
    const dx = item.x - state.player.x;
    const dy = item.y - state.player.y;
    if (dx * dx + dy * dy > radius * radius) continue;
    state.collected.add(item.id);
    state.materials[item.typeId] = (state.materials[item.typeId] || 0) + 1;
    state.stats.collectiblesTaken++;
    const type = COLLECTIBLE_TYPES.find((t) => t.id === item.typeId);
    const value = Math.round(3 * collectibleValueMultiplier(state));
    state.coins += value;
    events.push({
      type: "collect",
      text: `${type.glyph} ${type.name} (+${value} coins) — ${state.stats.collectiblesTaken}/720`,
    });
  }
  return events;
}

/**
 * Landmark discovery: walking close to a landmark for the first time
 * writes it into the journal (1,440 to find) and pays Cartographer coin.
 */
export function discoverNearbyLandmarks(state) {
  const events = [];
  for (const landmark of state.catalog.landmarks) {
    if (state.discoveredLandmarks.has(landmark.id)) continue;
    if (!state.risen.has(landmark.districtId)) continue;
    const dx = landmark.x - state.player.x;
    const dy = landmark.y - state.player.y;
    if (dx * dx + dy * dy > 130 * 130) continue;
    state.discoveredLandmarks.add(landmark.id);
    const district = state.catalog.districts[landmark.districtId];
    events.push(
      ...journalAdd(
        state,
        "landmark",
        landmark.name,
        `${district.name} — landmark ${state.discoveredLandmarks.size} of 1,440 discovered.`,
      ),
    );
  }
  return events;
}

// -------------------------------------------------------------------- saving

/** Serialise the run (Sets become arrays) for localStorage. */
export function saveState(state) {
  try {
    const data = {
      risen: [...state.risen],
      completedQuests: [...state.completedQuests],
      collected: [...state.collected],
      discoveredLandmarks: [...state.discoveredLandmarks],
      guardiansAwakened: [...state.guardiansAwakened],
      achievements: [...state.achievements],
      settings: state.settings,
      photoSubjects: [...(state.photoSubjects || [])],
      coins: state.coins,
      materials: state.materials,
      rep: state.rep,
      upgrades: state.upgrades,
      cargo: state.cargo,
      journal: state.journal,
      journalKeys: [...state.journalKeys],
      photos: state.photos,
      stats: state.stats,
      seasonIndex: state.seasonIndex,
      player: { x: state.player.x, y: state.player.y },
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** Load a saved run into a fresh state. Returns false when none exists. */
export function loadState(state) {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    state.risen = new Set(data.risen);
    state.completedQuests = new Set(data.completedQuests);
    state.collected = new Set(data.collected);
    state.discoveredLandmarks = new Set(data.discoveredLandmarks);
    state.guardiansAwakened = new Set(data.guardiansAwakened);
    state.achievements = new Set(data.achievements || []);
    if (data.settings) state.settings = { ...state.settings, ...data.settings };
    state.photoSubjects = new Set(data.photoSubjects || []);
    state.coins = data.coins;
    state.materials = data.materials || {};
    state.rep = data.rep || state.rep;
    state.upgrades = data.upgrades || {};
    state.cargo = data.cargo || {};
    state.journal = data.journal || [];
    state.journalKeys = new Set(data.journalKeys || []);
    state.photos = data.photos || [];
    state.stats = { ...state.stats, ...data.stats };
    state.seasonIndex = data.seasonIndex || 1;
    if (data.player) {
      state.player.x = data.player.x;
      state.player.y = data.player.y;
    }
    return true;
  } catch {
    return false;
  }
}

/** Wipe the save (the R key on the help panel). */
export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Storage unavailable (private mode): nothing to clear.
  }
}

// ------------------------------------------------------------------ summary

/** Compact run summary for play-tests, the HUD footer and debugging. */
export function summarise(state) {
  const quest = activeQuest(state);
  return {
    risen: state.risen.size,
    rising: state.rising ? state.rising.districtId : null,
    coins: state.coins,
    activeQuest: quest ? quest.title : null,
    questsDone: state.stats.questsDone,
    collectibles: state.stats.collectiblesTaken,
    landmarksFound: state.discoveredLandmarks.size,
    guardians: state.stats.guardiansDone,
    photos: state.stats.photosTaken,
    crafts: state.stats.craftsDone,
    trades: state.stats.tradesDone,
    vehicle: state.vehicleId,
    panel: state.panel,
    season: state.seasonIndex,
    weather: state.weather,
    player: [Math.round(state.player.x), Math.round(state.player.y)],
  };
}

/** The counted world, for the cover numbers and verification. */
export function counts(state) {
  return countCatalog(state.catalog);
}

/**
 * Abandon the active quest (Q): the giver keeps the job on offer, no
 * penalty — the continent is patient, and a better quest may call.
 */
export function abandonActiveQuest(state) {
  const quest = activeQuest(state);
  if (!quest) return [{ type: "toast", text: "No active quest to abandon." }];
  state.activeQuestId = null;
  return [{
    type: "toast",
    text: `Quest set aside: ${quest.title}. It will wait with its giver.`,
  }];
}

/** Quest completion percentage for one district (map panel flavour). */
export function districtQuestProgress(state, districtId) {
  const total = state.catalog.quests.filter((q) => q.districtId === districtId).length;
  const done = state.catalog.quests.filter(
    (q) => q.districtId === districtId && state.completedQuests.has(q.id),
  ).length;
  return { done, total, fraction: total === 0 ? 0 : done / total };
}

/** Overall completion across every counted system, 0..1. */
export function overallCompletion(state) {
  const parts = [
    state.risen.size / 48,
    state.stats.questsDone / 960,
    state.discoveredLandmarks.size / 1440,
    state.stats.collectiblesTaken / 720,
    state.stats.guardiansDone / 48,
  ];
  return parts.reduce((sum, part) => sum + part, 0) / parts.length;
}
