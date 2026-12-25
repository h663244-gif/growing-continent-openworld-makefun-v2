// painters.js — every brush stroke that draws the world itself.
//
// Top-down storybook style: saturated teal sea against warm orange-roofed
// islands (the two-colour clash the cover is built on), thick soft
// shadows, chunky readable shapes at thumbnail size. Each landmark kind,
// vehicle kind and character has its own painter; render.js decides what
// is on screen and in what order, painters only know how things look.

import { DISTRICT_W, DISTRICT_H, biomeOf, landmarkTypeById } from "./catalog.js";
import { coastWobble, decorationsForDistrict, streetsForDistrict } from "./world.js";
import { mulberry32, clamp } from "./rng.js";

/** Trace a district's coastline path at a given scale about its centre. */
export function islandPath(ctx, district, scale = 1, yOffset = 0) {
  const steps = 72;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble = coastWobble(district, angle);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Superellipse boundary point matching world.js islandField.
    const p = 3.2;
    const dx = Math.sign(cos) * Math.pow(Math.abs(cos), 2 / p);
    const dy = Math.sign(sin) * Math.pow(Math.abs(sin), 2 / p);
    const x = district.cx + dx * wobble * (DISTRICT_W / 2) * scale;
    const y = district.cy + yOffset + dy * wobble * (DISTRICT_H / 2) * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Paint one district. `rise` is 0..1: 0 draws drowned shallows (a ghost
 * outline under the sea), mid values draw the island heaving up with
 * foam and waterfalls, 1 is dry land with streets, houses and trees.
 * `seasonId` re-colours the land: snow, blossom, harvest gold.
 */
export function paintDistrict(ctx, district, rise, seasonId, time) {
  const biome = biomeOf(district);
  if (rise <= 0) {
    paintShallows(ctx, district, time);
    return;
  }
  const lift = (1 - rise) * 90;
  const scale = 0.82 + 0.18 * rise;

  // Deep-water shadow the island casts on the sea.
  islandPath(ctx, district, scale * 1.045, lift + 26);
  ctx.fillStyle = "rgba(2,60,80,0.35)";
  ctx.fill();
  // Sand ring.
  islandPath(ctx, district, scale * 1.02, lift);
  ctx.fillStyle = seasonId === "winter" ? "#ffffff" : biome.sand;
  ctx.fill();
  // Grass body with a vertical light gradient.
  islandPath(ctx, district, scale, lift);
  const gradient = ctx.createLinearGradient(
    district.cx, district.cy - DISTRICT_H / 2,
    district.cx, district.cy + DISTRICT_H / 2,
  );
  const grass = seasonColour(biome.grass, seasonId);
  const grassDeep = seasonColour(biome.grassDeep, seasonId);
  gradient.addColorStop(0, grass);
  gradient.addColorStop(1, grassDeep);
  ctx.fillStyle = gradient;
  ctx.fill();

  if (rise < 1) {
    paintFoamRing(ctx, district, scale, lift, time, Math.max(0.45, 1 - rise));
    paintWaterfalls(ctx, district, scale, lift, time);
  }
  if (rise < 0.55) return; // streets and houses surface late in the rise

  ctx.save();
  islandPath(ctx, district, scale * 0.985, lift);
  ctx.clip();
  paintMeadowPatches(ctx, district, biome, seasonId);
  paintStreets(ctx, district, lift, biome, time);
  const decoration = decorationsForDistrict(district);
  for (const flower of decoration.flowers) paintFlowerPatch(ctx, flower, biome, seasonId, lift);
  for (const rock of decoration.rocks) paintRock(ctx, rock, lift);
  for (const house of decoration.houses) paintHouse(ctx, house, biome, lift);
  for (const tree of decoration.trees) paintTree(ctx, tree, biome, seasonId, lift);
  paintSeasonalProps(ctx, district, seasonId, lift);
  ctx.restore();
}

/** Seasonal recolour: winter whitens, autumn gilds, spring brightens. */
export function seasonColour(hex, seasonId) {
  if (seasonId === "winter") return mixHex(hex, "#eaf6ff", 0.72);
  if (seasonId === "autumn") return mixHex(hex, "#f59e0b", 0.34);
  if (seasonId === "spring") return mixHex(hex, "#a7f3a0", 0.22);
  return hex;
}

/** Blend two #rrggbb colours by t. */
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

/** Drowned district: a glowing ghost outline waiting under the shallows. */
export function paintShallows(ctx, district, time) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 1.6 + district.id);
  islandPath(ctx, district, 0.94);
  ctx.fillStyle = `rgba(56,225,255,${0.10 + pulse * 0.07})`;
  ctx.fill();
  ctx.setLineDash([16, 12]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = `rgba(190,245,255,${0.5 + pulse * 0.35})`;
  ctx.stroke();
  ctx.setLineDash([]);
  // Bubbles rising from the sleeping shore.
  const rng = mulberry32(district.coastSeed);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  for (let i = 0; i < 14; i++) {
    const bx = district.cx + (rng() * 2 - 1) * DISTRICT_W * 0.36;
    const by = district.cy + (rng() * 2 - 1) * DISTRICT_H * 0.32
      - ((time * 26 + rng() * 90) % 90);
    ctx.beginPath();
    ctx.arc(bx, by, 3 + rng() * 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** White foam ring where a rising island breaks the surface. */
export function paintFoamRing(ctx, district, scale, lift, time, strength) {
  for (let ring = 0; ring < 3; ring++) {
    islandPath(ctx, district, scale * (1.03 + ring * 0.045), lift + ring * 7);
    ctx.lineWidth = 13 - ring * 3.5;
    ctx.strokeStyle = `rgba(255,255,255,${(0.85 - ring * 0.24) * strength})`;
    ctx.stroke();
  }
  // Foam blobs churning around the coast.
  const rng = mulberry32(district.coastSeed + 7);
  ctx.fillStyle = `rgba(255,255,255,${0.8 * strength})`;
  for (let i = 0; i < 46; i++) {
    const angle = rng() * Math.PI * 2 + time * 0.12;
    const wobble = coastWobble(district, angle);
    const x = district.cx + Math.cos(angle) * wobble * DISTRICT_W * 0.52 * scale;
    const y = district.cy + lift + Math.sin(angle) * wobble * DISTRICT_H * 0.54 * scale;
    const r = 7 + rng() * 17 * strength;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Waterfalls sheeting off a half-risen island's southern cliffs. */
export function paintWaterfalls(ctx, district, scale, lift, time) {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const fx = district.cx + (i - 4) * DISTRICT_W * 0.085 * scale;
    const topY = district.cy + lift + DISTRICT_H * 0.40 * scale;
    const length = 90 + 46 * Math.sin(time * 3 + i * 1.7);
    const gradient = ctx.createLinearGradient(fx, topY, fx, topY + length);
    gradient.addColorStop(0, "rgba(255,255,255,0.95)");
    gradient.addColorStop(1, "rgba(140,230,255,0.05)");
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(fx, topY);
    ctx.lineTo(fx + Math.sin(time * 2 + i) * 5, topY + length);
    ctx.stroke();
  }
  ctx.restore();
}

/** Soft darker meadow blobs so grass is never one flat colour. */
function paintMeadowPatches(ctx, district, biome, seasonId) {
  const rng = mulberry32(district.coastSeed + 31);
  ctx.fillStyle = seasonColour(biome.grassDeep, seasonId);
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 22; i++) {
    const x = district.cx + (rng() * 2 - 1) * DISTRICT_W * 0.42;
    const y = district.cy + (rng() * 2 - 1) * DISTRICT_H * 0.4;
    ctx.beginPath();
    ctx.ellipse(x, y, 60 + rng() * 130, 34 + rng() * 70, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Town streets: pale avenues with a dashed golden centre line. */
function paintStreets(ctx, district, lift, biome, time = 0) {
  ctx.save();
  ctx.translate(0, lift);
  ctx.lineCap = "round";
  for (const street of streetsForDistrict(district)) {
    ctx.strokeStyle = "rgba(255,240,205,0.85)";
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(street.x1, street.y1);
    ctx.lineTo(street.x2, street.y2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,170,60,0.75)";
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.moveTo(street.x1, street.y1);
    ctx.lineTo(street.x2, street.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Central plaza where the district's heart beats.
  ctx.beginPath();
  ctx.arc(district.cx, district.cy, 92, 0, Math.PI * 2);
  ctx.fillStyle = "#fff3d6";
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#ffb020";
  ctx.stroke();
  ctx.restore();
  if (biome) paintPlazaCentrepiece(ctx, district, biome, time, lift);
  paintHarbourCrane(ctx, district.cx - DISTRICT_W / 2 + 96, district.cy + lift + DISTRICT_H / 2 - 88, time, district.id);
}

/** One storybook house: walls, big coloured roof, door, warm window. */
export function paintHouse(ctx, house, biome, lift = 0) {
  const s = house.scale;
  const x = house.x;
  const y = house.y + lift;
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.beginPath();
  ctx.ellipse(x + 5, y + 20 * s, 30 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff8ec";
  roundRect(ctx, x - 24 * s, y - 8 * s, 48 * s, 30 * s, 5 * s);
  ctx.fill();
  ctx.fillStyle = house.seed % 3 === 0 ? biome.accent : biome.roof;
  ctx.beginPath();
  ctx.moveTo(x - 31 * s, y - 6 * s);
  ctx.lineTo(x, y - 36 * s);
  ctx.lineTo(x + 31 * s, y - 6 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#7c4a21";
  roundRect(ctx, x - 6 * s, y + 4 * s, 12 * s, 18 * s, 3 * s);
  ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(x - 19 * s, y + 2 * s, 9 * s, 9 * s);
  ctx.fillRect(x + 11 * s, y + 2 * s, 9 * s, 9 * s);
}

/** One tree: trunk, three canopy blobs, seasonal colour. */
export function paintTree(ctx, tree, biome, seasonId, lift = 0) {
  const s = tree.scale;
  const x = tree.x;
  const y = tree.y + lift;
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 6, 20 * s, 7 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7c4a21";
  ctx.fillRect(x - 3.5 * s, y - 12 * s, 7 * s, 16 * s);
  const canopy = seasonId === "winter"
    ? "#dff2ff"
    : seasonId === "autumn"
      ? (tree.seed % 2 ? "#ff8a00" : "#e2543e")
      : seasonId === "spring" && tree.seed % 4 === 0
        ? "#ffb7d5"
        : biome.tree;
  ctx.fillStyle = canopy;
  for (const [dx, dy, r] of [[0, -30, 21], [-15, -18, 15], [15, -18, 15]]) {
    ctx.beginPath();
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.arc(x - 7 * s, y - 38 * s, 8 * s, 0, Math.PI * 2);
  ctx.fill();
}

function paintRock(ctx, rock, lift) {
  const s = rock.scale;
  ctx.fillStyle = "#94a3b8";
  ctx.beginPath();
  ctx.moveTo(rock.x - 16 * s, rock.y + lift + 8 * s);
  ctx.lineTo(rock.x - 6 * s, rock.y + lift - 13 * s);
  ctx.lineTo(rock.x + 9 * s, rock.y + lift - 9 * s);
  ctx.lineTo(rock.x + 17 * s, rock.y + lift + 8 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.moveTo(rock.x - 6 * s, rock.y + lift - 13 * s);
  ctx.lineTo(rock.x + 2 * s, rock.y + lift - 4 * s);
  ctx.lineTo(rock.x - 9 * s, rock.y + lift + 2 * s);
  ctx.closePath();
  ctx.fill();
}

function paintFlowerPatch(ctx, patch, biome, seasonId, lift) {
  if (seasonId === "winter") return;
  const rng = mulberry32(patch.seed);
  const colours = [biome.accent, "#ff5da2", "#ffffff", "#ffd23f"];
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = colours[Math.floor(rng() * colours.length)];
    ctx.beginPath();
    ctx.arc(
      patch.x + (rng() * 2 - 1) * 26,
      patch.y + lift + (rng() * 2 - 1) * 16,
      3.4,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

/**
 * A bridge between two risen districts: stone deck, rails, lamps and the
 * train rails down its middle. Flooded bridges draw under storm water.
 */
export function paintBridge(ctx, bridge, flooded, time) {
  const { x1, y1, x2, y2 } = bridge;
  ctx.save();
  ctx.lineCap = "round";
  // Shadow on the water.
  ctx.strokeStyle = "rgba(2,60,80,0.4)";
  ctx.lineWidth = 96;
  ctx.beginPath();
  ctx.moveTo(x1, y1 + 16);
  ctx.lineTo(x2, y2 + 16);
  ctx.stroke();
  // Deck.
  ctx.strokeStyle = flooded ? "#7dd3fc" : "#f3e2bb";
  ctx.lineWidth = 88;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = flooded ? "rgba(56,150,220,0.75)" : "#e8cf9e";
  ctx.lineWidth = 70;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  // Rails for the bridge train.
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 13;
  const ny = (dx / len) * 13;
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x1 + nx * side, y1 + ny * side);
    ctx.lineTo(x2 + nx * side, y2 + ny * side);
    ctx.stroke();
  }
  // Sleepers.
  ctx.strokeStyle = "#8a5a2b";
  ctx.lineWidth = 6;
  const sleepers = Math.floor(len / 44);
  for (let i = 0; i <= sleepers; i++) {
    const t = i / Math.max(1, sleepers);
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    ctx.beginPath();
    ctx.moveTo(px - nx * 1.7, py - ny * 1.7);
    ctx.lineTo(px + nx * 1.7, py + ny * 1.7);
    ctx.stroke();
  }
  // Edge rails and lamps.
  ctx.strokeStyle = "#ff7a1a";
  ctx.lineWidth = 7;
  for (const side of [-1, 1]) {
    const ex = (-dy / len) * 42 * side;
    const ey = (dx / len) * 42 * side;
    ctx.beginPath();
    ctx.moveTo(x1 + ex, y1 + ey);
    ctx.lineTo(x2 + ex, y2 + ey);
    ctx.stroke();
  }
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const glow = 0.65 + 0.35 * Math.sin(time * 2.4 + i * 1.3);
    ctx.fillStyle = `rgba(255,210,63,${glow})`;
    ctx.beginPath();
    ctx.arc(px + (-dy / len) * 42, py + (dx / len) * 42, 7, 0, Math.PI * 2);
    ctx.arc(px - (-dy / len) * 42, py - (dx / len) * 42, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  if (flooded) {
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 5;
    ctx.setLineDash([26, 20]);
    ctx.lineDashOffset = -time * 90;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Rounded rectangle path helper (older canvas has roundRect; be safe). */
export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Paint one landmark by kind. Fifteen kinds, each a chunky silhouette a
 * player can recognise from across the district — and a judge can see
 * in a thumbnail.
 */
export function paintLandmark(ctx, landmark, time, discovered) {
  const type = landmarkTypeById(landmark.typeId);
  const { x, y } = landmark;
  ctx.save();
  ctx.translate(x, y);
  // Ground shadow and discovery ring.
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(4, 16, 34, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  if (discovered) {
    ctx.strokeStyle = "rgba(255,210,63,0.8)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 14, 40, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  switch (landmark.typeId) {
    case "lighthouse": paintLighthouse(ctx, time); break;
    case "tower": paintClockTower(ctx, time); break;
    case "shrine": paintShrine(ctx, time); break;
    case "market": paintMarket(ctx, time); break;
    case "station": paintStation(ctx); break;
    case "dock": paintDock(ctx); break;
    case "windmill": paintWindmill(ctx, time); break;
    case "observatory": paintObservatory(ctx); break;
    case "fountain": paintFountain(ctx, time); break;
    case "arch": paintArch(ctx); break;
    case "statue": paintStatue(ctx); break;
    case "library": paintLibrary(ctx); break;
    case "forge": paintForge(ctx, time); break;
    case "garden": paintGarden(ctx, time); break;
    case "pier": paintPier(ctx); break;
    default:
      ctx.fillStyle = type.colour;
      ctx.beginPath();
      ctx.arc(0, -18, 20, 0, Math.PI * 2);
      ctx.fill();
  }
  ctx.restore();
}

function paintLighthouse(ctx, time) {
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(-15, 16); ctx.lineTo(-10, -58); ctx.lineTo(10, -58); ctx.lineTo(15, 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ff4d2e";
  ctx.fillRect(-13, -34, 26, 13);
  ctx.fillRect(-11.5, -56, 23, 11);
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(0, -66, 10, 0, Math.PI * 2); ctx.fill();
  const sweep = Math.sin(time * 0.9) * 0.8;
  ctx.save();
  ctx.rotate(sweep);
  const beam = ctx.createLinearGradient(0, -66, 190, -66);
  beam.addColorStop(0, "rgba(255,240,160,0.55)");
  beam.addColorStop(1, "rgba(255,240,160,0)");
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(0, -66); ctx.lineTo(190, -92); ctx.lineTo(190, -40);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function paintClockTower(ctx, time) {
  ctx.fillStyle = "#f3e2bb";
  roundRect(ctx, -17, -64, 34, 80, 5); ctx.fill();
  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  ctx.moveTo(-24, -62); ctx.lineTo(0, -96); ctx.lineTo(24, -62);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(0, -44, 14, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -44);
  ctx.lineTo(Math.cos(time * 0.5) * 9, -44 + Math.sin(time * 0.5) * 9);
  ctx.moveTo(0, -44);
  ctx.lineTo(Math.cos(time * 0.04) * 11, -44 + Math.sin(time * 0.04) * 11);
  ctx.stroke();
}

function paintShrine(ctx, time) {
  ctx.fillStyle = "#e2e8f0";
  roundRect(ctx, -30, 2, 60, 14, 4); ctx.fill();
  roundRect(ctx, -22, -12, 44, 14, 4); ctx.fill();
  ctx.fillStyle = "#ff5da2";
  ctx.beginPath();
  ctx.moveTo(-26, -12); ctx.lineTo(0, -52); ctx.lineTo(26, -12);
  ctx.closePath(); ctx.fill();
  const pulse = 0.7 + 0.3 * Math.sin(time * 2.6);
  ctx.fillStyle = `rgba(255,210,63,${pulse})`;
  ctx.beginPath(); ctx.arc(0, -26, 8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(255,93,162,${0.5 * pulse})`;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, -26, 17 + 4 * Math.sin(time * 2.6), 0, Math.PI * 2); ctx.stroke();
}

function paintMarket(ctx, time) {
  // Striped awning over crates of goods: trade lives here.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? "#ffffff" : "#ff8a00";
    ctx.beginPath();
    ctx.moveTo(-38 + i * 15.2, -26);
    ctx.lineTo(-30 + i * 15.2, -48);
    ctx.lineTo(-15 + i * 15.2, -48);
    ctx.lineTo(-23 + i * 15.2, -26);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#8a5a2b";
  ctx.fillRect(-34, -26, 5, 40);
  ctx.fillRect(29, -26, 5, 40);
  const goods = ["#ff4d2e", "#ffd23f", "#57c84b", "#ff5da2", "#38e1ff"];
  goods.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(-24 + i * 12, 2 + Math.sin(time * 2 + i) * 1.5, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = "#a16207";
  roundRect(ctx, -32, 8, 64, 10, 3); ctx.fill();
}

function paintStation(ctx) {
  ctx.fillStyle = "#e0f2fe";
  roundRect(ctx, -36, -30, 72, 46, 7); ctx.fill();
  ctx.fillStyle = "#0284c7";
  ctx.beginPath();
  ctx.arc(0, -30, 38, Math.PI, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(0, -58, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#0c4a6e";
  roundRect(ctx, -12, -8, 24, 24, 4); ctx.fill();
}

function paintDock(ctx) {
  ctx.fillStyle = "#a16207";
  for (let i = 0; i < 5; i++) ctx.fillRect(-34 + i * 15, -4, 11, 26);
  ctx.fillStyle = "#8a5a2b";
  ctx.fillRect(-38, -10, 76, 9);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(24, -10); ctx.lineTo(24, -52); ctx.stroke();
  ctx.fillStyle = "#00c2ff";
  ctx.beginPath();
  ctx.moveTo(24, -52); ctx.lineTo(46, -40); ctx.lineTo(24, -30);
  ctx.closePath(); ctx.fill();
}

function paintWindmill(ctx, time) {
  ctx.fillStyle = "#fff8ec";
  ctx.beginPath();
  ctx.moveTo(-17, 16); ctx.lineTo(-11, -44); ctx.lineTo(11, -44); ctx.lineTo(17, 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#b91c1c";
  ctx.beginPath();
  ctx.moveTo(-15, -42); ctx.lineTo(0, -62); ctx.lineTo(15, -42);
  ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.translate(0, -40);
  ctx.rotate(time * 0.85);
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(9, -12); ctx.lineTo(9, -46); ctx.lineTo(0, -40);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function paintObservatory(ctx) {
  ctx.fillStyle = "#ede9fe";
  roundRect(ctx, -28, -18, 56, 34, 6); ctx.fill();
  ctx.fillStyle = "#6d4fc2";
  ctx.beginPath(); ctx.arc(0, -18, 30, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 9; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(6, -34); ctx.lineTo(38, -62); ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(-14, -40, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(12, -48, 2.4, 0, Math.PI * 2); ctx.fill();
}

function paintFountain(ctx, time) {
  ctx.fillStyle = "#bae6fd";
  ctx.beginPath(); ctx.ellipse(0, 8, 36, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#0284c7"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(0, 8, 36, 15, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#e2e8f0";
  roundRect(ctx, -5, -26, 10, 34, 4); ctx.fill();
  ctx.strokeStyle = "rgba(56,225,255,0.85)"; ctx.lineWidth = 4; ctx.lineCap = "round";
  for (const side of [-1, 0, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.quadraticCurveTo(side * 22, -44 - Math.sin(time * 4 + side) * 3, side * 30, 4);
    ctx.stroke();
  }
}

function paintArch(ctx) {
  ctx.strokeStyle = "#ffd23f";
  ctx.lineWidth = 15; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(0, 14, 34, Math.PI, 0); ctx.stroke();
  ctx.strokeStyle = "#ff8a00"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(0, 14, 34, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = "#ff4d2e";
  ctx.beginPath(); ctx.arc(0, -24, 9, 0, Math.PI * 2); ctx.fill();
}

function paintStatue(ctx) {
  ctx.fillStyle = "#cbd5e1";
  roundRect(ctx, -18, 4, 36, 13, 3); ctx.fill();
  ctx.fillStyle = "#94a3b8";
  ctx.beginPath(); ctx.arc(0, -38, 11, 0, Math.PI * 2); ctx.fill();
  roundRect(ctx, -9, -28, 18, 34, 6); ctx.fill();
  ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 8; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(6, -22); ctx.lineTo(28, -44); ctx.stroke();
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(31, -48, 6, 0, Math.PI * 2); ctx.fill();
}

function paintLibrary(ctx) {
  ctx.fillStyle = "#fef3c7";
  roundRect(ctx, -32, -34, 64, 50, 5); ctx.fill();
  ctx.fillStyle = "#92400e";
  ctx.beginPath();
  ctx.moveTo(-38, -32); ctx.lineTo(0, -56); ctx.lineTo(38, -32);
  ctx.closePath(); ctx.fill();
  const spines = ["#ef4444", "#3b82f6", "#22c55e", "#a855f7", "#f59e0b"];
  spines.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.fillRect(-24 + i * 10, -18, 8, 24);
  });
}

function paintForge(ctx, time) {
  ctx.fillStyle = "#78716c";
  roundRect(ctx, -30, -22, 60, 38, 6); ctx.fill();
  ctx.fillStyle = "#44403c";
  ctx.fillRect(12, -52, 13, 34);
  const flicker = 0.75 + 0.25 * Math.sin(time * 9);
  ctx.fillStyle = `rgba(255,122,26,${flicker})`;
  ctx.beginPath(); ctx.arc(-6, -2, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(255,210,63,${flicker})`;
  ctx.beginPath(); ctx.arc(-6, -2, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath();
  ctx.arc(18, -62 - (time * 18 % 22), 7 + (time * 18 % 22) * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

function paintGarden(ctx, time) {
  ctx.fillStyle = "#bbf7d0";
  ctx.beginPath(); ctx.ellipse(0, 6, 38, 17, 0, 0, Math.PI * 2); ctx.fill();
  const colours = ["#ff5da2", "#ffd23f", "#ff4d2e", "#c084fc", "#ffffff"];
  colours.forEach((colour, i) => {
    const x = -26 + i * 13;
    const bob = Math.sin(time * 2.2 + i * 1.4) * 2;
    ctx.strokeStyle = "#16a34a"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, 10); ctx.lineTo(x, -6 + bob); ctx.stroke();
    ctx.fillStyle = colour;
    for (let petal = 0; petal < 5; petal++) {
      const a = (petal / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 5, -10 + bob + Math.sin(a) * 5, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath(); ctx.arc(x, -10 + bob, 3.2, 0, Math.PI * 2); ctx.fill();
  });
}

function paintPier(ctx) {
  ctx.fillStyle = "#b45309";
  for (let i = 0; i < 6; i++) ctx.fillRect(-8, -34 + i * 13, 16, 10);
  ctx.fillStyle = "#92400e";
  ctx.fillRect(-16, -38, 6, 84);
  ctx.fillRect(10, -38, 6, 84);
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(0, -44, 7, 0, Math.PI * 2); ctx.fill();
}

/**
 * The sleeping guardian at a shrine: a round stone spirit with a crown
 * of leaves, breathing slowly. Awake ones wear their ring trial instead.
 */
export function paintGuardian(ctx, guardian, awakened, time) {
  const bob = Math.sin(time * 1.4 + guardian.id) * 4;
  ctx.save();
  ctx.translate(guardian.x, guardian.y - 58 + bob);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath(); ctx.ellipse(0, 62 - bob, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createRadialGradient(-12, -16, 6, 0, 0, 44);
  body.addColorStop(0, awakened ? "#ffe9a8" : "#dbeafe");
  body.addColorStop(1, awakened ? "#f59e0b" : "#7dd3fc");
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.fill();
  // Leaf crown.
  ctx.fillStyle = "#22c55e";
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.85 + (i / 6) * Math.PI * 0.7;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * 30, Math.sin(a) * 32, 11, 6, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // Eyes: closed curves asleep, bright dots awake.
  ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 4; ctx.lineCap = "round";
  if (awakened) {
    ctx.fillStyle = "#1e293b";
    ctx.beginPath(); ctx.arc(-13, -4, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(13, -4, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 8, 9, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(-13, -6, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(13, -6, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = "rgba(30,41,59,0.75)";
    ctx.font = "bold 19px system-ui, sans-serif";
    ctx.fillText("z", 30, -30 - (time * 12 % 16));
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.fillText("z", 42, -44 - (time * 12 % 16));
  }
  // Rosy cheeks.
  ctx.fillStyle = "rgba(255,93,162,0.55)";
  ctx.beginPath(); ctx.arc(-22, 8, 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(22, 8, 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A collectible: glowing glyph token bobbing above the ground. */
export function paintCollectible(ctx, item, type, time) {
  const bob = Math.sin(time * 2.6 + item.seed) * 5;
  ctx.save();
  ctx.translate(item.x, item.y + bob);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  glow.addColorStop(0, type.colour);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = type.colour; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#1e293b";
  ctx.font = "bold 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(type.glyph, 0, 1);
  ctx.restore();
}

/**
 * A person: round head, coloured coat, scarf, walking bob and shadow.
 * The player wears the orange explorer coat and a map satchel; neighbours
 * take their hue from the catalog so towns feel populated, not cloned.
 */
export function paintCharacter(ctx, x, y, angle, options = {}) {
  const {
    coat = "#ff7a1a",
    skin = "#ffd9b3",
    hat = "#0e7490",
    moving = false,
    walkPhase = 0,
    scale = 1,
    questMark = null,
  } = options;
  const bob = moving ? Math.abs(Math.sin(walkPhase)) * 4 : Math.sin(walkPhase * 0.4) * 1.2;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath(); ctx.ellipse(0, 4, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(0, -bob);
  // Legs stepping.
  ctx.strokeStyle = "#334155"; ctx.lineWidth = 7; ctx.lineCap = "round";
  const step = moving ? Math.sin(walkPhase) * 9 : 0;
  ctx.beginPath(); ctx.moveTo(-5, -12); ctx.lineTo(-5 + step, 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5, -12); ctx.lineTo(5 - step, 2); ctx.stroke();
  // Coat body.
  ctx.fillStyle = coat;
  roundRect(ctx, -14, -38, 28, 30, 10); ctx.fill();
  // Satchel.
  ctx.fillStyle = "#92400e";
  roundRect(ctx, 8, -26, 12, 14, 3); ctx.fill();
  // Arms swinging opposite the legs.
  ctx.strokeStyle = coat; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(-13, -32); ctx.lineTo(-18 - step * 0.7, -14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(13, -32); ctx.lineTo(18 + step * 0.7, -14); ctx.stroke();
  // Head, facing hint from angle.
  const faceX = clamp(Math.cos(angle), -1, 1) * 3;
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(faceX, -50, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1e293b";
  ctx.beginPath(); ctx.arc(faceX - 4.5, -50, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(faceX + 4.5, -50, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(faceX, -45, 5, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  // Explorer hat.
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.ellipse(faceX, -60, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  roundRect(ctx, faceX - 10, -73, 20, 14, 6); ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(faceX - 10, -63, 20, 4);
  // Quest marker: gold ! to accept, green ? to finish.
  if (questMark) {
    const bounce = Math.sin(walkPhase * 1.6) * 3;
    ctx.fillStyle = questMark === "!" ? "#ffd23f" : "#22c55e";
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -92 + bounce, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 17px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(questMark, 0, -91 + bounce);
  }
  ctx.restore();
}

/**
 * Vehicles, one painter per kind, all chunky enough to read at speed:
 * scooter, car, sail boat, submarine, hot-air balloon, bridge train.
 * `occupied` draws the player aboard; angle rotates the hull.
 */
export function paintVehicle(ctx, vehicle, type, time, occupied) {
  ctx.save();
  ctx.translate(vehicle.x, vehicle.y);
  if (type.id === "balloon") {
    paintBalloon(ctx, time, occupied);
    ctx.restore();
    return;
  }
  ctx.rotate(vehicle.angle);
  switch (type.id) {
    case "scooter": paintScooter(ctx, type, occupied); break;
    case "car": paintCar(ctx, type, occupied); break;
    case "boat": paintBoat(ctx, time, occupied); break;
    case "submarine": paintSubmarine(ctx, time, occupied); break;
    case "train": paintTrain(ctx, time, occupied); break;
    default: paintCar(ctx, type, occupied);
  }
  ctx.restore();
}

function paintScooter(ctx, type, occupied) {
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath(); ctx.ellipse(0, 8, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1e293b";
  ctx.beginPath(); ctx.arc(-20, 4, 9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(22, 4, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = type.colour;
  roundRect(ctx, -24, -10, 46, 14, 7); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -8); ctx.lineTo(26, -30); ctx.lineTo(33, -28); ctx.lineTo(24, -6);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(24, -30); ctx.lineTo(36, -34); ctx.stroke();
  if (occupied) paintRiderHead(ctx, -2, -26);
}

function paintCar(ctx, type, occupied) {
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  roundRect(ctx, -42, -20, 88, 46, 14); ctx.fill();
  ctx.fillStyle = type.colour;
  roundRect(ctx, -46, -26, 92, 48, 15); ctx.fill();
  ctx.fillStyle = "#bae6fd";
  roundRect(ctx, -18, -20, 38, 36, 9); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.globalAlpha = 0.5;
  roundRect(ctx, -14, -18, 12, 32, 6); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#1e293b";
  for (const [wx, wy] of [[-30, -26], [30, -26], [-30, 22], [30, 22]]) {
    roundRect(ctx, wx - 9, wy - 5, 18, 11, 4); ctx.fill();
  }
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(44, -14, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(44, 14, 5, 0, Math.PI * 2); ctx.fill();
  if (occupied) paintRiderHead(ctx, 0, 0);
}

function paintBoat(ctx, time, occupied) {
  const rock = Math.sin(time * 1.8) * 0.04;
  ctx.rotate(rock);
  ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(0, 6, 52, 18, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#b45309";
  ctx.beginPath();
  ctx.moveTo(-46, -14); ctx.lineTo(50, 0); ctx.lineTo(-46, 16); ctx.lineTo(-34, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#92400e";
  roundRect(ctx, -40, -11, 66, 22, 8); ctx.fill();
  ctx.strokeStyle = "#7c4a21"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(2, -64); ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(6, -62); ctx.lineTo(6, -8); ctx.lineTo(42, -8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ff4d2e";
  ctx.beginPath();
  ctx.moveTo(-2, -58); ctx.lineTo(-2, -10); ctx.lineTo(-30, -10);
  ctx.closePath(); ctx.fill();
  if (occupied) paintRiderHead(ctx, -22, -6);
}

function paintSubmarine(ctx, time, occupied) {
  ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(0, 8, 56, 17, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#ffd23f";
  roundRect(ctx, -48, -17, 96, 34, 17); ctx.fill();
  ctx.fillStyle = "#f59e0b";
  roundRect(ctx, -8, -32, 30, 18, 7); ctx.fill();
  ctx.strokeStyle = "#92400e"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(10, -32); ctx.lineTo(10, -46); ctx.lineTo(24, -46); ctx.stroke();
  ctx.fillStyle = "#bae6fd";
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.arc(-30 + i * 19, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#92400e"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(-30 + i * 19, 0, 6.5, 0, Math.PI * 2); ctx.stroke();
  }
  // Bubbles from the dive tanks.
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i < 4; i++) {
    const rise = (time * 30 + i * 17) % 52;
    ctx.beginPath();
    ctx.arc(-44 - rise * 0.4, -8 - rise, 3 + i, 0, Math.PI * 2);
    ctx.fill();
  }
  if (occupied) paintRiderHead(ctx, 7, -40);
}

function paintBalloon(ctx, time, occupied) {
  const sway = Math.sin(time * 0.9) * 7;
  const lift = Math.sin(time * 1.3) * 5;
  ctx.fillStyle = "rgba(0,0,0,0.20)";
  ctx.beginPath(); ctx.ellipse(6, 92, 34, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(sway, lift - 46);
  const stripes = ["#ff4d2e", "#ffd23f", "#ff7a1a", "#ffffff", "#ff2e88", "#ffd23f"];
  for (let i = 0; i < stripes.length; i++) {
    ctx.fillStyle = stripes[i];
    ctx.beginPath();
    const a0 = Math.PI + (i / stripes.length) * Math.PI;
    const a1 = Math.PI + ((i + 1) / stripes.length) * Math.PI;
    ctx.moveTo(0, 26);
    ctx.arc(0, 0, 52, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = "#7c4a21"; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-30, 34); ctx.lineTo(-15, 66); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(30, 34); ctx.lineTo(15, 66); ctx.stroke();
  ctx.fillStyle = "#a16207";
  roundRect(ctx, -19, 64, 38, 26, 5); ctx.fill();
  ctx.strokeStyle = "#92400e"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-19, 76); ctx.lineTo(19, 76); ctx.stroke();
  if (occupied) paintRiderHead(ctx, 0, 58);
  ctx.restore();
}

function paintTrain(ctx, time, occupied) {
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  roundRect(ctx, -86, -16, 176, 40, 12); ctx.fill();
  // Two carriages trailing the engine.
  for (let car = 0; car < 2; car++) {
    const x = -86 + car * 58;
    ctx.fillStyle = car === 0 ? "#ff5da2" : "#ffd23f";
    roundRect(ctx, x, -19, 52, 36, 9); ctx.fill();
    ctx.fillStyle = "#bae6fd";
    for (let w = 0; w < 3; w++) ctx.fillRect(x + 7 + w * 15, -12, 11, 13);
  }
  // Engine.
  ctx.fillStyle = "#0284c7";
  roundRect(ctx, 28, -22, 62, 42, 11); ctx.fill();
  ctx.fillStyle = "#bae6fd";
  roundRect(ctx, 58, -17, 24, 30, 7); ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.beginPath(); ctx.arc(90, 0, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i < 3; i++) {
    const rise = (time * 34 + i * 19) % 58;
    ctx.beginPath();
    ctx.arc(38 - rise * 0.7, -30 - rise, 6 + rise * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  if (occupied) paintRiderHead(ctx, 68, 0);
}

/** Just the explorer's head above a vehicle, so occupancy reads clearly. */
function paintRiderHead(ctx, x, y) {
  ctx.fillStyle = "#ffd9b3";
  ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#0e7490";
  ctx.beginPath(); ctx.ellipse(x, y - 8, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  roundRect(ctx, x - 9, y - 20, 18, 12, 5); ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(x - 9, y - 11, 18, 3.5);
}

/**
 * Seasonal street props scattered through a risen district: snowmen in
 * winter, pumpkins in autumn, beach umbrellas in summer, blossom arches
 * in spring. Positions are seeded per district like the houses.
 */
export function paintSeasonalProps(ctx, district, seasonId, lift = 0) {
  const rng = mulberry32(district.coastSeed + 7331);
  for (let i = 0; i < 10; i++) {
    const x = district.cx + (rng() * 2 - 1) * DISTRICT_W * 0.38;
    const y = district.cy + lift + (rng() * 2 - 1) * DISTRICT_H * 0.36;
    if (seasonId === "winter") paintSnowman(ctx, x, y);
    else if (seasonId === "autumn") paintPumpkins(ctx, x, y, rng);
    else if (seasonId === "summer") paintBeachUmbrella(ctx, x, y, i);
    else paintBlossomArch(ctx, x, y);
  }
}

function paintSnowman(ctx, x, y) {
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.beginPath(); ctx.ellipse(x, y + 14, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y - 24, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1e293b";
  ctx.beginPath(); ctx.arc(x - 4, y - 27, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 4, y - 27, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ff7a1a";
  ctx.beginPath();
  ctx.moveTo(x, y - 23); ctx.lineTo(x + 13, y - 20); ctx.lineTo(x, y - 18);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#ff2e88"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x - 9, y - 14); ctx.lineTo(x + 9, y - 14); ctx.stroke();
  ctx.strokeStyle = "#7c4a21"; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(x - 14, y - 4); ctx.lineTo(x - 28, y - 16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 14, y - 4); ctx.lineTo(x + 28, y - 18); ctx.stroke();
}

function paintPumpkins(ctx, x, y, rng) {
  for (let i = 0; i < 3; i++) {
    const px = x + (rng() * 2 - 1) * 22;
    const py = y + (rng() * 2 - 1) * 12;
    const r = 10 + rng() * 7;
    ctx.fillStyle = "#f97316";
    ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(154,52,18,0.6)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(px, py, r * 0.55, r * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#3f7a1e";
    ctx.fillRect(px - 2, py - r - 4, 4.5, 7);
  }
}

function paintBeachUmbrella(ctx, x, y, index) {
  const colours = ["#ff2e88", "#ffd23f", "#00c2ff", "#ff7a1a"];
  ctx.strokeStyle = "#7c4a21"; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x, y + 16); ctx.lineTo(x + 4, y - 22); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? "#ffffff" : colours[index % colours.length];
    ctx.beginPath();
    ctx.moveTo(x + 4, y - 24);
    const a0 = Math.PI + (i / 6) * Math.PI;
    const a1 = Math.PI + ((i + 1) / 6) * Math.PI;
    ctx.arc(x + 4, y - 22, 34, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = colours[(index + 1) % colours.length];
  roundRect(ctx, x - 20, y + 14, 42, 12, 4);
  ctx.fill();
}

function paintBlossomArch(ctx, x, y) {
  ctx.strokeStyle = "#7c4a21"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(x, y + 14, 30, Math.PI, 0); ctx.stroke();
  const rng = mulberry32(Math.floor(x + y));
  for (let i = 0; i < 16; i++) {
    const angle = Math.PI + rng() * Math.PI;
    const px = x + Math.cos(angle) * 30;
    const py = y + 14 + Math.sin(angle) * 30;
    ctx.fillStyle = i % 3 ? "#ffb7d5" : "#ffffff";
    ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
  }
}

/**
 * Festival bunting strung across a district plaza while its festival
 * runs: two catenary strings of triangular flags in faction colours.
 */
export function paintFestivalBunting(ctx, district, time) {
  const colours = ["#ff4d2e", "#ffd23f", "#00c2ff", "#ff5da2", "#57c84b"];
  for (const row of [-1, 1]) {
    const y0 = district.cy + row * 120;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(district.cx - 300, y0);
    ctx.quadraticCurveTo(district.cx, y0 + 64, district.cx + 300, y0);
    ctx.stroke();
    for (let i = 0; i < 15; i++) {
      const t = (i + 0.5) / 15;
      const x = district.cx - 300 + t * 600;
      const y = y0 + Math.sin(t * Math.PI) * 52 + Math.sin(time * 3 + i) * 2.5;
      ctx.fillStyle = colours[i % colours.length];
      ctx.beginPath();
      ctx.moveTo(x - 13, y);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 30);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * Plaza centrepiece per biome, drawn at the heart of every risen
 * district: a fountain ringed by the biome's signature — ember braziers,
 * frost crystals, coral shells, violet shards, harvest sheaves.
 */
export function paintPlazaCentrepiece(ctx, district, biome, time, lift = 0) {
  const x = district.cx;
  const y = district.cy + lift;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#bae6fd";
  ctx.beginPath(); ctx.ellipse(0, 6, 44, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#0284c7"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(0, 6, 44, 19, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#e2e8f0";
  roundRect(ctx, -6, -34, 12, 40, 5); ctx.fill();
  ctx.strokeStyle = "rgba(56,225,255,0.85)"; ctx.lineWidth = 4; ctx.lineCap = "round";
  for (const side of [-1, 0, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.quadraticCurveTo(side * 26, -54 - Math.sin(time * 4 + side) * 3, side * 36, 2);
    ctx.stroke();
  }
  const signatures = {
    meadow: "#57c84b", ember: "#ff4d2e", frost: "#38e1ff", jungle: "#ff2e88",
    dune: "#ffb020", coral: "#ff5da2", violet: "#c084fc", harvest: "#f59e0b",
  };
  const colour = signatures[biome.id] || biome.accent;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + time * 0.12;
    const px = Math.cos(angle) * 62;
    const py = Math.sin(angle) * 30 + 6;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(px, py - 17);
    ctx.lineTo(px + 8, py + 6);
    ctx.lineTo(px - 8, py + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath(); ctx.arc(px, py - 19, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/**
 * Harbour cranes and cargo stacks at a district's dock edge, so trade
 * districts read as working ports from across the channel.
 */
export function paintHarbourCrane(ctx, x, y, time, seed = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.beginPath(); ctx.ellipse(0, 16, 44, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#b45309"; ctx.lineWidth = 9; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-24, 14); ctx.lineTo(0, -64); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(24, 14); ctx.lineTo(0, -64); ctx.stroke();
  const swing = Math.sin(time * 0.6 + seed) * 16;
  ctx.strokeStyle = "#92400e"; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(0, -64); ctx.lineTo(52 + swing, -78); ctx.stroke();
  ctx.strokeStyle = "rgba(30,41,59,0.8)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(52 + swing, -78); ctx.lineTo(52 + swing, -30); ctx.stroke();
  ctx.fillStyle = "#ff7a1a";
  roundRect(ctx, 38 + swing, -30, 28, 22, 4); ctx.fill();
  const crateColours = ["#38e1ff", "#ffd23f", "#ff5da2"];
  crateColours.forEach((colour, i) => {
    ctx.fillStyle = colour;
    roundRect(ctx, -46 + i * 26, 2 - (i % 2) * 14, 24, 18, 3);
    ctx.fill();
  });
  ctx.restore();
}
