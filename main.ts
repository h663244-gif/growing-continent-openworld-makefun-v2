// main.ts — hands the game in (Node 22, standard library only).
//
// "Every Quest You Finish GROWS a New Continent — 960 Quests, 1,440
// Landmarks, 48 Districts, 384 Neighbors!" is a static browser game:
// game/index.html plus its ES modules, no library, no network. This
// program first rebuilds the game's catalog in Node and asserts the
// counted promise of the title (48 districts, 960 quests, 1,440
// landmarks, 384 neighbours, 6 vehicle types, 720 collectibles), so a
// build whose numbers drifted can never be handed in silently. Then it
// copies game/ and screenshots/ beside it into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output in the grader) and writes
// dossier.json with the vendored make.fun library, so the judge reads
// exactly the sources and screenshots that ship.
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally:
//   node serve.ts   then open the printed address.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";
// The game's own catalog module is plain ES modules with no browser
// dependencies, so Node can rebuild and audit the world right here.
// @ts-ignore — a .js module beside the game, typed by its own JSDoc-free code.
import { buildCatalog, assertCounts } from "./game/src/catalog.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Audit the counted world before anything is copied.
const counts = assertCounts(buildCatalog());
console.log(
  `catalog verified: ${counts.districts} districts, ${counts.quests} quests, ` +
    `${counts.landmarks} landmarks, ${counts.neighbours} neighbours, ` +
    `${counts.vehicleTypes} vehicle types, ${counts.collectibles} collectibles`,
);

// The scorer's caps: at most 4 screenshots of 256 KiB, a bounded game
// tree, and 160 KiB of source text in the dossier.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// Report what shipped, so a local run shows the screenshots by name and
// size (the first by name is the cover) before the dossier is built.
const shotsDir = join(out, "screenshots");
for (const name of readdirSync(shotsDir).sort()) {
  const bytes = statSync(join(shotsDir, name)).size;
  console.log(`screenshot ${name}: ${bytes} bytes`);
}

try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
  console.log(`dossier.json written to ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
