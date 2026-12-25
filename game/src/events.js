// events.js — the continent has a life of its own between quests.
//
// Every couple of minutes something happens somewhere risen: a festival
// in one district (prices and quest pay bloom there), a wandering
// merchant with rare stock, a meteor shower that scatters fresh
// collectibles, a balloon regatta overhead, or a tide blessing that
// calms the weather. Events are announced, timed, and read by the
// pricing and reward systems through the helpers at the bottom.

import { festivalDistrict, festivalLine } from "./lore.js";
import { journalAdd } from "./systems.js";

/** Event kinds with their durations in seconds. */
export const EVENT_KINDS = [
  { id: "festival", seconds: 110 },
  { id: "merchant", seconds: 90 },
  { id: "meteors", seconds: 70 },
  { id: "regatta", seconds: 80 },
  { id: "tide-blessing", seconds: 100 },
];

/** Seconds between event rolls. */
export const EVENT_INTERVAL = 105;

/**
 * Advance the event clock. Starts a new event when the interval passes
 * and none is running; ends the current one when its time runs out.
 * Shot poses never call this, so screenshots stay staged.
 */
export function updateEvents(state, dt) {
  const events = [];
  if (state.currentEvent) {
    state.currentEvent.t -= dt;
    if (state.currentEvent.t <= 0) {
      events.push({
        type: "toast",
        text: `${state.currentEvent.title} winds down. The continent breathes.`,
      });
      state.currentEvent = null;
      state.eventTimer = EVENT_INTERVAL;
    }
    return events;
  }
  state.eventTimer = (state.eventTimer ?? 45) - dt;
  if (state.eventTimer > 0) return events;
  events.push(...startRandomEvent(state));
  return events;
}

/** Start one event, chosen by rotation so kinds cycle fairly. */
export function startRandomEvent(state) {
  state.eventCount = (state.eventCount || 0) + 1;
  const kind = EVENT_KINDS[state.eventCount % EVENT_KINDS.length];
  const district = festivalDistrict(state);
  if (!district) return [];
  const base = { kind: kind.id, districtId: district.id, t: kind.seconds };
  switch (kind.id) {
    case "festival": {
      state.currentEvent = { ...base, title: `Festival in ${district.name}` };
      return [
        { type: "banner", text: festivalLine(district) },
        { type: "toast", text: "Quest pay and market prices bloom there while it lasts." },
        ...journalAdd(state, "festival", `Festival in ${district.name}`, festivalLine(district)),
      ];
    }
    case "merchant": {
      state.currentEvent = { ...base, title: `Wandering merchant in ${district.name}` };
      return [
        { type: "banner", text: `🧳 A wandering merchant sets up in ${district.name}!` },
        { type: "toast", text: "Trade there for festival prices on every good." },
      ];
    }
    case "meteors": {
      state.currentEvent = { ...base, title: "Meteor shower" };
      const regrown = scatterMeteorCollectibles(state);
      return [
        { type: "banner", text: "☄️ Meteor shower! Fresh collectibles scatter the shores." },
        { type: "toast", text: `${regrown} collectibles regrew across risen districts.` },
      ];
    }
    case "regatta": {
      state.currentEvent = { ...base, title: `Balloon regatta over ${district.name}` };
      return [
        { type: "banner", text: `🎈 Balloon regatta over ${district.name}!` },
        { type: "toast", text: "Photographs pay double while the balloons race." },
      ];
    }
    case "tide-blessing": {
      state.currentEvent = { ...base, title: "Tide blessing" };
      state.weather = "clear";
      state.weatherIndex = 0;
      state.weatherT = Math.max(state.weatherT, 90);
      return [
        { type: "banner", text: "🌊 The Tidewardens bless the channels — calm seas ahead." },
      ];
    }
    default:
      return [];
  }
}

/** Meteor showers regrow a scatter of picked collectibles. */
function scatterMeteorCollectibles(state) {
  let regrown = 0;
  for (const item of state.catalog.collectibles) {
    if (!state.risen.has(item.districtId)) continue;
    if (!state.collected.has(item.id)) continue;
    if ((item.id + state.eventCount) % 3 === 0) {
      state.collected.delete(item.id);
      regrown++;
    }
  }
  return regrown;
}

/** Is a festival (or merchant) boosting this district right now? */
export function districtBoosted(state, districtId) {
  const event = state.currentEvent;
  if (!event) return false;
  return (
    (event.kind === "festival" || event.kind === "merchant") &&
    event.districtId === districtId
  );
}

/** Price multiplier from events for a district's market. */
export function eventPriceMultiplier(state, districtId) {
  return districtBoosted(state, districtId) ? 1.35 : 1;
}

/** Quest coin multiplier from a festival in the quest's district. */
export function eventQuestMultiplier(state, districtId) {
  const event = state.currentEvent;
  if (event && event.kind === "festival" && event.districtId === districtId) return 1.5;
  return 1;
}

/** Photo pay multiplier during the balloon regatta. */
export function eventPhotoMultiplier(state) {
  return state.currentEvent && state.currentEvent.kind === "regatta" ? 2 : 1;
}

/** One-line event status for the HUD rail. */
export function eventStatusLine(state) {
  if (!state.currentEvent) return null;
  const minutes = Math.ceil(state.currentEvent.t);
  return `✨ ${state.currentEvent.title} (${minutes}s)`;
}
