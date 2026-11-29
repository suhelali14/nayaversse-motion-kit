// The catalog of everything a film can use, with where it is shown working. Read by `motion-kit parts`
// and the MCP `parts` tool, so an assistant building something new can find and reuse any piece.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// name, group, what it does, how to get it, and where it is used (file + a line to find)
export const PARTS = [
  // time and text
  { name: 'springs', group: 'motion', what: 'closed-form springs (heavy, soft, ui, snappy) and spring(t, f, z): overshoot and settle', api: "import { springs, spring } from '/mk/core/index.js'", ex: ['examples/product-film/index.html', 'springs.heavy'] },
  { name: 'keyframes', group: 'motion', what: 'eased keyframes kf([[t, v], [t, v, ease]]) for camera moves; track() for values that spring to new targets', api: "import { kf, track, ease } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'const zoomT = track('] },
  { name: 'drift', group: 'motion', what: 'idle float [dx, dy, rot] so nothing is ever static', api: "import { drift } from '/mk/core/index.js'", ex: ['examples/app-explainer/index.html', 'drift(t'] },
  { name: 'riseBlur', group: 'type', what: 'words rise and un-blur in, word by word', api: "import { split, riseBlur } from '/mk/core/index.js'", ex: ['examples/app-explainer/index.html', 'riseBlur('] },
  { name: 'maskRise', group: 'type', what: 'letters rise out of their own baseline (skew, stretch, blur); splitMasked first', api: "import { splitMasked, maskRise } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'maskRise(suChars'] },
  { name: 'slam', group: 'type', what: 'letter slam: 1.7 -> 1 with blur and an impact squash', api: "import { slam } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'slam(rjParts'] },
  { name: 'rollDigits', group: 'type', what: 'odometer roll of a digit column with motion blur', api: "import { rollDigits } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', "rollDigits([s1big"] },
  { name: 'odometer', group: 'type', what: 'a number that rolls in digit by digit (prepareOdometer + odometer)', api: "import { prepareOdometer, odometer } from '/mk/core/index.js'", ex: ['examples/kinetic-reel/index.html', 'prepareOdometer('] },
  { name: 'countUp', group: 'type', what: 'a formatted number counting up', api: "import { countUp } from '/mk/core/index.js'", ex: ['examples/product-film/index.html', 'countUp('] },
  { name: 'strokeDraw', group: 'type', what: 'an outline drawn on, then filled (SVG text or path)', api: "import { strokeDraw } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'strokeDraw(mh'] },
  { name: 'wipeGlow', group: 'type', what: 'a wipe with a glowing leading edge', api: "import { wipeGlow } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'wipeGlow(sh'] },
  { name: 'sheen', group: 'type', what: 'a light sweep across words after they land (sheen, sheenStyle)', api: "import { sheen, sheenStyle } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'sheenStyle(t'] },
  { name: 'bigWords', group: 'parts', what: 'big condensed words (Anton) with a gradient on every letter, *accent* words, rise(t, t0)', api: "import { injectStyles, bigWords } from '/mk/parts/index.js'", ex: ['src/parts/index.js', 'export function bigWords'] },
  { name: 'kicker', group: 'parts', what: 'a serif-italic kicker line that rises in with a skew; <b>word</b> in the accent', api: "import { kicker } from '/mk/parts/index.js'", ex: ['src/parts/index.js', 'export function kicker'] },
  { name: 'captions', group: 'type', what: 'captions on the words as said: captionLines + caption (word pop, current or chosen words in the accent)', api: "import { captionLines, caption } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', 'caption(cap'] },
  // UI
  { name: 'offerAd', group: 'templates', what: 'an offer ad whose words, prices and colours all come from content(): edit it in the preview, batch it from a spreadsheet', api: "import { content, esc } from '/mk/core/index.js'", ex: ['examples/offer-ad/index.html', 'const c = await content('] },
  { name: 'pop', group: 'ui', what: 'a UI pop with overshoot, opacity and blur', api: "import { pop } from '/mk/core/index.js'", ex: ['examples/starter/index.html', 'pop(chip'] },
  { name: 'glassChip', group: 'parts', what: 'a glass chip that pops in and ticks', api: "import { glassChip } from '/mk/parts/index.js'", ex: ['examples/studio-reel/index.html', 'class="abs chip"'] },
  { name: 'cursorPress', group: 'parts', what: 'a finger or cursor that arrives on a curve and presses a button (with squash); set the label first with pressedAt', api: "import { cursorPress } from '/mk/parts/index.js'", ex: ['examples/app-explainer/index.html', 'function finger('] },
  { name: 'phoneScreen', group: 'ui', what: 'a phone whose screen is a 2D canvas you draw every frame (exact text, taps, sheets, notifications)', api: "S.phone(S.canvasTex(canvas))", ex: ['examples/app-explainer/index.html', 'function drawScreen('] },
  { name: 'notification', group: 'ui', what: 'a lock-screen notification dropping in with a haptic wiggle of the phone', api: 'drawn on the phone canvas; wiggle on phone.rotation.z', ex: ['examples/app-explainer/index.html', 'haptic wiggle'] },
  // 3D
  { name: 'studio', group: '3d', what: 'a lit three.js studio (light or dark), materials (titanium, chrome, glass, pearl, ceramic, PVC), phone, card, tile, star, orb, ring, shadow', api: "import { makeStudio } from '/mk/studio/studio.js'", ex: ['examples/product-film/index.html', 'makeStudio('] },
  { name: 'world', group: '3d', what: 'coins with embossed icons, blocks, glow rings, shockwaves, grid floor, light shafts, particles, bloom, renderSplit', api: "import { world } from '/mk/studio/world.js'", ex: ['examples/studio-reel/index.html', 'const X = world('] },
  { name: 'orbit', group: 'parts', what: 'coins orbiting a person on a tilted ring, passing in front and behind (with renderSplit)', api: "import { orbit } from '/mk/parts/index.js'", ex: ['examples/studio-reel/index.html', 'const orbit = new THREE.Group'] },
  { name: 'slamDrop', group: 'parts', what: 'a heavy coin dropping onto the floor with a bounce and a shockwave', api: "import { slamDrop } from '/mk/parts/index.js'", ex: ['examples/studio-reel/index.html', 'const seal = X.coin'] },
  { name: 'dropStack', group: 'parts', what: 'blocks with icons falling and stacking with weight', api: "import { dropStack } from '/mk/parts/index.js'", ex: ['examples/studio-reel/index.html', 'const blocks = '] },
  { name: 'launch', group: 'parts', what: 'a hero coin launching up through glowing rings', api: "import { launch } from '/mk/parts/index.js'", ex: ['examples/studio-reel/index.html', 'const hero = X.coin'] },
  { name: 'orb', group: '3d', what: 'a glowing glass orb with a halo, rings around it', api: 'S.orb(radius, glow)', ex: ['examples/kinetic-reel/index.html', 'S.orb('] },
  { name: 'tile', group: '3d', what: 'a glossy ceramic app tile with a mark', api: 'S.tile(markTex, colour)', ex: ['examples/starter/index.html', 'S.tile('] },
  { name: 'cards', group: '3d', what: 'printed cards fanned out (portfolio pieces, offers)', api: 'S.card(faceTex)', ex: ['examples/personal-intro/index.html', 'S.card('] },
  // footage
  { name: 'footage', group: 'footage', what: 'your own clip shown exactly at any time (loadFootage + show); prepare with `motion-kit footage`', api: "import { loadFootage } from '/mk/core/index.js'", ex: ['examples/talking-reel/index.html', 'loadFootage('] },
  { name: 'cutout', group: 'footage', what: 'the person cut out (clip.cut(canvas, t)) so words and 3D sit behind them; prepare with `motion-kit matte`', api: 'await clip.cut(canvas, t)', ex: ['examples/studio-reel/index.html', 'clip.cut(cutCv'] },
  { name: 'punchIn', group: 'footage', what: 'a hard punch-in from a second footage folder prepared at --zoom 1.9', api: "loadFootage('punch/')", ex: ['examples/studio-reel/index.html', "loadFootage('punch/')"] },
  // the described-film runtime, piece by piece
  { name: 'describedFilm', group: 'film', what: 'a whole film from film.json (hook, problem, reveal, feature, stat, title, finale): runFilm(), or `motion-kit make`', api: "import { runFilm } from '/mk/film/film.js'", ex: ['examples/film/film.json', '"scenes"'] },
  { name: 'dashboard', group: 'film', what: 'an animated product dashboard drawn in a 2D canvas: side navigation, KPI tiles that count up, a growth line, a donut, bars', api: "import { makeScreen, theme, drawDashboard } from '/mk/film/ui.js'", ex: ['src/film/ui.js', 'export function drawDashboard'] },
  { name: 'flowScreen', group: 'film', what: 'a step-by-step flow that ticks off and goes live (drawFlow); also drawChart (one big growth line) and drawRadar (a sweep finding items)', api: "import { drawFlow, drawChart, drawRadar } from '/mk/film/ui.js'", ex: ['src/film/ui.js', 'export function drawFlow'] },
  { name: 'panel', group: '3d', what: 'a glass panel showing a 2D canvas (a browser window, an app screen), with an optional mirror floor', api: 'X.panel(canvas, { w, h, radius, reflect })', ex: ['src/film/scenes.js', 'function screenPanel'] },
  { name: 'crystal', group: '3d', what: 'a faceted dark crystal with lit edges; with rings, beads and a halo it is the described film\'s hero', api: 'X.crystal({ r, color })', ex: ['src/film/scenes.js', 'function hero'] },
  { name: 'backdrop', group: '3d', what: 'a near-black backdrop lit by two slow pools of colour, with a vignette: atmosphere for full 3D shots', api: 'X.backdrop({ base, colors, strength })', ex: ['src/film/film.js', 'X.backdrop('] },
  { name: 'tangle', group: 'film', what: 'cards scattered in space, wired together with glowing lines that grow, then everything collapses to a point', api: "Line2 + X.panel (see the problem scene)", ex: ['src/film/scenes.js', 'function problem'] },
  { name: 'wordmark', group: 'type', what: 'a brand name whose outline draws on over dark letters, then fills white (no overlapping-contour artefacts)', api: 'see the wordmark helper', ex: ['src/film/scenes.js', 'function wordmark'] },
  { name: 'headline', group: 'type', what: 'a headline wrapped into even lines (breaking after a full stop or at the emphasis), words rising out of their own line', api: 'see the headline helper', ex: ['src/film/scenes.js', 'function headline'] },
  // structure
  { name: 'shots', group: 'parts', what: 'a film in shots: shot index, local time, zoom-blur hand-offs and a light streak', api: "import { shots } from '/mk/parts/index.js'", ex: ['examples/studio-reel/index.html', 'const fx = cutFx('] },
  { name: 'cues', group: 'sound', what: 'sound cues placed where the motion is written (whoosh, swish, click, tick, pop, impact, riser, chime, typing)', api: "import { cue } from '/mk/core/index.js'", ex: ['examples/studio-reel/index.html', "cue(0.25"] },
];

/** The catalog as text, optionally filtered by a word. */
export function listParts(query = '') {
  const q = query.toLowerCase();
  const rows = PARTS.filter((p) => !q || `${p.name} ${p.group} ${p.what}`.toLowerCase().includes(q));
  const groups = [...new Set(rows.map((p) => p.group))];
  return groups.map((g) => `${g.toUpperCase()}\n${rows.filter((p) => p.group === g).map((p) => `  ${p.name.padEnd(13)} ${p.what}`).join('\n')}`).join('\n\n');
}

/** One part: what it is, how to import it, and the working code where an example uses it. */
export function showPart(name, { lines = 28 } = {}) {
  const p = PARTS.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
  if (!p) throw new Error(`No part "${name}". See the list: motion-kit parts`);
  const [file, find] = p.ex;
  const full = path.join(KIT, file);
  let code = '';
  if (fs.existsSync(full)) {
    const src = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    const at = Math.max(0, src.findIndex((l) => l.includes(find)));
    code = src.slice(at, at + lines).map((l, i) => `${String(at + i + 1).padStart(4)}  ${l}`).join('\n');
  }
  return `${p.name}: ${p.what}\nUse: ${p.api}\nWorking code: ${file} (in the package, node_modules/@nayaverse/motion-kit/${file})\n\n${code}`;
}
