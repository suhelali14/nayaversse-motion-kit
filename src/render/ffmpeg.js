// ffmpeg: finding it, running it, and the settings that make output look the same everywhere.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
let cachedPath = null;

/** MOTION_KIT_FFMPEG or FFMPEG_PATH, then the ffmpeg-static package, then ffmpeg on the PATH. */
export function ffmpegPath() {
  if (cachedPath) return cachedPath;
  const fromEnv = process.env.MOTION_KIT_FFMPEG || process.env.FFMPEG_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return (cachedPath = fromEnv);
  try {
    const p = require('ffmpeg-static');
    if (p && fs.existsSync(p)) return (cachedPath = p);
  } catch { /* not installed */ }
  return (cachedPath = 'ffmpeg');
}

/** Runs ffmpeg to the end. Resolves { code, stderr }; rejects only when it cannot start. */
export function run(args, { timeoutMs = 0, input } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), ['-hide_banner', ...args], { windowsHide: true, stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] });
    let stderr = '';
    p.stderr.on('data', (d) => { stderr += d; if (stderr.length > 200_000) stderr = stderr.slice(-100_000); });
    let timer = null;
    if (timeoutMs) timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', reject);
    p.on('close', (code) => { if (timer) clearTimeout(timer); resolve({ code: code ?? -1, stderr }); });
    if (input) { p.stdin.end(input); }
  });
}

/** Like run, but throws with ffmpeg's own words when it fails. */
export async function must(args, opts) {
  const r = await run(args, opts);
  if (r.code !== 0) throw new Error(`ffmpeg failed (${r.code}): ${r.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  return r;
}

export function version() {
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-version'], { windowsHide: true, encoding: 'utf8' });
  return r.status === 0 ? (r.stdout.split('\n')[0] || '').trim() : null;
}

let encCache = null;
export function encoders() {
  if (encCache) return encCache;
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-encoders'], { windowsHide: true, encoding: 'utf8' });
  encCache = new Set((r.stdout || '').split('\n').map((l) => l.trim().split(/\s+/)[1]).filter(Boolean));
  return encCache;
}

let hwCache;
/**
 * The first hardware H.264 encoder that actually works on this machine (listed is not enough: a
 * build can list NVENC on a laptop without an NVIDIA GPU). null when none does.
 */
export async function hardwareEncoder() {
  if (hwCache !== undefined) return hwCache;
  for (const name of ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_videotoolbox']) {
    if (!encoders().has(name)) continue;
    // tested with exactly the settings a render will use (Intel Macs refuse some of them)
    const r = await run(['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-frames:v', '10', '-vf', COLOR_FILTER, ...videoArgs({ hw: name }), '-f', 'null', '-'], { timeoutMs: 20_000 });
    if (r.code === 0) return (hwCache = name);
  }
  return (hwCache = null);
}

/**
 * Colour that looks the same in every player: screenshots are full-range sRGB JPEGs (decoded with
 * the JPEG BT.601 matrix); video is limited-range BT.709 and says so in its tags. Without this,
 * players guess, and the same file looks darker or greener on some of them.
 */
// (sizes are rounded down to even numbers: 4:2:0 video cannot have an odd width or height)
// accurate rounding: without it the range conversion rounds chroma 128 down to 127, which tints every
// white a little green and a little darker (measured: 250 grey came out as 245,247,245)
export const COLOR_FILTER = 'scale=w=trunc(iw/2)*2:h=trunc(ih/2)*2:in_color_matrix=bt601:out_color_matrix=bt709:in_range=pc:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p';
export const COLOR_TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

/** Encoder arguments for a quality level. hw: a hardware encoder name or null (x264). */
export function videoArgs({ crf = 18, preset = 'medium', hw = null, maxrate = null } = {}) {
  if (hw === 'h264_nvenc') return ['-c:v', hw, '-preset', 'p5', '-rc', 'vbr', '-cq', String(crf + 1), '-b:v', '0', ...(maxrate ? ['-maxrate', maxrate] : []), ...COLOR_TAGS];
  if (hw === 'h264_qsv') return ['-c:v', hw, '-global_quality', String(crf + 2), '-preset', 'slow', ...COLOR_TAGS];
  if (hw === 'h264_amf') return ['-c:v', hw, '-quality', 'quality', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf + 2), ...COLOR_TAGS];
  if (hw === 'h264_videotoolbox') return ['-c:v', hw, '-q:v', String(Math.max(40, 100 - crf * 2)), ...COLOR_TAGS];
  return ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p', ...(maxrate ? ['-maxrate', maxrate, '-bufsize', maxrate.replace(/M$/, '') * 2 + 'M'] : []), ...COLOR_TAGS];
}

/** The motion-blur filter for n shutter samples per output frame: average n, keep the last of each n. */
export function shutterFilter(n, fps) {
  if (n <= 1) return COLOR_FILTER;
  return `tmix=frames=${n},select='eq(mod(n\\,${n})\\,${n - 1})',setpts=N/(${fps}*TB),${COLOR_FILTER}`;
}

/** Frames in a video file, counted from its packets (fast: no decoding). */
export function countFrames(file) {
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath(), ['-hide_banner', '-v', 'error', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'framecrc', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let n = 0;
    let rest = '';
    p.stdout.on('data', (d) => {
      const s = rest + d;
      const lines = s.split('\n');
      rest = lines.pop();
      for (const l of lines) if (l && !l.startsWith('#')) n++;
    });
    p.on('close', (code) => resolve(code === 0 ? n : 0));
    p.on('error', () => resolve(0));
  });
}

/** Duration in seconds, from ffmpeg's header line, or 0. */
/**
 * A film's true length: its frames and its nominal frame rate. Use this, not the container's duration,
 * for anything that must match the picture: with B-frames, a joined file reports a duration a few
 * frames short of what it holds.
 */
export async function filmLength(file) {
  const r = await run(['-i', file]);
  const m = r.stderr.match(/Video:.*?([\d.]+) tbr/) || r.stderr.match(/Video:.*?([\d.]+) fps/);
  const fps = m ? +m[1] : null;
  const frames = await countFrames(file);
  return { frames, fps, seconds: fps ? frames / fps : 0 };
}

/** The container's duration in seconds (for audio files; for a film's picture use filmLength). */
export async function durationOf(file) {
  const r = await run(['-i', file]);
  const m = r.stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
}

/** SSIM (0..1) between frame `index` of a video and a still image, both scaled to the still's size. */
export async function ssimAgainst(video, index, still) {
  const r = await run(['-v', 'info', '-i', video, '-i', still, '-lavfi',
    `[0:v]select='eq(n\\,${index})',setpts=PTS-STARTPTS[a];[a][1:v]scale2ref[a2][b];[a2]format=yuv420p[x];[b]format=yuv420p[y];[x][y]ssim`, '-frames:v', '1', '-f', 'null', '-']);
  const m = r.stderr.match(/All:([\d.]+)/);
  return m ? +m[1] : null;
}
