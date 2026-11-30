// A described film drawn as HTML. The page is three lines:
//
//   import { runWebFilm } from '/mk/web/film.js';
//   await runWebFilm();     // reads film.json (and film.timeline.json when a voice was recorded)
//
// It builds the stage from the look, every scene from its recipe, and one seekable timeline, then
// hands the renderer frame(t). The timeline is also registered as window.__timelines.film for tools
// that read the open HTML video format.
import * as runtime from './runtime.js';
import { timeline, register, rng } from './runtime.js';
import { tokens, applyTokens, fontFaces, FONTS, STYLES, styleOf, styleSet } from './look.js';
import { buildFilm } from './scenes.js';
import { plan as planFilm, SIZES, validate } from './plan.js';
import { defineScene, cue as addCue, query } from '../core/scene.js';

async function readJson(url, fallback) {
  try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : fallback; } catch { return fallback; }
}
async function readText(url) {
  try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.text() : null; } catch { return null; }
}

function grainTexture(seed = 5) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  const r = rng(seed);
  for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (r() - 0.5) * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

function backdrop(T, style = 'clean') {
  const b = document.createElement('div');
  b.className = 'mk-backdrop';
  if (style === 'cinematic') {
    // one hard light from above into a dark stage, falling off to black at the edges
    b.style.background = `linear-gradient(180deg, rgba(170,195,230,0.07), rgba(0,0,0,0) 42%), radial-gradient(58% 52% at 50% 36%, ${T.bg2} 0%, #0c0f13 54%, ${T.bg} 100%)`;
    return b;
  }
  if (T.dark) {
    // a solid ground and local light: full-frame linear gradients band in H.264 on dark grounds
    b.style.background = `radial-gradient(60% 55% at 22% 18%, color-mix(in srgb, ${T.accent} 20%, transparent), transparent 70%), radial-gradient(55% 50% at 82% 85%, color-mix(in srgb, ${T.accent2} 16%, transparent), transparent 70%), radial-gradient(90% 70% at 50% 40%, ${T.bg2}, ${T.bg} 75%)`;
  } else {
    // light grounds stay white: a soft pool of light, never a grey vignette at the edges
    b.style.background = `radial-gradient(120% 105% at 50% 30%, ${T.bg2} 0%, ${T.bg2} 30%, ${T.bg} 78%, color-mix(in srgb, ${T.bg} 99%, #000) 100%)`;
  }
  return b;
}

export async function runWebFilm(specUrl = query('film', 'film.json')) {
  const spec = await readJson(specUrl, null);
  if (!spec) throw new Error(`Could not read ${specUrl}`);
  const problems = validate(spec);
  if (problems.length) console.error(`film.json: ${problems.join(' | ')}`);
  const timing = await readJson(specUrl.replace(/\.json$/i, '.timeline.json'), null);
  const [W, H] = SIZES[spec.size || '16:9'] || SIZES['16:9'];
  const P = planFilm(spec, timing?.voice || null);
  const style = styleOf(spec);
  const T = tokens(spec.look || STYLES[style].look, spec.brand || {}, spec.app?.theme || null, style);

  // styles: the kit's sheet and its fonts
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./web.css', import.meta.url).href;
  const loaded = new Promise((r) => { link.onload = r; link.onerror = r; });
  document.head.appendChild(link);
  const st = document.createElement('style');
  st.textContent = fontFaces('/mk-fonts/');
  document.head.appendChild(st);
  await loaded;

  const stage = document.createElement('div');
  stage.className = 'mk-stage';
  stage.id = 'stage';
  stage.style.width = `${W}px`; stage.style.height = `${H}px`;
  stage.classList.add(`mk-style-${style}`);
  applyTokens(stage, T);
  applyTokens(document.body, T);
  stage.appendChild(backdrop(T, style));
  // the large-format frame: letterbox bars that the scenes open and close, and a lens's falloff
  if (styleSet(style, 'letterbox') && W > H) {
    for (const side of ['top', 'bottom']) { const bar = document.createElement('div'); bar.className = `mk-letterbox mk-letterbox-${side}`; stage.appendChild(bar); }
    const v = document.createElement('div'); v.className = 'mk-vignette'; stage.appendChild(v);
  }
  const grain = document.createElement('div');
  grain.className = 'mk-grain';
  grain.style.backgroundImage = `url(${grainTexture()})`;
  document.body.appendChild(stage);
  stage.appendChild(grain);

  // every face the film uses, with the glyphs it shows (₹ lives in the Latin Extended file)
  const text = JSON.stringify(spec).replace(/[{}[\]":,]/g, ' ');
  const sample = [...new Set(text)].join('');
  await Promise.all(Object.values(FONTS).flatMap((f) => [400, 500, 600, 700].map((w) => document.fonts.load(`${w} 40px '${f.family}'`, sample).catch(() => null))));
  await document.fonts.ready;

  // custom scenes' files
  const custom = {};
  for (const s of spec.scenes) if (s.file) custom[s.file] = await readText(new URL(s.file, new URL(specUrl, location.href)).href);

  const tl = timeline({ id: 'film', root: stage });
  const notes = [...P.notes];
  // the sketch style's hand-drawn lines come from Rough.js, served by the kit
  let rough = null;
  if (STYLES[style].rough) {
    const url = '/mk-vendor/rough.esm.js';
    try { rough = (await import(url)).default; } catch { notes.push('The sketch style could not load Rough.js: its lines are drawn clean.'); }
  }
  const cues = [];
  const cue = (t, kind, note = '') => { if (t >= 0 && t <= P.duration) { cues.push({ t, kind }); addCue(t, kind, note); } };
  // real hardware: PlayCanvas draws the devices' bodies around the live screens; without WebGL the
  // devices stay HTML and the film says so
  const devices = query('devices', '') || spec.devices || styleSet(style, 'devices');
  // real devices are shot like products: a longer lens than CSS 3D's default, so a laptop's base or a
  // turned phone keeps its true proportions
  if (devices === '3d') stage.classList.add('mk-real-stage');
  const built = buildFilm({ spec, plan: P, T, W, H, stage, tl, cue, notes, custom, MK: runtime, style, rough, real: devices === '3d' });
  // a business's counter card: printed once (with a real QR code from the kit's server), for the 3D card
  // on the set and for any phone camera that scans it
  let cardCanvas = null;
  if (spec.card && typeof spec.card === 'object') {
    let rows = null;
    if (spec.card.url) {
      try { rows = (await (await fetch(`/mk-qr?text=${encodeURIComponent(spec.card.url)}`)).json()).rows; } catch { notes.push('The card\'s QR code could not be made: it is printed without one.'); }
    }
    const { paintCard } = await import('./props.js');
    const cs = getComputedStyle(stage);
    cardCanvas = paintCard({ title: spec.brand?.name, ...spec.card }, rows, { accent: T.accent, display: cs.getPropertyValue('--display').trim() || 'sans-serif', text: cs.getPropertyValue('--font').trim() || 'sans-serif' });
    const url = cardCanvas.toDataURL('image/png');
    for (const el of stage.querySelectorAll('.mk-viewfinder .shot')) /** @type {HTMLElement} */ (el).style.backgroundImage = `url(${url})`;
  }
  if (devices === '3d' && built?.groups) {
    try {
      const { realDevices, realObjects, realSet } = await import('./real.js');
      await realDevices({ groups: built.groups, W, H, tl, look: T.dark ? 'dark' : 'studio', finish: spec.brand?.device || T.device || 'silver', ss: +query('ss', '') || null });
      // the named objects the kit can build in 3D, lit by the same studio (pictures stay pictures otherwise)
      if (!STYLES[style].rough && style !== 'toon') await realObjects({ stage, tl, look: T.dark ? 'dark' : 'studio', accent: T.accent });
      // and the place they stand in, made from code: a shop counter, a café table, a desk
      if (spec.set && spec.set !== 'studio') await realSet({ groups: built.groups, W, H, tl, look: T.dark ? 'dark' : 'studio', kind: spec.set, card: spec.card || null, cardCanvas, accent: T.accent });
    } catch (e) {
      notes.push(`The 3D devices could not start (${e instanceof Error ? e.message : String(e)}): they are drawn as HTML.`);
    }
  }
  tl.hold(P.duration);
  register('film', tl);
  // objects and logos are pictures: every one decoded before the first frame is drawn
  await Promise.all([...stage.querySelectorAll('img')].map((im) => (im.decode ? im.decode().catch(() => null) : null)));

  // the preview fits the stage to the window; a render shows it at its true size
  const fit = () => {
    if (new URLSearchParams(location.search).has('render')) return;
    const k = Math.min(innerWidth / W, innerHeight / H);
    stage.style.transform = k < 1 ? `scale(${k})` : '';
  };
  fit();
  addEventListener('resize', fit);

  const fps = +spec.fps || 30;
  defineScene({
    width: W, height: H, duration: P.duration, fps,
    frame: (t) => { tl.seek(t); },
    // shutter samples from how far things move in one frame: still frames take one
    // a few levels only, so runs of frames share one setting and render as one chunk
    samples: (t) => { const m = tl.motionAt(t, 1 / fps); return m < 3 ? 1 : m < 12 ? 2 : m < 36 ? 4 : 8; },
    same: (a, b) => !tl.changes(a, b),
    meta: { engine: 'web', notes, scenes: P.scenes.map((s) => ({ scene: s.scene, start: s.start, dur: s.dur })) },
  });
  tl.seek(0);
  window.MK_FILM = { spec, plan: P, tl, notes, cues };
  return window.MK_FILM;
}
