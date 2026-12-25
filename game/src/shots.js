// shots.js — deterministic screenshot poses (?shot=cover|quest|vehicle|map).
//
// Each pose stages the real game state — real districts risen, a real
// quest on the golden route, a real vehicle under the player — then
// freezes the clocks at a bright morning. Nothing is mocked up for the
// camera: if it is in a screenshot, a player can stand there too.
// The cover pose is the mechanic mid-action: a district heaving out of
// the teal sea, foam and waterfalls flying, bridge stitching to the
// risen shore, slogan and counted numbers over it.

import { HOME_DISTRICT_ID } from "./catalog.js";
import { acceptQuest } from "./state.js";

/** Pin clocks to a bright, clear summer morning for every pose. */
function pinMorning(state) {
  state.time = 62; // mid-morning in the 300s day cycle
  state.seasonIndex = 1; // summer
  state.seasonT = 40;
  state.weather = "clear";
  state.weatherIndex = 0;
  state.weatherT = 9999;
  state.banner = null;
  state.toasts = [];
  state.paused = false;
}

/** Rise the first n districts of the rise order. */
function riseFirst(state, n) {
  state.risen = new Set(state.catalog.riseOrder.slice(0, n));
  state.stats.districtsRisen = n;
}

/** Give the player a believable mid-game wallet, rep and materials. */
function stageProgress(state) {
  state.coins = 1240;
  state.rep = { tidewardens: 165, emberguild: 210, cartographers: 150, bloomkeepers: 95 };
  state.materials = { shell: 6, gem: 4, herb: 7, gear: 5, feather: 6, crystal: 3, pearl: 2, ember: 4 };
  state.stats.questsDone = 37;
  state.stats.collectiblesTaken = 128;
  state.stats.photosTaken = 9;
  state.stats.guardiansDone = 3;
  state.stats.craftsDone = 5;
  state.stats.tradesDone = 14;
  // Mark some landmarks discovered so their gold rings show.
  for (let i = 0; i < 210; i++) state.discoveredLandmarks.add(i * 3);
  for (let i = 0; i < 128; i++) state.collected.add(i * 5);
}

/** Accept a quest whose giver stands in the home district. */
function stageQuest(state) {
  const quest = state.catalog.quests.find(
    (q) => q.districtId === HOME_DISTRICT_ID && q.typeId === "deliver",
  );
  if (quest) acceptQuest(state, quest.id);
  return quest;
}

/**
 * COVER — the mechanic in one frame. Seventeen districts risen, the
 * eighteenth heaving out of the sea at centre-frame (the oversized
 * anchor), foam ring and waterfalls, a bridge stitching toward it,
 * the player watching from a hot-air balloon, golden route lit,
 * slogan and big numbers over the top and bottom.
 */
function poseCover(state, camera) {
  pinMorning(state);
  stageProgress(state);
  riseFirst(state, 17);
  const risingId = state.catalog.riseOrder[17];
  state.rising = { districtId: risingId, t: 0.68 };
  const rising = state.catalog.districts[risingId];
  stageQuest(state);
  // Player in a balloon off the rising shore, watching it come up.
  const balloon = state.vehicles.find((v) => v.typeId === "balloon");
  balloon.x = rising.cx - 430;
  balloon.y = rising.cy + 150;
  balloon.districtId = risingId;
  state.vehicleId = balloon.id;
  state.player.x = balloon.x;
  state.player.y = balloon.y;
  state.player.angle = 0;
  state.coverOverlay = true;
  camera.x = rising.cx - 150;
  camera.y = rising.cy + 30;
  camera.zoom = 0.54;
}

/**
 * QUEST — street level in the home town: neighbours with gold ! marks,
 * the active quest on the tracker, golden route running through town,
 * market and lighthouse in frame.
 */
function poseQuest(state, camera) {
  pinMorning(state);
  stageProgress(state);
  riseFirst(state, 9);
  const home = state.catalog.districts[HOME_DISTRICT_ID];
  const quest = stageQuest(state);
  const giver = state.neighbours[quest.giverId];
  state.player.x = giver.x + 70;
  state.player.y = giver.y + 46;
  state.player.angle = -2.2;
  state.banner = { text: "Quest accepted — finish it and a district rises!", t: 4 };
  camera.x = home.cx + 40;
  camera.y = home.cy + 10;
  camera.zoom = 0.8;
}

/**
 * VEHICLE — the bridge train at speed between two risen districts,
 * storm just passed, trade cargo aboard, coast and shallows beyond.
 */
function poseVehicle(state, camera) {
  pinMorning(state);
  stageProgress(state);
  riseFirst(state, 14);
  stageQuest(state);
  state.cargo = { honey: 3, pearls: 2, crystals: 1 };
  const bridge = state.catalog.bridges.find(
    (b) => state.risen.has(b.a) && state.risen.has(b.b) && b.horizontal,
  );
  const train = state.vehicles.find((v) => v.typeId === "train");
  train.x = (bridge.x1 + bridge.x2) / 2;
  train.y = (bridge.y1 + bridge.y2) / 2;
  train.angle = 0;
  train.districtId = bridge.a;
  state.vehicleId = train.id;
  state.player.x = train.x;
  state.player.y = train.y;
  state.toasts = [{ text: "🧺 Cargo aboard: honey ×3 · pearls ×2 · crystals ×1", t: 4 }];
  camera.x = train.x;
  camera.y = train.y - 30;
  camera.zoom = 0.66;
}

/**
 * MAP — the whole growing continent: 26 districts risen in biome
 * colours, bridges stitched between them, 22 dashed shores waiting.
 */
function poseMap(state, camera) {
  pinMorning(state);
  stageProgress(state);
  riseFirst(state, 26);
  stageQuest(state);
  const home = state.catalog.districts[HOME_DISTRICT_ID];
  state.player.x = home.cx;
  state.player.y = home.cy;
  state.panel = "map";
  camera.x = home.cx;
  camera.y = home.cy;
  camera.zoom = 0.62;
}

const POSES = {
  cover: poseCover,
  quest: poseQuest,
  vehicle: poseVehicle,
  map: poseMap,
};

/** Apply a named pose. Returns false for an unknown pose name. */
export function applyShotPose(state, camera, pose) {
  const fn = POSES[pose];
  if (!fn) return false;
  state.shotMode = pose;
  fn(state, camera);
  return true;
}

/** Pose names, in screenshot order (cover first). */
export const SHOT_POSES = ["cover", "quest", "vehicle", "map"];
