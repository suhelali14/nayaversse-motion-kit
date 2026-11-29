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
import { measure, mixSoundtrack, normalize, sfxKinds, synthMusic, synthSfx } from '../src/audio/mix.js';
import { durationOf, ffmpegPath, must } from '../src/render/ffmpeg.js';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...rest] = process.argv.slice(2);
const args = { _: [] };
// flags that never take a value, so `render --fresh film.html` keeps film.html as the page
const FLAGS = new Set(['fresh', 'hw', 'keep-parts', 'no-verify', 'bench', 'json', 'help']);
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

  doctor [--bench]                    this machine, its tier, and how long renders take here
  render <page.html> [--out film.mp4] [--preset draft|standard|master] [--gl software|gpu] [--hw]
         [--workers N] [--from s --to s (a separate clip: give it its own --out)] [--audio track.wav]
         [--fresh] [--keep-parts (keep the chunks, to redo one later)] [--no-verify (skip the per-chunk self-check)]
         [--query k=v,k=v]
         [--size 1080x1920 --fps 30 for pages that do not declare them] [--mount /url/=C:/dir/,/f.woff2=C:/f.woff2]
  stills <page.html> --at 1,2.5,4 [--out dir] [--preset master]
  sheet  <page.html> [--out sheet.jpg] [--step 0.5]
  verify <film.mp4>                   size, fps, frames, colour tags, black/frozen frames, loudness
  say    "text" --out voice.wav [--lang hi] [--voice name] [--engines edge,system]
  voices                              which speech engines work here
  sfx    <kind> --out file.wav        a sound effect made in code: ${sfxKinds.join(', ')}
  loudness <file> [--normalize out.wav] [--lufs -16] [--tp -1.5]
  ffmpeg <args...>                    the bundled ffmpeg (crops, muxes, frame grabs), so nothing needs to be on the PATH
  sound  <film.mp4> [--cues film.cues.json] [--voice vo.wav | --voice-lines lines.json] [--music m.wav|synth] [--mood warm|dark]
         [--out film-sound.mp4] [--lufs -16]   (lines.json: [{ "file": "vo/a1.wav", "t": 0.3 }, ...])
                                      effects on the film's cues (made in code), under the voice and music,
                                      normalised, put on the film; also writes the mix and an effects-only stem
`;

/** Default levels for code-made effects, set by ear against a voice (dB). */
const CUE_GAIN = { whoosh: -9, swish: -12, click: -11, tick: -15, pop: -11, impact: -7, riser: -11, chime: -9, typing: -16 };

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
    const film = path.resolve(args._[0]);
    const base = film.replace(/\.mp4$/i, '');
    const cuesFile = args.cues || `${base}.cues.json`;
    const cues = fs.existsSync(cuesFile) ? JSON.parse(fs.readFileSync(cuesFile, 'utf8')) : [];
    const duration = await durationOf(film);
    const mix = `${base}.mix.wav`;
    // --music synth: a music bed made in code (--mood warm|dark, --bpm 100)
    let music = args.music;
    if (music === 'synth') music = await synthMusic(`${base}.music.wav`, { duration, bpm: +(args.bpm || 100), mood: args.mood || 'warm' });
    const voice = args['voice-lines'] ? JSON.parse(fs.readFileSync(args['voice-lines'], 'utf8')).map((l) => ({ file: path.resolve(path.dirname(path.resolve(args['voice-lines'])), l.file), t: +l.t })) : args.voice;
    await mixSoundtrack({
      voice, music, musicGain: voice ? -14 : -4, duration, out: mix, stemOut: `${base}.effects-only.wav`,
      cues: cues.filter((c) => sfxKinds.includes(c.kind)).map((c) => ({ t: c.t, kind: c.kind, gain: (CUE_GAIN[c.kind] ?? -12) + (c.gain || 0) })),
    });
    const norm = `${base}.mix-norm.wav`;
    const m = await normalize(mix, norm, { lufs: +(args.lufs || -16), truePeak: +(args.tp || -1.5) });
    const out = path.resolve(args.out || `${base}-sound.mp4`);
    await must(['-v', 'error', '-y', '-i', film, '-i', norm, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', out]);
    fs.renameSync(norm, mix);
    console.log(`${out}  ${cues.length} cues, ${m.lufs} LUFS, true peak ${m.truePeak} dBTP (mix: ${path.basename(mix)}, effects only: ${path.basename(base)}.effects-only.wav)`);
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
