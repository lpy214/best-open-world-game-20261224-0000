// Lantern Vale hand-in program (Node standard library only, no build step).
//
// The playable game lives in game/ beside this file: plain static HTML and ES
// modules that a desktop browser runs offline. This program is only the courier:
// it copies game/ and screenshots/ into the output directory (MAKEFUN_OUTPUT_DIR
// when set, otherwise /output) and asks the vendored make.fun library to write
// dossier.json, the summary the judges read, screenshots first.
//
// Try it locally:
//   node serve.ts                                  (play at http://localhost:8080)
//   MAKEFUN_OUTPUT_DIR=/tmp/ow-out node main.ts    (produce the hand-in bundle)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fresh output tree: the game itself, then the screenshot strip beside it.
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps the scorer enforces: at most four screenshots of 256 KiB each, a game
// tree under 993 entries / 48 MiB, and no path longer than 1000 bytes. The
// text cap only shapes how much source the dossier quotes back.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  // A quiet confirmation for local runs; the grader ignores stdout.
  console.log(`Lantern Vale handed in: game/ + screenshots/ copied to ${out}, dossier.json ${dossier.length} bytes.`);
} catch (err) {
  if (err instanceof DossierError) {
    // A refusal names the first cap that was crossed; fix that file and rerun.
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
