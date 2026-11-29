#!/usr/bin/env node
// motion-kit: render films made of code, the same on every machine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { doctor, estimate } from '../src/doctor/doctor.js';
import { PRESETS, renderSheet, renderStills, renderVideo } from '../src/render/render.js';
import { verify } from '../src/qc/verify.js';
import { availableEngines, engines, speak } from '../src/audio/tts.js';
import { measure, normalize, sfxKinds, synthSfx } from '../src/audio/mix.js';
import { addSound } from '../src/audio/soundtrack.js';
import { ffmpegPath } from '../src/render/ffmpeg.js';
import { createFilm, TEMPLATES } from '../src/cli/create.js';
import { checkPage, formatCheck } from '../src/qc/check.js';
import { startPreview } from '../src/preview/preview.js';
import { runMcp } from '../src/mcp/server.js';
import { prepareFootage } from '../src/footage/prepare.js';
import { transcribe } from '../src/audio/transcribe.js';
import { matte } from '../src/footage/matte.js';
import { listParts, showPart } from '../src/parts/catalog.js';
import { listen, formatListen } from '../src/qc/listen.js';
import { batch } from '../src/render/batch.js';
import { brandFromUrl } from '../src/brand/brand.js';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...rest] = process.argv.slice(2);
const args = { _: [] };
// flags that never take a value, so `render --fresh film.html` keeps film.html as the page
const FLAGS = new Set(['fresh', 'hw', 'keep-parts', 'no-verify', 'bench', 'json', 'help', 'open', 'no-install', 'clean']);
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (a.startsWith('--') && FLAGS.has(a.slice(2))) { args[a.slice(2)] = true; continue; }
  if (a.startsWith('--')) {
    // --key=value (the value may itself contain "="), --key value, or a bare --flag
    const eq = a.indexOf('=');
    const k = eq > 0 ? a.slice(2, eq) : a.slice(2);
    args[k] = eq > 0 ? a.slice(eq + 1) : rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
  } else args._.push(a);
}
const json = (o) => console.log(JSON.stringify(o, null, 2));

const HELP = `motion-kit <command>

Start here
  brand <https://site> [--out film/brand.json]   name, description, colours, fonts and logo from a website
  batch <page.html> --data versions.csv [--out "out/{name}.mp4"] [--preset standard]
                                      one video per row: each row's fields override the page's content()
  parts [--search word] [--show name] every reusable piece (motion, type, UI, 3D, footage), with working code
  create <folder> [--template name]   a new film folder that any AI assistant can work in (templates: motion-kit templates)
  preview <page.html> [--open]        the film in your browser with a timeline; reloads when you save
  check <page.html> [--json]          mistakes in plain words, with the fix for each
  mcp                                 run as an MCP server, for chat apps (Claude Desktop and others)

Your own footage
  footage <clip> --out film/footage [--size 1080x1920] [--fps 30] [--keep 0.4-5.2,6.1-9] [--zoom 1.2] [--focus 0.5,0.4]
         [--grade warm|neutral|none] [--clean]
                                      a raw clip (phone video, screen recording) as frames + sound a page can show
                                      exactly: rotation, iPhone HDR to normal colour, crop, grade, kept stretches
  transcribe <audio|video> [--out words.json] [--model small|large-v3-turbo] [--lang en|hi] [--prompt "..."]
                                      word times for captions (needs Python + pip install faster-whisper)
  matte <footage dir> [--prior auto|none|prior.json] [--box x0,y0,x1,y1]
                                      the person cut out of every frame, no ML model (Python + pip install opencv-python),
                                      for words and 3D behind them: loadFootage().cut(canvas, t) in the page

Make and render
  doctor [--bench]                    this machine, its tier, and how long renders take here
  render <page.html> [--out film.mp4] [--preset draft|standard|master] [--gl software|gpu] [--hw]
         [--workers N] [--from s --to s (a separate clip: give it its own --out)] [--audio track.wav]
         [--fresh] [--keep-parts (keep the chunks, to redo one later)] [--no-verify (skip the per-chunk self-check)]
         [--query k=v,k=v]
         [--size 1080x1920 --fps 30 for pages that do not declare them] [--mount /url/=C:/dir/,/f.woff2=C:/f.woff2]
  stills <page.html> --at 1,2.5,4 [--out dir] [--preset master]
  sheet  <page.html> [--out sheet.jpg] [--step 0.5]
  verify <film.mp4>                   size, fps, frames, colour tags, black/frozen frames, loudness
  listen <film-sound.mp4> [--words words.json] [--voice voice.wav] [--footage film/footage] [--lang en]
                                      the mix, measured: music under the voice, loud effects, every word clear, clicks
  say    "text" --out voice.wav [--lang hi] [--voice name] [--engines edge,system]
  voices                              which speech engines work here
  sfx    <kind> --out file.wav        a sound effect made in code: ${sfxKinds.join(', ')}
  loudness <file> [--normalize out.wav] [--lufs -16] [--tp -1.5]
  ffmpeg <args...>                    the bundled ffmpeg (crops, muxes, frame grabs), so nothing needs to be on the PATH
  sound  <film.mp4> [--cues film.cues.json] [--voice vo.wav | --voice-lines lines.json] [--music m.wav|synth] [--mood warm|dark]
         [--out film-sound.mp4] [--lufs -16]   (lines.json: [{ "file": "a1.wav", "t": 0.3 }, ...], paths relative to it)
                                      effects on the film's cues (made in code), under the voice and music,
                                      normalised, put on the film; also writes the mix and an effects-only stem
`;

const queryOf = (s) => Object.fromEntries((typeof s === 'string' ? s.split(',') : []).filter(Boolean).map((kv) => kv.split('=')));

try {
  if (!cmd || cmd === 'help' || cmd === '--help') {
    console.log(HELP);
  } else if (cmd === 'doctor') {
    const d = await doctor();
    const { hw, tier } = d;
    console.log(`Machine   ${hw.cpu}, ${hw.cores} threads, ${hw.ramGB} GB RAM (${hw.freeGB} GB free)`);
    console.log(`Graphics  ${hw.gpus.map((g) => `${g.name}${g.vramGB ? ` (${g.vramGB} GB)` : ''}`).join('; ') || 'none found'}`);
    console.log(`ffmpeg    ${d.ffmpeg || 'NOT FOUND: install ffmpeg or set MOTION_KIT_FFMPEG'}`);
    console.log(`Encoder   ${d.hardwareEncoder ? `${d.hardwareEncoder} works (use --hw)` : 'x264 on the CPU (no working hardware encoder)'}`);
    console.log(`Tier      ${tier.label}: ${tier.note}`);
    console.log(`Defaults  --preset ${tier.preset} --gl ${tier.gl}${tier.hw ? ' --hw' : ''}${tier.workers ? ` --workers ${tier.workers}` : ''}`);
    if (args.bench) {
      const bench = path.join(HERE, '..', 'examples', 'product-film', 'index.html');
      const t0 = Date.now();
      const out = path.join(os.tmpdir(), `mk-bench-${process.pid}.mp4`);
      // a stretch with one sample a frame, long enough that the browser's start-up hardly counts
      const r = await renderVideo({ page: bench, out, preset: 'standard', gl: args.gl || tier.gl, from: 1.4, to: 4.6, workers: 1, verify: false, fresh: true, progress: false, log: () => {} });
      fs.rmSync(out, { force: true });
      fs.rmSync(out.replace(/\.mp4$/, '.cues.json'), { force: true });
      const spf = (Date.now() - t0) / 1000 / r.frames;
      const est = estimate({ secPerFrame1080: spf, seconds: 30, workers: 1 });
      console.log(`Bench     ${spf.toFixed(2)} s per 1080p frame (${args.gl || tier.gl} GL)`);
      console.log(`A 30 s film here, one worker: draft about ${est.draft} min, standard ${est.standard} min, master (4K) ${est.master} min`);
      d.bench = { secPerFrame1080: spf, estimateMinutes30s: est };
    }
    if (args.json) json(d);
  } else if (cmd === 'render') {
    const page = args._[0];
    if (!page) throw new Error('render needs a page: motion-kit render film.html');
    const r = await renderVideo({
      page, out: args.out || page.replace(/\.html?$/i, '') + '.mp4', preset: args.preset || 'standard', gl: args.gl || 'software', hw: Boolean(args.hw),
      workers: args.workers || 'auto', from: args.from != null ? +args.from : undefined, to: args.to != null ? +args.to : undefined,
      ...(args.size ? { width: +String(args.size).split('x')[0], height: +String(args.size).split('x')[1] } : {}), ...(args.fps ? { fps: +args.fps } : {}),
      mounts: Object.fromEntries((typeof args.mount === 'string' ? args.mount.split(',') : []).filter(Boolean).map((m) => { const i = m.indexOf('='); return [m.slice(0, i), m.slice(i + 1)]; })),
      audio: args.audio, fresh: Boolean(args.fresh), verify: !args['no-verify'], query: queryOf(args.query), keepParts: Boolean(args['keep-parts']),
    });
    const v = r.check || (await verify(r.file));
    if (v.problems?.length) console.log(`Check: ${v.problems.join('; ')}`); else console.log('Check: passed');
  } else if (cmd === 'stills') {
    const files = await renderStills({ page: args._[0], times: String(args.at || '1').split(',').map(Number), outDir: args.out || 'stills', preset: args.preset || 'master', gl: args.gl || 'software', query: queryOf(args.query) });
    files.forEach((f) => console.log(f));
  } else if (cmd === 'sheet') {
    console.log(await renderSheet({ page: args._[0], out: args.out || 'sheet.jpg', step: +(args.step || 0.5), gl: args.gl || 'software', query: queryOf(args.query) }));
  } else if (cmd === 'verify') {
    json(await verify(args._[0]));
  } else if (cmd === 'voices') {
    for (const [name, e] of Object.entries(engines)) console.log(`${e.available() ? 'yes' : 'no '}  ${name.padEnd(11)} ${e.label}`);
    console.log(`Tried in order: ${availableEngines().join(', ') || 'none'} (ElevenLabs only when you ask for it with --engines elevenlabs)`);
  } else if (cmd === 'say') {
    const order = String(args.engines || 'edge,system').split(',');
    const r = await speak(args._.join(' '), { out: args.out || 'voice.wav', order, lang: args.lang, voice: args.voice });
    fs.writeFileSync(r.wav.replace(/\.wav$/, '.words.json'), JSON.stringify(r.words, null, 1));
    console.log(`${r.wav} (${r.engine}), ${r.words.length} words${r.words[0]?.estimated ? ' (times estimated)' : ''}`);
  } else if (cmd === 'sfx') {
    console.log(await synthSfx(args._[0], args.out || `${args._[0]}.wav`, { duration: args.duration ? +args.duration : undefined }));
  } else if (cmd === 'sound') {
    const r = await addSound({
      film: args._[0], cues: args.cues || null, voice: args.voice || null, voiceLines: args['voice-lines'] || null,
      music: args.music || null, mood: args.mood || 'warm', bpm: args.bpm ? +args.bpm : null, lufs: +(args.lufs || -16), truePeak: +(args.tp || -1.5), out: args.out || null,
    });
    console.log(`${r.out}  ${r.cues} cues, ${r.lufs} LUFS, true peak ${r.truePeak} dBTP (mix: ${path.basename(r.mix)}, effects only: ${path.basename(r.stem)})`);
    if (r.levelled) console.log(`Words kept clear: the voice stood ${r.levelled.before} dB above the music and effects, now ${r.levelled.after} dB (music at ${r.levelled.musicGain.toFixed(1)} dB, effects that land on words turned down).`);
  } else if (cmd === 'create') {
    const dir = args._[0];
    if (!dir) throw new Error(`create needs a folder name: motion-kit create my-film [--template ${Object.keys(TEMPLATES).join('|')}]`);
    const r = createFilm(dir, { template: args.template || 'starter', install: !args['no-install'], from: args.from || null, log: (s) => console.log(s) });
    console.log(`\nCreated ${r.dir} from the ${r.template} template.\n`);
    console.log('Next:');
    console.log(`  1. Open the folder in your AI assistant (Claude Code, Codex, Cursor, Copilot, Gemini CLI, ...).`);
    console.log('     It reads AGENTS.md there and knows how to make the film. Tell it what you want.');
    console.log(`  2. Or watch the template now:  cd "${path.relative(process.cwd(), r.dir) || '.'}"  then  npm run preview`);
  } else if (cmd === 'footage') {
    const clip = args._[0];
    if (!clip || !args.out) throw new Error('footage needs a clip and a folder: motion-kit footage my-clip.mov --out film/footage');
    const [fw, fh] = String(args.size || '1080x1920').split('x').map(Number);
    const keep = typeof args.keep === 'string' ? args.keep.split(',').map((r) => r.split('-').map(Number)) : null;
    const m = await prepareFootage(clip, args.out, {
      width: fw, height: fh, fps: +(args.fps || 30), keep, zoom: +(args.zoom || 1),
      focus: typeof args.focus === 'string' ? args.focus.split(',').map(Number) : [0.5, 0.5],
      grade: args.grade || 'warm', clean: Boolean(args.clean), log: (s) => console.log(s),
    });
    console.log(`${path.resolve(args.out)}  ${m.frames} frames (${m.duration} s at ${m.fps} fps, ${m.width}x${m.height})${m.hdr ? ', HDR tone-mapped' : ''}${m.audio ? ', sound in audio.wav' : ''}`);
  } else if (cmd === 'brand') {
    if (!args._[0]) throw new Error('brand needs a web address: motion-kit brand https://example.com');
    const out = typeof args.out === 'string' ? args.out : 'film/brand.json';
    const b = await brandFromUrl(args._[0], { out, logoDir: path.dirname(out) });
    console.log(`${path.resolve(out)}\n  name: ${b.name || '-'}\n  description: ${b.description || '-'}\n  accent: ${b.accent || '-'}  colours: ${b.colors.join(' ') || '-'}\n  fonts: ${b.fonts.join(', ') || '-'}\n  logo: ${b.logoFile || b.logos[0]?.url || '-'}\nCheck these with the person: a website can be out of date, and the logo may be a share image.`);
  } else if (cmd === 'batch') {
    const page = args._[0];
    if (!page || !args.data) throw new Error('batch needs a page and a file of versions: motion-kit batch film/index.html --data versions.csv');
    const r = await batch({ page, data: args.data, out: typeof args.out === 'string' ? args.out : 'out/{name}.mp4', preset: args.preset || 'standard', gl: args.gl || 'software', hw: Boolean(args.hw), workers: args.workers || 'auto' });
    console.log(`\n${r.length} videos:\n${r.map((x) => `  ${x.file}${x.check?.problems?.length ? `  (check: ${x.check.problems.join('; ')})` : ''}`).join('\n')}`);
  } else if (cmd === 'listen') {
    if (!args._[0]) throw new Error('listen needs a film with sound: motion-kit listen out/film-sound.mp4');
    const fdir = typeof args.footage === 'string' ? args.footage : null;
    const fm = fdir && fs.existsSync(path.join(fdir, 'footage.json')) ? JSON.parse(fs.readFileSync(path.join(fdir, 'footage.json'), 'utf8')) : null;
    const r = await listen(args._[0], {
      words: args.words || (fdir && fs.existsSync(path.join(fdir, 'words.json')) ? path.join(fdir, 'words.json') : null),
      voice: args.voice || (fdir && fs.existsSync(path.join(fdir, 'audio.wav')) ? path.join(fdir, 'audio.wav') : null),
      pieces: fm?.pieces || null, lang: args.lang || null,
    });
    console.log(formatListen(r));
    if (!r.ok) process.exitCode = 1;
  } else if (cmd === 'parts') {
    console.log(args.show ? showPart(args.show) : listParts(typeof args.search === 'string' ? args.search : ''));
  } else if (cmd === 'matte') {
    if (!args._[0]) throw new Error('matte needs prepared footage: motion-kit matte film/footage');
    const r = await matte(args._[0], { prior: args.prior || 'auto', box: typeof args.box === 'string' ? args.box.split(',').map(Number) : null, log: (s) => process.stdout.write(`\r${s}   `) });
    console.log(`\n${path.resolve(args._[0], 'matte')}  ${r.frames} frames. Check the edges at full size: npx @nayaverse/motion-kit stills ... over a busy frame.`);
  } else if (cmd === 'transcribe') {
    if (!args._[0]) throw new Error('transcribe needs a file: motion-kit transcribe film/footage/audio.wav');
    const r = await transcribe(args._[0], { out: args.out || null, model: args.model || 'small', lang: args.lang || null, prompt: typeof args.prompt === 'string' ? args.prompt : null });
    console.log(`${r.file}  ${r.words.length} words (${r.lang}, ${r.device}). Read it once and fix misheard names and numbers.`);
  } else if (cmd === 'templates') {
    for (const [k, v] of Object.entries(TEMPLATES)) console.log(`${k.padEnd(15)} ${v}`);
  } else if (cmd === 'check') {
    const page = args._[0];
    if (!page) throw new Error('check needs a page: motion-kit check film/index.html');
    const r = await checkPage(page, { gl: args.gl || 'software', query: queryOf(args.query) });
    if (args.json) json(r); else console.log(formatCheck(r));
    if (!r.ok) process.exitCode = 1;
  } else if (cmd === 'preview') {
    const page = args._[0];
    if (!page) throw new Error('preview needs a page: motion-kit preview film/index.html');
    const p = await startPreview(page, { port: +(args.port || 4173), open: Boolean(args.open), log: (s) => console.log(s) });
    console.log(`Preview: ${p.url}`);
    console.log('It reloads when you save the page. Press Ctrl+C to stop.');
    await new Promise(() => {});
  } else if (cmd === 'mcp') {
    runMcp();
    await new Promise(() => {});
  } else if (cmd === 'ffmpeg') {
    const r = spawnSync(ffmpegPath(), process.argv.slice(3), { stdio: 'inherit' });
    process.exitCode = r.status ?? 1;
  } else if (cmd === 'loudness') {
    if (args.normalize) json(await normalize(args._[0], args.normalize, { lufs: +(args.lufs || -16), truePeak: +(args.tp || -1.5) }));
    else json(await measure(args._[0]));
  } else {
    console.log(HELP);
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`\nmotion-kit ${cmd}: ${e.message}`);
  process.exitCode = 1;
}
void PRESETS;
