// dialogue.js — what the 384 neighbours say when you stop to talk.
//
// Quest givers have their quest text in the catalog; this module is for
// everyone else, and for the same people between quests. Lines are
// chosen deterministically from role, faction, season, weather and how
// much of the continent has risen — so the town gossip actually tracks
// the world you are growing.

import { factionById } from "./catalog.js";
import { currentSeason, bridgesFlooded } from "./systems.js";

/** Role flavour: three lines per trade, in catalog role order. */
const ROLE_LINES = {
  "ferry keeper": [
    "Channels are calm today. Boats love a calm channel.",
    "Mind the flooded bridges in a storm — my ferry earns its keep then.",
    "Every new shore means new crossings. I can hardly keep up.",
  ],
  "map painter": [
    "I repaint the atlas every time a district rises. My wrist aches happily.",
    "Dashed shores on the map? Those are just land that hasn't met you yet.",
    "A continent unwritten is a continent unrisen, as we say.",
  ],
  "lantern maker": [
    "A dawn lantern turns night into a stroll. Craft one, you'll see.",
    "I light the bridge lamps. Storms try to argue; the lamps win.",
    "Warm light, warm welcome — that's the whole trade.",
  ],
  "bridgewright": [
    "Bridges stitch themselves when land rises. I just check the stitching.",
    "Eighty-two bridges when the continent is whole. I counted the shallows.",
    "The train rails run my decks. Finest sound in the world, that rumble.",
  ],
  "seed keeper": [
    "Spring regrows what you picked. The shore provides, twice.",
    "I keep seeds for districts that don't exist yet. Optimism, labelled.",
    "Plant the first garden on every shore — Bloomkeeper law.",
  ],
  "bell ringer": [
    "I ring for risings, storms and market days. Mostly risings, lately.",
    "Hear that? That's a new shore clearing its throat.",
    "Storm bells sell well two districts over. Don't tell the market.",
  ],
  "tide reader": [
    "The shallows hum a day before they rise. You can hear it in the shells.",
    "Winter ice will hold your weight. Summer ice is just a rumour.",
    "Tides keep the continent's diary. I just read it aloud.",
  ],
  "kite smith": [
    "Balloons are just kites with ambitions. I respect that.",
    "A sky feather here, a feather there — swift boots, eventually.",
    "Wind over the channels could carry a house. Nearly carried mine.",
  ],
  "herb gatherer": [
    "Sun herbs grow by the gardens. Autumn makes them worth double.",
    "Gather by the landmarks; the old stones keep the soil kind.",
    "My basket's full and the district isn't even a week risen.",
  ],
  "cart driver": [
    "Scooters for streets, cars for cargo, trains for glory.",
    "Trade goods ride better than I do. Pearls never complain.",
    "Roads appear with the land. Best paving crew in the world: the sea.",
  ],
  "storyteller": [
    "They say the continent was whole once, and the sea borrowed it.",
    "Every quest is a chapter. You're writing a very long book.",
    "Ask me about the guardian who slept through three risings.",
  ],
  "net mender": [
    "Fish jump where the shallows glow. Cast from any shore with G.",
    "Nets, sails, bridges — everything here is mended into place.",
    "A singing shell in the net means luck. Or a very musical fish.",
  ],
  "beacon lighter": [
    "Lighthouses sweep the channels so boats find the new shores.",
    "I light beacons for districts still dreaming under water.",
    "Dark night, bright lantern, safe crossing. Simple recipe.",
  ],
  "orchard keeper": [
    "Autumn doubles the harvest. I plan my whole year around it.",
    "Meadow honey sells dear in the frost districts. Route knowledge!",
    "New land, new orchards. The trees arrive before the houses, somehow.",
  ],
  "glass blower": [
    "Dune glass, violet crystal — the continent is full of shine.",
    "A tide gem in the forge makes the whole street glow.",
    "I blow bottles for cider that hasn't been pressed yet.",
  ],
  "trail guide": [
    "Follow the golden route and you'll never be lost. Mostly.",
    "Guardians guard rings, not treasure. Run the rings, earn the bow.",
    "The map's dashed shores are tomorrow's trails. Walk them soon.",
  ],
};

/** Faction greetings, spoken by members between quests. */
const FACTION_LINES = {
  tidewardens: "Tidewardens hold the bridges against the storm.",
  emberguild: "The Ember Guild keeps every risen shore warm.",
  cartographers: "Cartographers write the land as it rises.",
  bloomkeepers: "Bloomkeepers plant the first garden on every shore.",
};

/** Season remarks anyone might make. */
const SEASON_LINES = {
  spring: "Spring! Everything picked grows back — gather freely.",
  summer: "Summer roads are fast roads. Even the balloon hurries.",
  autumn: "Autumn harvest: everything gathered is worth double.",
  winter: "Winter froze the channels. Walk the ice while it lasts.",
};

/** Lines keyed to how much continent exists so far. */
function progressLine(state) {
  const risen = state.risen.size;
  if (risen >= 48) return "The whole continent, risen. We live in the finished map now.";
  if (risen >= 36) return "Three quarters of a continent! The shallows are getting shy.";
  if (risen >= 24) return "Half a continent and counting. The map painters are thrilled.";
  if (risen >= 12) return "A quarter risen already. The sea is losing gracefully.";
  return "Six shores and a dream. Every quest adds another.";
}

/**
 * One line of talk from a neighbour. Selection rotates with time and
 * neighbour id so repeat chats vary, but the ingredients — role,
 * faction, season, weather, progress — always reflect the real world.
 */
export function talkLine(state, neighbour) {
  if (bridgesFlooded(state)) {
    return `${neighbour.name}: “Storm's flooded the bridges! Boats, subs and balloons still cross.”`;
  }
  const pool = [];
  const roleLines = ROLE_LINES[neighbour.role] || [];
  pool.push(...roleLines);
  pool.push(FACTION_LINES[neighbour.factionId]);
  pool.push(SEASON_LINES[currentSeason(state).id]);
  pool.push(progressLine(state));
  const index = Math.abs(
    Math.floor(state.time / 9) + neighbour.id * 3,
  ) % pool.length;
  return `${neighbour.name} (${neighbour.role}): “${pool[index]}”`;
}

/** A short faction motto card for panels and toasts. */
export function factionCard(factionId) {
  const faction = factionById(factionId);
  return `${faction.name} — ${faction.motto} ${faction.perkText}`;
}

/** Weather small-talk, used by the tutorial hints. */
export function weatherAdvice(state) {
  if (bridgesFlooded(state)) return "Bridges are flooded: take a boat, submarine or balloon.";
  if (state.weather === "rain") return "Rain slows feet and wheels; a storm umbrella fixes that.";
  if (currentSeason(state).id === "winter") return "Channels are frozen: walk the ice between districts.";
  return "Clear travelling weather across the continent.";
}

const BACKSTORY_OPENERS = [
  "grew up listening to the shallows hum",
  "moved here the week the district rose",
  "keeps a chart of every bridge stitching",
  "once sailed to a shore that wasn't there yet",
  "collects singing shells by the jarful",
  "swears the guardian snores in harmony",
  "paints a new map every single rising",
  "trades gossip faster than pearls",
];

const BACKSTORY_DREAMS = [
  "dreams of riding the bridge train end to end",
  "hopes to photograph all fifteen landmark kinds",
  "wants a balloon with their name on it",
  "is saving for a crown of shores",
  "plans to fish every channel on the continent",
  "aims to wake every guardian personally",
  "will retire when the forty-eighth district rises",
  "keeps a garden ready for the next new shore",
];

/**
 * A neighbour's one-line backstory, deterministic from their seed —
 * the journal and talk system use it to make 384 people feel written.
 */
export function neighbourBackstory(neighbour) {
  const opener = BACKSTORY_OPENERS[neighbour.seed % BACKSTORY_OPENERS.length];
  const dream = BACKSTORY_DREAMS[(neighbour.seed >> 4) % BACKSTORY_DREAMS.length];
  return `${neighbour.name} the ${neighbour.role} ${opener}, and ${dream}.`;
}

/**
 * Quest hint dialogue: when the player carries an active quest, nearby
 * neighbours point them the right way instead of small talk.
 */
export function questHintLine(state, neighbour, questTitle) {
  const hints = [
    `“${questTitle} — follow the golden route, it never lies.”`,
    `“Heard about your quest. The beacon of light marks the spot.”`,
    `“Finish that job and we all get new land. No pressure!”`,
    `“Golden dashes, gold beacon, green question mark. You've got this.”`,
  ];
  const index = (neighbour.id + Math.floor(state.time / 15)) % hints.length;
  return `${neighbour.name}: ${hints[index]}`;
}

/**
 * Forecast small talk: neighbours warn about coming storms and season
 * turns, so the world's clocks are readable through its people too.
 */
export function forecastTalk(state, neighbour) {
  const lines = [];
  if (state.weather === "rain") {
    lines.push("Rain now, but check the rail — worse may follow.");
  }
  if (state.seasonT > 120) {
    lines.push("Season's about to turn. Feel it in the wind?");
  }
  lines.push(weatherAdvice(state));
  const index = (neighbour.id + Math.floor(state.time / 12)) % lines.length;
  return `${neighbour.name}: “${lines[index]}”`;
}

/**
 * Farewell lines when a quest completes nearby: the town notices land
 * rising and says so.
 */
export function riseCheer(state, neighbour) {
  const cheers = [
    "Did you feel that? New land!",
    "Another shore! The map painters are sprinting.",
    "That's the sound of a continent growing.",
    "Bridges stitching themselves — never gets old.",
    "Whoever finished that quest, drinks are on me.",
  ];
  const index = (neighbour.id + state.risen.size) % cheers.length;
  return `${neighbour.name}: “${cheers[index]}”`;
}
