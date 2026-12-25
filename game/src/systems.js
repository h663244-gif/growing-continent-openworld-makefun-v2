// systems.js — the seven systems V2 adds on top of the rising continent.
//
//   1. Seasons      — a turning wheel that re-rules the world (ice, speed,
//                     harvest value, regrowth), not just a colour tint.
//   2. Factions     — reputation with four guilds, perks at thresholds.
//   3. Crafting     — collectibles become permanent upgrades.
//   4. Guardians    — a timed ring trial asleep at every district shrine.
//   5. Trade routes — twelve goods, per-district prices, buy low sell high.
//   6. Journal      — discoveries and photographs, recorded and paid.
//   7. Storms       — weather that floods bridges and reroutes travel.
//
// Every function here takes the plain state object from state.js and
// returns event objects ({type, text}) for the HUD and audio layers, so
// rules never draw and painters never decide.

import {
  SEASONS,
  SEASON_SECONDS,
  FACTIONS,
  RECIPES,
  TRADE_GOODS,
  factionById,
} from "./catalog.js";
import { clamp, distance } from "./rng.js";

// ------------------------------------------------------------------ seasons

/** The season the world is currently in. */
export function currentSeason(state) {
  return SEASONS[state.seasonIndex % SEASONS.length];
}

/** 0..1 progress through the current season. */
export function seasonProgress(state) {
  return clamp(state.seasonT / SEASON_SECONDS, 0, 1);
}

/**
 * Advance the season wheel. On a turn, apply the new season's rule:
 * spring regrows collectibles on risen land; the rest are read live by
 * movement, pricing and terrain, so they need no bookkeeping here.
 */
export function advanceSeason(state, dt) {
  const events = [];
  state.seasonT += dt;
  if (state.seasonT >= SEASON_SECONDS) {
    state.seasonT -= SEASON_SECONDS;
    state.seasonIndex = (state.seasonIndex + 1) % SEASONS.length;
    const season = currentSeason(state);
    events.push({
      type: "season",
      text: `${season.name} arrives — ${season.rule}`,
    });
    if (season.id === "spring") {
      const regrown = regrowCollectibles(state);
      if (regrown > 0) {
        events.push({ type: "toast", text: `Spring regrew ${regrown} collectibles.` });
      }
    }
  }
  return events;
}

/** Spring (and the Bloomkeepers) bring picked collectibles back. */
export function regrowCollectibles(state) {
  let regrown = 0;
  for (const item of state.catalog.collectibles) {
    if (state.risen.has(item.districtId) && state.collected.has(item.id)) {
      state.collected.delete(item.id);
      regrown++;
    }
  }
  return regrown;
}

// ------------------------------------------------------------------ weather

/** Weather kinds in cycle order, with how long each tends to last. */
export const WEATHERS = [
  { id: "clear", name: "Clear skies", seconds: 95 },
  { id: "breeze", name: "Sea breeze", seconds: 60 },
  { id: "rain", name: "Rain", seconds: 55 },
  { id: "storm", name: "Storm", seconds: 45 },
  { id: "clear", name: "Clear skies", seconds: 80 },
];

/** Are the bridges under water right now? Storms flood them. */
export function bridgesFlooded(state) {
  return state.weather === "storm";
}

/**
 * Advance weather. Storms are announced before they flood the bridges so
 * the player can choose: hurry across, take the boat, or wait it out.
 * Tidewarden reputation halves storm length.
 */
export function advanceWeather(state, dt) {
  const events = [];
  state.weatherT -= dt;
  if (state.weatherT > 0) return events;
  state.weatherIndex = (state.weatherIndex + 1) % WEATHERS.length;
  const next = WEATHERS[state.weatherIndex];
  state.weather = next.id;
  let seconds = next.seconds;
  if (next.id === "storm" && factionTier(state, "tidewardens") >= 1) {
    seconds = Math.round(seconds / 2);
  }
  state.weatherT = seconds;
  if (next.id === "storm") {
    events.push({
      type: "banner",
      text: "STORM — bridges flooded! Boats, subs and balloons still cross.",
    });
  } else if (next.id === "rain") {
    events.push({ type: "toast", text: "Rain sweeps the continent." });
  } else if (next.id === "clear") {
    events.push({ type: "toast", text: "The skies clear over the continent." });
  }
  return events;
}

/** Movement slowdown from weather for a mover class (1 = unaffected). */
export function weatherSpeedFactor(state, moverClass) {
  if (moverClass === "water" || moverClass === "air" || moverClass === "rail") return 1;
  if (state.upgrades.umbrella > 0) return 1;
  if (state.weather === "rain") return 0.88;
  if (state.weather === "storm") return 0.75;
  return 1;
}

// ----------------------------------------------------------------- factions

/** Reputation thresholds for faction tiers 1, 2 and 3. */
export const FACTION_TIERS = [40, 140, 360];

/** Current tier (0..3) with one faction. */
export function factionTier(state, factionId) {
  const rep = state.rep[factionId] || 0;
  let tier = 0;
  for (const threshold of FACTION_TIERS) if (rep >= threshold) tier++;
  return tier;
}

/**
 * Add reputation, reporting tier-ups as events so the HUD can celebrate
 * the exact moment a perk switches on.
 */
export function addReputation(state, factionId, amount) {
  const before = factionTier(state, factionId);
  state.rep[factionId] = (state.rep[factionId] || 0) + amount;
  const after = factionTier(state, factionId);
  const events = [];
  if (after > before) {
    const faction = factionById(factionId);
    events.push({
      type: "banner",
      text: `${faction.name} tier ${after} — ${faction.perkText}`,
    });
  }
  return events;
}

/** Coin multiplier on quest rewards from Ember Guild + Crown of Shores. */
export function questCoinMultiplier(state) {
  let mult = 1 + 0.1 * factionTier(state, "emberguild");
  if (state.upgrades.crown > 0) mult *= 1.25;
  return mult;
}

/** Market price multiplier from Cartographer goodwill (cheaper buying). */
export function marketBuyMultiplier(state) {
  return 1 - 0.06 * factionTier(state, "cartographers");
}

/** Collectible sale value multiplier (Bloomkeepers + autumn harvest). */
export function collectibleValueMultiplier(state) {
  let mult = 1 + 0.25 * factionTier(state, "bloomkeepers");
  if (currentSeason(state).id === "autumn") mult *= 2;
  return mult;
}

// ----------------------------------------------------------------- crafting

/** Level owned of one recipe (0 = never crafted). */
export function upgradeLevel(state, recipeId) {
  return state.upgrades[recipeId] || 0;
}

/**
 * Effective material cost of a recipe. Ember Guild tier 2+ knocks one
 * unit off the largest ingredient — guild smiths waste nothing.
 */
export function recipeCost(state, recipe) {
  const cost = { ...recipe.cost };
  if (factionTier(state, "emberguild") >= 2) {
    let biggest = null;
    for (const [material, qty] of Object.entries(cost)) {
      if (biggest === null || qty > cost[biggest]) biggest = material;
    }
    if (biggest && cost[biggest] > 1) cost[biggest] -= 1;
  }
  return cost;
}

/** Can the player craft this recipe right now? Returns a reason if not. */
export function craftCheck(state, recipe) {
  if (upgradeLevel(state, recipe.id) >= recipe.max) {
    return { ok: false, reason: "Already at max level." };
  }
  for (const [material, qty] of Object.entries(recipeCost(state, recipe))) {
    if ((state.materials[material] || 0) < qty) {
      return { ok: false, reason: `Needs ${qty} ${material}.` };
    }
  }
  return { ok: true, reason: "" };
}

/** Craft a recipe: spend materials, gain the permanent upgrade. */
export function craft(state, recipeId) {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return [{ type: "toast", text: "No such recipe." }];
  const check = craftCheck(state, recipe);
  if (!check.ok) return [{ type: "toast", text: `${recipe.name}: ${check.reason}` }];
  for (const [material, qty] of Object.entries(recipeCost(state, recipe))) {
    state.materials[material] -= qty;
  }
  state.upgrades[recipe.id] = upgradeLevel(state, recipe.id) + 1;
  state.stats.craftsDone++;
  return [{
    type: "banner",
    text: `Crafted ${recipe.name} Lv${state.upgrades[recipe.id]} — ${recipe.effect}`,
  }];
}

// ------------------------------------------------------------ derived stats

/** Walking speed after boots, faction and weather. */
export function playerWalkSpeed(state) {
  let speed = 265;
  speed *= 1 + 0.12 * upgradeLevel(state, "boots");
  speed *= weatherSpeedFactor(state, "foot");
  return speed;
}

/** Vehicle speed after season, sails, engines and faction perks. */
export function vehicleSpeed(state, vehicleType) {
  let speed = vehicleType.speed;
  if (currentSeason(state).id === "summer") speed *= 1.25;
  if ((vehicleType.id === "boat" || vehicleType.id === "balloon") && upgradeLevel(state, "sail") > 0) {
    speed *= 1 + 0.2 * upgradeLevel(state, "sail");
  }
  if ((vehicleType.id === "boat" || vehicleType.id === "submarine") && factionTier(state, "tidewardens") >= 2) {
    speed *= 1.2;
  }
  speed *= 1 + 0.15 * upgradeLevel(state, "engine");
  speed *= weatherSpeedFactor(state, vehicleType.terrain);
  return speed;
}

/** Trade cargo capacity: base, harness upgrades, car bonus handled by caller. */
export function cargoCapacity(state) {
  return 8 + 6 * upgradeLevel(state, "cargo");
}

/** Total goods currently in the hold. */
export function cargoUsed(state) {
  return Object.values(state.cargo).reduce((sum, n) => sum + n, 0);
}

/** Radius at which collectibles drift toward the player. */
export function magnetRadius(state) {
  return 46 + 55 * upgradeLevel(state, "magnet");
}

/** May the player swim the channels? Only in the lagoon wetsuit. */
export function canSwim(state) {
  return upgradeLevel(state, "wetsuit") > 0;
}

/** Radius of clear sight at night, grown by the dawn lantern. */
export function nightLightRadius(state) {
  return 340 + 220 * upgradeLevel(state, "lantern");
}

// -------------------------------------------------------------------- trade

/**
 * Live price of one good in one district: base price times the district's
 * seeded factor, drifting slowly with time and season. Autumn doubles
 * harvest goods; the drift means routes reward timing as well as distance.
 */
export function priceFor(state, districtId, goodId) {
  const good = TRADE_GOODS.find((g) => g.id === goodId);
  const goodIndex = TRADE_GOODS.indexOf(good);
  const factor = state.catalog.priceFactors[districtId][goodIndex];
  const drift = 1 + 0.18 * Math.sin(state.time / 47 + districtId * 1.7 + goodIndex * 2.3);
  let price = good.base * factor * drift;
  if (currentSeason(state).id === "autumn" && ["honey", "cider", "orchids"].includes(goodId)) {
    price *= 1.8;
  }
  // Festivals and wandering merchants make a district's market bloom.
  const event = state.currentEvent;
  if (
    event && (event.kind === "festival" || event.kind === "merchant") &&
    event.districtId === districtId
  ) {
    price *= 1.35;
  }
  return Math.max(2, Math.round(price));
}

/** Buy one unit of a good at the district the player is standing in. */
export function buyGood(state, districtId, goodId) {
  const price = Math.round(priceFor(state, districtId, goodId) * marketBuyMultiplier(state));
  if (state.coins < price) return [{ type: "toast", text: `Need ${price} coins.` }];
  if (cargoUsed(state) >= cargoCapacity(state)) {
    return [{ type: "toast", text: "Cargo hold is full — craft a Cargo Harness." }];
  }
  state.coins -= price;
  state.cargo[goodId] = (state.cargo[goodId] || 0) + 1;
  state.stats.tradesDone++;
  const good = TRADE_GOODS.find((g) => g.id === goodId);
  return [{ type: "toast", text: `Bought ${good.name} for ${price}.` }];
}

/** Sell one unit of a good; profit is the whole point of the routes. */
export function sellGood(state, districtId, goodId) {
  if (!state.cargo[goodId]) return [{ type: "toast", text: "None in the hold." }];
  const price = priceFor(state, districtId, goodId);
  state.cargo[goodId] -= 1;
  if (state.cargo[goodId] === 0) delete state.cargo[goodId];
  state.coins += price;
  state.stats.tradesDone++;
  const good = TRADE_GOODS.find((g) => g.id === goodId);
  return [{ type: "toast", text: `Sold ${good.name} for ${price}.` }];
}

/**
 * The best known sell price for a good among risen districts, so the
 * trade panel can hint where the route leads. Only risen districts are
 * known — the unrisen keep their prices secret.
 */
export function bestSellHint(state, goodId) {
  let best = null;
  for (const district of state.catalog.districts) {
    if (!state.risen.has(district.id)) continue;
    const price = priceFor(state, district.id, goodId);
    if (!best || price > best.price) best = { district, price };
  }
  return best;
}

// ---------------------------------------------------------------- guardians

/**
 * Wake a district guardian: a ring trial. Rings appear one at a time
 * around the shrine; run (or drive, or fly) through each before the
 * clock ends. The Guardian Charm buys half again as much time.
 */
export function startGuardianTrial(state, guardian) {
  const rings = [];
  for (let i = 0; i < guardian.rings; i++) {
    const angle = (i / guardian.rings) * Math.PI * 2 + guardian.id;
    const radius = 190 + (i % 3) * 90;
    rings.push({
      x: guardian.x + Math.cos(angle) * radius,
      y: guardian.y + Math.sin(angle) * radius * 0.75,
      taken: false,
    });
  }
  const baseTime = 26 + guardian.rings * 6;
  state.guardianEvent = {
    guardianId: guardian.id,
    rings,
    nextRing: 0,
    timeLeft: baseTime * (upgradeLevel(state, "charm") > 0 ? 1.5 : 1),
  };
  return [{
    type: "banner",
    text: `${guardian.name} wakes! Run the ${guardian.rings} rings before time ends.`,
  }];
}

/** Advance the guardian trial; returns events (ring taken, win, fail). */
export function updateGuardianTrial(state, dt) {
  const event = state.guardianEvent;
  if (!event) return [];
  const events = [];
  event.timeLeft -= dt;
  const ring = event.rings[event.nextRing];
  if (ring && distance(state.player.x, state.player.y, ring.x, ring.y) < 58) {
    ring.taken = true;
    event.nextRing++;
    events.push({ type: "ring", text: `Ring ${event.nextRing}/${event.rings.length}` });
    if (event.nextRing >= event.rings.length) {
      const guardian = state.catalog.guardians[event.guardianId];
      state.guardianEvent = null;
      state.guardiansAwakened.add(guardian.id);
      state.coins += guardian.rewardCoins;
      state.stats.guardiansDone++;
      events.push({
        type: "banner",
        text: `${guardian.name} bows — +${guardian.rewardCoins} coins!`,
      });
      events.push(...addReputation(state, "tidewardens", 25));
      return events;
    }
  }
  if (event.timeLeft <= 0) {
    state.guardianEvent = null;
    events.push({
      type: "toast",
      text: "The guardian sleeps again. Wake it at the shrine to retry.",
    });
  }
  return events;
}

// ------------------------------------------------------------------ journal

/**
 * Record a discovery in the journal. Cartographers pay for entries;
 * duplicates are ignored so the journal stays a true record.
 */
export function journalAdd(state, kind, title, detail) {
  const key = `${kind}:${title}`;
  if (state.journalKeys.has(key)) return [];
  state.journalKeys.add(key);
  state.journal.push({ kind, title, detail, at: Math.floor(state.time) });
  const pay = 4 * factionTier(state, "cartographers");
  if (pay > 0) state.coins += pay;
  return [{ type: "toast", text: `Journal: ${title}${pay > 0 ? ` (+${pay} coins)` : ""}` }];
}

/**
 * Take a photograph (P): records where you stood, the season, the
 * weather and the nearest landmark. Photos are journal entries and,
 * with the Continental Camera, a small income.
 */
export function takePhoto(state, districtName, nearestLandmarkName, landmarkTypeId = null) {
  const season = currentSeason(state);
  const title = `Photo ${state.photos.length + 1}: ${districtName} in ${season.name}`;
  const detail = `Near ${nearestLandmarkName}, ${state.weather} skies.`;
  state.photos.push({ title, detail, x: state.player.x, y: state.player.y });
  state.stats.photosTaken++;
  const regatta = state.currentEvent && state.currentEvent.kind === "regatta" ? 2 : 1;
  const pay = (upgradeLevel(state, "camera") > 0 ? 24 : 8) * regatta;
  state.coins += pay;
  const events = journalAdd(state, "photo", title, detail);
  events.push({ type: "photo", text: `📷 ${title} (+${pay} coins)` });
  // Photo-subject collection: first shot of each landmark kind pays a bonus.
  if (landmarkTypeId) {
    if (!state.photoSubjects) state.photoSubjects = new Set();
    if (!state.photoSubjects.has(landmarkTypeId)) {
      state.photoSubjects.add(landmarkTypeId);
      const bonus = 30;
      state.coins += bonus;
      events.push({
        type: "toast",
        text: `📸 New photo subject: ${landmarkTypeId} (${state.photoSubjects.size}/15 kinds, +${bonus} coins)`,
      });
    }
  }
  return events;
}

// -------------------------------------------------------------------- misc

/** Faction summary rows for the HUD, in catalog order. */
export function factionRows(state) {
  return FACTIONS.map((faction) => ({
    faction,
    rep: state.rep[faction.id] || 0,
    tier: factionTier(state, faction.id),
    next: FACTION_TIERS[factionTier(state, faction.id)] ?? null,
  }));
}

/** Day/night: 0 at dawn, 0.5 at dusk, 1 at next dawn. */
export function dayPhase(state) {
  return (state.time % 300) / 300;
}

/** Darkness 0..1 for the night overlay (never fully black). */
export function darkness(state) {
  const phase = dayPhase(state);
  // Daylight between 0.05 and 0.55, night either side, smooth shoulders.
  const sun = Math.sin((phase - 0.05) / 0.5 * Math.PI);
  return clamp(0.62 - sun * 0.72, 0, 0.62);
}

/**
 * Weather forecast: the next two weathers in the cycle with rough
 * timing, so a trader can plan a bridge crossing before a storm floods
 * it. Read by the HUD rail and neighbour small talk alike.
 */
export function weatherForecast(state) {
  const upcoming = [];
  let minutes = Math.max(0, Math.round(state.weatherT));
  for (let i = 1; i <= 2; i++) {
    const next = WEATHERS[(state.weatherIndex + i) % WEATHERS.length];
    upcoming.push({ id: next.id, name: next.name, inSeconds: minutes });
    minutes += next.seconds;
  }
  return upcoming;
}

/** One-line forecast for the HUD: "Next: Rain, then Storm (bridges!)". */
export function forecastLine(state) {
  const [first, second] = weatherForecast(state);
  const warn = (w) => (w.id === "storm" ? " (bridges flood!)" : "");
  return `Next: ${first.name}${warn(first)}, then ${second.name}${warn(second)}`;
}

/**
 * Season forecast: how long until the wheel turns and what rule the
 * next season brings, for planning harvests and ice crossings.
 */
export function seasonForecast(state) {
  const next = SEASONS[(state.seasonIndex + 1) % SEASONS.length];
  const secondsLeft = Math.max(0, Math.round(SEASON_SECONDS - state.seasonT));
  return {
    next,
    secondsLeft,
    line: `${next.name} in ${secondsLeft}s — ${next.rule}`,
  };
}

/**
 * A compact "world clock" summary: season, weather, day phase and the
 * next change of each. Used by the help panel footer.
 */
export function worldClockSummary(state) {
  const season = currentSeason(state);
  const phase = dayPhase(state);
  const phaseName =
    phase < 0.06 ? "dawn" :
    phase < 0.3 ? "morning" :
    phase < 0.48 ? "afternoon" :
    phase < 0.58 ? "dusk" : "night";
  return {
    season: season.name,
    weather: state.weather,
    phaseName,
    forecast: forecastLine(state),
    seasonNext: seasonForecast(state).line,
  };
}
