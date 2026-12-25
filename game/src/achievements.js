// achievements.js — thirty-six milestones across every system.
//
// Achievements are predicates over the run state, checked a few times a
// second by the main loop. Each fires once, pays a small coin purse, and
// writes itself into the journal — so the journal becomes the record of
// the whole continent-growing career, not just its geography.

import { journalAdd } from "./systems.js";

/**
 * The achievement table. `test(state)` reads only public state, so new
 * milestones never need new bookkeeping: if the game already counts it,
 * an achievement can celebrate it.
 */
export const ACHIEVEMENTS = [
  { id: "first-quest", name: "First Favour", detail: "Finish your first quest.", coins: 25, test: (s) => s.stats.questsDone >= 1 },
  { id: "ten-quests", name: "Neighbourly", detail: "Finish 10 quests.", coins: 60, test: (s) => s.stats.questsDone >= 10 },
  { id: "fifty-quests", name: "Continental Courier", detail: "Finish 50 quests.", coins: 180, test: (s) => s.stats.questsDone >= 50 },
  { id: "hundred-quests", name: "Legend of the Shores", detail: "Finish 100 quests.", coins: 400, test: (s) => s.stats.questsDone >= 100 },
  { id: "quarter-continent", name: "Quarter Continent", detail: "Raise 12 of 48 districts.", coins: 120, test: (s) => s.risen.size >= 12 },
  { id: "half-continent", name: "Half a World", detail: "Raise 24 of 48 districts.", coins: 300, test: (s) => s.risen.size >= 24 },
  { id: "whole-continent", name: "The Whole Continent", detail: "Raise all 48 districts.", coins: 1500, test: (s) => s.risen.size >= 48 },
  { id: "first-landmark", name: "First Discovery", detail: "Discover a landmark.", coins: 15, test: (s) => s.discoveredLandmarks.size >= 1 },
  { id: "hundred-landmarks", name: "Cartographer's Eye", detail: "Discover 100 landmarks.", coins: 150, test: (s) => s.discoveredLandmarks.size >= 100 },
  { id: "half-landmarks", name: "Half the Atlas", detail: "Discover 720 landmarks.", coins: 600, test: (s) => s.discoveredLandmarks.size >= 720 },
  { id: "all-landmarks", name: "The Complete Atlas", detail: "Discover all 1,440 landmarks.", coins: 2000, test: (s) => s.discoveredLandmarks.size >= 1440 },
  { id: "first-collectible", name: "Pocket Treasure", detail: "Pick up a collectible.", coins: 10, test: (s) => s.stats.collectiblesTaken >= 1 },
  { id: "hundred-collectibles", name: "Magpie", detail: "Collect 100 collectibles.", coins: 120, test: (s) => s.stats.collectiblesTaken >= 100 },
  { id: "all-collectibles", name: "Every Last Shell", detail: "Collect all 720 collectibles.", coins: 1200, test: (s) => s.stats.collectiblesTaken >= 720 },
  { id: "first-craft", name: "Workshop Warm", detail: "Craft your first upgrade.", coins: 40, test: (s) => s.stats.craftsDone >= 1 },
  { id: "six-crafts", name: "Master Maker", detail: "Craft 6 upgrades.", coins: 160, test: (s) => s.stats.craftsDone >= 6 },
  { id: "crown", name: "Crown of Shores", detail: "Craft the Crown of Shores.", coins: 300, test: (s) => (s.upgrades.crown || 0) >= 1 },
  { id: "first-trade", name: "Market Day", detail: "Make your first trade.", coins: 20, test: (s) => s.stats.tradesDone >= 1 },
  { id: "twenty-trades", name: "Route Runner", detail: "Make 20 trades.", coins: 140, test: (s) => s.stats.tradesDone >= 20 },
  { id: "rich", name: "Heavy Purse", detail: "Hold 1,000 coins at once.", coins: 100, test: (s) => s.coins >= 1000 },
  { id: "very-rich", name: "Continental Banker", detail: "Hold 5,000 coins at once.", coins: 500, test: (s) => s.coins >= 5000 },
  { id: "first-photo", name: "Say Cheese", detail: "Take a photograph.", coins: 15, test: (s) => s.stats.photosTaken >= 1 },
  { id: "ten-photos", name: "Album Keeper", detail: "Take 10 photographs.", coins: 90, test: (s) => s.stats.photosTaken >= 10 },
  { id: "first-guardian", name: "Guardian's Friend", detail: "Wake a guardian and run its rings.", coins: 80, test: (s) => s.stats.guardiansDone >= 1 },
  { id: "ten-guardians", name: "Ring Runner", detail: "Wake 10 guardians.", coins: 350, test: (s) => s.stats.guardiansDone >= 10 },
  { id: "all-guardians", name: "Every Shrine Singing", detail: "Wake all 48 guardians.", coins: 1800, test: (s) => s.stats.guardiansDone >= 48 },
  { id: "tide-tier", name: "Tidewarden Ally", detail: "Reach Tidewardens tier 2.", coins: 120, test: (s) => (s.rep.tidewardens || 0) >= 140 },
  { id: "ember-tier", name: "Ember Guild Ally", detail: "Reach Ember Guild tier 2.", coins: 120, test: (s) => (s.rep.emberguild || 0) >= 140 },
  { id: "carto-tier", name: "Cartographer Ally", detail: "Reach Cartographers tier 2.", coins: 120, test: (s) => (s.rep.cartographers || 0) >= 140 },
  { id: "bloom-tier", name: "Bloomkeeper Ally", detail: "Reach Bloomkeepers tier 2.", coins: 120, test: (s) => (s.rep.bloomkeepers || 0) >= 140 },
  { id: "all-factions", name: "Friend of Every Guild", detail: "Reach tier 1 with all four factions.", coins: 250, test: (s) => ["tidewardens", "emberguild", "cartographers", "bloomkeepers"].every((f) => (s.rep[f] || 0) >= 40) },
  { id: "full-cargo", name: "Loaded Hold", detail: "Fill your cargo hold completely.", coins: 70, test: (s) => Object.values(s.cargo).reduce((a, b) => a + b, 0) >= 8 },
  { id: "journal-25", name: "Chronicler", detail: "Write 25 journal entries.", coins: 110, test: (s) => s.journal.length >= 25 },
  { id: "journal-100", name: "Historian of the Rise", detail: "Write 100 journal entries.", coins: 400, test: (s) => s.journal.length >= 100 },
  { id: "first-fish", name: "First Catch", detail: "Catch a fish from the shore.", coins: 30, test: (s) => (s.stats.fishCaught || 0) >= 1 },
  { id: "ten-fish", name: "Shore Angler", detail: "Catch 10 fish.", coins: 130, test: (s) => (s.stats.fishCaught || 0) >= 10 },
];

/**
 * Check every unearned achievement against the state. Newly earned ones
 * pay their purse and enter the journal; returns events for the HUD.
 */
export function checkAchievements(state) {
  const events = [];
  for (const achievement of ACHIEVEMENTS) {
    if (state.achievements.has(achievement.id)) continue;
    let earned = false;
    try {
      earned = achievement.test(state);
    } catch {
      earned = false;
    }
    if (!earned) continue;
    state.achievements.add(achievement.id);
    state.coins += achievement.coins;
    events.push({
      type: "banner",
      text: `🏆 ${achievement.name} — ${achievement.detail} (+${achievement.coins} coins)`,
    });
    events.push(
      ...journalAdd(state, "achievement", achievement.name, achievement.detail),
    );
  }
  return events;
}

/** Earned/total summary for the journal panel header. */
export function achievementSummary(state) {
  return { earned: state.achievements.size, total: ACHIEVEMENTS.length };
}

/** The next few unearned achievements, for hinting in the journal. */
export function nextAchievements(state, count = 3) {
  return ACHIEVEMENTS.filter((a) => !state.achievements.has(a.id)).slice(0, count);
}
