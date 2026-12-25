// tutorial.js — the first hour, gently signposted.
//
// A chain of objectives that walks a new player through the whole loop:
// take a quest, finish it, watch land rise, ride a vehicle, trade,
// craft, photograph, wake a guardian. Each step checks real state, so
// a returning player with a save skips straight to where they belong,
// and the chain retires itself once the continent is underway.

/** Ordered objectives with the state test that completes each. */
export const TUTORIAL_STEPS = [
  {
    id: "take-quest",
    text: "Find a neighbour with a gold ! and press E to take a quest.",
    done: (s) => s.activeQuestId !== null || s.stats.questsDone > 0,
  },
  {
    id: "finish-quest",
    text: "Follow the golden route and press E at the target to finish.",
    done: (s) => s.stats.questsDone >= 1,
  },
  {
    id: "watch-rise",
    text: "A district is rising! Cross its new bridge and explore.",
    done: (s) => s.risen.size >= 8,
  },
  {
    id: "ride",
    text: "Press F by a scooter, boat, balloon or train to ride it.",
    done: (s) => s.vehicleId !== null || s.stats.questsDone >= 4,
  },
  {
    id: "collect",
    text: "Walk over glowing collectibles — they are crafting materials.",
    done: (s) => s.stats.collectiblesTaken >= 5,
  },
  {
    id: "craft",
    text: "Press C and craft an upgrade at the bench.",
    done: (s) => s.stats.craftsDone >= 1,
  },
  {
    id: "trade",
    text: "Press T at a market: buy where cheap, sell where dear.",
    done: (s) => s.stats.tradesDone >= 2,
  },
  {
    id: "photo",
    text: "Press P to photograph a landmark for the journal.",
    done: (s) => s.stats.photosTaken >= 1,
  },
  {
    id: "guardian",
    text: "Wake a shrine guardian with E and run its rings.",
    done: (s) => s.stats.guardiansDone >= 1,
  },
  {
    id: "fish",
    text: "Stand by a shore and press G to fish the channels.",
    done: (s) => (s.stats.fishCaught || 0) >= 1,
  },
  {
    id: "grow",
    text: "Keep questing — every finish grows the continent toward 48.",
    done: (s) => s.risen.size >= 24,
  },
];

/** The current objective, or null when the tutorial has retired. */
export function currentObjective(state) {
  if (state.shotMode) return null;
  for (const step of TUTORIAL_STEPS) {
    let done = false;
    try {
      done = step.done(state);
    } catch {
      done = false;
    }
    if (!done) return step;
  }
  return null;
}

/** Progress through the chain, for the help panel. */
export function tutorialProgress(state) {
  let done = 0;
  for (const step of TUTORIAL_STEPS) {
    try {
      if (step.done(state)) done++;
    } catch {
      // A step that cannot be read counts as not done.
    }
  }
  return { done, total: TUTORIAL_STEPS.length };
}

/** Rotating pro tips, shown in the help panel footer. */
export const PRO_TIPS = [
  "Storm coming? The forecast in the left rail warns before bridges flood.",
  "Buy where a good is cheap, sell where it is dear — the trade panel hints the best market.",
  "Winter freezes the channels: the whole continent becomes walkable.",
  "A festival district pays 50% more quest coins and 35% better market prices.",
  "Photograph each of the 15 landmark kinds once for subject bonuses.",
  "The balloon crosses anything, including unrisen shallows — scout ahead.",
  "Guardian rings give more time with a Guardian Charm crafted.",
  "Spring regrows every collectible on risen land. Gather, then gather again.",
  "Autumn doubles collectible value and harvest-goods prices.",
  "Cartographer reputation makes journal discoveries pay coins.",
  "The bridge train is the fastest vehicle alive — rails run streets and bridges.",
  "Fish during a storm for a chance at the Storm Shark Pup.",
  "Press Y for the continent guide: biomes, vehicles, factions, seasons.",
  "Daily challenges reset at dawn and pay every faction a little reputation.",
];

/** The tip of the moment, rotating every twenty seconds. */
export function currentTip(state) {
  const index = Math.floor(state.time / 20) % PRO_TIPS.length;
  return PRO_TIPS[index];
}
