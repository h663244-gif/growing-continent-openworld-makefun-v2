// ambient.js — the living wallpaper: birds, clouds, boats, fish, fireflies.
//
// None of this affects rules; all of it makes the continent feel
// inhabited between quests. Everything is a pure function of time and
// position (no stored state), so screenshots stay deterministic and the
// save file stays small. Clouds cast soft shadows that drift over the
// towns; gulls circle the channels; ambient sailboats work the trade
// routes you are not currently sailing.

import { WORLD_W, WORLD_H } from "./catalog.js";
import { hashPair, clamp } from "./rng.js";
import { darkness } from "./systems.js";

/**
 * Draw ambient life inside the camera view. Called by render.js after
 * districts and before characters for boats/fish, and again (clouds
 * only) above everything via paintClouds.
 */
export function paintAmbient(ctx, state, rect) {
  paintAmbientBoats(ctx, state, rect);
  paintFishJumps(ctx, state, rect);
  paintBirds(ctx, state, rect);
  if (darkness(state) > 0.25) paintFireflies(ctx, state, rect);
}

/** Sailboats working the channels on slow deterministic loops. */
function paintAmbientBoats(ctx, state, rect) {
  const boats = 26;
  for (let i = 0; i < boats; i++) {
    const hash = hashPair(i, 913);
    const laneY = (hash % Math.floor(WORLD_H - 600)) + 300;
    const speed = 26 + (hash % 30);
    const direction = i % 2 === 0 ? 1 : -1;
    const span = WORLD_W + 800;
    let x = ((hash * 7 + state.time * speed * direction) % span + span) % span - 400;
    const y = laneY + Math.sin(state.time * 0.5 + i * 2.1) * 26;
    if (x < rect.x - 160 || x > rect.x + rect.w + 160) continue;
    if (y < rect.y - 160 || y > rect.y + rect.h + 160) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(direction, 1);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 8, 44, 13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#92400e";
    ctx.beginPath();
    ctx.moveTo(-34, -8);
    ctx.lineTo(38, 2);
    ctx.lineTo(-34, 12);
    ctx.lineTo(-24, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#7c4a21";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -46);
    ctx.stroke();
    const sailColours = ["#ffffff", "#ffd9ec", "#dbeafe", "#fef3c7"];
    ctx.fillStyle = sailColours[i % sailColours.length];
    ctx.beginPath();
    ctx.moveTo(4, -44);
    ctx.lineTo(4, -4);
    ctx.lineTo(32, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** Fish arcing out of the channels with a splash ring. */
function paintFishJumps(ctx, state, rect) {
  const fish = 34;
  for (let i = 0; i < fish; i++) {
    const hash = hashPair(i, 517);
    const cycle = 7 + (hash % 5);
    const phase = ((state.time + hash % 13) % cycle) / cycle;
    if (phase > 0.16) continue;
    const t = phase / 0.16;
    const baseX = (hash * 13) % WORLD_W;
    const baseY = (hash * 29) % WORLD_H;
    const x = baseX + t * 70 - 35;
    const y = baseY - Math.sin(t * Math.PI) * 44;
    if (x < rect.x - 80 || x > rect.x + rect.w + 80) continue;
    if (y < rect.y - 80 || y > rect.y + rect.h + 80) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((t - 0.5) * 1.5);
    ctx.fillStyle = "#38e1ff";
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(-26, -8);
    ctx.lineTo(-26, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#08304a";
    ctx.beginPath();
    ctx.arc(9, -2, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - t)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(baseX - 35, baseY + 4, 12 + t * 26, 5 + t * 9, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Gull flocks circling over the sea, wings flapping. */
function paintBirds(ctx, state, rect) {
  const flocks = 9;
  for (let f = 0; f < flocks; f++) {
    const hash = hashPair(f, 271);
    const centreX = ((hash * 11 + state.time * (18 + (hash % 16))) % (WORLD_W + 600)) - 300;
    const centreY = 320 + (hash % Math.max(1, Math.floor(WORLD_H - 640)))
      + Math.sin(state.time * 0.34 + f) * 70;
    if (centreX < rect.x - 320 || centreX > rect.x + rect.w + 320) continue;
    if (centreY < rect.y - 320 || centreY > rect.y + rect.h + 320) continue;
    for (let b = 0; b < 6; b++) {
      const offsetX = (b % 3) * 44 - 44 + Math.sin(state.time + b) * 6;
      const offsetY = Math.floor(b / 3) * 34 + (b % 2) * 12;
      const flap = Math.sin(state.time * 9 + b * 1.7 + f) * 8;
      ctx.save();
      ctx.translate(centreX + offsetX, centreY + offsetY);
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-15, flap);
      ctx.quadraticCurveTo(-5, -6, 0, 0);
      ctx.quadraticCurveTo(5, -6, 15, flap);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Fireflies over risen land after dark. */
function paintFireflies(ctx, state, rect) {
  const count = 90;
  for (let i = 0; i < count; i++) {
    const hash = hashPair(i, 641);
    const baseX = (hash * 17) % WORLD_W;
    const baseY = (hash * 23) % WORLD_H;
    const x = baseX + Math.sin(state.time * 0.8 + i * 2.4) * 46;
    const y = baseY + Math.cos(state.time * 0.63 + i * 1.9) * 34;
    if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) continue;
    const glow = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 1.7 + i * 3.1));
    ctx.fillStyle = `rgba(255,240,150,${glow})`;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,240,150,${glow * 0.25})`;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Drifting clouds with soft shadows, drawn above the world. Storms
 * darken and thicken them; winter clouds carry the snow.
 */
export function paintClouds(ctx, state, rect) {
  const storm = state.weather === "storm";
  const clouds = 30;
  for (let i = 0; i < clouds; i++) {
    const hash = hashPair(i, 389);
    const speed = storm ? 95 : 34 + (hash % 26);
    const span = WORLD_W + 1400;
    const x = (((hash * 19 + state.time * speed) % span) + span) % span - 700;
    const y = (hash * 31) % WORLD_H;
    if (x < rect.x - 520 || x > rect.x + rect.w + 520) continue;
    if (y < rect.y - 320 || y > rect.y + rect.h + 320) continue;
    const scale = 0.8 + (hash % 60) / 55;
    // Shadow first, offset down-right.
    paintCloudShape(ctx, x + 70 * scale, y + 120 * scale, scale, "rgba(4,40,60,0.16)");
    paintCloudShape(
      ctx, x, y, scale,
      storm ? "rgba(71,85,105,0.88)" : "rgba(255,255,255,0.88)",
    );
  }
}

function paintCloudShape(ctx, x, y, scale, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = colour;
  const puffs = [
    [0, 0, 74], [-62, 14, 52], [64, 12, 56], [-28, -26, 50], [34, -22, 46],
  ];
  for (const [px, py, r] of puffs) {
    ctx.beginPath();
    ctx.ellipse(px, py, r, r * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** How dark the ambient layer thinks it is (for HUD hints). */
export function ambientDarkness(state) {
  return clamp(darkness(state), 0, 1);
}

/**
 * A rainbow after rain: when the weather clears, an arc hangs over the
 * sea for a while. Tracked purely from state.weather transitions via a
 * module-level timer the renderer feeds each frame.
 */
let rainbowT = 0;
let lastWeather = "clear";
export function paintRainbow(ctx, state, rect, dt = 0.016) {
  if (lastWeather === "rain" && state.weather === "clear") rainbowT = 26;
  lastWeather = state.weather;
  if (rainbowT <= 0) return;
  rainbowT -= dt;
  const alpha = Math.min(1, rainbowT / 4) * 0.5;
  const cx = rect.x + rect.w * 0.72;
  const cy = rect.y + rect.h * 0.96;
  const colours = ["#ff4d2e", "#ff8a00", "#ffd23f", "#57c84b", "#00c2ff", "#9b7ede"];
  ctx.save();
  ctx.lineCap = "round";
  colours.forEach((colour, i) => {
    ctx.strokeStyle = colour;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.arc(cx, cy, 620 - i * 19, Math.PI * 1.02, Math.PI * 1.98);
    ctx.stroke();
  });
  ctx.restore();
}

/** Shooting stars on clear nights, streaking over the continent. */
export function paintShootingStars(ctx, state, rect) {
  if (darkness(state) < 0.35) return;
  for (let i = 0; i < 5; i++) {
    const hash = hashPair(i, 104729);
    const cycle = 11 + (hash % 7);
    const phase = ((state.time + hash % 17) % cycle) / cycle;
    if (phase > 0.045) continue;
    const t = phase / 0.045;
    const startX = rect.x + ((hash * 13) % Math.max(1, Math.floor(rect.w)));
    const startY = rect.y + ((hash * 7) % Math.max(1, Math.floor(rect.h * 0.5)));
    const x = startX + t * 340;
    const y = startY + t * 150;
    const gradient = ctx.createLinearGradient(x - 130, y - 58, x, y);
    gradient.addColorStop(0, "rgba(255,255,255,0)");
    gradient.addColorStop(1, `rgba(255,255,255,${0.95 * (1 - t)})`);
    ctx.save();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 130, y - 58);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
