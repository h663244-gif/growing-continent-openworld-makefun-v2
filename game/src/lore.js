// lore.js — every district has a past, written when it rises.
//
// A district's founding story, motto and festival are generated from its
// biome, faction and name, deterministically. The journal records the
// story the moment the land dries, so growing the continent also writes
// its history — 48 short chapters, one per shore.

import { biomeOf, factionById } from "./catalog.js";
import { mulberry32, hashString, pick } from "./rng.js";

const FOUNDING_OPENERS = [
  "The old charts call it a rumour with a harbour",
  "Sailors swore the shallows here sang on calm nights",
  "The tide readers marked this spot with a gold pin generations ago",
  "Its name was kept in the atlas margin, waiting",
  "Grandmothers told of streets under this water",
  "The first map of the sea left this page blank on purpose",
];

const FOUNDING_MIDDLES = {
  meadow: "and when it rose, the clover came up already in bloom",
  ember: "and when it rose, the kilns were still warm from the old world",
  frost: "and when it rose, the ice bells rang themselves dry",
  jungle: "and when it rose, the canopy shook off the sea like rain",
  dune: "and when it rose, the spice in the storehouses was dry",
  coral: "and when it rose, the lagoon kept its pearls polished",
  violet: "and when it rose, the crystals lit the streets before the lamps",
  harvest: "and when it rose, the wheat stood ready as if sown yesterday",
};

const FOUNDING_ENDINGS = [
  "The neighbours moved in before the foam settled.",
  "The guardian at the shrine pretended it had never slept.",
  "By dusk there was a market, by dawn a queue for quests.",
  "The bridgewrights called it the finest stitching yet.",
  "Someone planted the first garden within the hour.",
  "The bell ringer rang until the whole channel heard.",
];

const MOTTOS = {
  tidewardens: "Hold the bridge, greet the storm.",
  emberguild: "Warm shores, warmer welcomes.",
  cartographers: "Written land is risen land.",
  bloomkeepers: "First the garden, then the town.",
};

const FESTIVALS = [
  "the Festival of First Footprints",
  "the Night of a Thousand Lanterns",
  "the Kite Regatta",
  "the Harvest of Singing Shells",
  "the Bridge-Builders' Ball",
  "the Day the Sea Gave It Back",
  "the Guardian's Waking Fair",
  "the Market of Twelve Goods",
];

/**
 * The lore card for one district: founding story, motto, festival and
 * the flavour the district is known for. Pure and deterministic.
 */
export function districtLore(district) {
  const rng = mulberry32(hashString(`lore:${district.id}:${district.name}`));
  const biome = biomeOf(district);
  const faction = factionById(district.factionId);
  const story = [
    pick(rng, FOUNDING_OPENERS),
    FOUNDING_MIDDLES[biome.id] || FOUNDING_MIDDLES.meadow,
  ].join(", ") + ". " + pick(rng, FOUNDING_ENDINGS);
  return {
    districtId: district.id,
    name: district.name,
    story,
    motto: MOTTOS[district.factionId],
    festival: pick(rng, FESTIVALS),
    knownFor: biome.flavour[district.id % biome.flavour.length],
    factionName: faction.name,
    population: district.population,
  };
}

/** One-line journal detail for a district rising. */
export function riseJournalDetail(district, risenCount) {
  const lore = districtLore(district);
  return `District ${risenCount} of 48 · “${lore.motto}” · known for ${lore.knownFor}. ${lore.story}`;
}

/** Festival announcement when a district's festival day arrives. */
export function festivalLine(district) {
  const lore = districtLore(district);
  return `🎉 ${district.name} celebrates ${lore.festival} today!`;
}

/**
 * Which risen district celebrates today, rotating by day count so the
 * continent always has a party somewhere once enough land exists.
 */
export function festivalDistrict(state) {
  const risen = state.catalog.districts.filter((d) => state.risen.has(d.id));
  if (risen.length === 0) return null;
  const day = Math.floor(state.time / 300);
  return risen[day % risen.length];
}
