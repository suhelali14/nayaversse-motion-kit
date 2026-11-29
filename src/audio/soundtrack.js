// The sound pass in one call: the film's cues as effects made in code, under the voice and music,
// normalised, and put on the film without touching the picture. Used by `motion-kit sound` and the
// MCP server.
import fs from 'node:fs';
import path from 'node:path';
import { filmLength, must } from '../render/ffmpeg.js';
import { mixSoundtrack, muxSound, normalize, sfxKinds, synthMusic } from './mix.js';
import { score } from './score.js';
import { clarity } from '../qc/listen.js';

/** Default levels for code-made effects, set by ear against a voice (dB). */
export const CUE_GAIN = { whoosh: -9, swish: -12, click: -11, tick: -15, pop: -11, impact: -7, riser: -11, chime: -9, typing: -16 };

/**
 * addSound({ film, cues?, voice?, voiceLines?, music?, mood?, bpm?, lufs?, truePeak?, out? })
 *   film: the rendered MP4; cues: a cues file (default: film.cues.json beside it) or an array
 *   voice: one voice file; voiceLines: a lines.json ([{ file, t }], paths relative to it)
 *   music: a music file, 'synth' (or 'score') for a score made in code that follows the film's cuts
 *   and risers, 'bed' for the older simple bed, or nothing
 * Returns { out, cues, lufs, truePeak, mix, stem }.
 */
export async function addSound({ film, cues = null, voice = null, voiceLines = null, music = null, mood = 'warm', bpm = null, lufs = -16, truePeak = -1.5, out = null, autoLevel = true }) {
  const file = path.resolve(film);
  if (!fs.existsSync(file)) throw new Error(`There is no film at ${file}. Render it first.`);
  const base = file.replace(/\.mp4$/i, '');
  const cueFile = typeof cues === 'string' ? cues : `${base}.cues.json`;
  const list = Array.isArray(cues) ? cues : fs.existsSync(cueFile) ? JSON.parse(fs.readFileSync(cueFile, 'utf8')) : [];
  const { seconds: duration } = await filmLength(file); // the picture's length, not the container's
  const mix = `${base}.mix.wav`;
  const stem = `${base}.effects-only.wav`;
  // the score follows the picture: whooshes mark shot changes (the tempo fits them), risers mark the big hits
  const bed = music === 'synth' || music === 'score'
    ? score({ duration, out: `${base}.music.wav`, mood, bpm, cuts: list.filter((c) => c.kind === 'whoosh').map((c) => c.t), hits: list.filter((c) => c.kind === 'riser').map((c) => c.t) }).out
    : music === 'bed' ? await synthMusic(`${base}.music.wav`, { duration, bpm: bpm || 100, mood }) : music;
  let vo = voiceLines
    ? JSON.parse(fs.readFileSync(voiceLines, 'utf8')).map((l) => ({ file: path.resolve(path.dirname(path.resolve(voiceLines)), l.file), t: +l.t }))
    : voice;
  // voice lines become one voice track, so the words are measured and kept clear the same way
  if (Array.isArray(vo) && vo.length) {
    const one = `${base}.voice.wav`;
    const ins = vo.flatMap((l) => ['-i', l.file]);
    const fl = vo.map((l, i) => `[${i}:a]aformat=channel_layouts=stereo,adelay=${Math.round(l.t * 1000)}|${Math.round(l.t * 1000)}[v${i}]`).join(';');
    await must(['-v', 'error', '-y', ...ins, '-filter_complex', `${fl};${vo.map((_, i) => `[v${i}]`).join('')}amix=inputs=${vo.length}:normalize=0:dropout_transition=0,apad=whole_dur=${duration},atrim=0:${duration}[a]`, '-map', '[a]', '-ar', '48000', '-c:a', 'pcm_s16le', one]);
    vo = one;
  }
  const fxCues = list.filter((c) => sfxKinds.includes(c.kind)).map((c) => ({ t: c.t, kind: c.kind, gain: (CUE_GAIN[c.kind] ?? -12) + (c.gain || 0) }));
  let musicGain = vo ? -14 : -4;
  const doMix = () => mixSoundtrack({ voice: vo, music: bed, musicGain, duration, out: mix, stemOut: stem, musicOut: bed ? `${base}.music-heard.wav` : null, cues: fxCues });
  await doMix();
  // the words must stay clear: measure the voice against everything else, and if it does not stand 11 dB
  // clear, lower the music by the shortfall and pull effects that land on words down 6 dB, then mix again
  let levelled = null;
  const voFile = typeof vo === 'string' ? vo : null;
  if (voFile && autoLevel) {
    // up to three passes, aiming 12 dB clear so encoding and loudness normalisation still leave 10
    const first = await clarity(voFile, mix);
    let c = first;
    // big effects never sit on a spoken word at full level, however clear the rest is
    if (c) {
      const onWord = (t) => [-1, 0, 1, 2].some((d) => c.speaking[Math.round(t / c.hop) + d]);
      const big = fxCues.filter((f) => ['impact', 'whoosh', 'pop', 'swish'].includes(f.kind) && onWord(f.t));
      if (big.length) { big.forEach((f) => { f.gain -= 6; }); await doMix(); c = await clarity(voFile, mix); }
    }
    for (let pass = 0; pass < 3 && c && (c.median < 12 || c.share > 0.08); pass++) {
      musicGain = Math.max(-32, musicGain - Math.max(2, 12 - c.median + 1));
      const speakingAt = (t) => [-1, 0, 1, 2].some((d) => c.speaking[Math.round(t / c.hop) + d]);
      for (const f of fxCues) if (f.kind !== 'riser' && speakingAt(f.t)) f.gain -= 5;
      await doMix();
      c = await clarity(voFile, mix);
    }
    if (first && c !== first) levelled = { before: +first.median.toFixed(1), after: c ? +c.median.toFixed(1) : null, musicGain };
  }
  const norm = `${base}.mix-norm.wav`;
  const m = await normalize(mix, norm, { lufs, truePeak });
  const output = path.resolve(out || `${base}-sound.mp4`);
  await muxSound(file, norm, output);
  fs.renameSync(norm, mix);
  return { out: output, cues: list.length, lufs: m.lufs, truePeak: m.truePeak, mix, stem, levelled };
}
