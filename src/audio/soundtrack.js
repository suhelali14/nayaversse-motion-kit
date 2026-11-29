// The sound pass in one call: the film's cues as effects made in code, under the voice and music,
// normalised, and put on the film without touching the picture. Used by `motion-kit sound` and the
// MCP server.
import fs from 'node:fs';
import path from 'node:path';
import { filmLength } from '../render/ffmpeg.js';
import { mixSoundtrack, muxSound, normalize, sfxKinds, synthMusic } from './mix.js';

/** Default levels for code-made effects, set by ear against a voice (dB). */
export const CUE_GAIN = { whoosh: -9, swish: -12, click: -11, tick: -15, pop: -11, impact: -7, riser: -11, chime: -9, typing: -16 };

/**
 * addSound({ film, cues?, voice?, voiceLines?, music?, mood?, bpm?, lufs?, truePeak?, out? })
 *   film: the rendered MP4; cues: a cues file (default: film.cues.json beside it) or an array
 *   voice: one voice file; voiceLines: a lines.json ([{ file, t }], paths relative to it)
 *   music: a music file, 'synth' for a placeholder bed made in code, or nothing
 * Returns { out, cues, lufs, truePeak, mix, stem }.
 */
export async function addSound({ film, cues = null, voice = null, voiceLines = null, music = null, mood = 'warm', bpm = 100, lufs = -16, truePeak = -1.5, out = null }) {
  const file = path.resolve(film);
  if (!fs.existsSync(file)) throw new Error(`There is no film at ${file}. Render it first.`);
  const base = file.replace(/\.mp4$/i, '');
  const cueFile = typeof cues === 'string' ? cues : `${base}.cues.json`;
  const list = Array.isArray(cues) ? cues : fs.existsSync(cueFile) ? JSON.parse(fs.readFileSync(cueFile, 'utf8')) : [];
  const { seconds: duration } = await filmLength(file); // the picture's length, not the container's
  const mix = `${base}.mix.wav`;
  const stem = `${base}.effects-only.wav`;
  const bed = music === 'synth' ? await synthMusic(`${base}.music.wav`, { duration, bpm, mood }) : music;
  const vo = voiceLines
    ? JSON.parse(fs.readFileSync(voiceLines, 'utf8')).map((l) => ({ file: path.resolve(path.dirname(path.resolve(voiceLines)), l.file), t: +l.t }))
    : voice;
  await mixSoundtrack({
    voice: vo, music: bed, musicGain: vo ? -14 : -4, duration, out: mix, stemOut: stem,
    cues: list.filter((c) => sfxKinds.includes(c.kind)).map((c) => ({ t: c.t, kind: c.kind, gain: (CUE_GAIN[c.kind] ?? -12) + (c.gain || 0) })),
  });
  const norm = `${base}.mix-norm.wav`;
  const m = await normalize(mix, norm, { lufs, truePeak });
  const output = path.resolve(out || `${base}-sound.mp4`);
  await muxSound(file, norm, output);
  fs.renameSync(norm, mix);
  return { out: output, cues: list.length, lufs: m.lufs, truePeak: m.truePeak, mix, stem };
}
