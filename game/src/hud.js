// hud.js — everything drawn over the world: tracker, counts, panels.
//
// The HUD is built like the winning covers: no empty corners. Quest
// tracker top-left, big counted numbers top-right, factions and season
// down the left, materials and cargo along the bottom, minimap bottom-
// right. Panels (map, journal, crafting, trade, help) take the centre
// when open. The cover pose adds the slogan and the big numbers strip.

import {
  TRADE_GOODS,
  RECIPES,
  COLLECTIBLE_TYPES,
  DISTRICT_COLS,
  DISTRICT_ROWS,
  WORLD_W,
  WORLD_H,
  biomeOf,
  GUIDE_PAGES,
} from "./catalog.js";
import { districtAt } from "./world.js";
import { activeQuest, findInteract, findVehicle } from "./state.js";
import {
  currentSeason,
  seasonProgress,
  factionRows,
  priceFor,
  bestSellHint,
  cargoUsed,
  cargoCapacity,
  craftCheck,
  recipeCost,
  upgradeLevel,
  bridgesFlooded,
  forecastLine,
} from "./systems.js";
import { roundRect } from "./painters.js";
import { formatCount, clamp } from "./rng.js";
import { currentObjective, currentTip } from "./tutorial.js";
import { achievementSummary, nextAchievements } from "./achievements.js";
import { routeSummaryLine } from "./routes.js";
import { eventStatusLine } from "./events.js";
import { SETTING_DEFS, settingOn } from "./settings.js";
import { overallCompletion } from "./state.js";
import { challengeLine } from "./challenges.js";

const INK = "#0b2a3f";
const PANEL = "rgba(7,38,59,0.88)";
const GOLD = "#ffd23f";
const ORANGE = "#ff7a1a";

/** Draw the full HUD for one frame (screen space, 1280x720 design). */
export function renderHud(ctx, state, viewW, viewH) {
  if (!state.coverOverlay) {
    paintQuestTracker(ctx, state);
    paintObjective(ctx, state);
    paintCountBoard(ctx, state, viewW);
    paintEventStrip(ctx, state, viewW);
  }
  paintSeasonFactionRail(ctx, state);
  if (!state.coverOverlay) paintInventoryBar(ctx, state, viewH);
  if (settingOn(state, "minimap")) paintMinimap(ctx, state, viewW, viewH);
  if (!state.coverOverlay) paintInteractPrompt(ctx, state, viewW, viewH);
  paintBannerAndToasts(ctx, state, viewW, viewH);
  if (state.panel === "map") paintMapPanel(ctx, state, viewW, viewH);
  if (state.panel === "journal") paintJournalPanel(ctx, state, viewW, viewH);
  if (state.panel === "craft") paintCraftPanel(ctx, state, viewW, viewH);
  if (state.panel === "trade") paintTradePanel(ctx, state, viewW, viewH);
  if (state.panel === "help") paintHelpPanel(ctx, state, viewW, viewH);
  if (state.panel === "settings") paintSettingsPanel(ctx, state, viewW, viewH);
  if (state.panel === "guide") paintGuidePanel(ctx, state, viewW, viewH);
  if (state.paused) paintPaused(ctx, viewW, viewH);
  if (state.coverOverlay) paintCoverOverlay(ctx, state, viewW, viewH);
}

function panelBox(ctx, x, y, w, h, radius = 16) {
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,210,63,0.55)";
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, w, h, radius);
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = "#ffffff", align = "left", weight = "bold") {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = colour;
  ctx.fillText(value, x, y);
}

/** Top-left: what am I doing, and what happens when I finish? */
function paintQuestTracker(ctx, state) {
  const quest = activeQuest(state);
  panelBox(ctx, 16, 14, 452, quest ? 104 : 76);
  text(ctx, "🌍 EVERY QUEST GROWS A NEW CONTINENT", 32, 38, 17, GOLD);
  if (quest) {
    text(ctx, truncate(quest.title, 46), 32, 66, 19);
    text(ctx, "Follow the golden route — finishing raises a district!", 32, 94, 15, "#bfe9ff", "left", "normal");
  } else {
    text(ctx, "Find a neighbour with a gold ! and press E.", 32, 66, 17, "#bfe9ff", "left", "normal");
  }
}

/** Tutorial objective + daily challenge strip under the quest tracker. */
function paintObjective(ctx, state) {
  if (state.shotMode) return;
  const objective = currentObjective(state);
  const quest = activeQuest(state);
  const y = quest ? 126 : 98;
  panelBox(ctx, 16, y, 452, objective ? 58 : 34, 12);
  if (objective) {
    text(ctx, `➤ ${objective.text}`, 30, y + 18, 15, "#7CFC9A");
    text(ctx, challengeLine(state), 30, y + 42, 15, GOLD);
  } else {
    text(ctx, challengeLine(state), 30, y + 18, 15, GOLD);
  }
}

/** Top-right: the counted promise, live. Big numbers, cover-style. */
function paintCountBoard(ctx, state, viewW) {
  const w = 356;
  const x = viewW - w - 16;
  panelBox(ctx, x, 14, w, 118);
  text(ctx, `${state.risen.size}/48 DISTRICTS RISEN`, x + w / 2, 42, 27, GOLD, "center");
  text(
    ctx,
    `${state.stats.questsDone}/960 quests · ${formatCount(state.discoveredLandmarks.size)}/1,440 landmarks`,
    x + w / 2, 74, 16.5, "#ffffff", "center", "normal",
  );
  text(
    ctx,
    `🪙 ${formatCount(state.coins)} coins · ${state.stats.collectiblesTaken}/720 collectibles · 📷 ${state.stats.photosTaken}`,
    x + w / 2, 102, 16.5, "#bfe9ff", "center", "normal",
  );
  // Rise progress bar.
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(ctx, x + 18, 118, w - 36, 8, 4);
  ctx.fill();
  ctx.fillStyle = ORANGE;
  roundRect(ctx, x + 18, 118, (w - 36) * (state.risen.size / 48), 8, 4);
  ctx.fill();
}

/** Live event strip under the count board (festivals, merchants…). */
function paintEventStrip(ctx, state, viewW) {
  const line = eventStatusLine(state);
  if (!line) return;
  const w = 356;
  const x = viewW - w - 16;
  panelBox(ctx, x, 140, w, 34, 12);
  text(ctx, truncate(line, 44), x + w / 2, 158, 15.5, "#7CFC9A", "center");
}

/** Left rail: season wheel, weather warning, four faction bars. */
function paintSeasonFactionRail(ctx, state) {
  const season = currentSeason(state);
  panelBox(ctx, 16, 194, 252, 252);
  const seasonIcon = { spring: "🌸", summer: "☀️", autumn: "🍂", winter: "❄️" }[season.id];
  text(ctx, `${seasonIcon} ${season.name}`, 32, 218, 20, GOLD);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(ctx, 32, 234, 220, 7, 3.5);
  ctx.fill();
  ctx.fillStyle = GOLD;
  roundRect(ctx, 32, 234, 220 * seasonProgress(state), 7, 3.5);
  ctx.fill();
  const weatherLine = bridgesFlooded(state)
    ? "⛈ STORM — bridges flooded!"
    : state.weather === "rain"
      ? "🌧 Rain — roads are slow"
      : state.weather === "breeze"
        ? "🍃 Sea breeze"
        : "🌤 Clear skies";
  text(ctx, weatherLine, 32, 258, 15.5, bridgesFlooded(state) ? "#ff9d9d" : "#bfe9ff", "left", "normal");
  text(ctx, truncate(forecastLine(state), 34), 32, 278, 12.5, "rgba(191,233,255,0.75)", "left", "normal");
  let y = 306;
  for (const row of factionRows(state)) {
    ctx.fillStyle = row.faction.colour;
    ctx.beginPath();
    ctx.arc(40, y, 7, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, `${row.faction.name} T${row.tier}`, 56, y, 14.5);
    text(ctx, String(row.rep), 252, y, 14.5, "#bfe9ff", "right", "normal");
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    roundRect(ctx, 56, y + 11, 196, 5, 2.5);
    ctx.fill();
    const frac = row.next ? clamp(row.rep / row.next, 0, 1) : 1;
    ctx.fillStyle = row.faction.colour;
    roundRect(ctx, 56, y + 11, 196 * frac, 5, 2.5);
    ctx.fill();
    y += 34;
  }
}

/** Bottom-left: crafting materials and trade cargo at a glance. */
function paintInventoryBar(ctx, state, viewH) {
  const y = viewH - 92;
  panelBox(ctx, 16, y, 520, 78);
  text(ctx, "🎒 MATERIALS (C craft · T trade · J journal · P photo)", 32, y + 22, 15, GOLD);
  let x = 28;
  for (const type of COLLECTIBLE_TYPES) {
    const count = state.materials[type.id] || 0;
    ctx.fillStyle = count > 0 ? "#ffffff" : "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.arc(x + 11, y + 52, 11, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, type.glyph, x + 11, y + 53, 12, INK, "center");
    text(ctx, `×${count}`, x + 26, y + 53, 15, count > 0 ? "#ffffff" : "rgba(255,255,255,0.45)");
    x += 54;
  }
  text(
    ctx,
    `Cargo ${cargoUsed(state)}/${cargoCapacity(state)}`,
    524, y + 53, 15, "#bfe9ff", "right", "normal",
  );
}

/** Bottom-right minimap: risen land bright, shallows ghosted, you gold. */
function paintMinimap(ctx, state, viewW, viewH) {
  const w = 264;
  const h = 176;
  const x = viewW - w - 16;
  const y = viewH - h - 14;
  panelBox(ctx, x, y, w, h);
  const mapX = x + 12;
  const mapY = y + 12;
  const mapW = w - 24;
  const mapH = h - 40;
  ctx.fillStyle = "#0077a8";
  roundRect(ctx, mapX, mapY, mapW, mapH, 10);
  ctx.fill();
  const cellW = mapW / DISTRICT_COLS;
  const cellH = mapH / DISTRICT_ROWS;
  for (const district of state.catalog.districts) {
    const dx = mapX + district.col * cellW;
    const dy = mapY + district.row * cellH;
    const biome = biomeOf(district);
    if (state.risen.has(district.id)) {
      ctx.fillStyle = biome.grass;
      roundRect(ctx, dx + 2, dy + 2, cellW - 4, cellH - 4, 5);
      ctx.fill();
      ctx.fillStyle = biome.roof;
      ctx.beginPath();
      ctx.arc(dx + cellW / 2, dy + cellH / 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (state.rising && state.rising.districtId === district.id) {
      ctx.fillStyle = "#ffffff";
      roundRect(ctx, dx + 2, dy + 2, cellW - 4, cellH - 4, 5);
      ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(190,245,255,0.55)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      roundRect(ctx, dx + 2.5, dy + 2.5, cellW - 5, cellH - 5, 5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Player dot with a white ring.
  const px = mapX + (state.player.x / WORLD_W) * mapW;
  const py = mapY + (state.player.y / WORLD_H) * mapH;
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(px, py, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  text(ctx, "MAP — press M for the continent", x + w / 2, y + h - 16, 13.5, "#bfe9ff", "center", "normal");
}

/** Centre-bottom prompt: what E and F will do right now. */
function paintInteractPrompt(ctx, state, viewW, viewH) {
  const interact = findInteract(state);
  const vehicle = state.vehicleId === null ? findVehicle(state) : null;
  const lines = [];
  if (interact) lines.push(interact.label);
  if (state.vehicleId !== null) lines.push("F — Step out of the vehicle");
  else if (vehicle) lines.push(`F — Ride the ${vehicleName(vehicle.typeId)}`);
  if (lines.length === 0) {
    lines.push("WASD move · E talk/quest · F vehicle · M map · H help");
  }
  const w = Math.max(...lines.map((line) => line.length)) * 9.4 + 44;
  const x = viewW / 2 - w / 2;
  const y = viewH - 58 - lines.length * 26;
  panelBox(ctx, x, y, w, 26 + lines.length * 26, 14);
  lines.forEach((line, i) => {
    text(ctx, line, viewW / 2, y + 26 + i * 26, 17, i === 0 ? "#ffffff" : "#bfe9ff", "center");
  });
}

function vehicleName(typeId) {
  return {
    scooter: "scooter", car: "continental car", boat: "sail boat",
    submarine: "submarine", balloon: "hot-air balloon", train: "bridge train",
  }[typeId] || typeId;
}

/** Big centre banner for continent-changing moments, toasts below it. */
function paintBannerAndToasts(ctx, state, viewW, viewH) {
  if (state.banner) {
    const alpha = clamp(state.banner.t / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    const label = state.banner.text;
    ctx.font = "bold 27px system-ui, sans-serif";
    const w = Math.min(viewW - 80, ctx.measureText(label).width + 64);
    panelBox(ctx, viewW / 2 - w / 2, 150, w, 58, 18);
    text(ctx, truncate(label, 74), viewW / 2, 180, 24, GOLD, "center");
    ctx.restore();
  }
  state.toasts.slice(-4).forEach((toast, i) => {
    const y = viewH - 196 - i * 34;
    ctx.save();
    ctx.globalAlpha = clamp(toast.t / 0.6, 0, 1);
    ctx.font = "bold 16.5px system-ui, sans-serif";
    const w = ctx.measureText(toast.text).width + 40;
    panelBox(ctx, viewW / 2 - w / 2, y, w, 30, 15);
    text(ctx, toast.text, viewW / 2, y + 16, 16.5, "#ffffff", "center");
    ctx.restore();
  });
}

// ------------------------------------------------------------------- panels

function panelFrame(ctx, viewW, viewH, title, subtitle) {
  ctx.fillStyle = "rgba(4,26,42,0.55)";
  ctx.fillRect(0, 0, viewW, viewH);
  const w = 880;
  const h = 560;
  const x = viewW / 2 - w / 2;
  const y = viewH / 2 - h / 2;
  panelBox(ctx, x, y, w, h, 22);
  text(ctx, title, viewW / 2, y + 44, 34, GOLD, "center");
  text(ctx, subtitle, viewW / 2, y + 80, 17, "#bfe9ff", "center", "normal");
  return { x, y, w, h };
}

/** Full continent map: every district, risen or waiting under the sea. */
function paintMapPanel(ctx, state, viewW, viewH) {
  const frame = panelFrame(
    ctx, viewW, viewH,
    `🗺 THE GROWING CONTINENT — ${state.risen.size}/48 RISEN`,
    "Bright land has risen · dashed shores wait for your next quest · M closes",
  );
  const mapX = frame.x + 46;
  const mapY = frame.y + 108;
  const mapW = frame.w - 92;
  const mapH = frame.h - 150;
  ctx.fillStyle = "#0077a8";
  roundRect(ctx, mapX, mapY, mapW, mapH, 16);
  ctx.fill();
  const cellW = mapW / DISTRICT_COLS;
  const cellH = mapH / DISTRICT_ROWS;
  // Bridges under the district tiles.
  ctx.strokeStyle = "#f3e2bb";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const bridge of state.catalog.bridges) {
    if (!state.risen.has(bridge.a) || !state.risen.has(bridge.b)) continue;
    const a = state.catalog.districts[bridge.a];
    const b = state.catalog.districts[bridge.b];
    ctx.beginPath();
    ctx.moveTo(mapX + (a.col + 0.5) * cellW, mapY + (a.row + 0.5) * cellH);
    ctx.lineTo(mapX + (b.col + 0.5) * cellW, mapY + (b.row + 0.5) * cellH);
    ctx.stroke();
  }
  for (const district of state.catalog.districts) {
    const dx = mapX + district.col * cellW;
    const dy = mapY + district.row * cellH;
    const biome = biomeOf(district);
    if (state.risen.has(district.id)) {
      ctx.fillStyle = biome.grass;
      roundRect(ctx, dx + 4, dy + 4, cellW - 8, cellH - 8, 10);
      ctx.fill();
      ctx.fillStyle = biome.roof;
      ctx.beginPath();
      ctx.arc(dx + cellW / 2, dy + cellH / 2 - 6, 7, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, district.name.split(" ")[0], dx + cellW / 2, dy + cellH - 13, 12.5, "#08304a", "center");
    } else {
      ctx.strokeStyle = "rgba(190,245,255,0.7)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      roundRect(ctx, dx + 4, dy + 4, cellW - 8, cellH - 8, 10);
      ctx.stroke();
      ctx.setLineDash([]);
      text(ctx, "?", dx + cellW / 2, dy + cellH / 2, 22, "rgba(255,255,255,0.75)", "center");
    }
  }
  const px = mapX + (state.player.x / WORLD_W) * mapW;
  const py = mapY + (state.player.y / WORLD_H) * mapH;
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(px, py, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/** Discovery journal + photo album. */
function paintJournalPanel(ctx, state, viewW, viewH) {
  const frame = panelFrame(
    ctx, viewW, viewH,
    `📖 DISCOVERY JOURNAL — ${state.journal.length} ENTRIES`,
    `${formatCount(state.discoveredLandmarks.size)}/1,440 landmarks · ${state.photos.length} photos · 🏆 ${achievementSummary(state).earned}/${achievementSummary(state).total} achievements · J closes`,
  );
  const entries = state.journal.slice(-13).reverse();
  if (entries.length === 0) {
    text(ctx, "Nothing yet — finish a quest and watch a district rise.", viewW / 2, frame.y + 220, 20, "#bfe9ff", "center", "normal");
    return;
  }
  entries.forEach((entry, i) => {
    const y = frame.y + 138 + i * 34;
    const icon = { district: "🌍", landmark: "✦", photo: "📷" }[entry.kind] || "•";
    text(ctx, `${icon} ${truncate(entry.title, 44)}`, frame.x + 56, y, 18);
    text(ctx, truncate(entry.detail, 58), frame.x + 56, y + 0, 0, "#00000000");
    text(ctx, truncate(entry.detail, 52), frame.x + frame.w - 56, y, 14.5, "#bfe9ff", "right", "normal");
  });
  const upcoming = nextAchievements(state, 2);
  if (upcoming.length > 0) {
    text(
      ctx,
      `🏆 Next: ${upcoming.map((a) => `${a.name} — ${a.detail}`).join("  ·  ")}`,
      viewW / 2, frame.y + frame.h - 28, 15, GOLD, "center", "normal",
    );
  }
}

/** Crafting bench: twelve recipes, costs, owned levels. */
function paintCraftPanel(ctx, state, viewW, viewH) {
  const frame = panelFrame(
    ctx, viewW, viewH,
    "⚒ CRAFTING BENCH",
    "↑↓ choose · Enter crafts · collectibles are materials · C closes",
  );
  RECIPES.forEach((recipe, i) => {
    const y = frame.y + 122 + i * 35;
    const selected = i === state.panelIndex;
    const check = craftCheck(state, recipe);
    if (selected) {
      ctx.fillStyle = "rgba(255,210,63,0.20)";
      roundRect(ctx, frame.x + 36, y - 16, frame.w - 72, 32, 10);
      ctx.fill();
    }
    const level = upgradeLevel(state, recipe.id);
    text(
      ctx,
      `${selected ? "▶ " : "  "}${recipe.name} ${"★".repeat(level)}${"☆".repeat(recipe.max - level)}`,
      frame.x + 56, y, 18, check.ok || level >= recipe.max ? "#ffffff" : "rgba(255,255,255,0.5)",
    );
    const cost = Object.entries(recipeCost(state, recipe))
      .map(([material, qty]) => `${material}×${qty}`)
      .join("  ");
    text(ctx, level >= recipe.max ? "MAX" : cost, frame.x + 470, y, 15.5, GOLD, "left", "normal");
    text(ctx, truncate(recipe.effect, 38), frame.x + frame.w - 48, y, 14.5, "#bfe9ff", "right", "normal");
  });
}

/** Market trade: twelve goods, local price, best known sell hint. */
function paintTradePanel(ctx, state, viewW, viewH) {
  const district = districtAt(state.catalog, state.player.x, state.player.y);
  const districtId = district ? district.id : 0;
  const frame = panelFrame(
    ctx, viewW, viewH,
    `🧺 MARKET — ${district ? district.name : "open sea"}`,
    `↑↓ choose · B buy · V sell · cargo ${cargoUsed(state)}/${cargoCapacity(state)} · 🪙 ${formatCount(state.coins)} · T closes`,
  );
  TRADE_GOODS.forEach((good, i) => {
    const y = frame.y + 122 + i * 35;
    const selected = i === state.panelIndex;
    if (selected) {
      ctx.fillStyle = "rgba(255,210,63,0.20)";
      roundRect(ctx, frame.x + 36, y - 16, frame.w - 72, 32, 10);
      ctx.fill();
    }
    const price = priceFor(state, districtId, good.id);
    const hint = bestSellHint(state, good.id);
    const held = state.cargo[good.id] || 0;
    text(ctx, `${selected ? "▶ " : "  "}${good.glyph} ${good.name}`, frame.x + 56, y, 18);
    text(ctx, `🪙 ${price}`, frame.x + 400, y, 17, GOLD);
    text(ctx, held > 0 ? `holding ×${held}` : "", frame.x + 500, y, 15.5, "#7CFC9A", "left", "normal");
    if (hint && hint.district.id !== districtId) {
      text(
        ctx,
        `sells 🪙${hint.price} in ${hint.district.name.split(" ")[0]}`,
        frame.x + frame.w - 48, y, 14.5, "#bfe9ff", "right", "normal",
      );
    }
  });
  text(
    ctx,
    truncate(routeSummaryLine(state, districtId), 96),
    viewW / 2, frame.y + frame.h - 26, 15.5, "#7CFC9A", "center", "normal",
  );
}

/** Help: every control and system on one screen. */
function paintHelpPanel(ctx, state, viewW, viewH) {
  const frame = panelFrame(
    ctx, viewW, viewH,
    "🌍 HOW THE CONTINENT GROWS",
    "Finish quests for neighbours — every quest raises a new district. H closes.",
  );
  const lines = [
    ["WASD / arrows", "Walk, drive, sail, dive, fly, ride the rails"],
    ["E", "Talk · accept quest · finish quest · wake guardian · trade"],
    ["F", "Enter / leave scooter, car, boat, submarine, balloon, train"],
    ["M / Tab", "Continent map — 48 districts, risen and waiting"],
    ["C", "Crafting bench — 12 upgrades from 720 collectibles"],
    ["T", "Market trade — 12 goods, prices differ by district"],
    ["J", "Discovery journal, photo album & achievements (P photo, G fish)"],
    ["G", "Fish from any shore — press again when the bobber dips"],
    ["Seasons", "Spring regrows · summer speeds vehicles · autumn doubles harvest · winter freezes channels"],
    ["Storms", "Bridges flood — boats, subs and balloons still cross"],
    ["Factions", "Tidewardens · Ember Guild · Cartographers · Bloomkeepers — rep unlocks perks"],
    ["Guardians", "One asleep at every shrine: run its rings against the clock"],
    ["Shift", "Sprint on foot · Space pause · N mute · R reset save (here)"],
  ];
  lines.forEach(([key, meaning], i) => {
    const y = frame.y + 124 + i * 31;
    text(ctx, key, frame.x + 64, y, 17.5, GOLD);
    text(ctx, meaning, frame.x + 250, y, 16.5, "#ffffff", "left", "normal");
  });
  text(
    ctx,
    `💡 ${truncate(currentTip(state), 88)}`,
    viewW / 2, frame.y + frame.h - 26, 15.5, "#7CFC9A", "center", "normal",
  );
}

function paintPaused(ctx, viewW, viewH) {
  ctx.fillStyle = "rgba(4,26,42,0.45)";
  ctx.fillRect(0, 0, viewW, viewH);
  text(ctx, "⏸ PAUSED — Space to resume", viewW / 2, viewH / 2, 40, "#ffffff", "center");
}

/**
 * The cover treatment, used by the ?shot=cover pose: slogan across the
 * top at poster size, the counted numbers along the bottom. The world
 * underneath is mid-rise — slogan, numbers and mechanic, one story.
 */
export function paintCoverOverlay(ctx, state, viewW, viewH) {
  ctx.save();
  // Slogan band.
  const band = ctx.createLinearGradient(0, 0, 0, 196);
  band.addColorStop(0, "rgba(4,38,59,0.88)");
  band.addColorStop(1, "rgba(4,38,59,0)");
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, viewW, 196);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 78px system-ui, sans-serif";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "rgba(4,38,59,0.9)";
  ctx.strokeText("EVERY QUEST GROWS", viewW / 2, 54);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("EVERY QUEST GROWS", viewW / 2, 54);
  ctx.font = "900 78px system-ui, sans-serif";
  ctx.strokeText("A NEW CONTINENT!", viewW / 2, 134);
  ctx.fillStyle = GOLD;
  ctx.fillText("A NEW CONTINENT!", viewW / 2, 140);
  // Numbers strip.
  const stripY = viewH - 64;
  ctx.fillStyle = "rgba(4,38,59,0.9)";
  ctx.fillRect(0, stripY, viewW, 64);
  ctx.fillStyle = ORANGE;
  ctx.fillRect(0, stripY, viewW, 6);
  ctx.fillStyle = "#ffffff";
  const numbers = "960 QUESTS · 1,440 LANDMARKS · 48 DISTRICTS · 384 NEIGHBORS";
  let numbersSize = 40;
  ctx.font = `900 ${numbersSize}px system-ui, sans-serif`;
  while (ctx.measureText(numbers).width > viewW - 48 && numbersSize > 20) {
    numbersSize -= 2;
    ctx.font = `900 ${numbersSize}px system-ui, sans-serif`;
  }
  ctx.fillText(numbers, viewW / 2, stripY + 36);
  ctx.restore();
}

function truncate(value, max) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Settings panel: five toggles, arrows + Enter (O closes). */
function paintSettingsPanel(ctx, state, viewW, viewH) {
  const frame = panelFrame(
    ctx, viewW, viewH,
    "⚙ SETTINGS",
    `↑↓ choose · Enter toggles · continent ${Math.round(overallCompletion(state) * 100)}% complete · O closes`,
  );
  SETTING_DEFS.forEach((def, i) => {
    const y = frame.y + 150 + i * 62;
    const selected = i === state.panelIndex;
    const on = settingOn(state, def.id);
    if (selected) {
      ctx.fillStyle = "rgba(255,210,63,0.20)";
      roundRect(ctx, frame.x + 60, y - 26, frame.w - 120, 52, 14);
      ctx.fill();
    }
    text(ctx, `${selected ? "▶ " : "  "}${def.name}`, frame.x + 92, y - 8, 21);
    text(ctx, def.blurb, frame.x + 92, y + 18, 15, "#bfe9ff", "left", "normal");
    // Toggle pill.
    const pillX = frame.x + frame.w - 190;
    ctx.fillStyle = on ? "#22c55e" : "rgba(255,255,255,0.25)";
    roundRect(ctx, pillX, y - 17, 86, 34, 17);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(pillX + (on ? 64 : 22), y, 13, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, on ? "ON" : "OFF", pillX + 43, y + 34, 13, on ? "#7CFC9A" : "#bfe9ff", "center");
  });
  text(
    ctx,
    "Progress saves automatically in this browser. H for help, R in help resets the save.",
    viewW / 2, frame.y + frame.h - 34, 15.5, "#bfe9ff", "center", "normal",
  );
}

/** Continent guide: six pages of biomes, vehicles, factions and more. */
function paintGuidePanel(ctx, state, viewW, viewH) {
  const page = GUIDE_PAGES[state.panelIndex % GUIDE_PAGES.length];
  const frame = panelFrame(
    ctx, viewW, viewH,
    `📚 CONTINENT GUIDE — ${page.title}`,
    `←→ turn pages (${(state.panelIndex % GUIDE_PAGES.length) + 1}/${GUIDE_PAGES.length}) · Y closes`,
  );
  // Page tabs.
  GUIDE_PAGES.forEach((tab, i) => {
    const x = frame.x + 70 + i * 128;
    const active = i === state.panelIndex % GUIDE_PAGES.length;
    ctx.fillStyle = active ? GOLD : "rgba(255,255,255,0.16)";
    roundRect(ctx, x, frame.y + 104, 116, 30, 15);
    ctx.fill();
    text(
      ctx,
      tab.id[0].toUpperCase() + tab.id.slice(1),
      x + 58, frame.y + 120, 14.5,
      active ? INK : "#ffffff", "center",
    );
  });
  page.lines.slice(0, 13).forEach((line, i) => {
    const y = frame.y + 176 + i * 30;
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.10)";
    roundRect(ctx, frame.x + 48, y - 14, frame.w - 96, 28, 8);
    ctx.fill();
    text(ctx, truncate(line, 92), frame.x + 68, y + 1, 16, "#ffffff", "left", "normal");
  });
}
