// render.js — camera, sea, and the order the world is drawn in.
//
// Draw order is the story: sea first, bridges stitching it, districts
// (shallows, rising, risen), then everything alive on top, the golden
// route threading through, weather and night last. Everything outside
// the camera view is culled, so 48 districts cost no more than the
// handful on screen.

import {
  DISTRICT_W,
  DISTRICT_H,
  WORLD_W,
  WORLD_H,
  collectibleTypeById,
  vehicleTypeById,
} from "./catalog.js";
import { goldenRoute, smoothRoute, reefsInView, districtAt } from "./world.js";
import { riseProgress, activeQuest, questTargetPos, availableQuestsFrom } from "./state.js";
import { currentSeason, bridgesFlooded, darkness, nightLightRadius } from "./systems.js";
import {
  paintDistrict,
  paintBridge,
  paintLandmark,
  paintGuardian,
  paintCollectible,
  paintCharacter,
  paintVehicle,
  paintFestivalBunting,
} from "./painters.js";
import { clamp, lerp, hashPair } from "./rng.js";
import { paintAmbient, paintClouds, paintRainbow, paintShootingStars } from "./ambient.js";
import { paintFishing } from "./fishing.js";
import { paintSpeechBubble } from "./neighbours.js";
import { settingOn } from "./settings.js";

/** A camera: world-space centre plus zoom (1 = one world unit per pixel). */
export function createCamera() {
  return { x: WORLD_W / 2, y: WORLD_H / 2, zoom: 0.62 };
}

/** Ease the camera toward a target point (the player, usually). */
export function followCamera(camera, x, y, dt, zoom) {
  const k = 1 - Math.pow(0.0015, dt);
  camera.x = lerp(camera.x, x, k);
  camera.y = lerp(camera.y, y, k);
  if (zoom) camera.zoom = lerp(camera.zoom, zoom, k);
}

/** World-space rectangle currently visible. */
export function viewRect(camera, viewW, viewH) {
  const w = viewW / camera.zoom;
  const h = viewH / camera.zoom;
  return { x: camera.x - w / 2, y: camera.y - h / 2, w, h };
}

function inView(rect, x, y, margin = 140) {
  return (
    x > rect.x - margin && x < rect.x + rect.w + margin &&
    y > rect.y - margin && y < rect.y + rect.h + margin
  );
}

/**
 * Draw the whole world for one frame. The HUD is hud.js's job; this
 * function leaves the canvas in screen space when it returns.
 */
export function renderWorld(ctx, state, camera, viewW, viewH) {
  const season = currentSeason(state);
  paintSea(ctx, state, viewW, viewH);
  const rect = viewRect(camera, viewW, viewH);

  ctx.save();
  ctx.translate(viewW / 2, viewH / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  paintSeaDetails(ctx, state, rect);
  paintReefs(ctx, state, rect);
  paintBridges(ctx, state, rect);
  paintDistricts(ctx, state, rect, season.id);
  if (settingOn(state, "ambient")) paintAmbient(ctx, state, rect);
  if (settingOn(state, "route")) paintGoldenRoute(ctx, state);
  paintCollectibles(ctx, state, rect);
  paintLandmarks(ctx, state, rect);
  paintGuardians(ctx, state, rect);
  paintNeighbours(ctx, state, rect);
  paintVehicles(ctx, state, rect);
  paintGuardianRings(ctx, state);
  if (state.vehicleId === null) {
    paintCharacter(ctx, state.player.x, state.player.y, state.player.angle, {
      moving: state.player.moving,
      walkPhase: state.player.walkPhase,
      scale: 1.15,
    });
  }
  paintTargetBeacon(ctx, state);
  paintFishing(ctx, state);
  if (settingOn(state, "clouds")) paintClouds(ctx, state, rect);
  paintRainbow(ctx, state, rect);
  paintShootingStars(ctx, state, rect);
  ctx.restore();

  paintWeatherOverlay(ctx, state, viewW, viewH);
  paintNightOverlay(ctx, state, camera, viewW, viewH);
  if (season.tint) {
    ctx.fillStyle = season.tint;
    ctx.fillRect(0, 0, viewW, viewH);
  }
}

/** The sea: saturated teal gradient, the cover's clash colour. */
function paintSea(ctx, state, viewW, viewH) {
  const winter = currentSeason(state).id === "winter";
  const gradient = ctx.createLinearGradient(0, 0, 0, viewH);
  if (state.weather === "storm") {
    gradient.addColorStop(0, "#0b4f6c");
    gradient.addColorStop(1, "#07304a");
  } else if (winter) {
    gradient.addColorStop(0, "#7fd4e8");
    gradient.addColorStop(1, "#3aa7c9");
  } else {
    gradient.addColorStop(0, "#00b8c9");
    gradient.addColorStop(0.55, "#0090b8");
    gradient.addColorStop(1, "#006b9e");
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, viewW, viewH);
}

/** Wavelets, sparkles and (in winter) ice floes, tiled over the view. */
function paintSeaDetails(ctx, state, rect) {
  const winter = currentSeason(state).id === "winter";
  const cell = 190;
  const startX = Math.floor(rect.x / cell) * cell;
  const startY = Math.floor(rect.y / cell) * cell;
  ctx.save();
  ctx.lineCap = "round";
  for (let gx = startX; gx < rect.x + rect.w + cell; gx += cell) {
    for (let gy = startY; gy < rect.y + rect.h + cell; gy += cell) {
      const hash = hashPair(Math.floor(gx / cell), Math.floor(gy / cell));
      const ox = (hash % 90) - 45;
      const oy = ((hash >> 7) % 90) - 45;
      const drift = Math.sin(state.time * 0.9 + hash % 7) * 9;
      if (winter) {
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.beginPath();
        ctx.ellipse(gx + ox, gy + oy, 52 + (hash % 40), 20 + (hash % 14), (hash % 10) / 10, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.34)";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(gx + ox + drift, gy + oy, 26 + (hash % 22), Math.PI * 1.08, Math.PI * 1.72);
        ctx.stroke();
        ctx.strokeStyle = "rgba(190,245,255,0.5)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(gx + ox - drift, gy + oy + 34, 15 + (hash % 12), Math.PI * 1.1, Math.PI * 1.7);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/** Bridges between risen districts (flooded ones draw under storm water). */
function paintBridges(ctx, state, rect) {
  const flooded = bridgesFlooded(state);
  for (const bridge of state.catalog.bridges) {
    const aRisen = state.risen.has(bridge.a);
    const bRisen = state.risen.has(bridge.b);
    const stitching =
      state.rising &&
      ((aRisen && state.rising.districtId === bridge.b) ||
        (bRisen && state.rising.districtId === bridge.a));
    if (!aRisen && !bRisen) continue;
    if ((!aRisen || !bRisen) && !stitching) continue;
    const midX = (bridge.x1 + bridge.x2) / 2;
    const midY = (bridge.y1 + bridge.y2) / 2;
    if (!inView(rect, midX, midY, 700)) continue;
    if (stitching) {
      // The bridge stitches itself to the rising shore, half-built.
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.65 * state.rising.t;
      paintBridge(ctx, bridge, false, state.time);
      ctx.restore();
    } else {
      paintBridge(ctx, bridge, flooded, state.time);
    }
  }
}

/** Districts in rise order so a rising shore draws over its shallows. */
function paintDistricts(ctx, state, rect, seasonId) {
  for (const district of state.catalog.districts) {
    if (!inView(rect, district.cx, district.cy, DISTRICT_W * 0.75)) continue;
    const rise = riseProgress(state, district.id);
    paintDistrict(ctx, district, rise, seasonId, state.time);
    if (
      rise >= 1 && state.currentEvent &&
      state.currentEvent.kind === "festival" &&
      state.currentEvent.districtId === district.id
    ) {
      paintFestivalBunting(ctx, district, state.time);
    }
    if (rise >= 1 && cameraZoomLabelWanted(rect)) {
      paintDistrictName(ctx, district);
    }
  }
}

function cameraZoomLabelWanted(rect) {
  return rect.w < 3400;
}

/** District name plate over the plaza. */
function paintDistrictName(ctx, district) {
  ctx.save();
  ctx.font = "bold 34px system-ui, sans-serif";
  ctx.textAlign = "center";
  const width = ctx.measureText(district.name).width + 36;
  ctx.fillStyle = "rgba(8,47,73,0.72)";
  ctx.beginPath();
  ctx.roundRect(district.cx - width / 2, district.cy - DISTRICT_H / 2 + 26, width, 48, 24);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(district.name, district.cx, district.cy - DISTRICT_H / 2 + 51);
  ctx.restore();
}

/** The golden route to the active quest target, animated dashes. */
function paintGoldenRoute(ctx, state) {
  const quest = activeQuest(state);
  if (!quest) return;
  const target = questTargetPos(state, quest);
  const points = smoothRoute(goldenRoute(
    state.catalog, state.risen,
    state.player.x, state.player.y, target.x, target.y,
  ));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(255,170,0,0.35)";
  ctx.lineWidth = 17;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.strokeStyle = "#ffd23f";
  ctx.lineWidth = 8;
  ctx.setLineDash([30, 22]);
  ctx.lineDashOffset = -state.time * 130;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** A pillar of light over the quest target so it reads across the sea. */
function paintTargetBeacon(ctx, state) {
  const quest = activeQuest(state);
  if (!quest) return;
  const target = questTargetPos(state, quest);
  const pulse = 0.75 + 0.25 * Math.sin(state.time * 3.2);
  const gradient = ctx.createLinearGradient(target.x, target.y - 320, target.x, target.y);
  gradient.addColorStop(0, "rgba(255,210,63,0)");
  gradient.addColorStop(1, `rgba(255,210,63,${0.55 * pulse})`);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(target.x - 26, target.y);
  ctx.lineTo(target.x - 9, target.y - 320);
  ctx.lineTo(target.x + 9, target.y - 320);
  ctx.lineTo(target.x + 26, target.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(255,210,63,${pulse})`;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(target.x, target.y + 6, 44 + 8 * Math.sin(state.time * 3.2), 16, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function paintCollectibles(ctx, state, rect) {
  for (const item of state.catalog.collectibles) {
    if (state.collected.has(item.id)) continue;
    if (!state.risen.has(item.districtId)) continue;
    if (!inView(rect, item.x, item.y, 80)) continue;
    paintCollectible(ctx, item, collectibleTypeById(item.typeId), state.time);
  }
}

function paintLandmarks(ctx, state, rect) {
  const labelCandidates = [];
  for (const landmark of state.catalog.landmarks) {
    if (!state.risen.has(landmark.districtId)) continue;
    if (!inView(rect, landmark.x, landmark.y, 160)) continue;
    paintLandmark(ctx, landmark, state.time, state.discoveredLandmarks.has(landmark.id));
    const dx = landmark.x - state.player.x;
    const dy = landmark.y - state.player.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < 400 * 400) labelCandidates.push({ landmark, distSq });
  }
  // Name labels only for the nearest few, so towns stay readable.
  if (!settingOn(state, "labels")) return;
  labelCandidates.sort((a, b) => a.distSq - b.distSq);
  for (const { landmark } of labelCandidates.slice(0, 5)) {
    ctx.save();
    ctx.font = "bold 19px system-ui, sans-serif";
    ctx.textAlign = "center";
    const width = ctx.measureText(landmark.name).width + 22;
    ctx.fillStyle = "rgba(8,47,73,0.66)";
    ctx.beginPath();
    ctx.roundRect(landmark.x - width / 2, landmark.y + 24, width, 30, 15);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(landmark.name, landmark.x, landmark.y + 40);
    ctx.restore();
  }
}

function paintGuardians(ctx, state, rect) {
  for (const guardian of state.catalog.guardians) {
    if (!state.risen.has(guardian.districtId)) continue;
    if (!inView(rect, guardian.x, guardian.y, 200)) continue;
    paintGuardian(ctx, guardian, state.guardiansAwakened.has(guardian.id), state.time);
  }
}

/** Neighbours wandering their home streets, quest marks overhead. */
function paintNeighbours(ctx, state, rect) {
  const quest = activeQuest(state);
  for (const neighbour of state.catalog.neighbours) {
    if (!state.risen.has(neighbour.districtId)) continue;
    const runtime = state.neighbours[neighbour.id];
    if (!inView(rect, runtime.x, runtime.y, 120)) continue;
    let mark = null;
    if (quest && quest.targetNeighbourId === neighbour.id) mark = "?";
    else if (availableQuestsFrom(state, neighbour.id).length > 0) mark = "!";
    paintCharacter(ctx, runtime.x, runtime.y, runtime.angle, {
      coat: `hsl(${neighbour.hue} 78% 52%)`,
      hat: `hsl(${(neighbour.hue + 140) % 360} 70% 38%)`,
      moving: runtime.wait <= 0,
      walkPhase: state.time * 7 + neighbour.id,
      questMark: mark,
    });
    paintSpeechBubble(ctx, runtime);
  }
}

function paintVehicles(ctx, state, rect) {
  for (const vehicle of state.vehicles) {
    if (!inView(rect, vehicle.x, vehicle.y, 260)) continue;
    // Parked vehicles on unrisen shores stay hidden with their district,
    // unless the player is driving one there.
    if (!state.risen.has(vehicle.districtId) && state.vehicleId !== vehicle.id) continue;
    paintVehicle(
      ctx, vehicle, vehicleTypeById(vehicle.typeId), state.time,
      state.vehicleId === vehicle.id,
    );
  }
}

/** The guardian trial: next ring gold and pulsing, later rings ghosted. */
function paintGuardianRings(ctx, state) {
  const event = state.guardianEvent;
  if (!event) return;
  event.rings.forEach((ring, i) => {
    if (ring.taken) return;
    const isNext = i === event.nextRing;
    const pulse = isNext ? 1 + 0.14 * Math.sin(state.time * 5) : 1;
    ctx.save();
    ctx.translate(ring.x, ring.y - 46);
    ctx.strokeStyle = isNext ? "#ffd23f" : "rgba(255,255,255,0.45)";
    ctx.lineWidth = isNext ? 11 : 6;
    ctx.beginPath();
    ctx.arc(0, 0, 46 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = isNext ? "#ffd23f" : "rgba(255,255,255,0.7)";
    ctx.font = "bold 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), 0, 0);
    ctx.restore();
  });
}

/** Rain streaks, storm sheets, winter snowfall — screen space. */
function paintWeatherOverlay(ctx, state, viewW, viewH) {
  const winter = currentSeason(state).id === "winter";
  if (state.weather === "rain" || state.weather === "storm") {
    const drops = state.weather === "storm" ? 240 : 130;
    const slant = state.weather === "storm" ? 13 : 6;
    ctx.save();
    ctx.strokeStyle = "rgba(190,230,255,0.55)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < drops; i++) {
      const hash = hashPair(i, 77);
      const x = ((hash % 1400) + state.time * 130) % (viewW + 120) - 60;
      const y = ((hash >> 5) % 900 + state.time * 760) % (viewH + 80) - 40;
      ctx.moveTo(x, y);
      ctx.lineTo(x - slant, y + 26);
    }
    ctx.stroke();
    if (state.weather === "storm") {
      ctx.fillStyle = "rgba(10,30,60,0.20)";
      ctx.fillRect(0, 0, viewW, viewH);
    }
    ctx.restore();
  } else if (winter) {
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 110; i++) {
      const hash = hashPair(i, 31);
      const x = ((hash % 1400) + Math.sin(state.time + i) * 26) % viewW;
      const y = ((hash >> 5) % 900 + state.time * 62) % viewH;
      ctx.beginPath();
      ctx.arc(x, y, 2 + (hash % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Night: a blue veil with a lantern hole around the player. The dawn
 * lantern upgrade widens the hole; screenshot poses pin the clock to
 * morning so this never dims a cover.
 */
function paintNightOverlay(ctx, state, camera, viewW, viewH) {
  const dark = darkness(state);
  if (dark <= 0.02) return;
  const px = viewW / 2 + (state.player.x - camera.x) * camera.zoom;
  const py = viewH / 2 + (state.player.y - camera.y) * camera.zoom;
  const radius = nightLightRadius(state) * camera.zoom;
  const gradient = ctx.createRadialGradient(px, py, radius * 0.25, px, py, radius * 1.9);
  gradient.addColorStop(0, "rgba(8,16,52,0)");
  gradient.addColorStop(1, `rgba(8,16,52,${dark})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, viewW, viewH);
}

/** Clamp helper re-exported for HUD layout maths. */
export { clamp };

/** Reef rocks in the channels, foam lapping at their bases. */
function paintReefs(ctx, state, rect) {
  for (const reef of reefsInView(rect)) {
    const district = districtAt(state.catalog, reef.x, reef.y);
    if (district && state.risen.has(district.id)) continue;
    ctx.save();
    ctx.translate(reef.x, reef.y);
    ctx.scale(reef.scale, reef.scale);
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 10, 46 + Math.sin(state.time * 1.8 + reef.seed) * 5, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#64748b";
    ctx.beginPath();
    ctx.moveTo(-34, 12);
    ctx.lineTo(-14, -22);
    ctx.lineTo(8, -30);
    ctx.lineTo(30, -8);
    ctx.lineTo(36, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(8, -30);
    ctx.lineTo(12, -8);
    ctx.lineTo(-8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ff5da2";
    ctx.beginPath(); ctx.arc(-18, 2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(20, 4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
