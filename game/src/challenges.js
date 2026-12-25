// challenges.js — a rotating daily challenge for returning players.
//
// Each in-game day picks one challenge from the table (deterministic by
// day number): finish quests, gather collectibles, photograph kinds,
// trade, fish, wake guardians. Progress is measured from a snapshot
// taken when the day begins, completion pays coins and reputation, and
// the HUD objective strip shows it under the tutorial line.

import { journalAdd, addReputation } from "./systems.js";

/** Challenge kinds: metric reads a counter, goal is the day's target. */
export const CHALLENGES = [
  { id: "quests", name: "Quest Day", goal: 3, coins: 120, metric: (s) => s.stats.questsDone, verb: "finish quests" },
  { id: "collect", name: "Gathering Day", goal: 12, coins: 90, metric: (s) => s.stats.collectiblesTaken, verb: "collect collectibles" },
  { id: "photos", name: "Photo Day", goal: 4, coins: 80, metric: (s) => s.stats.photosTaken, verb: "take photographs" },
  { id: "trade", name: "Market Day", goal: 6, coins: 110, metric: (s) => s.stats.tradesDone, verb: "make trades" },
  { id: "fish", name: "Fishing Day", goal: 3, coins: 85, metric: (s) => s.stats.fishCaught || 0, verb: "catch fish" },
  { id: "landmarks", name: "Atlas Day", goal: 15, coins: 100, metric: (s) => s.discoveredLandmarks.size, verb: "discover landmarks" },
  { id: "craft", name: "Workshop Day", goal: 2, coins: 130, metric: (s) => s.stats.craftsDone, verb: "craft upgrades" },
  { id: "guardian", name: "Guardian Day", goal: 1, coins: 150, metric: (s) => s.stats.guardiansDone, verb: "wake a guardian" },
];

/** In-game day number (300-second days, matching the day/night cycle). */
export function dayNumber(state) {
  return Math.floor(state.time / 300);
}

/** Today's challenge definition, rotating through the table. */
export function todaysChallenge(state) {
  return CHALLENGES[dayNumber(state) % CHALLENGES.length];
}

/**
 * Ensure the daily challenge snapshot exists for today; resets at dawn.
 * Returns events when a fresh challenge is announced.
 */
export function ensureDailyChallenge(state) {
  const day = dayNumber(state);
  if (state.dailyChallenge && state.dailyChallenge.day === day) return [];
  const challenge = todaysChallenge(state);
  state.dailyChallenge = {
    day,
    id: challenge.id,
    start: challenge.metric(state),
    done: false,
  };
  if (state.shotMode) return [];
  return [{
    type: "toast",
    text: `🌅 ${challenge.name}: ${challenge.verb} ×${challenge.goal} today (+${challenge.coins} coins)`,
  }];
}

/** Progress toward today's challenge: {challenge, have, goal, done}. */
export function challengeProgress(state) {
  const challenge = todaysChallenge(state);
  const record = state.dailyChallenge;
  if (!record || record.id !== challenge.id) {
    return { challenge, have: 0, goal: challenge.goal, done: false };
  }
  const have = Math.max(0, challenge.metric(state) - record.start);
  return { challenge, have, goal: challenge.goal, done: record.done };
}

/**
 * Check completion; pays coins and a little reputation with every
 * faction (the whole continent notices a good day's work).
 */
export function checkDailyChallenge(state) {
  const events = ensureDailyChallenge(state);
  const progress = challengeProgress(state);
  if (progress.done || progress.have < progress.goal) return events;
  state.dailyChallenge.done = true;
  state.coins += progress.challenge.coins;
  events.push({
    type: "banner",
    text: `🌅 ${progress.challenge.name} complete! +${progress.challenge.coins} coins`,
  });
  for (const factionId of ["tidewardens", "emberguild", "cartographers", "bloomkeepers"]) {
    events.push(...addReputation(state, factionId, 4));
  }
  events.push(
    ...journalAdd(
      state, "challenge", progress.challenge.name,
      `Completed on day ${dayNumber(state) + 1} of the rising.`,
    ),
  );
  return events;
}

/** HUD line for the objective strip. */
export function challengeLine(state) {
  const progress = challengeProgress(state);
  if (progress.done) return `🌅 ${progress.challenge.name} complete ✓`;
  return `🌅 ${progress.challenge.name}: ${progress.challenge.verb} ${Math.min(progress.have, progress.goal)}/${progress.goal}`;
}
