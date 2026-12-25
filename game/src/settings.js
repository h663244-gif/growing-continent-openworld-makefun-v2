// settings.js — player-facing toggles, kept in the save.
//
// Clouds, ambient life, landmark labels and the minimap can each be
// switched off (O panel, arrows + Enter) for slower machines or a
// cleaner view. Defaults are all on: the continent as designed.

/** Toggle definitions in panel order. */
export const SETTING_DEFS = [
  { id: "clouds", name: "Drifting clouds & shadows", blurb: "Soft cloud shadows over the towns" },
  { id: "ambient", name: "Ambient life", blurb: "Birds, boats, fish jumps, fireflies" },
  { id: "labels", name: "Landmark labels", blurb: "Name plates near landmarks" },
  { id: "minimap", name: "Minimap", blurb: "The continent in the corner" },
  { id: "route", name: "Golden route", blurb: "The dashed path to your quest target" },
];

/** Fresh settings with everything on. */
export function defaultSettings() {
  return { clouds: true, ambient: true, labels: true, minimap: true, route: true };
}

/** Read a toggle, defaulting to on for old saves. */
export function settingOn(state, id) {
  if (!state.settings) return true;
  return state.settings[id] !== false;
}

/** Flip one toggle; returns the toast event describing the change. */
export function toggleSetting(state, id) {
  if (!state.settings) state.settings = defaultSettings();
  state.settings[id] = !settingOn(state, id);
  const def = SETTING_DEFS.find((d) => d.id === id);
  return [{
    type: "toast",
    text: `${def ? def.name : id}: ${state.settings[id] ? "on" : "off"}`,
  }];
}
