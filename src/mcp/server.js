// motion-kit as an MCP server: chat apps (Claude Desktop, and any other app that speaks the Model
// Context Protocol) can make films with it, with no terminal and no code from the person.
//
// Films live in one folder (MOTION_KIT_HOME, default ~/motion-kit-films), one sub-folder per film.
// The assistant writes the film page with write_file, looks at its frames with stills (returned as
// images it can see), checks it, previews it, renders it, and adds voice and sound.
//
// The protocol is JSON-RPC 2.0, one message per line on stdin/stdout. Nothing else may be written
// to stdout, so everything the library prints is sent to stderr.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { createFilm, guideText, KIT_DIR, KIT_VERSION, TEMPLATES, templateName } from '../cli/create.js';
import { checkPage, formatCheck } from '../qc/check.js';
import { renderStills, renderVideo } from '../render/render.js';
import { startPreview, openInBrowser } from '../preview/preview.js';
import { speak } from '../audio/tts.js';
import { addSound } from '../audio/soundtrack.js';
import { verify } from '../qc/verify.js';
import { prepareFootage } from '../footage/prepare.js';
import { transcribe } from '../audio/transcribe.js';
import { matte } from '../footage/matte.js';
import { listParts, showPart } from '../parts/catalog.js';
import { listen, formatListen } from '../qc/listen.js';
import { batch } from '../render/batch.js';
import { brandFromUrl } from '../brand/brand.js';
import { formatMake, make } from '../film/make.js';
import { catalog as describeScenes } from '../web/plan.js';

const PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
const TEXT_EXT = /\.(html?|js|mjs|css|json|md|txt|svg|vtt|srt)$/i;
const IMPORT_EXT = /\.(png|jpe?g|webp|gif|svg|woff2?|ttf|otf|wav|mp3|m4a|mp4|mov|webm|glb|gltf|hdr)$/i;

export const HOME = () => path.resolve(process.env.MOTION_KIT_HOME || path.join(os.homedir(), 'motion-kit-films'));

function filmDir(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][\w.-]{0,63}$/.test(name) || name.includes('..')) {
    throw new Error('A film name is letters, numbers, dots, dashes and underscores (up to 64), for example "bakery-launch".');
  }
  return path.join(HOME(), name);
}
function existingFilm(name) {
  const d = filmDir(name);
  if (!fs.existsSync(d)) throw new Error(`There is no film called "${name}". Make it with new_film, or see list_films.`);
  return d;
}
/** A path inside a film folder, whatever the request says. */
function inside(dir, rel = '') {
  if (typeof rel !== 'string' || path.isAbsolute(rel)) throw new Error('Give a path inside the film folder, like "film/index.html".');
  const p = path.resolve(dir, rel);
  if (p !== dir && !p.startsWith(dir + path.sep)) throw new Error('That path is outside the film folder.');
  return p;
}
const pageOf = (dir, page) => inside(dir, page || 'film/index.html');
/** Where write_file may write: the film itself (film/...) and voice-line lists (vo/*.json); never a
 * hidden folder, package.json or the assistant guides, which other tools would act on later. */
function writable(dir, rel) {
  const f = inside(dir, rel);
  const parts = path.relative(dir, f).split(path.sep);
  if (parts.some((p) => p.startsWith('.'))) throw new Error('write_file does not write hidden files or folders.');
  const ok = (parts[0] === 'film' && parts.length > 1) || (parts[0] === 'vo' && parts.length === 2 && /\.json$/i.test(f));
  if (!ok) throw new Error('write_file writes the film (paths under film/) and voice-line lists (vo/lines.json).');
  return f;
}
const outputs = new Set();
const text = (s) => ({ content: [{ type: 'text', text: s }] });

const jobs = new Map();
const previews = new Map();

const TOOLS = [
  {
    name: 'guide',
    description: 'Read this first. How to make a film with motion-kit. With no topic: the short way (describe the film as scenes in film/film.json, then make_film). topic "custom": the full method for hand-written pages, footage and high-budget reels. topic "api": every function on one page.',
    inputSchema: { type: 'object', properties: { topic: { type: 'string', enum: ['agents', 'custom', 'api'], default: 'agents' } } },
    run: ({ topic = 'agents' } = {}) => text(guideText(topic).replace(/npx motion-kit (create|preview|check|stills|sheet|render|say|sound|verify)\b/g, (m, c) => `${m} (tool: ${{ create: 'new_film', preview: 'preview', check: 'check', stills: 'stills', sheet: 'stills', render: 'render', say: 'voice', sound: 'sound', verify: 'render' }[c]})`)),
  },
  {
    name: 'brand',
    description: 'Read a product\'s website for its name, description, brand colours, fonts and logo (saved as film/brand.json and film/logo.*), so the film starts from the real brand. Confirm them with the person: sites go out of date.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, url: { type: 'string' } }, required: ['film', 'url'] },
    run: async ({ film, url }) => {
      const dir = existingFilm(film);
      const b = await brandFromUrl(String(url), { out: path.join(dir, 'film', 'brand.json'), logoDir: path.join(dir, 'film'), allowPrivate: false });
      return text(`Saved film/brand.json. Name: ${b.name || '-'}. Description: ${b.description || '-'}. Accent ${b.accent || '-'}, colours ${b.colors.join(' ') || '-'}. Fonts: ${b.fonts.join(', ') || '-'}. Logo: ${b.logoFile ? 'film/' + b.logoFile : b.logos[0]?.url || 'none found'}.`);
    },
  },
  {
    name: 'batch',
    description: 'Render one video per version (in the background): versions is a list of objects whose fields override the page\'s content() values (price, product, offer, language, colour). Each gets out/<name>.mp4. Follow it with job_status.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, versions: { type: 'array', items: { type: 'object' } }, preset: { type: 'string', enum: ['draft', 'standard', 'master'], default: 'draft' }, page: { type: 'string' } }, required: ['film', 'versions'] },
    run: ({ film, versions, preset = 'draft', page }) => {
      const dir = existingFilm(film);
      if (!Array.isArray(versions) || !versions.length || versions.length > 200) throw new Error('Give 1 to 200 versions.');
      const data = inside(dir, 'out/versions.json');
      fs.mkdirSync(path.dirname(data), { recursive: true });
      fs.writeFileSync(data, JSON.stringify(versions, null, 1));
      const id = `b${jobs.size + 1}`;
      const job = { id, kind: 'batch', state: 'running', film, log: [], result: null, error: null, progress: null };
      jobs.set(id, job);
      batch({ page: pageOf(dir, page), data, out: path.join(dir, 'out', '{name}.mp4'), preset, workers: 'auto', log: (s) => { job.log.push(s); job.progress = { note: s }; }, progress: false })
        .then((r) => { job.state = 'done'; job.result = { batch: r }; })
        .catch((e) => { job.state = 'failed'; job.error = e.message; });
      return text(`Batch ${id} started: ${versions.length} versions into out/. Follow it with job_status.`);
    },
  },
  {
    name: 'scenes',
    description: 'The scenes a described film (film/film.json) can use, and the fields each one reads. Read it once before writing film.json.',
    inputSchema: { type: 'object', properties: {} },
    run: () => text(describeScenes()),
  },
  {
    name: 'make_film',
    description: 'Build a described film (film/film.json, written with write_file) into a finished MP4 in the background: voice, picture, score, effects and checks in one step. Returns a job id; job_status gives the summary and one contact sheet to look at. preset draft is a quick small copy to review; standard is the real one.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, preset: { type: 'string', enum: ['draft', 'standard', 'master'], default: 'draft' }, sound: { type: 'boolean', default: true } }, required: ['film'] },
    run: ({ film, preset = 'draft', sound = true }) => {
      const dir = existingFilm(film);
      const file = inside(dir, `out/${preset === 'draft' ? 'draft' : 'film'}.mp4`);
      if (outputs.has(file)) throw new Error('This film is already being made: follow it with job_status.');
      outputs.add(file);
      const id = `m${jobs.size + 1}`;
      const job = { id, kind: 'make', state: 'running', film, file, progress: null, log: [], result: null, error: null, started: Date.now() };
      jobs.set(id, job);
      make({ target: path.join(dir, 'film'), out: file, preset, sound, log: (s) => { job.progress = { note: s }; } })
        .then((r) => { job.state = 'done'; job.result = r; })
        .catch((e) => { job.state = 'failed'; job.error = e.message; })
        .finally(() => outputs.delete(file));
      return text(`Making ${id} (${preset}) into ${path.relative(dir, file)}. Follow it with job_status.`);
    },
  },
  {
    name: 'parts',
    description: 'Every reusable piece of motion-kit (motion, type, UI, 3D set pieces, footage, sound) and, with show, the working code where an example uses it. Use it to build what the person asked for from parts, not by copying a template.',
    inputSchema: { type: 'object', properties: { search: { type: 'string' }, show: { type: 'string', description: 'A part name, e.g. "orbit"' } } },
    run: ({ search = '', show }) => text(show ? showPart(show) : listParts(search)),
  },
  {
    name: 'new_film',
    description: `Create a new film folder from a template, ready to edit. Templates: ${Object.entries(TEMPLATES).map(([k, v]) => `${k} (${v})`).join('; ')}. The film page is film/index.html.`,
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Folder name, e.g. "bakery-launch"' }, template: { type: 'string', enum: Object.keys(TEMPLATES), default: 'film' } }, required: ['name'] },
    run: ({ name, template = 'film' }) => {
      const r = createFilm(filmDir(name), { template: templateName(template), install: false });
      return text(`Created "${name}" from the ${r.template} template at ${r.dir}.\n${r.template === 'film' ? 'The film is described in film/film.json: read it with read_file, rewrite it for this film with write_file (see the scenes tool), then make_film.' : 'The film page is film/index.html: read it with read_file, then rewrite it for this film with write_file. Templates show the API, not a design: give each film its own layout, copy and colours.'}`);
    },
  },
  {
    name: 'list_films',
    description: 'List the films in the films folder.',
    inputSchema: { type: 'object', properties: {} },
    run: () => {
      const home = HOME();
      const names = fs.existsSync(home) ? fs.readdirSync(home).filter((n) => fs.existsSync(path.join(home, n, 'film'))) : [];
      return text(names.length ? `Films in ${home}:\n${names.map((n) => `- ${n}`).join('\n')}` : `No films yet in ${home}. Make one with new_film.`);
    },
  },
  {
    name: 'read_file',
    description: 'Read a text file in a film folder (the page, a script, lines.json). Paths are relative to the film folder, e.g. "film/index.html".',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, path: { type: 'string', default: 'film/index.html' } }, required: ['film'] },
    run: ({ film, path: rel = 'film/index.html' }) => {
      const f = inside(existingFilm(film), rel);
      if (!TEXT_EXT.test(f)) throw new Error('read_file reads text files (.html, .js, .css, .json, .md, .svg).');
      if (!fs.existsSync(f)) throw new Error(`There is no ${rel} in "${film}".`);
      return text(fs.readFileSync(f, 'utf8'));
    },
  },
  {
    name: 'write_file',
    description: 'Write a text file in a film folder (creates folders as needed). Use it to write the film page, film/index.html, after reading the guide. The preview reloads when it changes.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, path: { type: 'string', default: 'film/index.html' }, content: { type: 'string' } }, required: ['film', 'content'] },
    run: ({ film, path: rel = 'film/index.html', content }) => {
      const f = writable(existingFilm(film), rel);
      if (!TEXT_EXT.test(f)) throw new Error('write_file writes text files (.html, .js, .css, .json, .md, .svg).');
      if (typeof content !== 'string' || content.length > 3_000_000) throw new Error('The content must be text, under 3 MB.');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, content);
      return text(`Wrote ${rel} (${content.length} characters). Run check next.`);
    },
  },
  {
    name: 'import_file',
    description: 'Copy a file the person gives you (a logo, a font, a photo, a music track) from their computer into the film folder, so the page can use it. Images, fonts, audio, video and 3D models only.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, source: { type: 'string', description: 'Full path on this computer' }, path: { type: 'string', description: 'Where in the film folder, e.g. "film/logo.png"' } }, required: ['film', 'source', 'path'] },
    run: ({ film, source, path: rel }) => {
      const dir = existingFilm(film);
      if (/^[\\/]{2}/.test(String(source))) throw new Error('import_file copies files on this computer, not from network paths.');
      const from = path.resolve(String(source));
      const to = inside(dir, rel);
      if (!IMPORT_EXT.test(from) || !IMPORT_EXT.test(to)) throw new Error('import_file copies images, fonts, audio, video and 3D models only.');
      if (!fs.existsSync(from) || !fs.statSync(from).isFile()) throw new Error(`There is no file at ${from}.`);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      return text(`Copied to ${rel}. In the page, refer to it relative to the page (for film/logo.png: "logo.png").`);
    },
  },
  {
    name: 'prepare_footage',
    description: 'Make the person\'s own video (a phone clip, a screen recording) usable in the film: rotation, iPhone HDR to normal colour, cropped to the film\'s shape, kept stretches joined in silence, sound kept. Writes film/footage/ (frames, audio.wav, footage.json) for loadFootage() in the page. Use the talking-reel template for a talking-head reel.',
    inputSchema: {
      type: 'object',
      properties: {
        film: { type: 'string' }, source: { type: 'string', description: 'Full path of the clip on this computer' },
        folder: { type: 'string', default: 'film/footage', description: 'Inside the film folder' },
        keep: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'Stretches to keep, in the clip\'s seconds: [[0.4, 5.6], [6.0, 9.2]]. Cut only in pauses.' },
        zoom: { type: 'number', default: 1 }, focus: { type: 'array', items: { type: 'number' }, description: '[x, y] from 0 to 1, the point to frame on' },
        width: { type: 'number', default: 1080 }, height: { type: 'number', default: 1920 }, fps: { type: 'number', default: 30 },
      },
      required: ['film', 'source'],
    },
    run: async ({ film, source, folder = 'film/footage', keep, zoom = 1, focus, width = 1080, height = 1920, fps = 30 }) => {
      const dir = existingFilm(film);
      if (/^[\\/]{2}/.test(String(source))) throw new Error('prepare_footage reads clips on this computer, not from network paths.');
      if (!/\.(mov|mp4|m4v|webm|mkv|avi)$/i.test(String(source))) throw new Error('prepare_footage reads video files (.mov, .mp4, .m4v, .webm, .mkv).');
      const out = writable(dir, folder);
      const m = await prepareFootage(path.resolve(String(source)), out, { keep, zoom, focus: focus || [0.5, 0.5], width, height, fps });
      return text(`Prepared ${m.frames} frames (${m.duration} s at ${m.fps} fps, ${m.width}x${m.height})${m.hdr ? ', HDR made normal colour' : ''}${m.audio ? ', sound in audio.wav' : ''}, in ${path.relative(dir, out)}. Next: transcribe it for captions.`);
    },
  },
  {
    name: 'transcribe',
    description: 'Word times for captions from the footage\'s own sound (local speech-to-text; needs Python with faster-whisper on this computer). Writes words.json beside the audio. Read it and fix misheard names and numbers before rendering: captions must be the words actually said.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, audio: { type: 'string', default: 'film/footage/audio.wav' }, lang: { type: 'string' }, model: { type: 'string', default: 'small' } }, required: ['film'] },
    run: async ({ film, audio = 'film/footage/audio.wav', lang, model = 'small' }) => {
      const dir = existingFilm(film);
      const a = inside(dir, audio);
      const out = writable(dir, path.relative(dir, path.join(path.dirname(a), 'words.json')));
      const r = await transcribe(a, { out, lang: lang || null, model });
      return text(`${r.words.length} words (${r.lang}) in ${path.relative(dir, r.file)}: ${r.words.map((w) => w.w).join(' ').slice(0, 600)}`);
    },
  },
  {
    name: 'matte',
    description: 'Cut the person out of prepared footage (no ML model: GrabCut steered by a face-tracked head-and-body shape; needs Python with opencv-python). Then the page can put big words and 3D BEHIND the person with loadFootage().cut(canvas, t). Takes about 0.4 s a frame on six cores: say so first. Look at the edges in stills before going on.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, folder: { type: 'string', default: 'film/footage' } }, required: ['film'] },
    run: async ({ film, folder = 'film/footage' }) => {
      const dir = existingFilm(film);
      const r = await matte(inside(dir, folder));
      return text(`Cut out ${r.frames} frames in ${folder}/matte. In the page: await clip.cut(cutCanvas, t), with the words behind it in a layer below the canvas.`);
    },
  },
  {
    name: 'check',
    description: 'Check the film page for mistakes: script errors, missing files, randomness or timers, CSS transitions, moments that depend on the previous frame, text off the frame or overlapping, fonts not loaded, wrong sound cues. Each problem comes with its fix. Run after every change.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, page: { type: 'string', default: 'film/index.html' } }, required: ['film'] },
    run: async ({ film, page }) => text(formatCheck(await checkPage(pageOf(existingFilm(film), page), { timeoutMs: 25_000 }))),
  },
  {
    name: 'stills',
    description: 'Render frames of the film at given times and return them as images you can look at. Look at every frame before showing the person: clipped or overlapping text, objects too big or small, empty frames.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, times: { type: 'array', items: { type: 'number' }, description: 'Seconds, up to 8' }, page: { type: 'string' } }, required: ['film', 'times'] },
    run: async ({ film, times, page }) => {
      const dir = existingFilm(film);
      const ts = (Array.isArray(times) ? times : [times]).map(Number).filter((t) => Number.isFinite(t) && t >= 0).slice(0, 8);
      if (!ts.length) throw new Error('Give one or more times in seconds, e.g. [1, 3.5, 6].');
      const files = await renderStills({ page: pageOf(dir, page), times: ts, outDir: path.join(dir, 'frames'), preset: 'draft' });
      return { content: [{ type: 'text', text: `Frames at ${ts.join(', ')} s (half size), saved in ${path.join(dir, 'frames')}.` }, ...files.map((f) => ({ type: 'image', data: fs.readFileSync(f).toString('base64'), mimeType: 'image/jpeg' }))] };
    },
  },
  {
    name: 'preview',
    description: 'Open the live preview in the person\'s browser: the film with a timeline (play, scrub, frame by frame). It reloads whenever the page changes. Give the person the link.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, page: { type: 'string' }, open: { type: 'boolean', default: true } }, required: ['film'] },
    run: async ({ film, page, open = true }) => {
      const p = pageOf(existingFilm(film), page);
      let pv = previews.get(p);
      if (!pv) { pv = await startPreview(p, { port: 0 }); previews.set(p, pv); }
      if (open) openInBrowser(pv.url);
      return text(`Preview: ${pv.url}${open ? ' (opened in the browser)' : ''}`);
    },
  },
  {
    name: 'render',
    description: 'Render the film to an MP4 in the background; returns a job id to follow with job_status. preset: draft (half size, quick review copy), standard (1080p, the usual final), master (4K, slow). from/to render only a stretch (to check motion blur). Tell the person roughly how long it takes first.',
    inputSchema: {
      type: 'object',
      properties: { film: { type: 'string' }, preset: { type: 'string', enum: ['draft', 'standard', 'master'], default: 'draft' }, from: { type: 'number' }, to: { type: 'number' }, out: { type: 'string', description: 'Default out/draft.mp4, out/film.mp4 or out/film-4k.mp4' }, page: { type: 'string' } },
      required: ['film'],
    },
    run: ({ film, preset = 'draft', from, to, out, page }) => {
      const dir = existingFilm(film);
      const clip = from != null || to != null;
      const file = inside(dir, out || `out/${clip ? 'clip' : { draft: 'draft', standard: 'film', master: 'film-4k' }[preset] || 'film'}.mp4`);
      if (!/\.mp4$/i.test(file)) throw new Error('A render goes into an .mp4 file, e.g. "out/film.mp4".');
      if (outputs.has(file)) throw new Error(`A render into ${path.relative(dir, file)} is already running: follow it with job_status, or render into another file.`);
      outputs.add(file);
      const id = `r${jobs.size + 1}`;
      const job = { id, kind: 'render', state: 'running', film, file, progress: null, log: [], result: null, error: null, started: Date.now() };
      jobs.set(id, job);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      renderVideo({ page: pageOf(dir, page), out: file, preset, from, to, workers: 'auto', log: (s) => job.log.push(s), progress: (p) => { job.progress = p; } })
        .then((r) => { job.state = 'done'; job.result = r; })
        .catch((e) => { job.state = 'failed'; job.error = e.message; })
        .finally(() => outputs.delete(file));
      return text(`Render ${id} started: ${preset}${clip ? ` from ${from ?? 0} s to ${to ?? 'the end'}` : ''}, into ${path.relative(dir, file)}. Follow it with job_status.`);
    },
  },
  {
    name: 'job_status',
    description: 'How a render is going: progress, time left, and the result (the file and its check) when done.',
    inputSchema: { type: 'object', properties: { job: { type: 'string' } }, required: ['job'] },
    run: ({ job: id }) => {
      const j = jobs.get(id);
      if (!j) throw new Error(`There is no job ${id}.`);
      if (j.kind === 'make') {
        if (j.state === 'running') return text(`Making the film: ${j.progress?.note || 'starting'}.`);
        if (j.state === 'failed') return { content: [{ type: 'text', text: `It could not be made: ${j.error}` }], isError: true };
        const sheet = j.result.sheet && fs.existsSync(j.result.sheet) ? [{ type: 'image', data: fs.readFileSync(j.result.sheet).toString('base64'), mimeType: 'image/jpeg' }] : [];
        return { content: [{ type: 'text', text: formatMake(j.result) }, ...sheet] };
      }
      if (j.state === 'running' && j.kind === 'batch') return text(`Batch running: ${j.progress?.note || 'starting'}`);
      if (j.state === 'done' && j.kind === 'batch') return text(`Done: ${j.result.batch.map((x) => x.file).join(', ')}`);
      if (j.state === 'running') {
        const p = j.progress;
        return text(p ? `Rendering: ${p.done} of ${p.total} frames${p.eta ? `, about ${Math.max(1, Math.round(p.eta / 60))} min left` : ''}.` : 'Starting the render...');
      }
      if (j.state === 'failed') return { content: [{ type: 'text', text: `The render failed: ${j.error}\n${j.log.slice(-5).join('\n')}` }], isError: true };
      const r = j.result;
      const problems = r.check?.problems?.length ? `Problems: ${r.check.problems.join('; ')}` : 'Check: passed.';
      return text(`Done: ${r.file} (${r.width}x${r.height}, ${r.frames} frames, ${r.minutes.toFixed(1)} min). ${problems}`);
    },
  },
  {
    name: 'voice',
    description: 'Record one line of narration with a free voice (no account needed) and save its word timings. Languages include English (en, Indian English by default), Hindi (hi), Marathi (mr) and more. Saves film-folder/vo/<file>.wav and <file>.words.json.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, text: { type: 'string' }, file: { type: 'string', description: 'Name without extension, e.g. "a1"' }, lang: { type: 'string', default: 'en' }, voice: { type: 'string' } }, required: ['film', 'text', 'file'] },
    run: async ({ film, text: line, file, lang, voice }) => {
      const dir = existingFilm(film);
      if (!/^[\w-]{1,40}$/.test(String(file))) throw new Error('file is a short name like "a1".');
      const out = inside(dir, `vo/${file}.wav`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const r = await speak(String(line), { out, lang, voice });
      fs.writeFileSync(r.wav.replace(/\.wav$/, '.words.json'), JSON.stringify(r.words, null, 1));
      const lw = r.words[r.words.length - 1];
      const end = lw ? +lw.t + (+lw.d || 0) : 0;
      return text(`Saved vo/${file}.wav (${r.engine}), ${r.words.length} words${end ? `, about ${Number(end).toFixed(1)} s` : ''}. Word times: ${r.words.slice(0, 12).map((w) => `${w.w}@${(+w.t).toFixed(2)}`).join(' ')}${r.words.length > 12 ? ' ...' : ''}`);
    },
  },
  {
    name: 'sound',
    description: 'Add sound to a rendered film without re-rendering: the page\'s cues as effects made in code, the voice lines, and music (music: "synth" for a placeholder bed made in code, a file in the film folder, or none). Mixes to -16 LUFS. voice_lines is a JSON file in the film folder: [{ "file": "a1.wav", "t": 0.9 }] with paths relative to it.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, video: { type: 'string', default: 'out/film.mp4' }, voice_lines: { type: 'string', description: 'e.g. "vo/lines.json"' }, music: { type: 'string', default: 'synth' }, mood: { type: 'string', enum: ['warm', 'dark'], default: 'warm' } }, required: ['film'] },
    run: async ({ film, video, voice_lines: lines, music = 'synth', mood = 'warm' }) => {
      const dir = existingFilm(film);
      // the newest render by default: the final if there is one, else the draft
      const vid = video || ['out/film.mp4', 'out/draft.mp4'].find((v) => fs.existsSync(path.join(dir, v))) || 'out/film.mp4';
      if (lines) {
        const lf = inside(dir, lines);
        for (const l of JSON.parse(fs.readFileSync(lf, 'utf8'))) inside(dir, path.relative(dir, path.resolve(path.dirname(lf), String(l.file))));
      }
      const r = await addSound({ film: inside(dir, vid), voiceLines: lines ? inside(dir, lines) : null, music: music === 'synth' || music === 'none' || !music ? (music === 'none' ? null : 'synth') : inside(dir, music), mood });
      const v = await verify(r.out);
      return text(`Saved ${r.out}: ${r.cues} cues, ${r.lufs} LUFS, true peak ${r.truePeak} dBTP. ${v.problems.length ? `Problems: ${v.problems.join('; ')}` : 'Check: passed.'}`);
    },
  },
  {
    name: 'doctor',
    description: 'This computer: its tier, and (bench: true, about 20 s) how long a draft, a 1080p and a 4K render of a 30-second film take here. Use it before telling the person how long a render will take.',
    inputSchema: { type: 'object', properties: { bench: { type: 'boolean', default: false } } },
    run: async ({ bench = false }) => {
      const { doctor, estimate } = await import('../doctor/doctor.js');
      const d = await doctor();
      let extra = '';
      if (bench) {
        const page = path.join(KIT_DIR, 'examples', 'product-film', 'index.html');
        const out = path.join(os.tmpdir(), `mk-bench-${process.pid}.mp4`);
        const t0 = Date.now();
        const r = await renderVideo({ page, out, preset: 'standard', gl: d.tier.gl, from: 1.4, to: 4.6, workers: 1, verify: false, fresh: true, progress: false, log: () => {} });
        fs.rmSync(out, { force: true }); fs.rmSync(out.replace(/\.mp4$/, '.cues.json'), { force: true });
        const est = estimate({ secPerFrame1080: (Date.now() - t0) / 1000 / r.frames, seconds: 30, workers: 1 });
        extra = ` A 30 s film here: draft about ${est.draft} min, 1080p about ${est.standard} min, 4K about ${est.master} min (one worker; more workers are faster).`;
      }
      return text(`${d.hw.cpu}, ${d.hw.ramGB} GB RAM, ${d.hw.gpus.map((g) => g.name).join('; ') || 'no GPU found'}. Tier: ${d.tier.label} (${d.tier.note}).${extra}`);
    },
  },
  {
    name: 'listen',
    description: 'Measure the finished mix, since you cannot hear it: loudness, how far the music sits under the voice, effects louder than the voice, whether every word still comes through (the mix is transcribed and compared with the words said), clicks where voice pieces join, near silence.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' }, video: { type: 'string', default: 'out/film-sound.mp4' }, footage: { type: 'string', description: 'e.g. film/footage, for its words and voice' } }, required: ['film'] },
    run: async ({ film, video = 'out/film-sound.mp4', footage }) => {
      const dir = existingFilm(film);
      const fd = footage ? inside(dir, footage) : null;
      const fm = fd && fs.existsSync(path.join(fd, 'footage.json')) ? JSON.parse(fs.readFileSync(path.join(fd, 'footage.json'), 'utf8')) : null;
      const r = await listen(inside(dir, video), { words: fd && fs.existsSync(path.join(fd, 'words.json')) ? path.join(fd, 'words.json') : null, voice: fd && fs.existsSync(path.join(fd, 'audio.wav')) ? path.join(fd, 'audio.wav') : null, pieces: fm?.pieces || null });
      return text(formatListen(r));
    },
  },
  {
    name: 'show_folder',
    description: 'Open the film\'s folder on the person\'s computer (Explorer, Finder), to find the finished video in out/.',
    inputSchema: { type: 'object', properties: { film: { type: 'string' } }, required: ['film'] },
    run: ({ film }) => {
      const dir = existingFilm(film);
      const [cmd, args] = process.platform === 'win32' ? ['explorer', [dir]] : process.platform === 'darwin' ? ['open', [dir]] : ['xdg-open', [dir]];
      try { spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref(); } catch { /* the path is in the reply */ }
      return text(`Opened ${dir}`);
    },
  },
];

const RESOURCES = [{ uri: 'motion-kit://guide', name: 'guide', title: 'How to make a film with motion-kit', mimeType: 'text/markdown', description: 'The full guide: workflow, page format, API and quality checks.' }];
const PROMPTS = [{ name: 'make-a-film', title: 'Make a film', description: 'Start a new film from an idea, following the motion-kit guide.', arguments: [{ name: 'idea', description: 'What the film is about', required: true }] }];

/** Handles one JSON-RPC request; returns the result (or throws { code, message }). */
export async function handle(method, params = {}) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[PROTOCOLS.length - 1],
        capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} },
        serverInfo: { name: 'motion-kit', title: 'motion-kit: films made of code', version: KIT_VERSION },
        instructions: `motion-kit makes videos from code: product films, app explainers, reels and intros, rendered on this computer. Call the guide tool first and follow it. Films are saved in ${HOME()}.`,
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) throw { code: -32602, message: `Unknown tool: ${params.name}` };
      try {
        return await tool.run(params.arguments || {});
      } catch (e) {
        return { content: [{ type: 'text', text: e.message || String(e) }], isError: true };
      }
    }
    case 'resources/list':
      return { resources: RESOURCES };
    case 'resources/read':
      if (params.uri !== 'motion-kit://guide') throw { code: -32602, message: `Unknown resource: ${params.uri}` };
      return { contents: [{ uri: params.uri, mimeType: 'text/markdown', text: guideText() }] };
    case 'prompts/list':
      return { prompts: PROMPTS };
    case 'prompts/get':
      if (params.name !== 'make-a-film') throw { code: -32602, message: `Unknown prompt: ${params.name}` };
      return {
        description: 'Make a film with motion-kit',
        messages: [{ role: 'user', content: { type: 'text', text: `I want a film: ${params.arguments?.idea || '(ask me what about)'}\n\nUse the motion-kit tools. Read the guide first and follow it: ask me your brief questions in one message, show me key frames before animating, give me the preview link, then render with sound.` } }],
      };
    default:
      throw { code: -32601, message: `Method not found: ${method}` };
  }
}

/** Runs the server on stdin/stdout until stdin closes. */
export function runMcp() {
  // pages rendered for a chat assistant run offline and sandboxed: they cannot send files anywhere
  process.env.MOTION_KIT_OFFLINE = '1';
  const write = process.stdout.write.bind(process.stdout);
  // the library's own output (render logs, progress) must never reach the protocol stream
  process.stdout.write = (chunk, ...rest) => process.stderr.write(chunk, ...rest);
  console.log = (...a) => process.stderr.write(a.join(' ') + '\n');
  const send = (msg) => write(JSON.stringify(msg) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    if (msg.id === undefined || msg.id === null) return; // a notification: nothing to answer
    try {
      send({ jsonrpc: '2.0', id: msg.id, result: await handle(msg.method, msg.params) });
    } catch (e) {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: Number.isInteger(e.code) ? e.code : -32603, message: e.message || String(e) } });
    }
  });
  rl.on('close', async () => {
    for (const p of previews.values()) await p.close().catch(() => {});
    process.exit(0);
  });
  process.stderr.write(`motion-kit MCP server ${KIT_VERSION}: films in ${HOME()}\n`);
}
