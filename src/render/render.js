// Rendering a film page to video: chunked, resumable, memory-aware, self-checking.
//
// Frames go to ffmpeg as JPEGs (about 8x less memory than raw pixels) and ffmpeg blends the shutter
// samples into motion blur. Every chunk is its own file, kept between runs and reused when nothing
// about it changed, so a crash or a power cut costs one chunk, not the film. A chunk is redone in a
// fresh page when the browser lost its WebGL context, when the encoder stalls, or when a frame no
// longer matches a fresh render of the same moment (the black-texture failure of a starved GPU).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { capture, launch, openScene, sceneInfo } from './browser.js';
import { countFrames, ffmpegPath, hardwareEncoder, must, shutterFilter, ssimAgainst, videoArgs } from './ffmpeg.js';
import { serve } from './server.js';

/** Quality levels. scale is the device pixel ratio over the page's CSS size (1920x1080 -> 960x540, 1080p, 4K). */
export const PRESETS = {
  draft: { scale: 0.5, maxSamples: 1, crf: 23, x264: 'veryfast', quality: 'low' },
  standard: { scale: 1, maxSamples: 4, crf: 18, x264: 'medium', quality: 'mid' },
  master: { scale: 2, maxSamples: 6, crf: 15, x264: 'medium', quality: 'high' },
};

/**
 * Splits frames [F0, F1) into chunks of equal shutter samples, at most maxLen frames each, so slow
 * stretches render once per frame and only fast ones pay for motion blur.
 */
export function planChunks(samples, F0, maxSamples, maxLen = 60) {
  const chunks = [];
  for (let i = 0; i < samples.length; i++) {
    const n = Math.min(maxSamples, samples[i]);
    const last = chunks[chunks.length - 1];
    const f = F0 + i;
    if (last && last.n === n && last.b === f && last.b - last.a < maxLen) last.b = f + 1;
    else chunks.push({ a: f, b: f + 1, n });
  }
  return chunks;
}

/** Bytes one worker needs at this output size: a browser page, its frame buffers and an encoder. */
export function workerBytes(width, height, scale) {
  const px = width * scale * height * scale;
  return 350e6 + px * 4 * 8 + (px > 4e6 ? 450e6 : 200e6);
}

/** Workers that fit in free memory (keeping 1.5 GB for the system), at most cores - 1 and 4. */
export function autoWorkers({ width, height, scale, free = os.freemem(), cpus = os.cpus().length }) {
  const fit = Math.floor((free - 1.5e9) / workerBytes(width, height, scale));
  return Math.max(1, Math.min(fit, Math.max(1, cpus - 1), 4));
}

/** A stamp of the page's folder (names, sizes, times of its files), so changed pages re-render. */
function folderStamp(dir) {
  const h = crypto.createHash('sha1');
  const walk = (d, depth) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || /\.parts$/.test(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 3) walk(p, depth + 1); continue; }
      if (!/\.(html|js|mjs|css|json|png|jpe?g|webp|svg|woff2?|ttf|glb|hdr)$/i.test(e.name)) continue;
      const st = fs.statSync(p);
      h.update(`${path.relative(dir, p)}:${st.size}:${Math.floor(st.mtimeMs)}\n`);
    }
  };
  walk(dir, 0);
  return h.digest('hex').slice(0, 16);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Writes to `final`; when it is locked (open in a player), to "name (2).mp4" and says so. */
function placeFinal(tmp, final, log) {
  try {
    fs.renameSync(tmp, final);
    return final;
  } catch (e) {
    if (e.code !== 'EPERM' && e.code !== 'EBUSY' && e.code !== 'EACCES') throw e;
    const { dir, name, ext } = path.parse(final);
    for (let i = 2; i < 50; i++) {
      const alt = path.join(dir, `${name} (${i})${ext}`);
      if (fs.existsSync(alt)) continue;
      fs.renameSync(tmp, alt);
      log(`${path.basename(final)} is open somewhere (a player?), so this one is ${path.basename(alt)}`);
      return alt;
    }
    throw e;
  }
}

/**
 * renderVideo({ page, out, preset, from, to, workers, gl, hw, audio, query, mounts, fresh, verify, log })
 *   page: an .html file (served from its folder) or an http(s) URL
 *   out: the .mp4 to write (its chunks live in <out>.parts/ until the film is joined)
 *   gl: 'software' (same output everywhere) or 'gpu' (faster)
 *   hw: true to encode on the graphics card when one works (x264 otherwise)
 */
export async function renderVideo(opts) {
  const P = PRESETS[opts.preset || 'standard'];
  if (!P) throw new Error(`Unknown preset "${opts.preset}". Use draft, standard or master.`);
  const log = opts.log || ((s) => process.stdout.write(s + '\n'));
  const out = path.resolve(opts.out);
  const partsDir = `${out}.parts`;
  fs.mkdirSync(partsDir, { recursive: true });

  const isUrl = /^https?:\/\//.test(opts.page);
  const pageFile = isUrl ? null : path.resolve(opts.page);
  const srv = isUrl ? null : await serve(path.dirname(pageFile), { mounts: opts.mounts });
  const q = new URLSearchParams({ quality: P.quality, preset: opts.preset || 'standard', ...(opts.query || {}) });
  const url = isUrl ? `${opts.page}${opts.page.includes('?') ? '&' : '?'}${q}` : `${srv.url}/${path.basename(pageFile)}?${q}`;
  const browser = await launch({ gl: opts.gl || 'software' });
  const hw = opts.hw ? await hardwareEncoder() : null;
  const t0 = Date.now();
  try {
    // what the page is, and how many shutter samples each frame wants
    const probe = await openScene(browser, url, { width: 1920, height: 1080, scale: 0.25 });
    const info = await sceneInfo(probe);
    // the film's sound cues, beside the video, for the sound pass
    const cues = await probe.evaluate(() => (typeof window.SCENE.cues === 'function' ? window.SCENE.cues() : [])).catch(() => []);
    if (Array.isArray(cues) && cues.length) fs.writeFileSync(out.replace(/\.mp4$/i, '') + '.cues.json', JSON.stringify(cues, null, 1));
    await probe.close();
    // a page that does not declare its size (an older film) gets it from the options
    info.width ||= opts.width; info.height ||= opts.height; info.fps ||= opts.fps;
    if (!info.width || !info.height) throw new Error('The page does not say its size: give width and height (--size 1080x1920).');
    const fps = info.fps || 30;
    const F0 = Math.max(0, Math.round((opts.from ?? 0) * fps));
    const F1 = Math.min(Math.round(info.duration * fps), opts.to != null ? Math.round(opts.to * fps) : Infinity);
    const sp = await openScene(browser, url, { width: info.width, height: info.height, scale: 0.25 });
    const samples = await sp.evaluate(([a, b, f]) => Array.from({ length: b - a }, (_, i) => window.SCENE.samples((a + i) / f)), [F0, F1, fps]);
    await sp.close();
    const chunks = planChunks(samples, F0, P.maxSamples);
    const W = Math.round(info.width * P.scale), H = Math.round(info.height * P.scale);
    const workers = opts.workers && opts.workers !== 'auto' ? +opts.workers : autoWorkers({ width: info.width, height: info.height, scale: P.scale });
    const stamp = isUrl ? opts.page : folderStamp(path.dirname(pageFile));
    const enc = hw || `libx264-${P.x264}`;
    log(`${W}x${H} at ${fps} fps, ${F1 - F0} frames in ${chunks.length} chunks, ${workers} worker${workers > 1 ? 's' : ''}, ${opts.gl || 'software'} GL, ${enc}`);

    const keyOf = (c) => crypto.createHash('sha1').update(JSON.stringify([stamp, q.toString(), P.scale, P.crf, enc, fps, c.a, c.b, c.n])).digest('hex').slice(0, 12);
    chunks.forEach((c) => { c.key = keyOf(c); c.file = path.join(partsDir, `${String(c.a).padStart(6, '0')}-${c.key}.mp4`); c.tries = 0; });

    // chunks from an earlier run that still match are kept
    let done = 0;
    for (const c of chunks) {
      if (!opts.fresh && fs.existsSync(c.file) && (await countFrames(c.file)) === c.b - c.a) { c.ok = true; done += c.b - c.a; }
    }
    if (done) log(`kept ${done} frames from an earlier run`);
    const total = F1 - F0;
    const tStart = Date.now();
    let fresh = 0;
    const progress = () => {
      if (opts.progress === false) return;
      const el = (Date.now() - tStart) / 1000;
      const eta = fresh ? (el / fresh) * (total - done) : 0;
      process.stdout.write(`\r${done}/${total} frames  ${el.toFixed(0)} s${fresh ? `  about ${(eta / 60).toFixed(1)} min left` : ''}    `);
    };

    // a reference page draws single moments from scratch, to check finished chunks against
    // (one worker at a time: frame(t) then the screenshot must not interleave)
    let refPage = null;
    let refLock = Promise.resolve();
    const reference = (t) => {
      const job = refLock.then(async () => {
        if (!refPage) refPage = await openScene(browser, url, { width: info.width, height: info.height, scale: P.scale });
        return capture(refPage, t);
      });
      refLock = job.catch(() => {});
      return job;
    };

    const queue = chunks.filter((c) => !c.ok);
    const encodeChunk = async (page, c) => {
      const tmp = c.file.replace(/\.mp4$/, '.tmp.mp4');
      const ff = spawn(ffmpegPath(), ['-hide_banner', '-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps * c.n), '-i', '-',
        '-vf', shutterFilter(c.n, fps), '-r', String(fps), ...videoArgs({ crf: P.crf, preset: P.x264, hw }), '-an', '-movflags', '+faststart', tmp],
      { stdio: ['pipe', 'ignore', 'pipe'] });
      let errText = '';
      ff.stderr.on('data', (d) => { errText += d; });
      let broken = null;
      ff.stdin.on('error', (e) => { broken = e; });
      const closed = new Promise((r) => ff.on('close', r));
      // the watchdog: no frame for 120 s means a hung page or encoder; both are killed and the chunk redone
      let last = Date.now();
      const dog = setInterval(() => { if (Date.now() - last > 120_000) { broken = new Error('stalled for 2 minutes'); ff.kill('SIGKILL'); } }, 5000);
      try {
        for (let f = c.a; f < c.b && !broken; f++) {
          for (let s = 0; s < c.n && !broken; s++) {
            const t = (f + (c.n > 1 ? (s / c.n) * 0.5 : 0)) / fps;
            const jpg = await capture(page, t);
            if (!ff.stdin.write(jpg)) {
              await new Promise((r) => {
                const go = () => { ff.stdin.off('drain', go); ff.off('close', go); r(); };
                ff.stdin.once('drain', go);
                ff.once('close', go);
              });
            }
            last = Date.now();
          }
          done++; fresh++; c.written++;
          if (fresh % 10 === 0) progress();
        }
      } finally {
        clearInterval(dog);
        try { ff.stdin.end(); } catch { /* closed */ }
      }
      const code = await closed;
      if (broken) throw broken;
      if (code !== 0) throw new Error(`encoder failed: ${errText.trim().split('\n').pop()}`);
      const n = await countFrames(tmp);
      if (n !== c.b - c.a) throw new Error(`chunk has ${n} frames, expected ${c.b - c.a}`);
      // the self-check: the middle frame against a fresh render of the same moment
      if (opts.verify !== false && c.tries < 2) {
        const m = Math.floor((c.b - c.a) / 2);
        const refFile = path.join(partsDir, `ref-${c.key}.jpg`);
        fs.writeFileSync(refFile, await reference((c.a + m) / fps));
        const score = await ssimAgainst(tmp, m, refFile);
        fs.rmSync(refFile, { force: true });
        const floor = c.n > 1 ? 0.8 : 0.9;
        if (score != null && score < floor) throw new Error(`frame ${c.a + m} does not match a fresh render (SSIM ${score.toFixed(3)} < ${floor})`);
      }
      fs.renameSync(tmp, c.file);
    };

    const worker = async () => {
      let page = null;
      while (queue.length) {
        const c = queue.shift();
        c.written = 0;
        try {
          if (!page) page = await openScene(browser, url, { width: info.width, height: info.height, scale: P.scale });
          await encodeChunk(page, c);
          c.ok = true;
        } catch (e) {
          done -= c.written; fresh -= c.written; c.written = 0;
          c.tries++;
          process.stdout.write('\n');
          log(`chunk ${c.a}-${c.b}: ${e.message}; ${c.tries < 4 ? `again in a fresh page (try ${c.tries + 1} of 4)` : 'giving up'}`);
          try { await page?.close(); } catch { /* gone */ }
          page = null;
          if (c.tries >= 4) throw e;
          await sleep(1500);
          queue.push(c);
        }
      }
      try { await page?.close(); } catch { /* gone */ }
    };
    await Promise.all(Array.from({ length: Math.min(workers, Math.max(1, queue.length)) }, worker));
    process.stdout.write('\n');
    try { await refPage?.close(); } catch { /* gone */ }

    // join, add the sound, check, and put the film where it belongs
    const list = path.join(partsDir, 'chunks.txt');
    fs.writeFileSync(list, chunks.map((c) => `file '${c.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    const tmp = out.replace(/\.mp4$/i, '') + '.tmp.mp4';
    const audio = opts.audio ? ['-i', path.resolve(opts.audio)] : [];
    await must(['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...audio, '-map', '0:v', ...(opts.audio ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
      '-c:v', 'copy', '-movflags', '+faststart', tmp]);
    const frames = await countFrames(tmp);
    if (frames !== total) throw new Error(`the joined film has ${frames} frames, expected ${total}`);
    const final = placeFinal(tmp, out, log);
    if (!opts.keepParts) fs.rmSync(partsDir, { recursive: true, force: true });
    const minutes = (Date.now() - t0) / 60000;
    log(`${final}  ${W}x${H}, ${frames} frames, ${minutes.toFixed(1)} min`);
    return { file: final, width: W, height: H, fps, frames, minutes, workers, encoder: enc };
  } finally {
    await browser.close().catch(() => {});
    await srv?.close();
  }
}

/** Full-size stills at the given times: <outDir>/still-<t>.jpg. */
export async function renderStills({ page, times, outDir, preset = 'master', gl = 'software', query = {}, mounts }) {
  const P = PRESETS[preset];
  const pageFile = path.resolve(page);
  const srv = await serve(path.dirname(pageFile), { mounts });
  const url = `${srv.url}/${path.basename(pageFile)}?${new URLSearchParams({ quality: P.quality, preset, ...query })}`;
  const browser = await launch({ gl });
  try {
    const probe = await openScene(browser, url, { width: 1920, height: 1080, scale: 0.25 });
    const info = await sceneInfo(probe);
    await probe.close();
    const p = await openScene(browser, url, { width: info.width, height: info.height, scale: P.scale });
    fs.mkdirSync(outDir, { recursive: true });
    const files = [];
    for (const t of times) {
      const f = path.join(outDir, `still-${t.toFixed(2)}.jpg`);
      fs.writeFileSync(f, await capture(p, t));
      files.push(f);
    }
    return files;
  } finally {
    await browser.close().catch(() => {});
    await srv.close();
  }
}

/**
 * A contact sheet: small frames every `step` seconds, labelled with their time, composed in the
 * browser itself (no image library needed). Returns the sheet's path.
 */
export async function renderSheet({ page, out, step = 0.5, cols = 6, gl = 'software', query = {}, mounts }) {
  const pageFile = path.resolve(page);
  const srv = await serve(path.dirname(pageFile), { mounts });
  const url = `${srv.url}/${path.basename(pageFile)}?${new URLSearchParams({ quality: 'low', preset: 'draft', ...query })}`;
  const browser = await launch({ gl });
  try {
    const probe = await openScene(browser, url, { width: 1920, height: 1080, scale: 0.25 });
    const info = await sceneInfo(probe);
    await probe.close();
    const thumbW = info.width > info.height ? 320 : 180;
    const scale = thumbW / info.width;
    const p = await openScene(browser, url, { width: info.width, height: info.height, scale });
    const cells = [];
    for (let t = 0; t < info.duration; t += step) cells.push({ t: +t.toFixed(2), src: `data:image/jpeg;base64,${(await capture(p, t, { quality: 80 })).toString('base64')}` });
    await p.close();
    const sheet = await browser.newPage({ viewport: { width: cols * (thumbW + 8) + 8, height: 200 } });
    await sheet.setContent(`<body style="margin:0;padding:8px;background:#e9eaec;font:600 13px system-ui,sans-serif;display:grid;grid-template-columns:repeat(${cols},${thumbW}px);gap:8px">${cells
      .map((c) => `<figure style="margin:0"><img src="${c.src}" style="display:block;width:${thumbW}px"><figcaption style="padding:3px 2px;color:#16181d">${c.t.toFixed(1)} s</figcaption></figure>`).join('')}</body>`);
    await sheet.waitForFunction(() => [...document.images].every((i) => i.complete));
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    await sheet.screenshot({ path: path.resolve(out), fullPage: true, type: 'jpeg', quality: 86 });
    return path.resolve(out);
  } finally {
    await browser.close().catch(() => {});
    await srv.close();
  }
}
