// main.js — boot, the frame loop, movement and key actions.
//
// One requestAnimationFrame loop: drain tapped keys, advance the clocks
// (seasons, weather, rising districts, guardian trials), move the player
// or their vehicle through the terrain rules, wander the neighbours,
// pick up collectibles, discover landmarks, then render world + HUD.
// Events from the rules layer become banners, toasts and sounds here.

import { vehicleTypeById, RECIPES, TRADE_GOODS } from "./catalog.js";
import { terrainAt, canStand, terrainSpeedFactor, districtAt } from "./world.js";
import {
  createState,
  acceptQuest,
  completeActiveQuest,
  abandonActiveQuest,
  updateRising,
  findInteract,
  findVehicle,
  collectNearby,
  discoverNearbyLandmarks,
  saveState,
  loadState,
  clearSave,
  summarise,
  counts,
} from "./state.js";
import {
  advanceSeason,
  advanceWeather,
  bridgesFlooded,
  playerWalkSpeed,
  vehicleSpeed,
  canSwim,
  updateGuardianTrial,
  startGuardianTrial,
  takePhoto,
  craft,
  buyGood,
  sellGood,
} from "./systems.js";
import { createCamera, followCamera, renderWorld } from "./render.js";
import { renderHud } from "./hud.js";
import { initInput, movementVector, drainTaps } from "./input.js";
import { ensureAudio, setMuted, isMuted, startMusic, startWaves, soundForEvent, soundVehicle, soundBump, soundUi } from "./audio.js";
import { applyShotPose } from "./shots.js";
import { checkAchievements } from "./achievements.js";
import { castOrStrike, updateFishing } from "./fishing.js";
import { talkLine, questHintLine, neighbourBackstory } from "./dialogue.js";
import { updateEvents } from "./events.js";
import { updateNeighbourLife } from "./neighbours.js";
import { SETTING_DEFS, toggleSetting } from "./settings.js";
import { districtLore } from "./lore.js";
import { checkDailyChallenge } from "./challenges.js";
import { clamp, distance } from "./rng.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const VIEW_W = 1280;
const VIEW_H = 720;

const state = createState();
const camera = createCamera();
const params = new URLSearchParams(location.search);
const shotPose = params.get("shot");

if (shotPose) {
  applyShotPose(state, camera, shotPose);
} else {
  loadState(state);
  camera.x = state.player.x;
  camera.y = state.player.y;
  camera.zoom = 0.72;
}

initInput(canvas);
canvas.addEventListener("pointerdown", () => {
  ensureAudio();
  startMusic(state);
  startWaves();
});
window.addEventListener("keydown", () => {
  ensureAudio();
  startMusic(state);
  startWaves();
}, { once: true });

/** Route rule events to banner/toast/audio. */
function emit(events) {
  for (const event of events) {
    soundForEvent(event, state);
    if (event.type === "banner" || event.type === "rise-start" || event.type === "complete") {
      state.banner = { text: event.text, t: 4.6 };
    } else if (event.text) {
      state.toasts.push({ text: event.text, t: 4.2 });
      if (state.toasts.length > 5) state.toasts.shift();
    }
  }
}

function toast(text) {
  emit([{ type: "toast", text }]);
}

/** Current district id for trade (nearest risen if at sea). */
function currentDistrictId() {
  const district = districtAt(state.catalog, state.player.x, state.player.y);
  if (district) return district.id;
  let best = 0;
  let bestDist = Infinity;
  for (const d of state.catalog.districts) {
    if (!state.risen.has(d.id)) continue;
    const dist = distance(state.player.x, state.player.y, d.cx, d.cy);
    if (dist < bestDist) {
      bestDist = dist;
      best = d.id;
    }
  }
  return best;
}

/** Take a journal photo naming the nearest landmark. */
function doPhoto() {
  const district = state.catalog.districts[currentDistrictId()];
  let nearest = null;
  let bestDist = Infinity;
  for (const landmark of state.catalog.landmarks) {
    if (!state.risen.has(landmark.districtId)) continue;
    const dist = distance(state.player.x, state.player.y, landmark.x, landmark.y);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = landmark;
    }
  }
  emit(takePhoto(state, district.name, nearest ? nearest.name : "the open sea", nearest ? nearest.typeId : null));
}

/** E key: whatever findInteract promised. */
function doInteract() {
  const interact = findInteract(state);
  if (!interact) {
    toast("Nothing here — find a gold ! neighbour, a shrine or a market.");
    return;
  }
  if (interact.kind === "accept-quest") emit(acceptQuest(state, interact.quest.id));
  else if (interact.kind === "complete-quest") emit(completeActiveQuest(state));
  else if (interact.kind === "guardian") emit(startGuardianTrial(state, interact.guardian));
  else if (interact.kind === "talk") {
    const quest = state.activeQuestId !== null
      ? state.catalog.quests[state.activeQuestId]
      : null;
    if (quest && Math.random() < 0.55) {
      toast(questHintLine(state, interact.neighbour, quest.title));
    } else if (Math.random() < 0.3) {
      toast(neighbourBackstory(interact.neighbour));
    } else {
      toast(talkLine(state, interact.neighbour));
    }
  }
  else if (interact.kind === "market") {
    state.panel = "trade";
    state.panelIndex = 0;
    soundUi(true);
  }
}

/** F key: enter the nearest vehicle, or step out of the current one. */
function doVehicle() {
  if (state.vehicleId !== null) {
    const vehicle = state.vehicles[state.vehicleId];
    const type = vehicleTypeById(vehicle.typeId);
    // Find a footing beside the vehicle.
    const offsets = [[64, 0], [-64, 0], [0, 64], [0, -64], [48, 48], [-48, 48], [48, -48], [-48, -48]];
    for (const [ox, oy] of offsets) {
      const x = vehicle.x + ox;
      const y = vehicle.y + oy;
      const terrain = terrainAt(state.catalog, state.risen, x, y, seasonId());
      if (canStand(terrain.kind, "foot", { bridgesFlooded: bridgesFlooded(state), canSwim: canSwim(state) })) {
        state.player.x = x;
        state.player.y = y;
        state.vehicleId = null;
        toast(`Stepped out of the ${type.name}.`);
        soundVehicle(type.id);
        return;
      }
    }
    toast("No shore to step onto — sail closer to land first.");
    soundBump();
    return;
  }
  const vehicle = findVehicle(state);
  if (!vehicle) {
    toast("No vehicle in reach — scooters, boats, balloons and trains park by towns.");
    return;
  }
  const type = vehicleTypeById(vehicle.typeId);
  state.vehicleId = vehicle.id;
  state.player.x = vehicle.x;
  state.player.y = vehicle.y;
  toast(`Riding the ${type.name} — ${type.blurb} F to step out.`);
  soundVehicle(type.id);
}

function seasonId() {
  return ["spring", "summer", "autumn", "winter"][state.seasonIndex % 4];
}

function togglePanel(panel) {
  state.panel = state.panel === panel ? null : panel;
  state.panelIndex = 0;
  soundUi(state.panel !== null);
}

/** Handle one tapped key code. */
function handleTap(code) {
  if (code === "Space") {
    state.paused = !state.paused;
    return;
  }
  if (state.paused) return;
  if (code === "KeyN") {
    setMuted(!isMuted());
    toast(isMuted() ? "Sound off." : "Sound on.");
    return;
  }
  if (code === "Escape") {
    state.panel = null;
    return;
  }
  if (code === "KeyM" || code === "Tab") return togglePanel("map");
  if (code === "KeyJ") return togglePanel("journal");
  if (code === "KeyC") return togglePanel("craft");
  if (code === "KeyT") return togglePanel("trade");
  if (code === "KeyH") return togglePanel("help");
  if (code === "KeyO") return togglePanel("settings");
  if (code === "KeyY") return togglePanel("guide");
  if (state.panel === "guide") {
    if (code === "ArrowRight" || code === "KeyD") state.panelIndex++;
    else if (code === "ArrowLeft" || code === "KeyA") {
      state.panelIndex = Math.max(0, state.panelIndex - 1);
    }
    return;
  }
  if (state.panel === "settings") {
    if (code === "ArrowUp" || code === "KeyW") {
      state.panelIndex = (state.panelIndex + SETTING_DEFS.length - 1) % SETTING_DEFS.length;
    } else if (code === "ArrowDown" || code === "KeyS") {
      state.panelIndex = (state.panelIndex + 1) % SETTING_DEFS.length;
    } else if (code === "Enter") {
      emit(toggleSetting(state, SETTING_DEFS[state.panelIndex].id));
    }
    return;
  }
  if (state.panel === "craft") {
    if (code === "ArrowUp" || code === "KeyW") {
      state.panelIndex = (state.panelIndex + RECIPES.length - 1) % RECIPES.length;
    } else if (code === "ArrowDown" || code === "KeyS") {
      state.panelIndex = (state.panelIndex + 1) % RECIPES.length;
    } else if (code === "Enter") {
      emit(craft(state, RECIPES[state.panelIndex].id));
    }
    return;
  }
  if (state.panel === "trade") {
    if (code === "ArrowUp" || code === "KeyW") {
      state.panelIndex = (state.panelIndex + TRADE_GOODS.length - 1) % TRADE_GOODS.length;
    } else if (code === "ArrowDown" || code === "KeyS") {
      state.panelIndex = (state.panelIndex + 1) % TRADE_GOODS.length;
    } else if (code === "KeyB") {
      emit(buyGood(state, currentDistrictId(), TRADE_GOODS[state.panelIndex].id));
    } else if (code === "KeyV") {
      emit(sellGood(state, currentDistrictId(), TRADE_GOODS[state.panelIndex].id));
    }
    return;
  }
  if (state.panel) {
    if (code === "KeyR" && state.panel === "help") {
      clearSave();
      toast("Save cleared — reload for a fresh continent.");
    }
    return;
  }
  if (code === "KeyE") doInteract();
  else if (code === "KeyF") doVehicle();
  else if (code === "KeyP") doPhoto();
  else if (code === "KeyG") emit(castOrStrike(state));
  else if (code === "KeyQ") emit(abandonActiveQuest(state));
}

/**
 * Move the player (or vehicle) by the input vector through the terrain
 * rules, axis by axis so shores slide instead of sticking.
 */
function updateMovement(dt) {
  const move = movementVector();
  const vehicle = state.vehicleId !== null ? state.vehicles[state.vehicleId] : null;
  const type = vehicle ? vehicleTypeById(vehicle.typeId) : null;
  const moverClass = vehicle ? type.terrain : "foot";
  let speed = vehicle ? vehicleSpeed(state, type) : playerWalkSpeed(state);
  if (!vehicle && move.sprint) speed *= 1.55;
  const here = terrainAt(state.catalog, state.risen, state.player.x, state.player.y, seasonId());
  speed *= terrainSpeedFactor(here.kind, moverClass);

  state.player.moving = move.x !== 0 || move.y !== 0;
  if (!state.player.moving) return;
  state.player.angle = Math.atan2(move.y, move.x);
  state.player.walkPhase += dt * (vehicle ? 4 : 11);

  const options = { bridgesFlooded: bridgesFlooded(state), canSwim: canSwim(state) };
  const tryMove = (nx, ny) => {
    const terrain = terrainAt(state.catalog, state.risen, nx, ny, seasonId());
    return canStand(terrain.kind, moverClass, options);
  };
  const dx = move.x * speed * dt;
  const dy = move.y * speed * dt;
  let blocked = false;
  if (tryMove(state.player.x + dx, state.player.y)) state.player.x += dx;
  else blocked = true;
  if (tryMove(state.player.x, state.player.y + dy)) state.player.y += dy;
  else blocked = true;
  state.player.x = clamp(state.player.x, 60, 10300);
  state.player.y = clamp(state.player.y, 60, 6100);
  if (blocked && Math.random() < 0.02) soundBump();
  if (vehicle) {
    vehicle.x = state.player.x;
    vehicle.y = state.player.y;
    if (type.id !== "balloon") vehicle.angle = state.player.angle;
  }
}

/** Neighbours live their day: markets, landmarks, home at dusk. */
function updateNeighbours(dt) {
  updateNeighbourLife(state, dt);
}

let saveTimer = 0;
let achievementTimer = 0;
let lastTimestamp = performance.now();
let firstFrame = true;

function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  if (!state.paused) {
    for (const code of drainTaps()) handleTap(code);
    if (!state.shotMode) {
      state.time += dt;
      emit(advanceSeason(state, dt));
      emit(advanceWeather(state, dt));
      emit(updateRising(state, dt));
      emit(updateGuardianTrial(state, dt));
      emit(updateFishing(state, dt));
      emit(updateEvents(state, dt));
      achievementTimer += dt;
      if (achievementTimer > 0.6) {
        achievementTimer = 0;
        emit(checkAchievements(state));
        emit(checkDailyChallenge(state));
      }
      if (!state.panel) updateMovement(dt);
      updateNeighbours(dt);
      emit(collectNearby(state));
      emit(discoverNearbyLandmarks(state));
      // District entry card: name, motto and what the shore is known for.
      const hereDistrict = districtAt(state.catalog, state.player.x, state.player.y);
      if (hereDistrict && state.risen.has(hereDistrict.id) && hereDistrict.id !== state.lastDistrictId) {
        const firstEntry = state.lastDistrictId !== null;
        state.lastDistrictId = hereDistrict.id;
        if (firstEntry) {
          const lore = districtLore(hereDistrict);
          toast(`📍 ${hereDistrict.name} — “${lore.motto}” Known for ${lore.knownFor}.`);
        }
      }
      const zoom = state.vehicleId !== null ? 0.6 : 0.72;
      followCamera(camera, state.player.x, state.player.y, dt, zoom);
      saveTimer += dt;
      if (saveTimer > 10) {
        saveTimer = 0;
        saveState(state);
      }
    } else {
      // Screenshot poses: gentle life (foam, flags) but frozen rules.
      state.time += dt * 0.35;
      if (state.rising) state.rising.t = Math.min(0.8, state.rising.t + dt * 0.012);
    }
    if (state.banner) {
      state.banner.t -= dt;
      if (state.banner.t <= 0) state.banner = null;
    }
    for (const toastItem of state.toasts) toastItem.t -= dt;
    state.toasts = state.toasts.filter((t) => t.t > 0);
  } else {
    drainTaps().forEach((code) => {
      if (code === "Space") state.paused = false;
    });
  }

  renderWorld(ctx, state, camera, VIEW_W, VIEW_H);
  renderHud(ctx, state, VIEW_W, VIEW_H);
  if (firstFrame) {
    firstFrame = false;
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Hooks for scripted play-tests and verification (not used by players).
window.__game = {
  state,
  camera,
  catalog: state.catalog,
  counts: () => counts(state),
  summary: () => summarise(state),
  teleport: (x, y) => {
    state.player.x = x;
    state.player.y = y;
    camera.x = x;
    camera.y = y;
  },
};
