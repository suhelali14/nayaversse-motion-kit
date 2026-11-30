// Rendering a film page to video: chunked, resumable, memory-aware, self-checking.
//
// Frames go to ffmpeg as JPEGs (about 8x less memory than raw pixels) and ffmpeg blends the shutter
// samples into motion blur. Every chunk is its own file, kept between runs and reused when nothing
// about it changed, so a crash or a power cut costs one chunk, not the film. A chunk is redone in a
// fresh page when the browser lost its WebGL context, when the page or the encoder stops answering,
// or when a frame no longer matches a fresh render of the same moment (the black-texture failure of
// a starved GPU). Nothing here can hang forever: every wait has a time limit.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { capture, launch, openScene, sceneInfo, resolveGl } from './browser.js';
import { countFrames, ffmpegPath, hardwareEncoder, must, shutterFilter, ssimAgainst, version as ffmpegVersion, videoArgs } from './ffmpeg.js';
import { serve } from './server.js';
import { verify } from '../qc/verify.js';

const KIT_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version; } catch { return '0'; }
})();

/** Quality levels. scale is the device pixel ratio over the page's CSS size (1920x1080 -> 960x540, 1080p, 4K). */
export const PRESETS = {
  draft: { scale: 0.5, maxSamples: 1, crf: 23, x264: 'veryfast', quality: 'low' },
  standard: { scale: 1, maxSamples: 8, crf: 18, x264: 'medium', quality: 'mid' },
  master: { scale: 2, maxSamples: 10, crf: 15, x264: 'medium', quality: 'high' },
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

/**
 * Workers that fit in free memory, keeping 1.5 GB for the system and room for the reference page,
 * at most cores - 1 and 4. A machine under 7.5 GB in all gets one worker.
 */
export function autoWorkers({ width, height, scale, free = os.freemem(), total = os.totalmem(), cpus = os.cpus().length, engine = '', frames = Infinity }) {
  if (total < 7.5 * 1024 ** 3) return 1;
  // an HTML film (no WebGL) needs far less per page than a 3D one; at least 30 frames a worker
  if (engine === 'web') {
    const per = 330e6 + width * scale * height * scale * 4 * 6;
    const room = Math.floor((free - 0.8e9) / per);
    return Math.max(1, Math.min(room, Math.max(1, cpus - 2), 6, Math.max(1, Math.floor(frames / 30))));
  }
  const each = workerBytes(width, height, scale);
  const fit = Math.floor((free - 1.5e9 - each * 0.6) / each);
  return Math.max(1, Math.min(fit, Math.max(1, cpus - 1), 4));
}

const STAMPED = /\.(html?|js|mjs|cjs|css|json|png|jpe?g|webp|avif|gif|svg|woff2?|ttf|otf|glb|gltf|bin|hdr|ktx2|mp4|webm|wav|mp3|ogg|txt|csv)$/i;

/**
 * A stamp of the page's folder: every file the page could use, by its contents (mtimes change when
 * nothing did, on synced folders especially). Files the render itself writes are left out.
 */
function folderStamp(dir, skip = () => false) {
  const h = crypto.createHash('sha1');
  const walk = (d, depth) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || /\.parts$/.test(e.name)) continue;
      const p = path.join(d, e.name);
      if (skip(p)) continue;
      if (e.isDirectory()) { if (depth < 6) walk(p, depth + 1); continue; }
      if (!STAMPED.test(e.name)) continue;
      const st = fs.statSync(p);
      h.update(`${path.relative(dir, p)}:${st.size}:`);
      // contents for files up to 20 MB; size alone for bigger ones (videos, models)
      if (st.size <= 20e6) h.update(fs.readFileSync(p));
      h.update('\n');
    }
  };
  walk(dir, 0);
  return h.digest('hex').slice(0, 16);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Rejects with `message` when `promise` takes longer than `ms`. */
function within(promise, ms, message) {
  let timer;
  return Promise.race([promise, new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(message)), ms); })]).finally(() => clearTimeout(timer));
}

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

function needFfmpeg() {
  if (!ffmpegVersion()) throw new Error('ffmpeg was not found. Reinstall motion-kit (it brings ffmpeg-static), install ffmpeg, or set MOTION_KIT_FFMPEG to its path.');
}

/**
 * renderVideo({ page, out, preset, from, to, workers, gl, hw, audio, query, mounts, fresh, verify, keepParts, log })
 *   page: an .html file (served from its folder) or an http(s) URL
 *   out: the .mp4 to write (its chunks live in <out>.parts/ until the film is joined)
 *   gl: 'software' (same output everywhere) or 'gpu' (faster)
 *   hw: true to encode on the graphics card when one works (x264 otherwise)
 */
export async function renderVideo(opts) {
  const P = PRESETS[opts.preset || 'standard'];
  if (!P) throw new Error(`Unknown preset "${opts.preset}". Use draft, standard or master.`);
  const log = opts.log || ((s) => process.stdout.write(s + '\n'));
  if (/[\\/](OneDrive[^\\/]*|Dropbox|iCloud ?Drive|Google Drive)[\\/]/i.test(path.resolve(opts.out || ''))) {
    log('Note: the output is in a cloud-synced folder; if the render fails at the end, render outside it (syncing locks growing files).');
  }
  needFfmpeg();
  const out = path.resolve(opts.out);
  const outBase = out.replace(/\.mp4$/i, '');
  const partsDir = `${out}.parts`;
  const isUrl = /^https?:\/\//.test(opts.page);
  const pageFile = isUrl ? null : path.resolve(opts.page);
  const gl = resolveGl(opts.gl, pageFile);
  // the page's folder is stamped before anything is written next to it (the cues file, the film)
  const stamp = isUrl ? opts.page : folderStamp(path.dirname(pageFile), (p) => p === out || p.startsWith(outBase + '.') || p.startsWith(partsDir));
  fs.mkdirSync(partsDir, { recursive: true });

  const srv = isUrl ? null : await serve(path.dirname(pageFile), { mounts: opts.mounts });
  let browser = null;
  const t0 = Date.now();
  try {
    browser = await launch({ gl });
    const hw = opts.hw ? await hardwareEncoder() : null;
    const q = new URLSearchParams({ quality: P.quality, preset: opts.preset || 'standard', ...(opts.query || {}) });
    const url = isUrl ? `${opts.page}${opts.page.includes('?') ? '&' : '?'}${q}` : `${srv.url}/${path.basename(pageFile)}?${q}`;

    // what the page is, and how many shutter samples each frame wants
    const probe = await openScene(browser, url, { width: 1920, height: 1080, scale: 0.25 });
    const info = await sceneInfo(probe);
    // the film's sound cues, beside the video, for the sound pass
    const cues = await probe.evaluate(() => (typeof window.SCENE.cues === 'function' ? window.SCENE.cues() : [])).catch(() => []);
    if (Array.isArray(cues) && cues.length) fs.writeFileSync(`${outBase}.cues.json`, JSON.stringify(cues, null, 1));
    await probe.close();
    // a page that does not declare its size (an older film) gets it from the options
    info.width ||= opts.width; info.height ||= opts.height; info.fps ||= opts.fps;
    if (!info.width || !info.height) throw new Error('The page does not say its size: give width and height (--size 1080x1920).');
    const fps = info.fps || 30;
    const F0 = Math.max(0, Math.round((opts.from ?? 0) * fps));
    const F1 = Math.min(Math.round(info.duration * fps), opts.to != null ? Math.round(opts.to * fps) : Infinity);
    if (!(F1 > F0)) throw new Error(`Nothing to render between ${opts.from ?? 0} s and ${opts.to ?? info.duration} s.`);
    const sp = await openScene(browser, url, { width: info.width, height: info.height, scale: 0.25 });
    const samples = await sp.evaluate(([a, b, f]) => Array.from({ length: b - a }, (_, i) => window.SCENE.samples((a + i) / f)), [F0, F1, fps]);
    // frames where nothing changes since the one before, from the page's own timeline: captured once
    const still = await sp.evaluate(([a, b, f]) => (typeof window.SCENE.same === 'function' ? Array.from({ length: b - a }, (_, i) => a + i > 0 && window.SCENE.same((a + i - 1) / f, (a + i) / f)) : []), [F0, F1, fps]).catch(() => []);
    await sp.close();
    const web = info.meta?.engine === 'web';
    // an HTML film has no WebGL context to lose: longer chunks, and a sample of them checked against a fresh render
    const chunks = planChunks(samples, F0, P.maxSamples, web ? 150 : 60);
    chunks.forEach((c, i) => { c.index = i; c.check = !web || i % 4 === 0 || i === chunks.length - 1; });
    // output sizes are even (4:2:0 video); the encoder rounds down the same way
    const W = Math.floor(Math.round(info.width * P.scale) / 2) * 2, H = Math.floor(Math.round(info.height * P.scale) / 2) * 2;
    const asked = opts.workers && opts.workers !== 'auto' ? Math.floor(+opts.workers) : null;
    if (asked !== null && !(asked >= 1)) throw new Error('--workers must be a whole number, 1 or more');
    const workers = asked ?? autoWorkers({ width: info.width, height: info.height, scale: P.scale, engine: info.meta?.engine, frames: F1 - F0 });
    const enc = hw || `libx264-${P.x264}`;
    log(`${W}x${H} at ${fps} fps, ${F1 - F0} frames in ${chunks.length} chunks, ${workers} worker${workers > 1 ? 's' : ''}, ${gl} GL, ${enc}`);

    // a chunk is reused only when nothing that shapes it changed: the kit, the page, the settings
    const keyOf = (c) => crypto.createHash('sha1').update(JSON.stringify([KIT_VERSION, stamp, q.toString(), P.scale, P.crf, enc, gl, fps, W, H, opts.mounts || {}, c.a, c.b, c.n])).digest('hex').slice(0, 12);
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
    let step = -1;
    const tty = Boolean(process.stdout.isTTY);
    const progress = () => {
      if (opts.progress === false) return;
      const el = (Date.now() - tStart) / 1000;
      const eta = fresh ? (el / fresh) * (total - done) : 0;
      // progress: a function receives { done, total, seconds, eta } instead of the terminal line
      if (typeof opts.progress === 'function') return opts.progress({ done, total, seconds: el, eta });
      // a terminal gets a live line; a log or an AI assistant gets one line per quarter, since every
      // line it is shown is read again on each later step
      if (!tty) { const q = Math.floor((done / total) * 4); if (q === step) return; step = q; process.stdout.write(`${q * 25}% (${done}/${total} frames, ${el.toFixed(0)} s)\n`); return; }
      process.stdout.write(`\r${done}/${total} frames  ${el.toFixed(0)} s${fresh ? `  about ${(eta / 60).toFixed(1)} min left` : ''}    `);
    };

    // a reference page draws single moments from scratch, to check finished chunks against
    // (one worker at a time: frame(t) then the screenshot must not interleave). A reference page
    // that fails is closed and made again next time.
    let refPage = null;
    let refLock = Promise.resolve();
    const reference = (t) => {
      const job = refLock.then(async () => {
        try {
          if (!refPage) refPage = await openScene(browser, url, { width: info.width, height: info.height, scale: P.scale });
          return await within(capture(refPage, t), 90_000, 'the reference page did not answer for 90 s');
        } catch (e) {
          const p = refPage; refPage = null;
          await p?.close().catch(() => {});
          throw e;
        }
      });
      refLock = job.catch(() => {});
      return job;
    };

    const queue = chunks.filter((c) => !c.ok);
    let aborted = null;
    let reused = 0;
    const encodeChunk = async (page, c) => {
      const tmp = c.file.replace(/\.mp4$/, `.try${c.tries}.tmp.mp4`);
      const ff = spawn(ffmpegPath(), ['-hide_banner', '-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps * c.n), '-i', '-',
        '-vf', shutterFilter(c.n, fps), '-r', String(fps), ...videoArgs({ crf: P.crf, preset: P.x264, hw }), '-an', '-movflags', '+faststart', tmp],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
      let errText = '';
      let broken = null;
      ff.on('error', (e) => { broken = e; });
      ff.stderr.on('data', (d) => { errText += d; if (errText.length > 20000) errText = errText.slice(-10000); });
      ff.stdin.on('error', (e) => { broken ||= e; });
      const closed = new Promise((r) => ff.on('close', r));
      // hands a frame to the encoder; never waits on one that has stopped
      const write = (buf) => new Promise((resolve, reject) => {
        if (broken || ff.exitCode !== null || ff.stdin.destroyed) return reject(broken || new Error('the encoder stopped'));
        if (ff.stdin.write(buf)) return resolve();
        let timer;
        const finish = (err) => { clearTimeout(timer); ff.stdin.off('drain', ok); ff.stdin.off('error', bad); ff.off('close', gone); if (err) reject(err); else resolve(); };
        const ok = () => finish();
        const bad = (e) => finish(e);
        const gone = () => finish(new Error('the encoder stopped'));
        timer = setTimeout(() => finish(new Error('the encoder took no frames for 2 minutes')), 120_000);
        ff.stdin.once('drain', ok); ff.stdin.once('error', bad); ff.once('close', gone);
      });
      try {
        let prev = null;
        for (let f = c.a; f < c.b; f++) {
          // a frame the timeline says is unchanged reuses the last picture (one sample only)
          if (c.n === 1 && prev && still[f - F0]) { await write(prev); reused++; done++; fresh++; c.written++; if (fresh % 10 === 0) progress(); continue; }
          for (let s = 0; s < c.n; s++) {
            if (aborted) throw new Error('stopped');
            const t = (f + (c.n > 1 ? (s / c.n) * 0.35 : 0)) / fps;
            const jpg = await within(capture(page, t), 90_000, `the page did not answer for 90 s at ${t.toFixed(2)} s`);
            await write(jpg);
            prev = c.n === 1 ? jpg : null;
          }
          done++; fresh++; c.written++;
          if (fresh % 10 === 0) progress();
        }
        ff.stdin.end();
        const code = await within(closed, 300_000, 'the encoder did not finish in 5 minutes');
        if (broken) throw broken;
        if (code !== 0) throw new Error(`encoder failed: ${errText.trim().split('\n').pop()}`);
        const n = await countFrames(tmp);
        if (n !== c.b - c.a) throw new Error(`chunk has ${n} frames, expected ${c.b - c.a}`);
        // the self-check: the middle frame against a fresh render of the same moment. After two
        // failed tries the bar is lowered (motion blur and grain differ a little), never dropped.
        if (opts.verify !== false && c.check !== false) {
          const m = Math.floor((c.b - c.a) / 2);
          const refFile = path.join(partsDir, `ref-${c.key}-${c.tries}.jpg`);
          let score = null;
          try {
            fs.writeFileSync(refFile, await reference((c.a + m) / fps));
            score = await ssimAgainst(tmp, m, refFile);
          } catch (e) {
            log(`\nchunk ${c.a}-${c.b}: could not draw a reference (${e.message}); kept without the self-check`);
          } finally {
            fs.rmSync(refFile, { force: true });
          }
          const floor = c.tries < 2 ? (c.n > 1 ? 0.8 : 0.9) : 0.6;
          if (score != null && score < floor) throw new Error(`frame ${c.a + m} does not match a fresh render (SSIM ${score.toFixed(3)} < ${floor})`);
          if (score != null && c.tries >= 2 && score < (c.n > 1 ? 0.8 : 0.9)) log(`\nchunk ${c.a}-${c.b}: kept at SSIM ${score.toFixed(3)} after two tries; look at it`);
        }
        fs.renameSync(tmp, c.file);
      } catch (e) {
        // the encoder of a failed attempt is stopped and its file removed before anything retries
        if (ff.exitCode === null) ff.kill('SIGKILL');
        await within(closed, 10_000, 'encoder did not stop').catch(() => {});
        fs.rmSync(tmp, { force: true });
        throw e;
      }
    };

    const worker = async () => {
      let page = null;
      while (queue.length && !aborted) {
        const c = queue.shift();
        c.written = 0;
        try {
          if (!page) page = await within(openScene(browser, url, { width: info.width, height: info.height, scale: P.scale }), 180_000, 'the page did not open in 3 minutes');
          await encodeChunk(page, c);
          c.ok = true;
        } catch (e) {
          done -= c.written; fresh -= c.written; c.written = 0;
          if (aborted) break;
          c.tries++;
          if (opts.progress === undefined || opts.progress === true) process.stdout.write('\n');
          log(`chunk ${c.a}-${c.b}: ${e.message}; ${c.tries < 4 ? `again in a fresh page (try ${c.tries + 1} of 4)` : 'giving up'}`);
          const p = page; page = null;
          await p?.close().catch(() => {});
          if (c.tries >= 4) {
            // one chunk failing four times stops the whole render, at once
            aborted = new Error(`chunk ${c.a}-${c.b} failed four times: ${e.message}`);
            queue.length = 0;
            break;
          }
          await sleep(1500);
          queue.push(c);
        }
      }
      await page?.close().catch(() => {});
    };
    await Promise.allSettled(Array.from({ length: Math.min(workers, Math.max(1, queue.length)) }, worker));
    if (opts.progress === undefined || opts.progress === true) process.stdout.write('\n');
    await refPage?.close().catch(() => {});
    if (aborted) throw aborted;

    // join, add the sound (from where this render starts, padded or trimmed to the picture), check
    const list = path.join(partsDir, 'chunks.txt');
    fs.writeFileSync(list, chunks.map((c) => `file '${c.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
    const tmp = `${outBase}.tmp.mp4`;
    const seconds = (total / fps).toFixed(3);
    const audio = opts.audio ? ['-ss', String(F0 / fps), '-i', path.resolve(opts.audio)] : [];
    await must(['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...audio, '-map', '0:v',
      ...(opts.audio ? ['-map', '1:a', '-af', 'apad', '-c:a', 'aac', '-b:a', '256k'] : []), '-t', seconds,
      '-c:v', 'copy', '-movflags', '+faststart', tmp]);
    const frames = await countFrames(tmp);
    if (frames !== total) throw new Error(`the joined film has ${frames} frames, expected ${total}`);
    const final = placeFinal(tmp, out, log);
    if (!opts.keepParts) fs.rmSync(partsDir, { recursive: true, force: true });
    const minutes = (Date.now() - t0) / 60000;
    log(`${final}  ${W}x${H}, ${frames} frames, ${minutes.toFixed(1)} min${reused ? `, ${reused} unchanged frames reused` : ''}`);
    const check = await verify(final, { expect: { width: W, height: H, frames } }).catch((e) => ({ ok: false, problems: [`could not check: ${e.message}`] }));
    return { file: final, width: W, height: H, fps, frames, minutes, workers, encoder: enc, check, reused };
  } finally {
    await browser?.close().catch(() => {});
    await srv?.close();
  }
}

/** Full-size stills at the given times: <outDir>/still-<t>.jpg. */
export async function renderStills({ page, times, outDir, preset = 'master', gl = 'auto', query = {}, mounts }) {
  gl = resolveGl(gl, /^https?:/.test(page) ? null : path.resolve(page));
  const P = PRESETS[preset];
  if (!P) throw new Error(`Unknown preset "${preset}". Use draft, standard or master.`);
  const pageFile = path.resolve(page);
  const srv = await serve(path.dirname(pageFile), { mounts });
  let browser = null;
  try {
    browser = await launch({ gl });
    const url = `${srv.url}/${path.basename(pageFile)}?${new URLSearchParams({ quality: P.quality, preset, ...query })}`;
    const probe = await openScene(browser, url, { width: 1920, height: 1080, scale: 0.25 });
    const info = await sceneInfo(probe);
    await probe.close();
    const p = await openScene(browser, url, { width: info.width, height: info.height, scale: P.scale });
    fs.mkdirSync(outDir, { recursive: true });
    const files = [];
    for (const t of times) {
      const f = path.join(outDir, `still-${t.toFixed(2)}.jpg`);
      fs.writeFileSync(f, await within(capture(p, t), 90_000, `the page did not answer for 90 s at ${t} s`));
      files.push(f);
    }
    return files;
  } finally {
    await browser?.close().catch(() => {});
    await srv.close();
  }
}

/**
 * A contact sheet: small frames every `step` seconds, labelled with their time, composed in the
 * browser itself (no image library needed). Returns the sheet's path.
 */
export async function renderSheet({ page, out, step = 0.5, cols = 6, gl = 'auto', query = {}, mounts }) {
  gl = resolveGl(gl, /^https?:/.test(page) ? null : path.resolve(page));
  const pageFile = path.resolve(page);
  const srv = await serve(path.dirname(pageFile), { mounts });
  let browser = null;
  try {
    browser = await launch({ gl });
    const url = `${srv.url}/${path.basename(pageFile)}?${new URLSearchParams({ quality: 'low', preset: 'draft', ...query })}`;
    const probe = await openScene(browser, url, { width: 1920, height: 1080, scale: 0.25 });
    const info = await sceneInfo(probe);
    await probe.close();
    const thumbW = info.width > info.height ? 320 : 180;
    const scale = thumbW / info.width;
    const p = await openScene(browser, url, { width: info.width, height: info.height, scale });
    const cells = [];
    for (let t = 0; t < info.duration; t += step) {
      const jpg = await within(capture(p, t, { quality: 80 }), 90_000, `the page did not answer for 90 s at ${t.toFixed(2)} s`);
      cells.push({ t: +t.toFixed(2), src: `data:image/jpeg;base64,${jpg.toString('base64')}` });
    }
    await p.close();
    const sheet = await browser.newPage({ viewport: { width: cols * (thumbW + 8) + 8, height: 200 } });
    await sheet.setContent(`<body style="margin:0;padding:8px;background:#e9eaec;font:600 13px system-ui,sans-serif;display:grid;grid-template-columns:repeat(${cols},${thumbW}px);gap:8px">${cells
      .map((c) => `<figure style="margin:0"><img src="${c.src}" style="display:block;width:${thumbW}px"><figcaption style="padding:3px 2px;color:#16181d">${c.t.toFixed(1)} s</figcaption></figure>`).join('')}</body>`);
    await sheet.waitForFunction(() => [...document.images].every((i) => i.complete));
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    await sheet.screenshot({ path: path.resolve(out), fullPage: true, type: 'jpeg', quality: 86 });
    return path.resolve(out);
  } finally {
    await browser?.close().catch(() => {});
    await srv.close();
  }
}
