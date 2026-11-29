// Loudness, mixing and code-made sound effects.
import fs from 'node:fs';
import path from 'node:path';
import { must, run } from '../render/ffmpeg.js';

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
 * Mixes a soundtrack. voice and music are files; cues: [{ t, file?, kind?, gain=0 dB, pan=0 (-1..1) }].
 * The music ducks under the voice; effects sit where the picture moves. Writes `out` (the full mix)
 * and, when stemOut is given, the effects alone from 00:00 with silence between them.
 */
export async function mixSoundtrack({ voice, music, cues = [], duration, out, stemOut, musicGain = -14, duck = true, workDir }) {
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
    const ms = Math.max(0, Math.round(c.t * 1000));
    const pan = Math.max(-1, Math.min(1, c.pan || 0));
    filters.push(`[${k}:a]aformat=channel_layouts=mono,volume=${c.gain || 0}dB,pan=stereo|c0=${(1 - Math.max(0, pan)).toFixed(3)}*c0|c1=${(1 + Math.min(0, pan)).toFixed(3)}*c0,adelay=${ms}|${ms}[fx${i}]`);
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
  if (voice) {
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
    if (voiceBus && duck) filters.push('[mu0][vokey]sidechaincompress=threshold=0.04:ratio=6:attack=15:release=350[mu]');
    else filters.push('[mu0]anull[mu]');
    musicBus = '[mu]';
  }
  const buses = [voiceBus, musicBus, fxBus].filter(Boolean);
  if (!buses.length) throw new Error('nothing to mix');
  filters.push(`${buses.join('')}amix=inputs=${buses.length}:normalize=0:dropout_transition=0,alimiter=limit=0.89:level=disabled[mix]`);
  const args = ['-v', 'error', '-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[mix]', '-ar', '48000', '-c:a', 'pcm_s24le', path.resolve(out)];
  if (fxBus && stemOut) args.push('-map', '[fxstem]', '-ar', '48000', '-c:a', 'pcm_s24le', path.resolve(stemOut));
  await must(args);
  return { out: path.resolve(out), stem: stemOut ? path.resolve(stemOut) : null };
}
