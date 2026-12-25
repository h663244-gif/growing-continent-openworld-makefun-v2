// audio.js — every sound is synthesized; the game ships no audio files.
//
// A tiny WebAudio orchestra: quest chimes, the deep rumble of a district
// rising, collectible sparkles, vehicle hums, guardian bells, market
// coins, camera shutters, storm thunder and a gentle generative music
// bed whose scale follows the season. Audio starts on the first user
// gesture (browser policy) and M mutes everything.

import { currentSeason } from "./systems.js";

let ctx = null;
let master = null;
let musicTimer = null;
let muted = false;

/** Create the context on first gesture; safe to call repeatedly. */
export function ensureAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Mute or unmute everything (the M key — map is Tab/M both, see input). */
export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

/** One enveloped oscillator note. The atom of every effect below. */
function tone({ freq, endFreq, type = "sine", seconds = 0.25, gain = 0.2, delay = 0 }) {
  if (!ctx || muted) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + seconds);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(amp).connect(master);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

/** Filtered noise burst: foam, thunder, shutters, splashes. */
function noise({ seconds = 0.4, gain = 0.2, delay = 0, lowpass = 1200 }) {
  if (!ctx || muted) return;
  const start = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = lowpass;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gain, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(filter).connect(amp).connect(master);
  source.start(start);
}

/** Quest accepted: two friendly notes up. */
export function soundAccept() {
  tone({ freq: 523, seconds: 0.16, gain: 0.16 });
  tone({ freq: 784, seconds: 0.22, gain: 0.16, delay: 0.09 });
}

/** Quest complete: a small fanfare, because land is about to move. */
export function soundComplete() {
  [523, 659, 784, 1047].forEach((freq, i) =>
    tone({ freq, type: "triangle", seconds: 0.34, gain: 0.2, delay: i * 0.09 }),
  );
}

/**
 * A district rising: sub rumble, foam hiss, then bells as the first
 * streets dry. The loudest, proudest sound in the game.
 */
export function soundRise() {
  tone({ freq: 55, endFreq: 38, type: "sine", seconds: 2.6, gain: 0.5 });
  tone({ freq: 82, endFreq: 61, type: "triangle", seconds: 2.2, gain: 0.3, delay: 0.15 });
  noise({ seconds: 2.4, gain: 0.22, lowpass: 700 });
  noise({ seconds: 1.6, gain: 0.12, delay: 0.7, lowpass: 2400 });
  [880, 1109, 1319].forEach((freq, i) =>
    tone({ freq, seconds: 0.9, gain: 0.12, delay: 1.7 + i * 0.22 }),
  );
}

/** Collectible sparkle, pitch rising with your collection streak. */
export function soundCollect(streak = 0) {
  const base = 880 + Math.min(streak, 24) * 28;
  tone({ freq: base, endFreq: base * 1.5, seconds: 0.18, gain: 0.13 });
}

/** Coin clink for trade and rewards. */
export function soundCoin() {
  tone({ freq: 1568, type: "square", seconds: 0.07, gain: 0.05 });
  tone({ freq: 2093, type: "square", seconds: 0.16, gain: 0.05, delay: 0.055 });
}

/** Crafting: hammer taps then a satisfied chord. */
export function soundCraft() {
  [0, 0.14, 0.28].forEach((delay) =>
    noise({ seconds: 0.07, gain: 0.25, delay, lowpass: 3200 }),
  );
  tone({ freq: 392, type: "triangle", seconds: 0.5, gain: 0.16, delay: 0.4 });
  tone({ freq: 587, type: "triangle", seconds: 0.5, gain: 0.16, delay: 0.4 });
}

/** Guardian ring taken: a bell that climbs with each ring. */
export function soundRing(index = 0) {
  tone({ freq: 659 * Math.pow(1.122, index), type: "sine", seconds: 0.7, gain: 0.2 });
  tone({ freq: 1319 * Math.pow(1.122, index), seconds: 0.4, gain: 0.07 });
}

/** Guardian awakens: low bell, reverse shimmer. */
export function soundGuardianWake() {
  tone({ freq: 196, type: "sine", seconds: 1.6, gain: 0.34 });
  tone({ freq: 294, seconds: 1.2, gain: 0.16, delay: 0.2 });
  noise({ seconds: 1.1, gain: 0.08, lowpass: 5000 });
}

/** Camera shutter for the photo journal. */
export function soundPhoto() {
  noise({ seconds: 0.05, gain: 0.3, lowpass: 6000 });
  noise({ seconds: 0.08, gain: 0.22, delay: 0.09, lowpass: 4000 });
}

/** Vehicle door / hatch / burner whoosh, by kind. */
export function soundVehicle(kind) {
  if (kind === "balloon") {
    noise({ seconds: 0.7, gain: 0.18, lowpass: 900 });
    tone({ freq: 220, endFreq: 330, seconds: 0.6, gain: 0.1 });
  } else if (kind === "boat" || kind === "submarine") {
    noise({ seconds: 0.6, gain: 0.16, lowpass: 800 });
    tone({ freq: 392, seconds: 0.4, gain: 0.1, delay: 0.15 });
  } else if (kind === "train") {
    tone({ freq: 659, type: "triangle", seconds: 0.5, gain: 0.16 });
    tone({ freq: 494, type: "triangle", seconds: 0.7, gain: 0.16, delay: 0.3 });
  } else {
    tone({ freq: 147, endFreq: 294, type: "sawtooth", seconds: 0.4, gain: 0.07 });
  }
}

/** Blocked move bump (bridge flooded, shore unrisen). */
export function soundBump() {
  tone({ freq: 130, endFreq: 90, type: "triangle", seconds: 0.16, gain: 0.14 });
}

/** Season turn: a soft harp sweep, brighter in spring, darker in winter. */
export function soundSeason(seasonId) {
  const scales = {
    spring: [523, 587, 659, 784],
    summer: [587, 659, 784, 880],
    autumn: [440, 523, 587, 659],
    winter: [392, 466, 523, 587],
  };
  (scales[seasonId] || scales.summer).forEach((freq, i) =>
    tone({ freq, type: "triangle", seconds: 0.7, gain: 0.1, delay: i * 0.13 }),
  );
}

/** Storm thunder, distant and rolling. */
export function soundThunder() {
  noise({ seconds: 1.8, gain: 0.3, lowpass: 220 });
  noise({ seconds: 1.2, gain: 0.18, delay: 0.4, lowpass: 160 });
}

/** UI panel open/close tick. */
export function soundUi(open = true) {
  tone({ freq: open ? 740 : 520, seconds: 0.08, gain: 0.06 });
}

/**
 * Generative music bed: slow plucked notes from the season's scale over
 * a warm pad root. Sparse enough to explore over, present enough to
 * feel like a place. Started once audio exists; follows the season.
 */
export function startMusic(state) {
  if (!ctx || musicTimer) return;
  const scales = {
    spring: [262, 294, 330, 392, 440, 523],
    summer: [294, 330, 370, 440, 494, 587],
    autumn: [220, 262, 294, 330, 392, 440],
    winter: [196, 233, 262, 294, 349, 392],
  };
  let step = 0;
  const tick = () => {
    if (!muted && ctx) {
      const scale = scales[currentSeason(state).id] || scales.summer;
      const note = scale[(step * 2 + Math.floor(step / 3)) % scale.length];
      tone({ freq: note, type: "triangle", seconds: 1.6, gain: 0.045 });
      if (step % 4 === 0) {
        tone({ freq: scale[0] / 2, type: "sine", seconds: 3.4, gain: 0.06 });
      }
      if (step % 8 === 6) {
        tone({ freq: note * 2, seconds: 1.1, gain: 0.025, delay: 0.4 });
      }
      step++;
    }
    musicTimer = setTimeout(tick, 1150);
  };
  tick();
}

/** Route a systems/state event to its sound. */
export function soundForEvent(event, state) {
  if (!ctx) return;
  switch (event.type) {
    case "accept": soundAccept(); break;
    case "complete": soundComplete(); break;
    case "rise-start": soundRise(); break;
    case "rise-done": soundCoin(); break;
    case "collect": soundCollect(state.stats.collectiblesTaken % 25); break;
    case "ring": soundRing(state.guardianEvent ? state.guardianEvent.nextRing : 0); break;
    case "photo": soundPhoto(); break;
    case "season": soundSeason(currentSeason(state).id); break;
    case "banner":
      if (event.text.startsWith("STORM")) soundThunder();
      else if (event.text.startsWith("Crafted")) soundCraft();
      else if (event.text.includes("wakes")) soundGuardianWake();
      else if (event.text.startsWith("🏆")) soundAchievement();
      else if (event.text.startsWith("🎉") || event.text.startsWith("🧳")) soundFestival();
      else if (event.text.startsWith("🎣 STRIKE")) soundStrike();
      else if (event.text.includes("Caught a")) soundFish();
      break;
    default: break;
  }
}

/** Achievement earned: a bright trophy arpeggio. */
export function soundAchievement() {
  [784, 988, 1175, 1568].forEach((freq, i) =>
    tone({ freq, type: "triangle", seconds: 0.55, gain: 0.16, delay: i * 0.1 }),
  );
  noise({ seconds: 0.5, gain: 0.05, delay: 0.3, lowpass: 7000 });
}

/** Festival or merchant arrival: street-party bells and a drum. */
export function soundFestival() {
  [659, 784, 880, 784, 1047].forEach((freq, i) =>
    tone({ freq, type: "square", seconds: 0.22, gain: 0.045, delay: i * 0.14 }),
  );
  [0, 0.28, 0.56].forEach((delay) =>
    tone({ freq: 98, endFreq: 65, type: "sine", seconds: 0.24, gain: 0.3, delay }),
  );
}

/** Fish strike: the bobber dip and a hopeful pluck. */
export function soundStrike() {
  tone({ freq: 1175, endFreq: 1568, seconds: 0.16, gain: 0.16 });
  noise({ seconds: 0.18, gain: 0.12, lowpass: 1800 });
}

/** Fish landed: splash and a coin-bright finish. */
export function soundFish() {
  noise({ seconds: 0.45, gain: 0.2, lowpass: 1400 });
  tone({ freq: 880, type: "triangle", seconds: 0.3, gain: 0.14, delay: 0.12 });
  tone({ freq: 1319, type: "triangle", seconds: 0.4, gain: 0.14, delay: 0.24 });
}

/** Ambient wave wash, looped softly under the music bed. */
let waveTimer = null;
export function startWaves() {
  if (!ctx || waveTimer) return;
  const wash = () => {
    if (!muted && ctx) {
      noise({ seconds: 2.8, gain: 0.035, lowpass: 520 });
      noise({ seconds: 2.2, gain: 0.02, delay: 1.4, lowpass: 900 });
    }
    waveTimer = setTimeout(wash, 4200);
  };
  wash();
}
