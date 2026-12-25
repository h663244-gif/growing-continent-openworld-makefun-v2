// fishing.js — cast a line from any shore (G), time the strike.
//
// A small timing game woven into the continent: stand near water, press
// G to cast, wait for the bobber to dip, press G again inside the
// strike window. Twelve fish species, rarer in deeper channels and
// storm weather, each worth coins and a journal line. It gives the
// sea — half the map — something to do besides cross it.

import { terrainAt } from "./world.js";
import { journalAdd } from "./systems.js";
import { clamp } from "./rng.js";

/** Twelve species, common to legendary, with values and habitats. */
export const FISH_SPECIES = [
  { id: "minnow", name: "Channel Minnow", value: 4, rarity: 0.30, glyph: "🐟" },
  { id: "sprat", name: "Silver Sprat", value: 6, rarity: 0.22, glyph: "🐟" },
  { id: "perch", name: "Bridge Perch", value: 9, rarity: 0.15, glyph: "🐠" },
  { id: "mackerel", name: "Tradewind Mackerel", value: 12, rarity: 0.11, glyph: "🐟" },
  { id: "coral-trout", name: "Coral Trout", value: 18, rarity: 0.07, glyph: "🐠" },
  { id: "ember-eel", name: "Ember Eel", value: 24, rarity: 0.05, glyph: "🪱" },
  { id: "frost-pike", name: "Frost Pike", value: 28, rarity: 0.04, glyph: "🐟" },
  { id: "violet-ray", name: "Violet Ray", value: 36, rarity: 0.025, glyph: "🦈" },
  { id: "golden-koi", name: "Golden Koi", value: 55, rarity: 0.018, glyph: "🐠" },
  { id: "storm-shark", name: "Storm Shark Pup", value: 70, rarity: 0.01, glyph: "🦈", stormOnly: true },
  { id: "aurora-salmon", name: "Aurora Salmon", value: 90, rarity: 0.005, glyph: "🐟", winterOnly: true },
  { id: "continent-whale", name: "Continent Whale Calf", value: 160, rarity: 0.002, glyph: "🐳" },
];

/** Is there fishable water within casting reach of the player? */
export function nearWater(state) {
  const offsets = [
    [70, 0], [-70, 0], [0, 70], [0, -70],
    [52, 52], [-52, 52], [52, -52], [-52, -52],
    [110, 0], [-110, 0], [0, 110], [0, -110],
    [150, 0], [-150, 0], [0, 150], [0, -150],
    [120, 90], [-120, 90], [120, -90], [-120, -90],
  ];
  const seasonId = ["spring", "summer", "autumn", "winter"][state.seasonIndex % 4];
  for (const [ox, oy] of offsets) {
    const terrain = terrainAt(
      state.catalog, state.risen,
      state.player.x + ox, state.player.y + oy, seasonId,
    );
    if (terrain.kind === "sea" || terrain.kind === "shallows") {
      return { x: state.player.x + ox, y: state.player.y + oy };
    }
  }
  return null;
}

/**
 * Cast or strike, depending on state. First press casts (needs water
 * nearby); the bobber dips after a random wait; second press inside
 * the window lands the fish, outside it the fish escapes.
 */
export function castOrStrike(state) {
  if (state.fishing) {
    const fishing = state.fishing;
    state.fishing = null;
    if (fishing.phase === "strike") {
      return landFish(state, fishing);
    }
    return [{ type: "toast", text: "Reeled in early — the fish keep their secrets." }];
  }
  if (state.vehicleId !== null) {
    return [{ type: "toast", text: "Step out of the vehicle to fish from shore." }];
  }
  const spot = nearWater(state);
  if (!spot) {
    return [{ type: "toast", text: "No water in casting reach — stand by a shore or bridge." }];
  }
  state.fishing = {
    phase: "waiting",
    t: 0,
    biteAt: 1.6 + Math.random() * 3.4,
    strikeWindow: 0.85,
    x: spot.x,
    y: spot.y,
  };
  return [{ type: "toast", text: "🎣 Cast! Wait for the bobber to dip, then press G." }];
}

/** Advance the fishing state; announces the strike moment. */
export function updateFishing(state, dt) {
  const fishing = state.fishing;
  if (!fishing) return [];
  fishing.t += dt;
  if (fishing.phase === "waiting" && fishing.t >= fishing.biteAt) {
    fishing.phase = "strike";
    fishing.t = 0;
    return [{ type: "banner", text: "🎣 STRIKE! Press G now!" }];
  }
  if (fishing.phase === "strike" && fishing.t > fishing.strikeWindow) {
    state.fishing = null;
    return [{ type: "toast", text: "It slipped the hook. Cast again with G." }];
  }
  return [];
}

/** Land a fish: species by rarity, weather and season gates applied. */
function landFish(state, fishing) {
  const seasonId = ["spring", "summer", "autumn", "winter"][state.seasonIndex % 4];
  const pool = FISH_SPECIES.filter((fish) => {
    if (fish.stormOnly && state.weather !== "storm") return false;
    if (fish.winterOnly && seasonId !== "winter") return false;
    return true;
  });
  const total = pool.reduce((sum, fish) => sum + fish.rarity, 0);
  let roll = Math.random() * total;
  let caught = pool[0];
  for (const fish of pool) {
    roll -= fish.rarity;
    if (roll <= 0) {
      caught = fish;
      break;
    }
  }
  const quickness = clamp(1 - fishing.t / fishing.strikeWindow, 0, 1);
  const value = Math.round(caught.value * (0.8 + quickness * 0.6));
  state.coins += value;
  state.stats.fishCaught = (state.stats.fishCaught || 0) + 1;
  const events = [{
    type: "banner",
    text: `${caught.glyph} Caught a ${caught.name}! +${value} coins (${state.stats.fishCaught} fish)`,
  }];
  events.push(
    ...journalAdd(state, "fish", caught.name, `Caught from the shore for ${value} coins.`),
  );
  return events;
}

/** Draw the bobber and line while fishing (world space). */
export function paintFishing(ctx, state) {
  const fishing = state.fishing;
  if (!fishing) return;
  const dip = fishing.phase === "strike"
    ? Math.abs(Math.sin(state.time * 14)) * 9
    : Math.sin(state.time * 2.2) * 3;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(state.player.x, state.player.y - 34);
  ctx.quadraticCurveTo(
    (state.player.x + fishing.x) / 2,
    Math.min(state.player.y, fishing.y) - 60,
    fishing.x, fishing.y + dip,
  );
  ctx.stroke();
  ctx.fillStyle = fishing.phase === "strike" ? "#ff4d2e" : "#ffffff";
  ctx.beginPath();
  ctx.arc(fishing.x, fishing.y + dip, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff4d2e";
  ctx.beginPath();
  ctx.arc(fishing.x, fishing.y + dip - 3, 5, Math.PI, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(fishing.x, fishing.y + 5, 18 + dip * 2, 6 + dip, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
