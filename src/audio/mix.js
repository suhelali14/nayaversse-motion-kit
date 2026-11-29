// Loudness, mixing and code-made sound effects.
import fs from 'node:fs';
import path from 'node:path';
import { countFrames, filmLength, must, run } from '../render/ffmpeg.js';

/** Integrated loudness (LUFS), true peak (dBTP) and range of an audio or video file. */
export async function measure(file) {
  const r = await run(['-i', file, '-af', 'loudnorm=print_format=json', '-f', 'null', '-']);
  const j = r.stderr.slice(r.stderr.lastIndexOf('{'));
  try {
    const m = JSON.parse(j.slice(0, j.indexOf('}') + 1));
    return { lufs: +m.input_i, truePeak: +m.input_tp, range: +m.input_lra, threshold: +m.input_thresh, offset: +m.target_offset };
  } catch {
    throw new Error('could not measure loudness');
  }
}

/**
 * Two-pass loudness normalisation to a target (-16 LUFS for social video, -14 for YouTube) with a
 * true-peak ceiling (-1.5 dBTP leaves room for players' own encoders). Returns the measured result.
 */
export async function normalize(input, output, { lufs = -16, truePeak = -1.5, range = 11 } = {}) {
  const m = await measure(input);
  await must(['-v', 'error', '-y', '-i', input, '-af',
    `loudnorm=I=${lufs}:TP=${truePeak}:LRA=${range}:measured_I=${m.lufs}:measured_TP=${m.truePeak}:measured_LRA=${m.range}:measured_thresh=${m.threshold}:offset=${m.offset}:linear=true`,
    '-ar', '48000', output]);
  return measure(output);
}

/**
 * Sound effects synthesised in code (ffmpeg aevalsrc and filters), so a film needs no sample library.
 * Each is short, mono, 48 kHz, peaking near -6 dBFS. Kinds match core/scene.js cue kinds.
 */
const SFX = {
  // a band-passed noise sweep, swelling through its middle
  whoosh: (d = 0.55) => [`anoisesrc=d=${d}:c=pink:r=48000:a=0.9`, `bandpass=f=1400:w=1.4,afade=t=in:d=${d * 0.55}:curve=qsin,afade=t=out:st=${d * 0.55}:d=${d * 0.45}:curve=qsin`],
  swish: (d = 0.3) => [`anoisesrc=d=${d}:c=white:r=48000:a=0.6`, `highpass=f=2500,afade=t=in:d=${d * 0.4},afade=t=out:st=${d * 0.4}:d=${d * 0.6}`],
  // a tiny wooden tap: a fast-decaying high sine with a click of noise
  click: () => ['aevalsrc=0.8*sin(2*PI*2600*t)*exp(-t*90)+0.3*(random(0)-0.5)*exp(-t*400):d=0.08:s=48000', 'highpass=f=900'],
  tick: () => ['aevalsrc=0.6*sin(2*PI*3800*t)*exp(-t*140):d=0.05:s=48000', 'anull'],
  // a soft pop: a falling pitch blip
  pop: () => ['aevalsrc=0.9*sin(2*PI*(900-5200*t)*t)*exp(-t*38):d=0.12:s=48000', 'lowpass=f=5000'],
  // an impact: a low thump with a short noise burst on top
  impact: () => ['aevalsrc=1.0*sin(2*PI*(110-140*t)*t)*exp(-t*9)+0.35*(random(0)-0.5)*exp(-t*30):d=0.6:s=48000', 'lowpass=f=2800'],
  // a riser: a sine sweep with noise, building to its end
  riser: (d = 1.2) => [`aevalsrc=0.5*sin(2*PI*(200*t+300*t*t/${d})*1)*(t/${d})^2+0.2*(random(0)-0.5)*(t/${d})^3:d=${d}:s=48000`, 'highpass=f=150'],
  // a chime: two bell partials, slowly decaying
  chime: () => ['aevalsrc=0.5*sin(2*PI*1318*t)*exp(-t*3)+0.3*sin(2*PI*1975*t)*exp(-t*4)+0.15*sin(2*PI*2637*t)*exp(-t*6):d=1.6:s=48000', 'anull'],
  // typing: a burst of irregular soft clicks
  typing: (d = 1) => [`aevalsrc=0.5*(random(0)-0.5)*exp(-mod(t*17+0.3*sin(t*23)\\,1)*60):d=${d}:s=48000`, 'bandpass=f=3000:w=1.2'],
};

/** Writes one synthesised effect to a WAV. kind: a key of SFX. */
export async function synthSfx(kind, out, { duration } = {}) {
  const make = SFX[kind];
  if (!make) throw new Error(`Unknown sound "${kind}". Kinds: ${Object.keys(SFX).join(', ')}`);
  const [src, fx] = make(duration);
  await must(['-v', 'error', '-y', '-f', 'lavfi', '-i', src, '-af', `${fx},volume=-6dB,aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=mono`, out]);
  return out;
}
export const sfxKinds = Object.keys(SFX);

/**
 * Where each made-in-code sound's meaningful part is, in seconds from its start: a cue marks the
 * moment (the fastest point of a move, the reveal, the landing), and the sound is placed so that
 * part falls on it. A whoosh swells to its peak; a riser builds up to its end.
 */
export const SFX_PEAK = { whoosh: 0.3, swish: 0.12, click: 0, tick: 0, pop: 0.01, impact: 0, riser: 1.2, chime: 0, typing: 0 };

/**
 * A soft music bed made in code: a four-chord pad that breathes with each bar, a quiet kick on the
 * beat and a light hat between, low-passed and warm. Deterministic: the same film, the same music.
 * key: the root in Hz (220 = A). Writes a 48 kHz stereo WAV of `duration` seconds.
 */
export async function synthMusic(out, { duration = 30, bpm = 100, root = 220, mood = 'warm' } = {}) {
  const beat = 60 / bpm;
  const bar = beat * 4;
  // I - V - vi - IV in semitones from the root (major), or i - VI - III - VII (minor) for 'dark'
  const prog = mood === 'dark' ? [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]] : [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];
  const f = (semi) => (root * Math.pow(2, semi / 12)).toFixed(3);
  const B = bar.toFixed(4), b = beat.toFixed(4);
  const m = `mod(t,${(bar * 4).toFixed(4)})`;
  const pick = (i) => `if(lt(${m},${B}),${f(prog[0][i])},if(lt(${m},${(2 * bar).toFixed(4)}),${f(prog[1][i])},if(lt(${m},${(3 * bar).toFixed(4)}),${f(prog[2][i])},${f(prog[3][i])})))`;
  // each bar swells in and out, which also hides the chord changes
  const env = `pow(sin(PI*mod(t,${B})/${B}),0.6)`;
  const pad = [0, 1, 2].map((i) => `(sin(2*PI*${pick(i)}*t)+0.3*sin(4*PI*${pick(i)}*t))`).join('+');
  const kick = `0.55*sin(2*PI*52*mod(t,${b}))*exp(-mod(t,${b})*9)`;
  const hat = `0.05*(random(0)-0.5)*exp(-mod(t+${(beat / 2).toFixed(4)},${b})*70)`;
  const fadeOut = Math.max(0, duration - 1.5);
  // commas inside an expression must be escaped, or ffmpeg reads them as the end of an option
  const expr = `0.11*${env}*(${pad})+${kick}+${hat}`.replace(/,/g, '\\,');
  await must(['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc=${expr}:d=${duration}:s=48000`,
    '-af', `lowpass=f=3200,afade=t=in:d=1.2,afade=t=out:st=${fadeOut}:d=1.5,aecho=0.6:0.5:120|240:0.25|0.15,pan=stereo|c0=c0|c1=c0,aformat=sample_fmts=s16`, out]);
  return out;
}

/**
 * Mixes a soundtrack. voice: a file, or voice lines [{ file, t }] placed on the timeline. music: a
 * file. cues: [{ t, file?, kind?, gain=0 dB, pan=0 (-1..1), peak? }]: t is the moment the sound must
 * land on; a made-in-code kind is shifted by its SFX_PEAK, a file by its own peak (seconds, default 0).
 * The music ducks under the voice; effects sit where the picture moves. Writes `out` (the full mix)
 * and, when stemOut is given, the effects alone from 00:00 with silence between them.
 */
export async function mixSoundtrack({ voice, music, cues = [], duration, out, stemOut, musicOut = null, musicGain = -14, duck = true, workDir }) {
  const dir = workDir || path.join(path.dirname(path.resolve(out)), '.mk-sfx');
  fs.mkdirSync(dir, { recursive: true });
  const inputs = [];
  const filters = [];
  const fxLabels = [];
  const add = (file) => { inputs.push('-i', file); return inputs.length / 2 - 1; };
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const file = c.file || path.join(dir, `${c.kind}.wav`);
    if (!c.file && !fs.existsSync(file)) await synthSfx(c.kind, file);
    const k = add(file);
    // the sound starts early by its peak, so the meaningful part lands on the cue; before 00:00 it is trimmed
    const start = c.t - (c.peak ?? (c.file ? 0 : SFX_PEAK[c.kind] ?? 0));
    const trim = start < 0 ? `atrim=start=${(-start).toFixed(3)},asetpts=PTS-STARTPTS,` : '';
    const ms = Math.max(0, Math.round(start * 1000));
    const pan = Math.max(-1, Math.min(1, c.pan || 0));
    filters.push(`[${k}:a]aformat=channel_layouts=mono,${trim}volume=${c.gain || 0}dB,pan=stereo|c0=${(1 - Math.max(0, pan)).toFixed(3)}*c0|c1=${(1 + Math.min(0, pan)).toFixed(3)}*c0,adelay=${ms}|${ms}[fx${i}]`);
    fxLabels.push(`[fx${i}]`);
  }
  const base = `atrim=0:${duration},apad=whole_dur=${duration}`;
  let fxBus = null;
  if (fxLabels.length) {
    filters.push(`${fxLabels.join('')}amix=inputs=${fxLabels.length}:normalize=0:dropout_transition=0,${base}[fx0]`);
    filters.push(stemOut ? '[fx0]asplit=2[fx][fxstem]' : '[fx0]anull[fx]');
    fxBus = '[fx]';
  }
  let voiceBus = null;
  if (voice && Array.isArray(voice) && voice.length) {
    // voice lines, each at its own time, joined into one voice track
    const labels = voice.map((line, j) => {
      const k = add(line.file);
      const ms = Math.max(0, Math.round(line.t * 1000));
      filters.push(`[${k}:a]aformat=channel_layouts=stereo,adelay=${ms}|${ms}[vl${j}]`);
      return `[vl${j}]`;
    });
    filters.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,${base}[vo0]`);
    filters.push(music && duck ? '[vo0]asplit=2[vo][vokey]' : '[vo0]anull[vo]');
    voiceBus = '[vo]';
  } else if (voice && !Array.isArray(voice)) {
    const k = add(voice);
    filters.push(`[${k}:a]aformat=channel_layouts=stereo,${base}[vo0]`);
    // a second copy of the voice keys the music's ducking
    filters.push(music && duck ? '[vo0]asplit=2[vo][vokey]' : '[vo0]anull[vo]');
    voiceBus = '[vo]';
  }
  let musicBus = null;
  if (music) {
    const k = add(music);
    filters.push(`[${k}:a]aformat=channel_layouts=stereo,volume=${musicGain}dB,${base}[mu0]`);
    if (voiceBus && duck) filters.push(`[mu0][vokey]sidechaincompress=threshold=0.04:ratio=6:attack=15:release=350${musicOut ? '[mu1]' : '[mu]'}`);
    else filters.push(`[mu0]anull${musicOut ? '[mu1]' : '[mu]'}`);
    // the music as heard in the mix (after its gain and the ducking), for `listen` to measure
    if (musicOut) filters.push('[mu1]asplit=2[mu][mustem]');
    musicBus = '[mu]';
  }
  const buses = [voiceBus, musicBus, fxBus].filter(Boolean);
  if (!buses.length) throw new Error('nothing to mix');
  filters.push(`${buses.join('')}amix=inputs=${buses.length}:normalize=0:dropout_transition=0,alimiter=limit=0.89:level=disabled[mix]`);
  const args = ['-v', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[mix]', '-ar', '48000', '-c:a', 'pcm_s24le', path.resolve(out)];
  if (fxBus && stemOut) args.push('-map', '[fxstem]', '-ar', '48000', '-c:a', 'pcm_s24le', path.resolve(stemOut));
  if (musicBus && musicOut) args.push('-map', '[mustem]', '-ar', '48000', '-c:a', 'pcm_s16le', path.resolve(musicOut));
  await must(args);
  return { out: path.resolve(out), stem: stemOut ? path.resolve(stemOut) : null };
}

/**
 * Puts a soundtrack on a film without touching the picture. Every frame is kept: the sound is padded
 * or cut to the picture's exact length (never `-shortest`, which cuts the picture to the sound).
 */
export async function muxSound(film, audio, out, { bitrate = '256k' } = {}) {
  const { frames, seconds } = await filmLength(film);
  await must(['-v', 'error', '-y', '-i', film, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
    '-af', 'apad', '-c:a', 'aac', '-b:a', bitrate, '-t', seconds.toFixed(3), '-movflags', '+faststart', out]);
  const got = await countFrames(out);
  if (got !== frames) throw new Error(`${out} has ${got} frames; the film has ${frames}`);
  return { frames, seconds };
}
