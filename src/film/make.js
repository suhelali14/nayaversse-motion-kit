// `motion-kit make`: a film description (film.json) to a finished film with sound, in one step.
//
//   voice  -> every line recorded at once (kept and reused until its words change)
//   plan   -> scene lengths and beats from the voice
//   check  -> the page walked for mistakes
//   render -> the picture
//   sound  -> voice, a score that follows the cuts, effects on the cues, levelled so words stay clear
//   review -> the finished file measured, and one small contact sheet to look at
//
// It prints a short summary (or returns it), not a log: an AI assistant reads every line it is shown.
import fs from 'node:fs';
import path from 'node:path';
import { speakLines } from '../audio/tts.js';
import { addSound } from '../audio/soundtrack.js';
import { checkPage } from '../qc/check.js';
import { listen } from '../qc/listen.js';
import { verify } from '../qc/verify.js';
import { renderSheet, renderVideo } from '../render/render.js';
import * as studioPlan from './plan.js';
import * as webPlan from '../web/plan.js';
import { checkObjects } from '../assets/objects.js';

const { VOICE_GAP, VOICE_LEAD } = webPlan;
/** Which engine draws a description: HTML (the default since 0.7), or the 3D studio of 0.6 ("engine": "3d"). */
export const engineOf = (spec) => (/^(3d|studio|three)$/i.test(String(spec?.engine || '')) ? studioPlan : webPlan);
const plan = (spec, voice) => engineOf(spec).plan(spec, voice);
const sayLines = (spec) => engineOf(spec).sayLines(spec);
const validate = (spec) => engineOf(spec).validate(spec);

const WEB_PAGE = (title) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${String(title).replace(/[<>&]/g, '')}</title>
<!-- This film is described in film.json. Change the words, screens and scenes there, then run: npx @nayaverse/motion-kit make -->
</head>
<body>
<script type="module">
import { runWebFilm } from '/mk/web/film.js';
await runWebFilm();
</script>
</body>
</html>
`;

const PAGE = (title) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${String(title).replace(/[<>&]/g, '')}</title>
<!-- This film is described in film.json. Change the words, scenes and colours there, then run: npx @nayaverse/motion-kit make -->
<script type="importmap">{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }</script>
</head>
<body>
<script type="module">
import { runFilm } from '/mk/film/film.js';
await runFilm();
</script>
</body>
</html>
`;

/** Where a film's description lives: the file itself, or film.json / film/film.json in a folder. */
export function findSpec(target = '.') {
  const p = path.resolve(target);
  if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  for (const c of [path.join(p, 'film.json'), path.join(p, 'film', 'film.json')]) if (fs.existsSync(c)) return c;
  throw new Error(`There is no film.json in ${p}. Write one (see: motion-kit scenes) or start with: motion-kit create my-film --template film`);
}

/** Reads and checks a description. Throws with every problem in plain words. */
export function readSpec(file) {
  let spec;
  try { spec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${path.basename(file)} is not valid JSON: ${e.message}`); }
  const bad = [...validate(spec), ...(engineOf(spec) === webPlan ? checkObjects(spec) : [])];
  if (bad.length) throw new Error(`${path.basename(file)} needs fixing:\n  - ${bad.join('\n  - ')}`);
  return spec;
}

/**
 * Records the film's voice (when it has one) and writes the timeline the page reads.
 * Returns { plan, lines: [{ file, t }], engine, recorded, kept }.
 */
export async function prepare(specFile, { log = () => {} } = {}) {
  const spec = readSpec(specFile);
  const dir = path.dirname(specFile);
  const tlFile = specFile.replace(/\.json$/i, '.timeline.json');
  const says = sayLines(spec);
  const wants = spec.voice !== false && says.some((l) => l.length);
  let voice = null, lines = [], engine = null, recorded = 0, kept = 0;
  const fitted = [];
  if (wants) {
    const v = typeof spec.voice === 'object' && spec.voice ? spec.voice : {};
    const jobs = says.flatMap((ls, i) => ls.map((text, k) => ({ id: `s${String(i + 1).padStart(2, '0')}-${k + 1}`, text, i })));
    const order = Array.isArray(v.engines) ? v.engines : ['edge', 'system'];
    const opts = { dir: path.join(dir, 'voice'), lang: v.lang, voice: v.voice, order, log };
    let recs = await speakLines(jobs, opts);
    // a scene with a fixed length whose voice runs over: say its lines a little faster (up to 30%) so they fit,
    // instead of sending the film back to be rewritten
    if (recs.every((r) => r.engine === 'edge')) {
      let again = false;
      spec.scenes.forEach((s, i) => {
        if (s.seconds == null) return;
        const mine = jobs.map((j, n) => (j.i === i ? n : -1)).filter((n) => n >= 0);
        if (!mine.length) return;
        const spoken = mine.reduce((a, n) => a + recs[n].seconds, 0);
        const room = +s.seconds - VOICE_LEAD - 0.45 - (mine.length - 1) * VOICE_GAP - (s.scene === 'finale' && mine.length > 1 ? 1.6 : 0);
        if (spoken <= room || room <= 0.5) return;
        const rate = Math.min(30, Math.ceil((spoken / room - 1) * 100) + 3);
        mine.forEach((n) => { jobs[n].rate = rate; });
        fitted.push(`Scene ${i + 1} (${s.scene}): the voice is said ${rate}% faster to fit its ${s.seconds} s.`);
        again = true;
      });
      if (again) recs = await speakLines(jobs, opts);
    }
    voice = says.map(() => []);
    recs.forEach((r, n) => { voice[jobs[n].i].push({ seconds: r.seconds, words: r.words, file: path.relative(dir, r.file).replace(/\\/g, '/') }); if (r.cached) kept++; else recorded++; });
    engine = [...new Set(recs.map((r) => r.engine))].join(', ');
  }
  const P = plan(spec, voice);
  P.notes.unshift(...fitted);
  if (engineOf(spec) === webPlan) P.notes.push(...webPlan.advise(spec).map((a) => `tip: ${a}`));
  if (voice) {
    fs.writeFileSync(tlFile, JSON.stringify({ voice: voice.map((ls) => ls.map(({ seconds, words }) => ({ seconds, words }))) }));
    lines = P.scenes.flatMap((s, i) => s.voice.map((ln, k) => ({ file: path.resolve(dir, voice[i][k].file), t: +(s.start + ln.at).toFixed(3) })));
  } else fs.rmSync(tlFile, { force: true });
  const page = path.join(dir, 'index.html');
  // the page is three lines and never changes; a page someone wrote by hand is left alone
  const web = engineOf(spec) === webPlan;
  if (!fs.existsSync(page) || /run(Web)?Film\(\)/.test(fs.readFileSync(page, 'utf8'))) fs.writeFileSync(page, (web ? WEB_PAGE : PAGE)(spec.brand?.name || spec.app?.name || 'Film'));
  return { spec, plan: P, lines, engine, recorded, kept, page, dir };
}

/**
 * make({ target, out, preset, sound, review, gl, workers, log }) -> a summary object.
 * target: film.json or its folder. out: the .mp4 (default: out/<folder name>.mp4 beside the film folder).
 */
async function makeInner({ target = '.', out = null, preset = 'standard', gl = 'auto', workers = 'auto', hw = false, sound = true, review = true, fresh = false, force = false, stage = 'final', log = () => {}, note = () => {} } = {}) {
  // the same description at every stage: a sketch (key frames, seconds), a draft (small, fast, silent), the final film
  if (stage === 'draft') { preset = 'draft'; sound = false; }
  const t0 = Date.now();
  const specFile = findSpec(target);
  const pre = await prepare(specFile, { log });
  const { spec, plan: P, page, dir } = pre;
  const overrun = P.notes.filter((n) => /voice needs/.test(n));
  if (overrun.length && !force) throw new Error(`The voice does not fit:\n  - ${overrun.join('\n  - ')}\nNothing was rendered. Fix film.json and run make again (or add --force to render anyway).`);
  // screens that read as wireframes are fixed in the description before anything is rendered
  const unready = engineOf(spec) === webPlan ? webPlan.direct(spec) : [];
  if (unready.length && !force && stage !== 'sketch') throw new Error(`Not ready for a client:\n  - ${unready.join('\n  - ')}\nNothing was rendered. Fix film.json and run make again (or add --force to make it as it is).`);
  if (unready.length) P.notes.push(...unready.map((u) => `not ready: ${u}`));
  note(P.notes);
  const name = (spec.brand?.name || path.basename(dir)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'film';
  const outFile = path.resolve(out || path.join(dir, '..', 'out', `${name}.mp4`));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const summary = {
    film: outFile, seconds: P.duration, size: spec.size || '16:9',
    scenes: P.scenes.map((s) => `${s.scene} ${s.start.toFixed(1)}-${(s.start + s.dur).toFixed(1)}`),
    voice: pre.engine ? `${pre.lines.length} lines (${pre.engine}; ${pre.recorded} recorded, ${pre.kept} kept)` : 'none',
    notes: [...P.notes],
  };

  if (stage === 'sketch') {
    log('sketch');
    summary.stage = 'sketch';
    summary.sheet = await sceneSheet(page, P, outFile.replace(/\.mp4$/i, '.sketch.jpg'), { gl, width: 640 });
    summary.ok = true;
    summary.took = `${Math.round((Date.now() - t0) / 1000)} s`;
    return summary;
  }

  log('check');
  const c = await checkPage(page, { gl });
  summary.check = c.ok ? `passed${c.counts.tip ? ` (${c.counts.tip} tips)` : ''}` : `${c.counts.error} errors, ${c.counts.warn} warnings`;
  const serious = c.problems.filter((p) => p.level !== 'tip');
  if (serious.length) summary.problems = serious.map((p) => `${p.level}: ${p.what} Fix: ${p.fix}`);
  if (c.counts.error) { summary.ok = false; summary.took = `${Math.round((Date.now() - t0) / 1000)} s`; return summary; }

  log('render');
  let last = -1;
  const r = await renderVideo({
    page, out: outFile, preset, gl, hw, workers, fresh, log: () => {},
    progress: ({ done, total }) => { const q = Math.floor((done / total) * 4); if (q !== last) { last = q; log(`render ${q * 25}%`); } },
  });
  let final = r.file || outFile;
  summary.frames = r.frames;

  if (sound) {
    log('sound');
    const music = spec.music === false ? null : spec.music && spec.music !== 'score' ? path.resolve(dir, spec.music) : 'score';
    const linesFile = path.join(dir, 'voice', 'lines.json');
    if (pre.lines.length) fs.writeFileSync(linesFile, JSON.stringify(pre.lines.map((l) => ({ file: path.relative(path.dirname(linesFile), l.file).replace(/\\/g, '/'), t: l.t })), null, 1));
    const look = spec.look || (spec.style === 'cinematic' ? 'graphite' : spec.style === 'sketch' ? 'paper' : 'studio');
    const s = await addSound({ film: final, voiceLines: pre.lines.length ? linesFile : null, music, mood: spec.mood || (webPlan.SIZES && /^(studio|paper|mist)$/.test(look) && engineOf(spec) === webPlan ? 'warm' : 'dark') });
    final = s.out;
    summary.film = final;
    summary.sound = `${s.lufs} LUFS, peak ${s.truePeak} dBTP, ${s.cues} cues${s.levelled ? `, music lowered so words stand ${s.levelled.after} dB clear` : ''}`;
    if (pre.lines.length) {
      const voiceTrack = final.replace(/-sound\.mp4$/i, '.voice.wav');
      const l = await listen(final, { voice: fs.existsSync(voiceTrack) ? voiceTrack : null }).catch(() => null);
      if (l) { summary.listen = l.ok ? 'passed' : 'warnings'; summary.notes.push(...l.findings.filter((f) => f.level === 'warn').map((f) => `mix: ${f.what}`)); }
    }
  }
  const v = await verify(final).catch(() => null);
  if (v) { summary.verify = v.problems?.length ? v.problems.join('; ') : 'passed'; if (v.notes?.length) summary.notes.push(...v.notes.map((n) => `picture ${n}`)); }
  if (review) {
    const sheet = final.replace(/\.mp4$/i, '.sheet.jpg');
    // one frame from the middle of every scene, small: enough to judge the film in a single look
    summary.sheet = await sceneSheet(page, P, sheet, { gl });
  }
  summary.ok = c.counts.error === 0 && (!v || !v.problems?.length);
  summary.took = `${Math.round((Date.now() - t0) / 1000)} s`;
  return summary;
}

/** One small picture with a frame from each scene (two for long scenes): the cheapest way to see a film. */
export async function sceneSheet(page, P, out, { gl = 'auto', width = 480 } = {}) {
  const { renderStills } = await import('../render/render.js');
  const { must } = await import('../render/ffmpeg.js');
  const times = P.scenes.flatMap((s) => [s.start + s.dur * 0.35, s.start + s.dur * 0.85]).map((t) => +t.toFixed(2));
  const tmp = `${out}.frames`;
  const files = await renderStills({ page, times, outDir: tmp, preset: 'draft', gl });
  const cols = Math.min(4, files.length), rows = Math.ceil(files.length / cols);
  const ins = files.flatMap((f) => ['-i', f]);
  const sc = files.map((_, i) => `[${i}:v]scale=${width}:-2[v${i}]`).join(';');
  const pad = files.length < cols * rows ? cols * rows - files.length : 0;
  const cell = (i) => `${Array.from({ length: i % cols }, () => 'w0').join('+') || '0'}_${Array.from({ length: Math.floor(i / cols) }, () => 'h0').join('+') || '0'}`;
  await must(['-v', 'error', '-y', ...ins, '-filter_complex', `${sc};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${files.map((_, i) => cell(i)).join('|')}:fill=black[o]`, '-map', '[o]', '-q:v', '4', out]);
  fs.rmSync(tmp, { recursive: true, force: true });
  void pad;
  return out;
}

/** The summary as a few plain lines. */
export function formatMake(s) {
  const L = [];
  if (s.stage === 'sketch') {
    L.push(`Sketch: ${s.sheet}`);
    L.push(`  ${s.seconds} s, ${s.size}, took ${s.took}; key frames only. When it looks right: make (or make --draft for a quick small video).`);
    L.push(`  scenes: ${s.scenes.join(' | ')}`);
    for (const n of s.notes || []) L.push(`  note: ${n}`);
    return L.join('\n');
  }
  L.push(`${s.ok ? 'Done' : 'Not finished'}: ${s.film}`);
  L.push(`  ${s.seconds} s, ${s.size}${s.frames ? `, ${s.frames} frames` : ''}, took ${s.took}`);
  L.push(`  scenes: ${s.scenes.join(' | ')}`);
  L.push(`  voice: ${s.voice}`);
  if (s.sound) L.push(`  sound: ${s.sound}`);
  L.push(`  checks: page ${s.check}${s.verify ? `, file ${s.verify}` : ''}${s.listen ? `, mix ${s.listen}` : ''}`);
  if (s.sheet) L.push(`  look at: ${s.sheet}`);
  if (s.problems?.length) L.push(`  ${s.ok ? 'worth a look (the film is finished; change film.json only if one of these is wrong on screen):' : 'problems:'}`);
  for (const p of s.problems || []) L.push(`  ${p}`);
  for (const n of s.notes || []) L.push(`  note: ${n}`);
  return L.join('\n');
}

/** Where a film folder keeps the state of its last make: beside film.json. */
const statusFile = (specFile) => path.join(path.dirname(specFile), '.make.json');
const readStatus = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Roughly how long a make takes here, in seconds: the render dominates. */
export function estimateSeconds(P, preset = 'standard') {
  return Math.round(40 + P.duration * 30 * (preset === 'draft' ? 0.16 : preset === 'master' ? 1.3 : 0.42));
}

/**
 * make({ target, out, preset, sound, review, gl, workers, log }) -> a summary object.
 * target: film.json or its folder. out: the .mp4 (default: out/<brand>.mp4 beside the film folder).
 * While it runs, the film folder's .make.json says which step it is on, so `motion-kit wait` (or any
 * tool) can wait for the result without watching logs.
 */
export async function make(opts = {}) {
  const specFile = findSpec(opts.target || '.');
  const sf = statusFile(specFile);
  const before = readStatus(sf);
  if (before?.state === 'running' && before.pid !== process.pid && alive(before.pid)) {
    throw new Error('This film is already being made (step: ' + (before.step || 'starting') + '). Wait for it with: motion-kit wait');
  }
  const started = Date.now();
  const put = (o) => { try { fs.writeFileSync(sf, JSON.stringify({ pid: process.pid, started, ...o })); } catch { /* a read-only folder still makes the film */ } };
  let notes = [], eta = null;
  put({ state: 'running', step: 'voice' });
  const log = (m) => { put({ state: 'running', step: m, notes, eta }); (opts.log || (() => {}))(m); };
  try {
    const summary = await makeInner({ ...opts, log, note: (n) => { notes = n; try { eta = estimateSeconds(plan(readSpec(specFile)), opts.preset || 'standard'); } catch { /* no estimate */ } } });
    put({ state: summary.ok ? 'done' : 'failed', summary });
    return summary;
  } catch (e) {
    put({ state: 'failed', error: e.message });
    throw e;
  }
}

/**
 * Waits for the make running in a film folder and returns { state, summary?, error?, step? }.
 * state: done | failed | running (the time ran out: call it again) | none | stopped (it died: run make again, it resumes).
 */
export async function waitForMake(target = '.', { timeoutMs = 100_000, pollMs = 1500 } = {}) {
  const sf = statusFile(findSpec(target));
  const until = Date.now() + timeoutMs;
  for (;;) {
    const s = readStatus(sf);
    if (!s) return { state: 'none' };
    if (s.state !== 'running') return s;
    if (!alive(s.pid)) return { state: 'stopped', step: s.step };
    if (Date.now() >= until) return { state: 'running', step: s.step, notes: s.notes || [], eta: s.eta || null, seconds: Math.round((Date.now() - s.started) / 1000) };
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
