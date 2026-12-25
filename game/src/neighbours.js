// neighbours.js — the daily life of 384 people.
//
// Neighbours do not just wander: they stroll to landmarks, gather at
// markets in the morning, head home at dusk, and greet the player with
// a speech bubble when you pass close. All of it is lightweight state
// per neighbour (target, wait, bubble timer) advanced here, so main.js
// stays a loop and painters stay brushes.

import { distance } from "./rng.js";
import { dayPhase } from "./systems.js";

const GREETINGS = [
  "Morning!", "Lovely shore, eh?", "Questing today?",
  "The sea gave us this street!", "Mind the golden route!",
  "New land soon, I can feel it.", "Trade well!", "Safe crossings!",
];

/**
 * Advance every risen neighbour one step: choose destinations by time
 * of day, walk, pause, and greet the player in passing.
 */
export function updateNeighbourLife(state, dt) {
  const phase = dayPhase(state);
  const morning = phase > 0.04 && phase < 0.3;
  const dusk = phase > 0.48 && phase < 0.62;
  for (const neighbour of state.catalog.neighbours) {
    if (!state.risen.has(neighbour.districtId)) continue;
    const runtime = state.neighbours[neighbour.id];
    if (runtime.bubbleT > 0) runtime.bubbleT -= dt;
    greetPlayer(state, neighbour, runtime);
    if (runtime.wait > 0) {
      runtime.wait -= dt;
      continue;
    }
    const dx = runtime.tx - runtime.x;
    const dy = runtime.ty - runtime.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 9) {
      runtime.wait = 1.2 + (neighbour.id % 6) * 0.8;
      chooseDestination(state, neighbour, runtime, morning, dusk);
      continue;
    }
    const speed = 48;
    runtime.x += (dx / dist) * speed * dt;
    runtime.y += (dy / dist) * speed * dt;
    runtime.angle = Math.atan2(dy, dx);
  }
}

/**
 * Pick where a neighbour heads next: markets in the morning, landmarks
 * by day, home at dusk, a neighbour's doorstep now and then. Targets
 * stay inside their own district so nobody walks into the sea.
 */
function chooseDestination(state, neighbour, runtime, morning, dusk) {
  const district = state.catalog.districts[neighbour.districtId];
  const roll = Math.random();
  if (dusk || roll < 0.22) {
    runtime.tx = neighbour.homeX + (Math.random() * 2 - 1) * 46;
    runtime.ty = neighbour.homeY + (Math.random() * 2 - 1) * 34;
    return;
  }
  if (morning && roll < 0.62) {
    const market = state.catalog.landmarks.find(
      (l) => l.districtId === neighbour.districtId && l.typeId === "market",
    );
    if (market) {
      runtime.tx = market.x + (Math.random() * 2 - 1) * 90;
      runtime.ty = market.y + 40 + Math.random() * 60;
      return;
    }
  }
  if (roll < 0.78) {
    const landmark = state.catalog.landmarks[
      neighbour.districtId * 30 + Math.floor(Math.random() * 30)
    ];
    runtime.tx = landmark.x + (Math.random() * 2 - 1) * 70;
    runtime.ty = landmark.y + 30 + Math.random() * 50;
    return;
  }
  const angle = Math.random() * Math.PI * 2;
  const radius = 60 + Math.random() * 230;
  runtime.tx = district.cx + Math.cos(angle) * radius;
  runtime.ty = district.cy + Math.sin(angle) * radius * 0.7;
}

/** Speech-bubble greeting when the player passes within earshot. */
function greetPlayer(state, neighbour, runtime) {
  if (runtime.bubbleT > 0) return;
  const dist = distance(state.player.x, state.player.y, runtime.x, runtime.y);
  if (dist > 150) return;
  if (Math.random() > 0.004) return;
  runtime.bubble = GREETINGS[(neighbour.id + Math.floor(state.time / 20)) % GREETINGS.length];
  runtime.bubbleT = 2.6;
}

/** Draw a neighbour's speech bubble, if one is up (world space). */
export function paintSpeechBubble(ctx, runtime) {
  if (!runtime.bubble || runtime.bubbleT <= 0) return;
  ctx.save();
  ctx.font = "bold 16px system-ui, sans-serif";
  const width = ctx.measureText(runtime.bubble).width + 26;
  const x = runtime.x - width / 2;
  const y = runtime.y - 128;
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.roundRect(x, y, width, 32, 14);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(runtime.x - 7, y + 30);
  ctx.lineTo(runtime.x + 7, y + 30);
  ctx.lineTo(runtime.x, y + 44);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#0b2a3f";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(runtime.bubble, runtime.x, y + 17);
  ctx.restore();
}

/** How many neighbours are out and about right now (HUD flavour). */
export function neighboursAwake(state) {
  let awake = 0;
  for (const neighbour of state.catalog.neighbours) {
    if (state.risen.has(neighbour.districtId)) awake++;
  }
  return awake;
}
