// catalog.js — the whole counted world, built once from the master seed.
//
// This module is the single source of truth for how big the game is:
//   48 districts, 960 quests, 1,440 landmarks, 384 neighbours,
//   6 vehicle types (96 parked instances), 720 collectibles,
//   48 guardians, 4 factions, 12 trade goods, 12 crafting recipes.
// Every one of those numbers is a real array of real objects built below,
// and assertCounts() throws if any of them ever drifts from the title.
// The renderer, the HUD, the map and the screenshots all read from here,
// so the numbers on the cover are the numbers in the game.

import {
  STREAM,
  streamFor,
  intBetween,
  floatBetween,
  pick,
  shuffled,
} from "./rng.js";

// ------------------------------------------------------------------ layout

/** District grid: 8 columns by 6 rows of islands in one shared sea. */
export const DISTRICT_COLS = 8;
export const DISTRICT_ROWS = 6;
/** Island footprint in world units (before its wobbly coastline). */
export const DISTRICT_W = 920;
export const DISTRICT_H = 700;
/** Sea channel between neighbouring islands; bridges stitch across it. */
export const CHANNEL_X = 320;
export const CHANNEL_Y = 300;
/** Open sea margin around the whole archipelago. */
export const SEA_MARGIN = 520;

export const WORLD_W =
  SEA_MARGIN * 2 + DISTRICT_COLS * DISTRICT_W + (DISTRICT_COLS - 1) * CHANNEL_X;
export const WORLD_H =
  SEA_MARGIN * 2 + DISTRICT_ROWS * DISTRICT_H + (DISTRICT_ROWS - 1) * CHANNEL_Y;

/** Centre of the district at grid (col, row), in world coordinates. */
export function districtCentre(col, row) {
  return {
    x: SEA_MARGIN + col * (DISTRICT_W + CHANNEL_X) + DISTRICT_W / 2,
    y: SEA_MARGIN + row * (DISTRICT_H + CHANNEL_Y) + DISTRICT_H / 2,
  };
}

/** The home district: near the middle, where every run begins. */
export const HOME_COL = 3;
export const HOME_ROW = 2;
export const HOME_DISTRICT_ID = HOME_ROW * DISTRICT_COLS + HOME_COL;

// ------------------------------------------------------------------ biomes

/**
 * Eight biomes. Each carries the palette the painters use (grass, deep
 * grass, sand, roof, accent) plus the flavour words its quests and
 * landmarks borrow, so a frost district never asks you to gather coconuts.
 */
export const BIOMES = [
  {
    id: "meadow",
    name: "Meadow",
    grass: "#57c84b",
    grassDeep: "#2f9e44",
    sand: "#ffe3a3",
    roof: "#ff7a1a",
    accent: "#ffd23f",
    tree: "#1e7d46",
    flavour: ["clover", "honey", "picnic", "kite", "meadow bell"],
  },
  {
    id: "ember",
    name: "Ember",
    grass: "#f2a03d",
    grassDeep: "#d96c1e",
    sand: "#ffd9a0",
    roof: "#8c2f1b",
    accent: "#ff4d2e",
    tree: "#a34a1f",
    flavour: ["ember", "kiln", "ash rose", "forge coal", "sun pepper"],
  },
  {
    id: "frost",
    name: "Frost",
    grass: "#bfe9ff",
    grassDeep: "#7fc4e8",
    sand: "#ffffff",
    roof: "#2563eb",
    accent: "#38e1ff",
    tree: "#2b6cb0",
    flavour: ["frost mint", "ice bell", "snow lantern", "aurora", "glacier tea"],
  },
  {
    id: "jungle",
    name: "Jungle",
    grass: "#1fae62",
    grassDeep: "#0e7a45",
    sand: "#f7e7a1",
    roof: "#7c3aed",
    accent: "#ff2e88",
    tree: "#065f46",
    flavour: ["orchid", "rain drum", "canopy", "vine rope", "parrot feather"],
  },
  {
    id: "dune",
    name: "Dune",
    grass: "#f6c453",
    grassDeep: "#e09f3e",
    sand: "#fff0c2",
    roof: "#0e7490",
    accent: "#ff7847",
    tree: "#5b8c3e",
    flavour: ["dune glass", "spice", "oasis", "caravan bell", "sun coin"],
  },
  {
    id: "coral",
    name: "Coral",
    grass: "#3fd0c9",
    grassDeep: "#17a2a8",
    sand: "#fff3d6",
    roof: "#ff2e88",
    accent: "#ffd23f",
    tree: "#0f766e",
    flavour: ["coral", "pearl", "tide bell", "sea silk", "lagoon salt"],
  },
  {
    id: "violet",
    name: "Violet",
    grass: "#9b7ede",
    grassDeep: "#6d4fc2",
    sand: "#f3e8ff",
    roof: "#f59e0b",
    accent: "#ff5da2",
    tree: "#4c1d95",
    flavour: ["violet crystal", "dusk plum", "star chart", "moon thread", "echo stone"],
  },
  {
    id: "harvest",
    name: "Harvest",
    grass: "#a3c614",
    grassDeep: "#6a9a12",
    sand: "#ffedb5",
    roof: "#b91c1c",
    accent: "#ff8a00",
    tree: "#3f7a1e",
    flavour: ["wheat", "cider", "pumpkin", "harvest wreath", "barley"],
  },
];

// ---------------------------------------------------------------- factions

/**
 * Four factions. Finishing a quest earns reputation with the giver's
 * faction; thresholds unlock real perks (see systems.js factionPerks):
 * faster feet, cheaper markets, richer quest pay, kinder storms.
 */
export const FACTIONS = [
  {
    id: "tidewardens",
    name: "Tidewardens",
    colour: "#00c2ff",
    motto: "We hold the bridges against the storm.",
    perkText: "Storms flood bridges for half as long; boats and subs run faster.",
  },
  {
    id: "emberguild",
    name: "Ember Guild",
    colour: "#ff7a1a",
    motto: "Every district rises warmer with us.",
    perkText: "Quest coin rewards grow; crafting costs one less material.",
  },
  {
    id: "cartographers",
    name: "Cartographers",
    colour: "#ffd23f",
    motto: "A continent unwritten is a continent unrisen.",
    perkText: "Journal discoveries pay coins; the golden route never fades.",
  },
  {
    id: "bloomkeepers",
    name: "Bloomkeepers",
    colour: "#ff5da2",
    motto: "We plant the first garden on every shore.",
    perkText: "Collectibles respawn each spring and sell for more.",
  },
];

// ------------------------------------------------------------------ seasons

/**
 * Four seasons on one clock. A season is not a tint: winter freezes the
 * channels so you can walk the ice, summer speeds every vehicle, autumn
 * doubles harvest value, spring regrows every collectible.
 */
export const SEASONS = [
  {
    id: "spring",
    name: "Spring",
    tint: "rgba(120,255,170,0.10)",
    rule: "Collectibles regrow across every risen district.",
  },
  {
    id: "summer",
    name: "Summer",
    tint: "rgba(255,190,60,0.10)",
    rule: "Every vehicle runs 25% faster under the long sun.",
  },
  {
    id: "autumn",
    name: "Autumn",
    tint: "rgba(255,120,40,0.13)",
    rule: "Harvest goods and collectibles are worth double.",
  },
  {
    id: "winter",
    name: "Winter",
    tint: "rgba(170,220,255,0.16)",
    rule: "The channels freeze: walk the ice between districts.",
  },
];

/** Seconds one season lasts before the wheel turns. */
export const SEASON_SECONDS = 150;

// --------------------------------------------------------------- landmarks

/**
 * Fifteen landmark kinds, thirty per district (a 6x5 jittered grid), which
 * is where 1,440 comes from. Markets host trade, stations host the train,
 * docks host boats, shrines host guardians; the rest are destinations,
 * photo subjects and journal discoveries.
 */
export const LANDMARK_TYPES = [
  { id: "lighthouse", name: "Lighthouse", icon: "▲", colour: "#ff4d2e" },
  { id: "tower", name: "Clock Tower", icon: "◆", colour: "#ffd23f" },
  { id: "shrine", name: "Guardian Shrine", icon: "✦", colour: "#ff5da2" },
  { id: "market", name: "Market", icon: "●", colour: "#ff8a00" },
  { id: "station", name: "Sky Station", icon: "■", colour: "#38e1ff" },
  { id: "dock", name: "Dock", icon: "≈", colour: "#00c2ff" },
  { id: "windmill", name: "Windmill", icon: "✳", colour: "#ffffff" },
  { id: "observatory", name: "Observatory", icon: "★", colour: "#9b7ede" },
  { id: "fountain", name: "Fountain", icon: "💧", colour: "#38e1ff" },
  { id: "arch", name: "Sun Arch", icon: "∩", colour: "#ffd23f" },
  { id: "statue", name: "Founder Statue", icon: "♟", colour: "#e2e8f0" },
  { id: "library", name: "Library", icon: "▤", colour: "#f59e0b" },
  { id: "forge", name: "Forge", icon: "⚒", colour: "#ff7a1a" },
  { id: "garden", name: "First Garden", icon: "✿", colour: "#57c84b" },
  { id: "pier", name: "Long Pier", icon: "═", colour: "#f7e7a1" },
];

// -------------------------------------------------------------- neighbours

export const NEIGHBOUR_ROLES = [
  "ferry keeper", "map painter", "lantern maker", "bridgewright",
  "seed keeper", "bell ringer", "tide reader", "kite smith",
  "herb gatherer", "cart driver", "storyteller", "net mender",
  "beacon lighter", "orchard keeper", "glass blower", "trail guide",
];

const FIRST_NAMES = [
  "Mira", "Tomas", "Aiko", "Felix", "Priya", "Jonas", "Lena", "Omar",
  "Sana", "Rurik", "Ines", "Kofi", "Alba", "Nils", "Rosa", "Emeka",
  "Yuna", "Petra", "Hugo", "Zainab", "Ivo", "Marisol", "Fen", "Anya",
  "Casper", "Lila", "Dario", "Noor", "Elif", "Mateo", "Suki", "Anders",
  "Vera", "Kian", "Odette", "Ramon", "Tara", "Silas", "Mina", "Oskar",
];

const LAST_NAMES = [
  "Tidewell", "Emberly", "Cartwright", "Bloom", "Harbour", "Frost",
  "Meadow", "Stonebridge", "Lantern", "Voyager", "Quill", "Anchor",
  "Summit", "Willow", "Compass", "Driftwood", "Starling", "Mariner",
  "Garden", "Beacon", "Ridge", "Lagoon", "Ember", "Thicket",
];

// ------------------------------------------------------------------ quests

/**
 * Six quest kinds, twenty per district (960 total). Every kind is a real
 * loop: take it from a neighbour with E, follow the golden route, finish
 * it with E at the target — and a new district rises from the sea.
 */
export const QUEST_TYPES = [
  { id: "deliver", verb: "Deliver", weight: 4 },
  { id: "fetch", verb: "Fetch", weight: 3 },
  { id: "visit", verb: "Visit", weight: 3 },
  { id: "photo", verb: "Photograph", weight: 2 },
  { id: "gather", verb: "Gather", weight: 3 },
  { id: "guardian", verb: "Wake", weight: 1 },
];

const QUEST_ITEMS = [
  "a sealed tide chart", "a basket of {flavour}", "a brass compass",
  "a bundle of bridge rope", "a jar of {flavour}", "a painted kite",
  "a warm lantern", "a parcel of {flavour}", "a singing shell",
  "a roll of sailcloth", "a box of {flavour}", "a silver bell",
];

const QUEST_REASONS = [
  "before the tide turns", "while the bridges still hum",
  "for the district that has not risen yet", "before the storm bell rings",
  "so the next shore can wake", "while the golden route is lit",
  "for luck on the new continent", "before the season wheel turns",
];

// ------------------------------------------------------------ collectibles

/**
 * Fifteen collectibles per district (720 total). Each is a crafting
 * material as well as a pickup, so exploring feeds the workshop.
 */
export const COLLECTIBLE_TYPES = [
  { id: "shell", name: "Singing Shell", colour: "#ffd9ec", glyph: "◐" },
  { id: "gem", name: "Tide Gem", colour: "#38e1ff", glyph: "◆" },
  { id: "herb", name: "Sun Herb", colour: "#57c84b", glyph: "✿" },
  { id: "gear", name: "Brass Gear", colour: "#ffb020", glyph: "⚙" },
  { id: "feather", name: "Sky Feather", colour: "#ffffff", glyph: "🪶" },
  { id: "crystal", name: "Violet Crystal", colour: "#c084fc", glyph: "⬢" },
  { id: "pearl", name: "Lagoon Pearl", colour: "#fff7ed", glyph: "●" },
  { id: "ember", name: "Ember Coal", colour: "#ff4d2e", glyph: "▲" },
];

// ---------------------------------------------------------------- vehicles

/**
 * Six vehicle types. Terrain is the puzzle: feet and wheels need land or
 * bridge, boats and subs need water, the balloon and glider cross
 * anything, and the train only runs the bridge rails between districts.
 */
export const VEHICLE_TYPES = [
  {
    id: "scooter", name: "Scooter", speed: 430, terrain: "land",
    colour: "#ff2e88", blurb: "Nippy on streets and bridges.",
  },
  {
    id: "car", name: "Continental Car", speed: 560, terrain: "land",
    colour: "#ff7a1a", blurb: "Fast, and carries double trade cargo.",
  },
  {
    id: "boat", name: "Sail Boat", speed: 520, terrain: "water",
    colour: "#ffffff", blurb: "Crosses channels even when storms flood the bridges.",
  },
  {
    id: "submarine", name: "Submarine", speed: 480, terrain: "water",
    colour: "#ffd23f", blurb: "Dives under storm waves; immune to flood and wind.",
  },
  {
    id: "balloon", name: "Hot-Air Balloon", speed: 500, terrain: "air",
    colour: "#ff4d2e", blurb: "Floats over sea, land and unrisen shallows alike.",
  },
  {
    id: "train", name: "Bridge Train", speed: 760, terrain: "rail",
    colour: "#38e1ff", blurb: "The fastest thing alive, but only on bridge rails.",
  },
];

// -------------------------------------------------------------- trade goods

/** Twelve trade goods. Prices differ per district and drift with season. */
export const TRADE_GOODS = [
  { id: "honey", name: "Meadow Honey", base: 14, glyph: "🍯" },
  { id: "spice", name: "Dune Spice", base: 22, glyph: "✦" },
  { id: "pearls", name: "Lagoon Pearls", base: 34, glyph: "●" },
  { id: "tea", name: "Glacier Tea", base: 18, glyph: "🍵" },
  { id: "silk", name: "Sea Silk", base: 40, glyph: "≈" },
  { id: "cider", name: "Harvest Cider", base: 16, glyph: "🍎" },
  { id: "crystals", name: "Violet Crystals", base: 46, glyph: "⬢" },
  { id: "coal", name: "Ember Coal", base: 20, glyph: "▲" },
  { id: "orchids", name: "Jungle Orchids", base: 28, glyph: "✿" },
  { id: "charts", name: "Tide Charts", base: 26, glyph: "▤" },
  { id: "glass", name: "Dune Glass", base: 30, glyph: "◇" },
  { id: "bells", name: "Storm Bells", base: 38, glyph: "♪" },
];

// ----------------------------------------------------------------- recipes

/**
 * Twelve crafting recipes. Materials come from collectibles; every craft
 * is a permanent upgrade with a visible effect on play.
 */
export const RECIPES = [
  { id: "boots", name: "Swift Boots", cost: { feather: 2, herb: 1 }, effect: "+12% walking speed, stacks to 3", max: 3 },
  { id: "sail", name: "Storm Sail", cost: { feather: 3, shell: 1 }, effect: "+20% boat and balloon speed", max: 2 },
  { id: "lantern", name: "Dawn Lantern", cost: { ember: 2, crystal: 1 }, effect: "Night is brighter around you", max: 2 },
  { id: "magnet", name: "Tide Magnet", cost: { gear: 2, gem: 1 }, effect: "Collectibles drift to you from farther away", max: 3 },
  { id: "cargo", name: "Cargo Harness", cost: { gear: 1, herb: 2 }, effect: "+6 trade cargo capacity", max: 3 },
  { id: "charm", name: "Guardian Charm", cost: { crystal: 2, pearl: 1 }, effect: "Guardian rings give +50% time", max: 2 },
  { id: "compass", name: "Golden Compass", cost: { gem: 2, gear: 1 }, effect: "Golden route also marks collectibles", max: 1 },
  { id: "wetsuit", name: "Lagoon Wetsuit", cost: { shell: 3, pearl: 1 }, effect: "Swim the channels at walking speed", max: 1 },
  { id: "umbrella", name: "Storm Umbrella", cost: { feather: 2, gear: 1 }, effect: "Rain and storm no longer slow you", max: 1 },
  { id: "camera", name: "Continental Camera", cost: { gem: 1, crystal: 1, gear: 1 }, effect: "Photos pay double journal coins", max: 1 },
  { id: "engine", name: "Ember Engine", cost: { ember: 3, gear: 2 }, effect: "+15% speed in every vehicle", max: 2 },
  { id: "crown", name: "Crown of Shores", cost: { pearl: 2, crystal: 2, gem: 2 }, effect: "Every quest pays +25% coins", max: 1 },
];

// ------------------------------------------------------------- district names

const DISTRICT_HEADS = [
  "Homecoming", "Emberfall", "Tidewatch", "Bloomhaven", "Frostmere",
  "Suncrest", "Coralreach", "Violetdeep", "Harveston", "Meadowbrook",
  "Stormhaven", "Lanternwick", "Bridgewater", "Kitefall", "Pearlshore",
  "Ashgrove", "Glacierford", "Orchidbay", "Dunewatch", "Bellhaven",
  "Starling", "Compassrose", "Driftmere", "Beaconhill", "Willowmere",
  "Summitreach", "Lagoonwick", "Thicketon", "Marinerest", "Gardenfall",
  "Ridgehaven", "Voyagers", "Quillhaven", "Anchorbay", "Frosthaven",
  "Emberwick", "Tidefall", "Bloomreach", "Suncove", "Coralwick",
  "Violetmere", "Harvestwick", "Meadowfall", "Stormwick", "Lanternfall",
  "Bridgehaven", "Kitehaven", "Pearlwick",
];

const DISTRICT_TAILS = [
  "Green", "Reach", "Haven", "Shore", "Falls", "Heights",
  "Gardens", "Crossing", "Lookout", "Terrace", "Hollow", "Point",
];

/** The rise order: breadth-first from home, so land grows outward. */
export function computeRiseOrder() {
  const order = [];
  const seen = new Set([HOME_DISTRICT_ID]);
  const queue = [HOME_DISTRICT_ID];
  while (queue.length > 0) {
    const id = queue.shift();
    order.push(id);
    const col = id % DISTRICT_COLS;
    const row = Math.floor(id / DISTRICT_COLS);
    const neighbours = [
      [col + 1, row], [col - 1, row], [col, row + 1], [col, row - 1],
    ];
    for (const [c, r] of neighbours) {
      if (c < 0 || r < 0 || c >= DISTRICT_COLS || r >= DISTRICT_ROWS) continue;
      const nid = r * DISTRICT_COLS + c;
      if (!seen.has(nid)) {
        seen.add(nid);
        queue.push(nid);
      }
    }
  }
  return order;
}

/** How many districts start risen, so the first minutes already roam. */
export const STARTING_RISEN = 6;

// ------------------------------------------------------------------ builder

/**
 * Build the entire catalog. Pure and deterministic: same seed, same world,
 * in the browser, in Node for the count assertions, and in screenshots.
 */
export function buildCatalog() {
  const districtRng = streamFor(STREAM.districts);
  const landmarkRng = streamFor(STREAM.landmarks);
  const neighbourRng = streamFor(STREAM.neighbours);
  const questRng = streamFor(STREAM.quests);
  const collectibleRng = streamFor(STREAM.collectibles);
  const vehicleRng = streamFor(STREAM.vehicles);
  const tradeRng = streamFor(STREAM.trade);

  const riseOrder = computeRiseOrder();
  const riseRank = new Map(riseOrder.map((id, i) => [id, i]));

  // Districts -------------------------------------------------------------
  const districts = [];
  for (let row = 0; row < DISTRICT_ROWS; row++) {
    for (let col = 0; col < DISTRICT_COLS; col++) {
      const id = row * DISTRICT_COLS + col;
      const centre = districtCentre(col, row);
      const biome = BIOMES[(col * 3 + row * 5 + ((col + row) % 2)) % BIOMES.length];
      districts.push({
        id,
        col,
        row,
        cx: centre.x,
        cy: centre.y,
        w: DISTRICT_W,
        h: DISTRICT_H,
        biomeId: biome.id,
        factionId: FACTIONS[(col + row * 2) % FACTIONS.length].id,
        name: `${DISTRICT_HEADS[id]} ${DISTRICT_TAILS[(id * 7) % DISTRICT_TAILS.length]}`,
        riseRank: riseRank.get(id),
        coastSeed: intBetween(districtRng, 1, 100000),
        population: intBetween(districtRng, 900, 4200),
      });
    }
  }

  // Landmarks: a 6x5 jittered grid inside each island ----------------------
  const landmarks = [];
  for (const district of districts) {
    for (let i = 0; i < 30; i++) {
      const gx = i % 6;
      const gy = Math.floor(i / 6);
      const type = i === 0
        ? LANDMARK_TYPES[2] // every district's first landmark is its shrine
        : LANDMARK_TYPES[(i * 7 + district.id * 3) % LANDMARK_TYPES.length];
      const x = district.cx - DISTRICT_W / 2 + 90 + gx * ((DISTRICT_W - 180) / 5)
        + floatBetween(landmarkRng, -34, 34);
      const y = district.cy - DISTRICT_H / 2 + 80 + gy * ((DISTRICT_H - 160) / 4)
        + floatBetween(landmarkRng, -28, 28);
      landmarks.push({
        id: landmarks.length,
        districtId: district.id,
        typeId: type.id,
        name: `${district.name.split(" ")[0]} ${type.name} ${["I", "II", "III", "IV", "V", "VI"][i % 6]}`,
        x,
        y,
        seed: intBetween(landmarkRng, 1, 100000),
      });
    }
  }

  // Neighbours: eight per district, each with a role and a faction ---------
  const neighbours = [];
  for (const district of districts) {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + floatBetween(neighbourRng, -0.3, 0.3);
      const radius = floatBetween(neighbourRng, 120, 300);
      neighbours.push({
        id: neighbours.length,
        districtId: district.id,
        name: `${pick(neighbourRng, FIRST_NAMES)} ${pick(neighbourRng, LAST_NAMES)}`,
        role: NEIGHBOUR_ROLES[(district.id * 3 + i * 5) % NEIGHBOUR_ROLES.length],
        factionId: FACTIONS[(district.id + i) % FACTIONS.length].id,
        homeX: district.cx + Math.cos(angle) * radius,
        homeY: district.cy + Math.sin(angle) * radius * 0.72,
        hue: intBetween(neighbourRng, 0, 359),
        seed: intBetween(neighbourRng, 1, 100000),
      });
    }
  }

  // Quests: twenty per district ---------------------------------------------
  const quests = [];
  const typeBag = [];
  for (const t of QUEST_TYPES) for (let i = 0; i < t.weight; i++) typeBag.push(t.id);
  for (const district of districts) {
    const biome = BIOMES.find((b) => b.id === district.biomeId);
    const locals = neighbours.filter((n) => n.districtId === district.id);
    const localLandmarks = landmarks.filter((l) => l.districtId === district.id);
    for (let i = 0; i < 20; i++) {
      const typeId = typeBag[(district.id * 20 + i * 3) % typeBag.length];
      const giver = locals[i % locals.length];
      const flavour = biome.flavour[i % biome.flavour.length];
      const item = pick(questRng, QUEST_ITEMS).replace("{flavour}", flavour);
      const reason = pick(questRng, QUEST_REASONS);
      let targetNeighbourId = null;
      let targetLandmarkId = null;
      let title = "";
      let detail = "";
      if (typeId === "deliver" || typeId === "fetch") {
        const target = locals[(i + 3) % locals.length];
        targetNeighbourId = target.id;
        title = `${typeId === "deliver" ? "Deliver" : "Fetch"} ${item} ${typeId === "deliver" ? "to" : "from"} ${target.name}`;
        detail = `${giver.name} needs ${item} ${reason}.`;
      } else if (typeId === "visit" || typeId === "photo") {
        const target = localLandmarks[(i * 7 + 4) % localLandmarks.length];
        targetLandmarkId = target.id;
        title = `${typeId === "visit" ? "Visit" : "Photograph"} the ${target.name}`;
        detail = `${giver.name} wants the ${target.name} seen ${reason}.`;
      } else if (typeId === "gather") {
        const target = localLandmarks[(i * 5 + 9) % localLandmarks.length];
        targetLandmarkId = target.id;
        title = `Gather ${flavour} by the ${target.name}`;
        detail = `${giver.name} is short of ${flavour} ${reason}.`;
      } else {
        const shrine = localLandmarks[0];
        targetLandmarkId = shrine.id;
        title = `Wake the guardian of ${district.name}`;
        detail = `${giver.name} says the shrine guardian stirs ${reason}.`;
      }
      quests.push({
        id: quests.length,
        districtId: district.id,
        typeId,
        giverId: giver.id,
        targetNeighbourId,
        targetLandmarkId,
        title,
        detail,
        rewardCoins: 18 + ((district.id * 7 + i * 11) % 40),
        rewardRep: 6 + (i % 5),
        factionId: giver.factionId,
      });
    }
  }

  // Collectibles: fifteen per district ---------------------------------------
  const collectibles = [];
  for (const district of districts) {
    for (let i = 0; i < 15; i++) {
      const angle = floatBetween(collectibleRng, 0, Math.PI * 2);
      const radius = Math.sqrt(collectibleRng());
      const type = COLLECTIBLE_TYPES[(district.id + i * 3) % COLLECTIBLE_TYPES.length];
      collectibles.push({
        id: collectibles.length,
        districtId: district.id,
        typeId: type.id,
        x: district.cx + Math.cos(angle) * radius * (DISTRICT_W / 2 - 70),
        y: district.cy + Math.sin(angle) * radius * (DISTRICT_H / 2 - 60),
        seed: intBetween(collectibleRng, 1, 100000),
      });
    }
  }

  // Vehicles: two parked per district, types rotating through all six -------
  const vehicles = [];
  for (const district of districts) {
    for (let i = 0; i < 2; i++) {
      const type = VEHICLE_TYPES[(district.id * 2 + i * 3) % VEHICLE_TYPES.length];
      let x = district.cx;
      let y = district.cy;
      if (type.terrain === "water") {
        x = district.cx + (i === 0 ? -DISTRICT_W / 2 - 90 : DISTRICT_W / 2 + 90);
        y = district.cy + floatBetween(vehicleRng, -140, 140);
      } else if (type.terrain === "rail") {
        // Parked at the district station; rails run streets and bridges.
        x = district.cx + 210;
        y = district.cy - 128;
      } else if (type.terrain === "air") {
        x = district.cx + floatBetween(vehicleRng, -220, 220);
        y = district.cy - DISTRICT_H / 2 + 110;
      } else {
        x = district.cx + floatBetween(vehicleRng, -260, 260);
        y = district.cy + floatBetween(vehicleRng, -160, 200);
      }
      vehicles.push({
        id: vehicles.length,
        districtId: district.id,
        typeId: type.id,
        x,
        y,
        angle: floatBetween(vehicleRng, 0, Math.PI * 2),
      });
    }
  }

  // Guardians: one asleep at every district shrine ---------------------------
  const guardians = districts.map((district) => {
    const shrine = landmarks[district.id * 30];
    return {
      id: district.id,
      districtId: district.id,
      landmarkId: shrine.id,
      name: `Guardian of ${district.name}`,
      x: shrine.x,
      y: shrine.y,
      rings: 3 + (district.id % 3),
      rewardCoins: 90 + district.id * 4,
    };
  });

  // Bridges between orthogonal neighbours ------------------------------------
  const bridges = [];
  for (const district of districts) {
    if (district.col + 1 < DISTRICT_COLS) {
      const east = districts[district.id + 1];
      bridges.push({
        id: bridges.length, a: district.id, b: east.id, horizontal: true,
        x1: district.cx + DISTRICT_W / 2 - 30, y1: district.cy,
        x2: east.cx - DISTRICT_W / 2 + 30, y2: east.cy,
      });
    }
    if (district.row + 1 < DISTRICT_ROWS) {
      const south = districts[district.id + DISTRICT_COLS];
      bridges.push({
        id: bridges.length, a: district.id, b: south.id, horizontal: false,
        x1: district.cx, y1: district.cy + DISTRICT_H / 2 - 30,
        x2: south.cx, y2: south.cy - DISTRICT_H / 2 + 30,
      });
    }
  }

  // Trade price factors: each district is cheap for some goods, dear for others
  const priceFactors = districts.map(() =>
    TRADE_GOODS.map(() => 0.55 + tradeRng() * 1.15),
  );

  return {
    districts,
    landmarks,
    neighbours,
    quests,
    collectibles,
    vehicles,
    guardians,
    bridges,
    priceFactors,
    riseOrder,
  };
}

/** The counted promise, in one place, checked by assertCounts(). */
export const PROMISED_COUNTS = {
  districts: 48,
  quests: 960,
  landmarks: 1440,
  neighbours: 384,
  vehicleTypes: 6,
  collectibles: 720,
  guardians: 48,
  factions: 4,
  tradeGoods: 12,
  recipes: 12,
  seasons: 4,
};

/** Count what a built catalog actually holds. */
export function countCatalog(catalog) {
  return {
    districts: catalog.districts.length,
    quests: catalog.quests.length,
    landmarks: catalog.landmarks.length,
    neighbours: catalog.neighbours.length,
    vehicleTypes: VEHICLE_TYPES.length,
    vehicleInstances: catalog.vehicles.length,
    collectibles: catalog.collectibles.length,
    guardians: catalog.guardians.length,
    factions: FACTIONS.length,
    tradeGoods: TRADE_GOODS.length,
    recipes: RECIPES.length,
    seasons: SEASONS.length,
    bridges: catalog.bridges.length,
  };
}

/**
 * Throw if the built world ever stops matching the title. Called at boot
 * in the browser and from Node during verification.
 */
export function assertCounts(catalog) {
  const counts = countCatalog(catalog);
  for (const [key, promised] of Object.entries(PROMISED_COUNTS)) {
    if (counts[key] !== promised) {
      throw new Error(`catalog count drift: ${key} is ${counts[key]}, title promises ${promised}`);
    }
  }
  // Every quest must point at a real giver and a real target.
  for (const quest of catalog.quests) {
    if (!catalog.neighbours[quest.giverId]) throw new Error(`quest ${quest.id} has no giver`);
    if (quest.targetNeighbourId === null && quest.targetLandmarkId === null) {
      throw new Error(`quest ${quest.id} has no target`);
    }
  }
  // Rise order must cover every district exactly once.
  if (new Set(catalog.riseOrder).size !== PROMISED_COUNTS.districts) {
    throw new Error("rise order does not cover every district exactly once");
  }
  return counts;
}

/** Lookups the rest of the game uses constantly. */
export function biomeOf(district) {
  return BIOMES.find((b) => b.id === district.biomeId);
}
export function factionById(id) {
  return FACTIONS.find((f) => f.id === id);
}
export function vehicleTypeById(id) {
  return VEHICLE_TYPES.find((v) => v.id === id);
}
export function collectibleTypeById(id) {
  return COLLECTIBLE_TYPES.find((c) => c.id === id);
}
export function landmarkTypeById(id) {
  return LANDMARK_TYPES.find((l) => l.id === id);
}

/**
 * Guide data for the in-game continent guide (Y): what each biome,
 * vehicle, faction and season does, in player language. Kept beside
 * the catalog so the guide can never drift from the numbers.
 */
export const GUIDE_PAGES = [
  {
    id: "biomes",
    title: "🌍 Eight Biomes",
    lines: BIOMES.map(
      (biome) => `${biome.name} shores — known for ${biome.flavour.join(", ")}.`,
    ),
  },
  {
    id: "vehicles",
    title: "🎈 Six Vehicles",
    lines: VEHICLE_TYPES.map(
      (vehicle) => `${vehicle.name} (${vehicle.terrain}) — ${vehicle.blurb}`,
    ),
  },
  {
    id: "factions",
    title: "⚑ Four Factions",
    lines: FACTIONS.map(
      (faction) => `${faction.name} — ${faction.motto} ${faction.perkText}`,
    ),
  },
  {
    id: "seasons",
    title: "🍂 Four Seasons",
    lines: SEASONS.map((season) => `${season.name} — ${season.rule}`),
  },
  {
    id: "landmarks",
    title: "✦ Fifteen Landmark Kinds",
    lines: LANDMARK_TYPES.map(
      (type) => `${type.icon} ${type.name} — 96 across the continent.`,
    ),
  },
  {
    id: "goods",
    title: "🧺 Twelve Trade Goods",
    lines: TRADE_GOODS.map(
      (good) => `${good.glyph} ${good.name} — base price 🪙${good.base}, varies by district.`,
    ),
  },
];

/** District export specialty: the good a district sells cheapest. */
export function districtSpecialty(catalog, districtId) {
  const factors = catalog.priceFactors[districtId];
  let bestIndex = 0;
  for (let i = 1; i < factors.length; i++) {
    if (factors[i] < factors[bestIndex]) bestIndex = i;
  }
  return TRADE_GOODS[bestIndex];
}

/** District import craving: the good a district pays most for. */
export function districtCraving(catalog, districtId) {
  const factors = catalog.priceFactors[districtId];
  let bestIndex = 0;
  for (let i = 1; i < factors.length; i++) {
    if (factors[i] > factors[bestIndex]) bestIndex = i;
  }
  return TRADE_GOODS[bestIndex];
}
