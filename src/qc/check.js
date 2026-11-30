// motion-kit check: what is wrong with a film page, in plain words, with the fix for each.
//
// Written for people and for AI assistants alike: every problem names what happened, where (the
// time, the element, the line), and what to do. Levels: error (the film will render wrong),
// warn (probably wrong: look at it), tip (worth a look; fine when it is intended).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../render/server.js';
import { launch } from '../render/browser.js';
import { ffmpegPath, run } from '../render/ffmpeg.js';
import { spawn } from 'node:child_process';
import { sfxKinds } from '../audio/mix.js';

const SOURCE_RULES = [
  { re: /\bMath\.random\s*\(/, level: 'error', what: 'uses Math.random()', fix: 'Use rng(seed) from /mk/core/index.js, so every render draws the same numbers.' },
  { re: /\b(?:Date\.now|performance\.now)\s*\(|\bnew Date\s*\(\s*\)/, level: 'error', what: 'reads the clock', fix: 'Use only t, the time frame(t) is given: the renderer does not run in real time.' },
  { re: /\b(?:setTimeout|setInterval)\s*\(/, level: 'warn', what: 'uses a timer', fix: 'Timers run on their own clock and not during a render. Set everything from t inside frame(t).' },
  { re: /\brequestAnimationFrame\s*\(/, level: 'warn', what: 'uses requestAnimationFrame', fix: 'The renderer calls frame(t) itself. Remove the loop and set everything from t.' },
];

/** The page and the local scripts it imports, scanned line by line (comments skipped). */
function scanSource(file, add) {
  const seen = new Set();
  const visit = (f) => {
    if (seen.has(f) || !fs.existsSync(f) || seen.size > 20) return;
    seen.add(f);
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.basename(f);
    src.split(/\r?\n/).forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(line)) return;
      for (const r of SOURCE_RULES) if (r.re.test(line)) add(r.level, `${rel} line ${i + 1} ${r.what}: ${line.trim().slice(0, 90)}`, r.fix);
    });
    // modules it imports (with or without names, or dynamically) and scripts it loads by tag
    for (const m of src.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s*)['"](\.{0,2}\/?[^'":]+\.m?js)['"]/g)) if (!m[1].startsWith('/')) visit(path.resolve(path.dirname(f), m[1]));
    for (const m of src.matchAll(/<script[^>]*\bsrc=["']([^"':]+\.m?js)["']/g)) if (!m[1].startsWith('/')) visit(path.resolve(path.dirname(f), m[1]));
  };
  visit(file);
}

/** In the page: every element in the stage, as [style, class, text], plus a short description. */
const SNAPSHOT = () => {
  const stage = document.getElementById('stage') || document.body;
  const els = [...stage.querySelectorAll('*')].filter((e) => !/^(SCRIPT|STYLE)$/.test(e.tagName));
  const describe = (e) => {
    const cls = e.getAttribute('class') ? `.${e.getAttribute('class').trim().split(/\s+/).join('.')}` : '';
    const text = (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    return `<${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${cls}>${text ? ` "${text}"` : ''}`;
  };
  // an element nobody can see (display none, hidden, or fully transparent with its parents) counts as hidden,
  // whatever its other styles say: a stale transform on an invisible element changes no pixel
  const seen = new Map();
  const shown = (e) => {
    if (!e || e === document.documentElement) return 1;
    if (seen.has(e)) return seen.get(e);
    const cs = getComputedStyle(e);
    const v = cs.display === 'none' || cs.visibility === 'hidden' ? 0 : +cs.opacity * shown(e.parentElement);
    seen.set(e, v);
    return v;
  };
  return {
    state: els.map((e) => (shown(e) < 0.004 ? ['hidden'] : [e.getAttribute('style') || '', e.getAttribute('class') || '', e.childElementCount ? '' : (e.textContent || '').slice(0, 120)])),
    names: els.map(describe),
    moving: els.filter((e) => { const cs = getComputedStyle(e); return cs.animationName !== 'none' || cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0); }).map(describe).slice(0, 4),
    glLost: window.__mkGlLost === true,
  };
};

/** In the page: visible text, grouped by its block, in stage pixels; and the first font each block asks for. */
const TEXT_BOXES = () => {
  const stage = document.getElementById('stage') || document.body;
  const sr = stage.getBoundingClientRect();
  const sx = sr.width / (window.SCENE.width || sr.width);
  const inline = (d) => /^(inline|inline-block|inline-flex|contents)$/.test(d);
  const opacity = (e) => {
    let o = 1;
    for (let n = e; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      o *= +cs.opacity;
    }
    return o;
  };
  const blocks = new Map();
  const tops = new Map();
  const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const tn = walker.currentNode;
    if (!tn.textContent.trim()) continue;
    const el = tn.parentElement;
    if (!el || el.closest('script,style')) continue;
    // text meant to be soft is not read: under a blur (a device out of focus) or half-faded (an entrance in flight)
    const o = opacity(el);
    let blurred = false;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) { const m = /blur\(([\d.]+)px\)/.exec(getComputedStyle(n).filter); if (m && +m[1] >= 1.5) { blurred = true; break; } }
    if (o < 0.55 || blurred) continue;
    const range = document.createRange();
    range.selectNodeContents(tn);
    // clipped by any ancestor that hides its overflow (odometer columns, masks): only the visible part counts
    const r0 = range.getBoundingClientRect();
    let r = { left: r0.left, top: r0.top, right: r0.right, bottom: r0.bottom };
    for (let n = el; n && n !== stage && n !== document.documentElement; n = n.parentElement) {
      const ov = getComputedStyle(n);
      if (/(hidden|clip)/.test(ov.overflow + ov.overflowX + ov.overflowY)) {
        const c = n.getBoundingClientRect();
        r = { left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom) };
      }
    }
    r.width = r.right - r.left; r.height = r.bottom - r.top;
    if (r.width < 1 || r.height < 1) continue;
    // the glyphs height, from the unclipped box
    r.glyph = r0.height;
    let b = el;
    while (b !== stage && b.parentElement && inline(getComputedStyle(b).display)) b = b.parentElement;
    // the positioned element it belongs to: collisions are between separately placed elements, not inside one
    let top = b;
    while (top !== stage && !/^(absolute|fixed)$/.test(getComputedStyle(top).position) && top.parentElement) top = top.parentElement;
    if (!tops.has(top)) tops.set(top, tops.size);
    const x = blocks.get(b) || { text: '', l: Infinity, t: Infinity, r: -Infinity, b: -Infinity, h: Infinity, font: '', top: tops.get(top) };
    x.text += tn.textContent;
    x.l = Math.min(x.l, r.left); x.t = Math.min(x.t, r.top); x.r = Math.max(x.r, r.right); x.b = Math.max(x.b, r.bottom);
    x.h = Math.min(x.h, r.glyph);
    x.font ||= getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
    x.color ||= getComputedStyle(el).color;
    // text on a device the camera frames: cropping it at the frame's edge is the shot, not a fault
    x.framed ||= !!el.closest('[data-allow-overflow]');
    blocks.set(b, x);
  }
  return [...blocks.values()].map((x) => ({
    text: x.text.replace(/\s+/g, ' ').trim().slice(0, 48),
    l: (x.l - sr.left) / sx, t: (x.t - sr.top) / sx, r: (x.r - sr.left) / sx, b: (x.b - sr.top) / sx, h: x.h / sx, font: x.font, top: x.top, color: x.color, framed: !!x.framed,
  }));
};

const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

/** Grey pixel values (0-255) of a region of an image, optionally shrunk to `size` px wide. */
function grayRegion(file, x, y, w, h, size = 0) {
  return new Promise((resolve) => {
    const vf = [`crop=${w}:${h}:${x}:${y}`, size ? `scale=${size}:-2` : null, 'format=gray'].filter(Boolean).join(',');
    const p = spawn(ffmpegPath(), ['-v', 'error', '-i', file, '-vf', vf, '-f', 'rawvideo', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('close', (c) => resolve(c === 0 ? Buffer.concat(chunks) : null));
  });
}
const stdev = (a) => { let m = 0; for (const v of a) m += v; m /= a.length; let q = 0; for (const v of a) q += (v - m) ** 2; return Math.sqrt(q / a.length); };
/** Relative luminance of a CSS colour; gradient (transparent) text counts as light. */
function textLuminance(css) {
  const m = String(css || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return 1;
  const [r, g, b, a = 1] = m[1].split(',').map((v) => parseFloat(v));
  if (a < 0.2) return 1;
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** SSIM of two images (1 = identical), with the bundled ffmpeg. */
async function ssimImages(a, b) {
  const r = await run(['-hide_banner', '-i', a, '-i', b, '-lavfi', 'ssim', '-f', 'null', '-']);
  const m = r.stderr.match(/All:([\d.]+)/);
  return m ? +m[1] : 0;
}

/**
 * Checks a film page. Returns { page, info, problems: [{ level, what, fix }], ok, counts }.
 * ok means no errors and no warnings (tips are fine).
 */
export async function checkPage(pageFile, { gl = 'software', mounts, samples = 24, timeoutMs = 60_000, query = {} } = {}) {
  const file = path.resolve(pageFile);
  if (!fs.existsSync(file)) throw new Error(`There is no page at ${file}.`);
  const problems = [];
  const keys = new Set();
  const add = (level, what, fix) => { if (keys.has(what)) return; keys.add(what); problems.push({ level, what, fix }); };
  let info = null;
  scanSource(file, add);

  const srv = await serve(path.dirname(file), { mounts });
  let browser = null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-check-'));
  try {
    browser = await launch({ gl });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 0.5 });
    const errors = [];
    const missing = [];
    const remote = new Set();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) missing.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    page.on('request', (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname)) remote.add(u.origin + u.pathname); });
    const qs = new URLSearchParams(query).toString();
    await page.goto(`${srv.url}/${encodeURIComponent(path.basename(file))}${qs ? `?${qs}` : ''}`);
    let ready = true;
    try { await page.waitForFunction(() => window.SCENE && window.READY, null, { timeout: timeoutMs }); } catch { ready = false; }

    const network = () => {
      for (const m of missing) {
        add('error', `A file the page asks for is missing: ${m}`, m.includes('/mk-fonts/')
          ? 'The kit serves only /mk-fonts/inter.woff2 and /mk-fonts/jakarta.woff2. Put any other font next to the page and load it from there.'
          : 'Put the file next to the page, or fix its path in the page.');
      }
      for (const e of errors.slice(0, 8)) add('error', `The page reported an error: ${e.split('\n')[0].slice(0, 200)}`, 'Fix this script error first (the message names the line). A page with errors can render wrong frames.');
      for (const r of [...remote].slice(0, 6)) add('warn', `The page loads a file from the internet: ${r}`, 'Download it next to the page and load it from there. A render must not depend on the network: it can be offline, slow, or the file can change.');
    };
    if (!ready) {
      network();
      add('error', 'The page never became ready: it did not call defineScene(...), or its fonts never loaded.', errors.length || missing.length
        ? 'Fix the problems above first.'
        : 'Call defineScene({ width, height, duration, fps, frame }) at the end of the page script, after everything it needs has loaded.');
      return finish();
    }
    info = await page.evaluate(() => ({ width: window.SCENE.width, height: window.SCENE.height, duration: window.SCENE.duration, fps: window.SCENE.fps, cues: window.SCENE.cues ? window.SCENE.cues() : [], cuts: Array.isArray(window.SCENE.meta?.scenes) ? window.SCENE.meta.scenes.slice(1).map((s) => +s.start) : [] }));
    if (!(info.width > 0 && info.height > 0)) add('error', 'defineScene has no width and height.', 'Give the stage size in CSS pixels: 1920x1080 for 16:9, 1080x1920 for 9:16, 1080x1080 for square.');
    if (!(info.duration > 0)) add('error', 'defineScene has no duration.', 'Give the length in seconds: duration: 12.');
    if (info.duration > 600) add('warn', `The film is ${Math.round(info.duration)} s long.`, 'Long films are fine, but check the duration is in seconds, not frames.');
    if (!(info.fps >= 12 && info.fps <= 120)) add('warn', `The frame rate is ${info.fps}.`, 'Use fps: 30 (or 60 for very fast motion).');
    if (!(info.width > 0 && info.height > 0 && info.duration > 0)) { network(); return finish(); }
    await page.setViewportSize({ width: Math.round(info.width), height: Math.round(info.height) });

    // sound cues
    for (const c of info.cues) {
      if (!sfxKinds.includes(c.kind)) add('error', `The cue at ${c.t} s has an unknown kind "${c.kind}".`, `Use one of: ${sfxKinds.join(', ')}.`);
      if (c.t < 0 || c.t > info.duration) add('warn', `The cue "${c.kind}" at ${c.t} s is outside the film (0 to ${info.duration} s).`, 'Move it inside the film or remove it.');
    }
    const cs = info.cues.slice().sort((a, b) => a.t - b.t);
    for (let i = 1; i < cs.length; i++) if (cs[i].t - cs[i - 1].t < 0.08) add('tip', `Cues "${cs[i - 1].kind}" at ${cs[i - 1].t} s and "${cs[i].kind}" at ${cs[i].t} s are less than 80 ms apart.`, 'They will blur into one sound; move one, or keep only the more important one.');

    // walk the film: layout at many moments, a picture and a snapshot at a few
    const n = Math.max(6, samples);
    const times = Array.from({ length: n }, (_, i) => +((info.duration * i) / (n - 1)).toFixed(3));
    const keyTimes = [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => +(info.duration * k).toFixed(3));
    const forward = new Map();
    const keyBoxes = new Map();
    const off = new Map();
    const overlaps = new Map();
    const fonts = new Set();
    const small = new Map();
    let count = null;
    const portrait = info.height / info.width > 1.5;
    for (const t of [...new Set([...times, ...keyTimes])].sort((a, b) => a - b)) {
      await page.evaluate(async (tt) => { await window.SCENE.frame(tt); }, t);
      const snap = await page.evaluate(SNAPSHOT);
      if (snap.glLost) { add('error', `WebGL stopped at ${t} s (out of graphics memory).`, 'Use fewer or smaller textures, or render with --gl software.'); break; }
      if (snap.moving.length) add('error', `CSS animations or transitions run on their own clock: ${snap.moving.join(', ')}`, 'Remove the CSS transition or animation and set the value from t in frame(t).');
      if (count !== null && snap.state.length !== count && !keys.has('count')) {
        keys.add('count');
        add('tip', `The number of elements changes during the film (${count} at the start, ${snap.state.length} at ${t} s).`, 'Fine if frame(t) rebuilds them from t every time. Simpler and faster: build every element once, before defineScene, and show or hide it from t.');
      }
      count ??= snap.state.length;
      if (keyTimes.includes(t)) {
        const shot = path.join(tmp, `f-${t}.jpg`);
        fs.writeFileSync(shot, await page.screenshot({ type: 'jpeg', quality: 92 }));
        forward.set(t, { snap, shot });
      }
      const boxes = await page.evaluate(TEXT_BOXES);
      if (keyTimes.includes(t)) keyBoxes.set(t, boxes);
      for (const b of boxes) {
        if (b.font) fonts.add(b.font);
        const over = Math.max(-b.l, -b.t, b.r - info.width, b.b - info.height);
        if (over > 2 && !b.framed) { const o = off.get(b.text) || { times: [], over: 0 }; if (!o.times.includes(t)) o.times.push(t); o.over = Math.max(o.over, over); off.set(b.text, o); }
        if (b.h < (portrait ? 26 : 20)) small.set(b.text, Math.round(b.h));
        if (portrait && (b.t < info.height * 0.14 || b.b > info.height * 0.8)) add('tip', `"${b.text.replace(/\d/g, '#')}" sits in the ${b.t < info.height * 0.14 ? 'top 14%' : 'bottom 20%'} of a 9:16 film.`, 'Reels, Shorts and Stories put their buttons and captions there. Move text into the middle unless it is decoration.');
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], c = boxes[j];
          if (a.top === c.top || (a.framed && c.framed)) continue;
          const w = Math.min(a.r, c.r) - Math.max(a.l, c.l), h = Math.min(a.b, c.b) - Math.max(a.t, c.t);
          if (w <= 0 || h <= 0) continue;
          const smaller = Math.min((a.r - a.l) * (a.b - a.t), (c.r - c.l) * (c.b - c.t));
          if (w * h > 0.2 * smaller) { const k = `"${a.text}" and "${c.text}"`; overlaps.set(k, [...new Set([...(overlaps.get(k) || []), t])]); }
        }
      }
    }
    for (const [text, o] of off) {
      const atEnd = o.times.some((x) => Math.abs(x - info.duration) < 0.01);
      add(o.times.length > 1 || atEnd ? 'warn' : 'tip', `"${text}" runs off the frame by ${Math.round(o.over)} px at ${o.times.slice(0, 4).join(', ')} s.`, 'Make it smaller, move it in, or break the line. Ignore this if it is meant to slide in or out at that moment.');
    }
    for (const [pair, ts] of overlaps) add(ts.length > 1 ? 'warn' : 'tip', `${pair} overlap at ${ts.slice(0, 4).join(', ')} s.`, 'Move one, or show them at different moments. Ignore this if one is meant to pass over the other.');
    for (const [text, h] of small) add('tip', `"${text}" is small (${h} px tall).`, `On a phone it is hard to read: keep text at least ${portrait ? 26 : 20} px tall at this stage size.`);
    const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/^["']|["']$/g, '').toLowerCase()));
    const failed = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'error').map((f) => f.family.replace(/^["']|["']$/g, '')));
    for (const f of new Set(failed)) add('error', `The font "${f}" failed to load.`, 'Check the font file path in its @font-face rule; put the woff2 next to the page.');
    for (const f of fonts) {
      if (!loaded.includes(f.toLowerCase()) && !/^(serif|sans-serif|monospace|system-ui|cursive)$/i.test(f)) add('warn', `Text uses the font "${f}", which the page does not load.`, 'Machines fall back to different system fonts. Add an @font-face for it with a woff2 next to the page, or use Inter or Jakarta from /mk-fonts/.');
    }

    // design: readable text, not too much at once, no empty frames (measured on the rendered frames)
    const scale = 0.5;
    const lowc = new Map();
    for (const [t, boxes] of keyBoxes) {
      const shot = forward.get(t)?.shot;
      if (!shot) continue;
      const pieces = new Set(boxes.map((x) => x.top)).size;
      if (pieces > 6) add('tip', `At ${t} s there are ${pieces} pieces of text on screen at once.`, 'One idea at a time reads better on a phone: show fewer, or stagger them.');
      if (!boxes.length) {
        const g = await grayRegion(shot, 0, 0, Math.round(info.width * scale), Math.round(info.height * scale), 64);
        if (g && stdev(g) < 7) add('tip', `The frame at ${t} s looks empty (no text, almost no detail).`, 'Something should always be on screen: bring the next element in earlier, or keep the last one a moment longer.');
        continue;
      }
      for (const b of boxes) {
        if (b.framed) continue;
        const x = Math.max(0, Math.round(b.l * scale)), y = Math.max(0, Math.round(b.t * scale));
        const w = Math.min(Math.round((b.r - b.l) * scale), Math.round(info.width * scale) - x), h = Math.min(Math.round((b.b - b.t) * scale), Math.round(info.height * scale) - y);
        if (w < 6 || h < 6) continue;
        const g = await grayRegion(shot, x, y, w, h);
        if (!g || g.length < 20) continue;
        const sorted = Float64Array.from(g).sort();
        const textL = textLuminance(b.color);
        const bgV = textL > 0.4 ? sorted[Math.floor(sorted.length * 0.25)] : sorted[Math.floor(sorted.length * 0.75)];
        const bgL = (bgV / 255) ** 2.2;
        const ratio = (Math.max(textL, bgL) + 0.05) / (Math.min(textL, bgL) + 0.05);
        if (ratio < 2.8) { const e = lowc.get(b.text) || { ratio: 99, times: [] }; e.ratio = Math.min(e.ratio, ratio); e.times.push(t); lowc.set(b.text, e); }
      }
    }
    for (const [text, e] of lowc) {
      if (e.ratio < 1.9) add('warn', `"${text}" may be hard to read at ${e.times.slice(0, 4).join(', ')} s: about ${e.ratio.toFixed(1)}:1 against what is behind it.`, 'Darken what is behind it (a scrim or gradient), add a text shadow, change its colour, or move it to a calmer part of the frame.');
      else add('tip', `"${text}" has low contrast at ${e.times.slice(0, 4).join(', ')} s (about ${e.ratio.toFixed(1)}:1).`, 'A soft shadow or a darker area behind it would make it easier to read on a phone.');
    }

    // cuts: the first frames of each scene must already hold something (a film that declares its scenes)
    for (const c of (info.cuts || []).filter((x) => x > 0 && x < info.duration - 0.2).slice(0, 24)) {
      const t = +(c + 0.1).toFixed(3);
      await page.evaluate(async (tt) => { await window.SCENE.frame(tt); }, t);
      const shot = path.join(tmp, `cut-${t}.jpg`);
      fs.writeFileSync(shot, await page.screenshot({ type: 'jpeg', quality: 92 }));
      const g = await grayRegion(shot, 0, 0, Math.round(info.width * scale), Math.round(info.height * scale), 64);
      if (g && stdev(g) < 5) add('warn', `Just after the cut at ${c} s the frame is nearly empty.`, 'Start the new scene with something already moving on screen: begin its entrance a little before the cut.');
    }

    // determinism: the same moments again, in a jumbled order, must come out the same
    const order = [keyTimes[5], keyTimes[0], keyTimes[3], keyTimes[1], keyTimes[4], keyTimes[2]];
    const stale = new Map();
    // a page with no canvas has nothing that can remember a previous frame once its state matches: what
    // differs then is the browser's glyph anti-aliasing (similarity about 0.999), not the film
    const drawn = await page.evaluate(() => !!document.querySelector('canvas'));
    const floor = drawn ? 0.999 : 0.995;
    for (const t of order) {
      await page.evaluate(async (tt) => { await window.SCENE.frame(tt); }, t);
      const snap = await page.evaluate(SNAPSHOT);
      const first = forward.get(t);
      if (!first) continue;
      const changed = [];
      if (snap.state.length === first.snap.state.length) {
        snap.state.forEach((s, i) => { if (s.join('\u0000') !== first.snap.state[i].join('\u0000')) changed.push(first.snap.names[i]); });
      }
      if (changed.length) {
        for (const c of changed) stale.set(c, [...(stale.get(c) || []), t]);
        continue;
      }
      const shot = path.join(tmp, `b-${t}.jpg`);
      fs.writeFileSync(shot, await page.screenshot({ type: 'jpeg', quality: 92 }));
      if (sha(fs.readFileSync(shot)) !== sha(fs.readFileSync(first.shot))) {
        const s = await ssimImages(first.shot, shot);
        if (s < floor) add('error', `At ${t} s the 3D or canvas picture depends on which moment was drawn before (similarity ${s.toFixed(3)}).`, 'Set every object\'s position, rotation, scale, material and every canvas drawing from t in frame(t), and clear canvases before drawing.');
      }
    }
    const staleList = [...stale].sort((a, b) => b[1].length - a[1].length);
    for (const [name, ts] of staleList.slice(0, 5)) {
      add('error', `${name} looks different at ${ts.sort((a, b) => a - b).join(', ')} s depending on which moment was drawn before.`,
        'frame(t) must set it from t every time. Usually a style is set only inside an if (t > ...) branch, so it keeps an old value: set it in every branch, or before the branch.');
    }
    if (staleList.length > 5) add('error', `${staleList.length - 5} more elements depend on which moment was drawn before.`, 'Fix the ones above the same way, then run check again.');
    network();
  } finally {
    await browser?.close().catch(() => {});
    await srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return finish();

  function finish() {
    const order = { error: 0, warn: 1, tip: 2 };
    problems.sort((a, b) => order[a.level] - order[b.level]);
    const counts = { error: 0, warn: 0, tip: 0 };
    for (const p of problems) counts[p.level]++;
    return { page: file, info, problems, counts, ok: counts.error === 0 && counts.warn === 0 };
  }
}

/** The report as text, for a terminal or a chat. */
export function formatCheck(r) {
  const lines = [];
  const i = r.info;
  lines.push(`${path.basename(path.dirname(r.page))}/${path.basename(r.page)}${i ? `  ${i.width}x${i.height}, ${i.duration} s at ${i.fps} fps, ${i.cues.length} sound cue${i.cues.length === 1 ? '' : 's'}` : ''}`);
  const label = { error: 'ERROR', warn: 'WARN ', tip: 'TIP  ' };
  for (const p of r.problems) {
    lines.push(`${label[p.level]} ${p.what}`);
    lines.push(`      Fix: ${p.fix}`);
  }
  const { error, warn, tip } = r.counts;
  lines.push(r.ok
    ? `No problems.${tip ? ` ${tip} tip${tip === 1 ? '' : 's'} to look at.` : ''}`
    : `${error} error${error === 1 ? '' : 's'}, ${warn} warning${warn === 1 ? '' : 's'}${tip ? `, ${tip} tip${tip === 1 ? '' : 's'}` : ''}.`);
  return lines.join('\n');
}
