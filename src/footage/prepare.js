// motion-kit footage: a raw clip (a phone video, a screen recording) made ready for a film page.
//
// The clip becomes a folder of frames at the film's size and frame rate, plus its sound, so the page
// can show the exact frame for any time t (a <video> element cannot seek that precisely). Along the
// way: the phone's rotation is applied, iPhone HDR (HLG or PQ) is tone-mapped to normal video colour
// instead of looking grey and washed out, the frame is cropped to the film's shape around a focus
// point, an optional grade is applied, and kept stretches (cuts) are joined with tiny fades so no
// click is heard.
import fs from 'node:fs';
import path from 'node:path';
import { must, run } from '../render/ffmpeg.js';

const TONEMAP = 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';
export const GRADES = {
  none: '',
  neutral: 'eq=contrast=1.04:saturation=1.04',
  warm: 'eq=contrast=1.07:saturation=1.08:gamma=0.98,colorbalance=rs=0.02:bs=-0.025:rh=0.015:bh=-0.02',
};

/** What a clip is: size (after rotation), frame rate, length, rotation, HDR, sound. */
export async function probeClip(file) {
  const r = await run(['-hide_banner', '-i', file]);
  const s = r.stderr;
  const v = s.match(/Stream #\d+:\d+[^\n]*Video: [^\n]*/);
  if (!v) throw new Error(`${file} has no video stream.`);
  const size = v[0].match(/, (\d{2,5})x(\d{2,5})/);
  const fps = +(v[0].match(/([\d.]+) fps/) || [])[1] || 30;
  const dur = s.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const rot = +(s.match(/rotation of (-?[\d.]+) degrees/) || [])[1] || 0;
  let w = +size[1], h = +size[2];
  if (Math.abs(Math.round(rot)) % 180 === 90) [w, h] = [h, w];
  return {
    width: w, height: h, fps, rotation: rot,
    duration: dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : 0,
    hdr: /arib-std-b67|smpte2084/.test(v[0]),
    audio: /Stream #\d+:\d+[^\n]*Audio:/.test(s),
  };
}

const even = (x) => Math.max(2, Math.round(x / 2) * 2);

/**
 * prepareFootage(src, outDir, { width, height, fps, keep, zoom, focus, grade, clean, quality })
 *   keep: [[from, to], ...] stretches of the clip to keep, in its own seconds (default: all of it)
 *   zoom: 1 shows as much of the clip as fits the film's shape; 1.3 crops closer around focus
 *   focus: [x, y] from 0 to 1, the point to frame on (default the centre)
 *   grade: 'warm' (default), 'neutral', 'none', or your own ffmpeg filter
 *   clean: a light clean-up of the sound (rumble and steady noise), keeping the room's sound
 * Writes outDir/00000.jpg..., audio.wav and footage.json. Returns the footage.json contents.
 */
export async function prepareFootage(src, outDir, { width = 1080, height = 1920, fps = 30, keep = null, zoom = 1, focus = [0.5, 0.5], grade = 'warm', clean = false, quality = 3, log = () => {} } = {}) {
  const file = path.resolve(src);
  if (!fs.existsSync(file)) throw new Error(`There is no clip at ${file}.`);
  const info = await probeClip(file);
  const segs = (keep && keep.length ? keep : [[0, info.duration]])
    .map(([a, b]) => [Math.max(0, +a), Math.min(info.duration, +b)])
    .filter(([a, b]) => b - a > 0.05);
  if (!segs.length) throw new Error('Nothing to keep: check the times (they are seconds of the clip).');

  // the crop: the film's shape, as large as zoom allows, centred on the focus point
  const A = width / height;
  let cw, ch;
  if (info.width / info.height > A) { ch = info.height / zoom; cw = ch * A; } else { cw = info.width / zoom; ch = cw / A; }
  cw = even(Math.min(cw, info.width)); ch = even(Math.min(ch, info.height));
  const cx = Math.min(Math.max(0, focus[0] * info.width - cw / 2), info.width - cw);
  const cy = Math.min(Math.max(0, focus[1] * info.height - ch / 2), info.height - ch);
  const look = GRADES[grade] ?? grade;
  const vchain = [
    `crop=${cw}:${ch}:${even(cx)}:${even(cy)}`,
    `zscale=w=${even(width)}:h=${even(height)}:f=lanczos`,
    info.hdr ? TONEMAP : 'format=yuv420p',
    look,
    `fps=${fps}`,
  ].filter(Boolean).join(',');

  // video: one pass that keeps the frames inside the kept stretches (no buffering of 4K frames for
  // later stretches), renumbered into a continuous timeline; audio: stretches joined with 12 ms fades
  const within = segs.map(([a, b]) => `between(t\\,${a.toFixed(3)}\\,${b.toFixed(3)})`).join('+');
  const parts = [`[0:v]select='${within}',setpts=N/FRAME_RATE/TB,${vchain}[vout]`];
  if (info.audio) {
    const alabels = [];
    segs.forEach(([a, b], i) => {
      const d = b - a;
      parts.push(`[0:a]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,afade=t=out:st=${Math.max(0, d - 0.012).toFixed(3)}:d=0.012[a${i}]`);
      alabels.push(`[a${i}]`);
    });
    parts.push(`${alabels.join('')}concat=n=${segs.length}:v=0:a=1${clean ? ',highpass=f=80,afftdn=nf=-28' : ''},aresample=48000[aout]`);
  }

  const out = path.resolve(outDir);
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (/^\d{5}\.jpg$/.test(f)) fs.rmSync(path.join(out, f));
  log(`Preparing ${path.basename(file)}: ${info.width}x${info.height}${info.hdr ? ' HDR' : ''}, ${segs.length} stretch${segs.length === 1 ? '' : 'es'}, to ${width}x${height} at ${fps} fps...`);
  await must([
    '-v', 'error', '-y', '-i', file, '-filter_complex', parts.join(';'),
    '-map', '[vout]', '-map_metadata', '-1', '-q:v', String(quality), '-start_number', '0', path.join(out, '%05d.jpg'),
    ...(info.audio ? ['-map', '[aout]', '-map_metadata', '-1', '-ac', '2', '-c:a', 'pcm_s16le', path.join(out, 'audio.wav')] : []),
  ]);
  const frames = fs.readdirSync(out).filter((f) => /^\d{5}\.jpg$/.test(f)).length;
  const meta = {
    version: 1, source: path.basename(file), width: even(width), height: even(height), fps, frames,
    duration: +(frames / fps).toFixed(3), audio: info.audio ? 'audio.wav' : null, hdr: info.hdr, keep: segs, zoom, focus, grade,
  };
  fs.writeFileSync(path.join(out, 'footage.json'), JSON.stringify(meta, null, 1));
  return meta;
}
