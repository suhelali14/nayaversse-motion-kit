// Scene recipes for described films, drawn as HTML on one seekable timeline.
//
// Motion defaults follow measured craft rules (credited in README): arrivals land on long-tailed
// ease-outs and exits are about half as long; the next element starts when the last is 30-50% done;
// words are 60-120 ms apart; a landed title stays still; a line holds 0.5 s + 0.3 s a word; titles
// change their entrance from scene to scene; camera moves ease both ways and then hold while the
// product acts; a click causes the next screen on the same frame.
import { buildScreen, statusBar } from './ui.js';
import { makeDevice } from './devices.js';
import { layoutSet } from './sets.js';
import { parseFigure, figureAt, formatLike, STYLES, mixHex, styleSet } from './look.js';
import { sketchify, sketchChart, sketchMark, sketchPaper } from './sketch.js';
import { rng, parseEase } from './runtime.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const words = (s) => String(s || '').replace(/\*/g, '').trim().split(/\s+/).filter(Boolean).length;
/** Seconds a viewer needs to read a line. */
export const readTime = (s) => 0.5 + 0.3 * words(s);

// ---------------------------------------------------------------------------------------------
// Type

/**
 * A block of text: kicker (small, above), the line(s) (big), sub (quiet, below). *stars* mark accent words.
 * Returns { el, words: [...span], kicker, sub, lines }.
 * @param {HTMLElement} parent
 * @param {{ text?: string | string[], kicker?: string, sub?: string, size?: number, align?: string, width?: number, weight?: number, color?: string | null }} [o]
 */
export function textBlock(parent, { text = '', kicker = '', sub = '', size = 64, align = 'center', width = 1400, weight = 690, color = null } = {}) {
  const el = h('div', 'mk-text');
  el.style.width = `${width}px`;
  el.style.textAlign = align;
  el.style.whiteSpace = 'normal';
  const out = { el, words: [], lines: [], kicker: null, sub: null };
  if (kicker) {
    const k = h('div', 'mk-kicker', kicker);
    k.style.marginBottom = `${Math.round(size * 0.42)}px`;
    k.style.fontSize = `${Math.max(15, Math.round(size * 0.3))}px`;
    el.appendChild(k);
    out.kicker = k;
  }
  const lines = Array.isArray(text) ? text : String(text || '').split('\n');
  for (const ln of lines) {
    const line = h('div', 'mk-line');
    line.style.fontSize = `${size}px`;
    line.style.fontWeight = weight;
    if (color) line.style.color = color;
    let accent = false;
    // split on *...* keeping the markers' state, then on spaces
    for (const [i, part] of ln.split('*').entries()) {
      accent = i % 2 === 1;
      for (const w of part.split(/(\s+)/)) {
        if (!w) continue;
        if (/^\s+$/.test(w)) { line.appendChild(document.createTextNode(' ')); continue; }
        const s = h('span', `mk-word${accent ? ' mk-accent' : ''}`, w);
        line.appendChild(s);
        out.words.push(s);
      }
    }
    el.appendChild(line);
    out.lines.push(line);
  }
  if (sub) {
    const s = h('div', 'mk-sub', sub);
    s.style.fontSize = `${Math.max(18, Math.round(size * 0.36))}px`;
    s.style.marginTop = `${Math.round(size * 0.38)}px`;
    if (align === 'center') { s.style.marginLeft = 'auto'; s.style.marginRight = 'auto'; }
    s.style.maxWidth = `${Math.round(width * 0.8)}px`;
    el.appendChild(s);
    out.sub = s;
  }
  parent.appendChild(el);
  return out;
}

// the default entrances, in turn: lines rising out of their own baseline first (type as a keynote sets
// it), never the word-by-word blur that reads as a template
const ENTRANCES = ['mask', 'line', 'rise'];

/** Brings words in. Returns the time the last word has landed. */
export function enterWords(tl, words, at, style = 'blur', { ink = 'var(--ink)' } = {}) {
  if (!words.length) return at;
  const n = words.length;
  if (style === 'rise') {
    tl.fromTo(words, { opacity: 0, y: 34, blur: 4 }, { opacity: 1, y: 0, blur: 0, duration: 0.75, ease: 'expo.out', stagger: 0.075 }, at);
    return at + 0.075 * (n - 1) + 0.55;
  }
  if (style === 'ink') {
    words.forEach((w) => { w.style.color = w.classList.contains('mk-accent') ? '' : ''; });
    tl.fromTo(words, { opacity: 0.16 }, { opacity: 1, duration: 0.32, ease: 'power2.out', stagger: 0.085 }, at);
    return at + 0.085 * (n - 1) + 0.32;
  }
  if (style === 'line') {
    tl.fromTo(words, { opacity: 0, blur: 6, scale: 1.02 }, { opacity: 1, blur: 0, scale: 1, duration: 0.34, ease: 'power3.out' }, at);
    return at + 0.34;
  }
  if (style === 'mask') {
    // each line rises out of its own baseline: clipped below, no blur and no fade
    for (const ln of new Set(words.map((w) => w.parentElement))) {
      if (!ln) continue;
      ln.style.overflow = 'hidden';
      ln.style.paddingTop = '0.08em'; ln.style.marginTop = '-0.08em';
      ln.style.paddingBottom = '0.16em'; ln.style.marginBottom = '-0.16em';
    }
    // (transparent until they rise, so nothing takes the hidden words as shown)
    tl.fromTo(words, { yPercent: 108, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.8, ease: 'expo.out', stagger: 0.045 }, at);
    return at + 0.045 * (n - 1) + 0.55;
  }
  if (style === 'lift') {
    // a line that answers another: it rises a little and comes up, unclipped, quickly settled
    tl.set(words, { opacity: 0 }, 0);
    tl.fromTo(words, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.42, ease: 'power3.out', stagger: 0.035 }, at);
    return at + 0.035 * (n - 1) + 0.32;
  }
  if (style === 'fade') {
    // a film's title card: the whole line comes up out of the dark, slowly, settling from a breath larger
    tl.fromTo(words, { opacity: 0, blur: 6, scale: 1.035 }, { opacity: 1, blur: 0, scale: 1, duration: 1.1, ease: 'sine.out' }, at);
    return at + 0.9;
  }
  if (style === 'pop') {
    // a cartoon's words: each springs up from small, a little turned, and settles
    tl.fromTo(words, { opacity: 0, scale: 0.55, y: 24, rotate: -6 }, { opacity: 1, scale: 1, y: 0, rotate: 0, duration: 0.42, ease: 'back.out(1.7)', stagger: 0.06 }, at);
    return at + 0.06 * (n - 1) + 0.36;
  }
  if (style === 'write') {
    // written by hand: each word uncovers left to right, longer words taking longer
    const lens = words.map((w) => Math.max(2, (w.textContent || '').trim().length));
    const total = lens.reduce((a, b) => a + b, 0);
    const k = Math.min(1, 0.95 / (total * 0.022 + words.length * 0.015));
    let t = at;
    words.forEach((w, i) => {
      w.style.clipPath = 'inset(-35% calc((1 - var(--w, 1)) * 100%) -35% -6%)';
      const d = Math.max(0.06, lens[i] * 0.022 * k);
      // unwritten words are also transparent, so nothing (a check, a screen reader) takes them as shown
      tl.fromTo(w, { '--w': 0, opacity: 0 }, { '--w': 1, opacity: 1, duration: d, ease: 'power1.inOut' }, t);
      t += d + 0.015 * k;
    });
    return t;
  }
  // blur: per word, no movement
  tl.fromTo(words, { opacity: 0, blur: 7 }, { opacity: 1, blur: 0, duration: 0.3, ease: 'power2.out', stagger: 0.07 }, at);
  return at + 0.07 * (n - 1) + 0.3;
}

/** Takes words away: a short blur-out, word by word, about half as long as they came in. */
export function exitWords(tl, els, at, { each = 0.03, duration = 0.22 } = {}) {
  if (!els.length) return at;
  tl.to(els, { opacity: 0, blur: 8, duration, ease: 'power2.in', stagger: each }, at);
  return at + each * (els.length - 1) + duration;
}

// ---------------------------------------------------------------------------------------------
// Brand

export function brandMark(brand, size = 96) {
  const m = h('div', 'mk-brandmark');
  const r = Math.round(size * 0.26);
  m.style.cssText += `width:${size}px;height:${size}px;border-radius:${r}px;font-size:${Math.round(size * 0.56)}px`;
  if (brand.logo) {
    const img = h('img', '');
    img.src = brand.logo;
    img.style.cssText = 'width:100%;height:100%;object-fit:contain';
    m.style.background = 'transparent';
    m.appendChild(img);
  } else {
    const fill = h('div', '');
    fill.style.cssText = 'position:absolute;inset:0;background:var(--accent)';
    const letter = h('span', '', (brand.mark || brand.name || '?').slice(0, brand.mark ? 2 : 1));
    letter.style.position = 'relative';
    m.style.background = 'transparent';
    m.append(fill, letter);
    m.fill = fill;
  }
  return m;
}

/** Logo and name side by side, centred. Returns { el, mark, name, tagline }. */
export function lockup(parent, brand, { size = 96, tagline = null, gap = 0.28, bar = false } = {}) {
  const wrap = h('div', 'mk-text mk-center');
  wrap.style.cssText += 'left:0;width:100%;display:flex;flex-direction:column;align-items:center';
  const row = h('div', '');
  row.style.cssText = `display:flex;align-items:center;gap:${Math.round(size * gap)}px`;
  const mark = brandMark(brand, size);
  const name = h('div', 'mk-wordmark', brand.name || '');
  name.style.fontSize = `${Math.round(size * 0.92)}px`;
  name.style.lineHeight = '1';
  row.append(mark, name);
  wrap.appendChild(row);
  let line = null;
  if (bar) {
    line = h('i', 'mk-brandbar');
    line.style.cssText = `display:block;height:${Math.max(3, Math.round(size * 0.04))}px;width:${Math.round(size * 1.8)}px;margin-top:${Math.round(size * 0.3)}px;border-radius:3px;background:var(--accent);transform-origin:50% 50%`;
    wrap.appendChild(line);
  }
  let tag = null;
  if (tagline) {
    tag = textBlock(wrap, { text: tagline, size: Math.round(size * 0.42), weight: 560, width: 1400 });
    tag.el.style.position = 'relative';
    tag.el.style.marginTop = `${Math.round(size * 0.34)}px`;
    tag.lines.forEach((l) => { l.style.color = 'var(--ink)'; l.style.letterSpacing = '-0.018em'; });
    tag.words.filter((w) => w.classList.contains('mk-accent')).forEach((w) => { w.style.color = 'var(--accent)'; });
  }
  parent.appendChild(wrap);
  return { el: wrap, row, mark, name, tagline: tag, bar: line };
}

/** The mark is performed, not faded: it settles while its fill rises, then the name wipes in beside it. */
function performLockup(tl, L, at, entrance = 'blur') {
  tl.fromTo(L.mark, { scale: 0.62, opacity: 0, rotate: -8 }, { scale: 1, opacity: 1, rotate: 0, duration: 0.7, ease: 'back.out(1.5)' }, at);
  if (L.mark.fill) tl.fromTo(L.mark.fill, { yPercent: 100 }, { yPercent: 0, duration: 0.5, ease: 'power3.out' }, at + 0.05);
  tl.fromTo(L.name, { opacity: 0, x: -26, blur: 8 }, { opacity: 1, x: 0, blur: 0, duration: 0.6, ease: 'expo.out' }, at + 0.32);
  if (L.bar) tl.fromTo(L.bar, { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: 'power3.out' }, at + 0.5);
  let end = at + 0.92;
  // a tagline arrives as one line; only a style with its own hand (pop, write) takes it word by word
  if (L.tagline) end = enterWords(tl, L.tagline.words, at + 0.38, entrance === 'blur' ? 'line' : entrance);
  return end;
}

// ---------------------------------------------------------------------------------------------
// Props: things in the world that set a scene (papers on a desk, floating cards)

function papers(parent, W, H, { count = 7, seed = 11, piles: given = null } = {}) {
  const r = rng(seed);
  const out = [];
  // a desk's worth of paper: two piles in opposite corners (and a third for many), each sheet a little
  // off the one under it, never an even ring of thumbnails round the words
  const piles = given || (W >= H ? [[-0.36, 0.3], [0.37, -0.29], [0.4, 0.33]] : [[-0.22, 0.34], [0.24, -0.36], [0.26, 0.4]]);
  const k0 = Math.min(W, H) / 1080 * 1.18;
  for (let i = 0; i < count; i++) {
    const pile = piles[i % (count > 6 ? 3 : 2)];
    const sx = pile[0] + (r() - 0.5) * 0.12, sy = pile[1] + (r() - 0.5) * 0.12;
    // an invoice, and now and then a till receipt: a heading, who it is from, a table of items, a total
    const receipt = i % 4 === 3;
    const p = h('div', `mk-paper${receipt ? ' receipt' : ''}`);
    // a prop may run off the frame's edge: that is how a desk full of paper looks
    p.dataset.allowOverflow = '';
    const w = (receipt ? 150 + r() * 26 : 214 + r() * 64) * k0, hh = w * (receipt ? 2.05 : 1.36);
    const depth = r();
    p.style.cssText += `left:${W / 2 + sx * W - w / 2}px;top:${H / 2 + sy * H - hh / 2}px;width:${w}px;height:${hh}px;font-size:${(10 * w) / 240}px`;
    const head = h('div', 'ph');
    head.append(h('b', '', receipt ? 'RECEIPT' : 'INVOICE'), h('i', 'no'));
    const meta = h('div', 'pm');
    meta.append(h('i'), h('i'));
    const table = h('div', 'pt');
    const rows = receipt ? 7 + Math.floor(r() * 3) : 4 + Math.floor(r() * 3);
    for (let k = 0; k < rows; k++) {
      const row = h('div', 'pr');
      const a = h('i'); a.style.width = `${36 + r() * 32}%`;
      const b = h('i', 'amt'); b.style.width = `${12 + r() * 9}%`;
      row.append(a, b);
      table.appendChild(row);
    }
    const tot = h('div', 'ptot');
    tot.append(h('i'), h('i', 'amt'));
    p.append(head, meta, table, tot);
    parent.appendChild(p);
    out.push({ el: p, depth, rot: (r() - 0.5) * 14, drift: 18 + r() * 26, dir: r() < 0.5 ? -1 : 1 });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Device stages and the camera

/** Where devices stand for a set of kinds, in stage pixels from the centre. */
function arrange(kinds, W, H, { real = false } = {}) {
  const vertical = H > W;
  const has = (k) => kinds.includes(k);
  const big = kinds.find((k) => k !== 'phone');
  const out = {};
  if (vertical) {
    if (big && has('phone')) { out[big] = { x: 0, y: -0.12 * H, width: 0.92 * W }; out.phone = { x: 0.2 * W, y: 0.2 * H, height: 0.42 * H, z: 60 }; }
    else if (big) out[big] = { x: 0, y: 0.02 * H, width: 0.94 * W };
    else out.phone = { x: 0, y: 0.04 * H, height: 0.7 * H };
    return out;
  }
  // a real laptop has a deep base in front of its screen: smaller and higher, so the keyboard stays
  // in the frame, and the phone stands clear of it
  if (big === 'laptop' && real) {
    if (has('phone')) { out.laptop = { x: -0.07 * W, y: 0.005 * H, width: 0.46 * W }; out.phone = { x: 0.27 * W, y: 0.13 * H, height: 0.5 * H, z: 70 }; }
    else out.laptop = { x: 0, y: 0, width: 0.52 * W };
    return out;
  }
  if (big && has('phone')) {
    out[big] = { x: -0.075 * W, y: 0.1 * H, width: big === 'laptop' ? 0.6 * W : 0.565 * W };
    out.phone = { x: 0.25 * W, y: 0.15 * H, height: 0.55 * H, z: 70 };
  } else if (big) out[big] = { x: 0, y: 0.06 * H, width: 0.64 * W };
  else out.phone = { x: 0, y: 0.03 * H, height: 0.8 * H };
  return out;
}

/** The camera is the world's transform: { x, y, scale, rotateX, rotateY }. */
function frameFor(rect, W, H, { fill = 0.8, at = [0, 0] } = {}) {
  const s = Math.min((fill * W) / rect.w, (fill * H) / rect.h);
  return { scale: +s.toFixed(4), x: +(at[0] - s * rect.cx).toFixed(2), y: +(at[1] - s * rect.cy).toFixed(2) };
}

/** An element's box in world pixels (centre-relative), measured with the camera at rest. */
function worldRect(el, stage, W, H) {
  const sr = stage.getBoundingClientRect();
  const k = sr.width / W || 1;
  const r = el.getBoundingClientRect();
  return { cx: (r.left - sr.left + r.width / 2) / k - W / 2, cy: (r.top - sr.top + r.height / 2) / k - H / 2, w: r.width / k, h: r.height / k };
}

/** The phone and the counter card beside it on the set, as one picture (world pixels at rest). */
function cardShot(c, dev, G) {
  const card = G.set.stand, floor = G.set.floorCss;
  return unionRect([worldRect(dev.inner || dev.screen, c.stage, c.W, c.H), { cx: card.x, cy: floor - card.h / 2, w: card.w, h: card.h }]);
}

/** The box around several boxes. */
function unionRect(rs) {
  const x0 = Math.min(...rs.map((r) => r.cx - r.w / 2)), x1 = Math.max(...rs.map((r) => r.cx + r.w / 2));
  const y0 = Math.min(...rs.map((r) => r.cy - r.h / 2)), y1 = Math.max(...rs.map((r) => r.cy + r.h / 2));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/**
 * A camera frame tightened and moved just enough to show only the inside of box r (a screen, in world
 * pixels at rest): a close-up stays a close-up instead of slicing through the device's edge.
 */
export function keepInside(f, r, W, H, margin = 0.02) {
  const x0 = r.cx - r.w / 2 + r.w * margin, x1 = r.cx + r.w / 2 - r.w * margin;
  const y0 = r.cy - r.h / 2 + r.h * margin, y1 = r.cy + r.h / 2 - r.h * margin;
  const s = Math.max(f.scale, W / (x1 - x0), H / (y1 - y0));
  // the world point at the middle of the frame, kept where it was, then pushed back inside
  const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)));
  const cx = clamp(-f.x / f.scale, x0 + W / (2 * s), x1 - W / (2 * s));
  const cy = clamp(-f.y / f.scale, y0 + H / (2 * s), y1 - H / (2 * s));
  return { scale: +s.toFixed(4), x: +(-s * cx).toFixed(2), y: +(-s * cy).toFixed(2) };
}

/** An element's box inside a device's screen, in the screen's own pixels, measured as drawn (zoom included). */
function boxIn(el, dev) {
  const s = dev.screen.getBoundingClientRect(), r = el.getBoundingClientRect();
  const k = s.width / dev.native[0] || 1;
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
}


// ---------------------------------------------------------------------------------------------
// Taps, typing, screen changes

/** Puts a screen in a device as one of its layers. */
function addLayer(device, screen) {
  if (device.kind === 'phone') {
    const own = screen.el.querySelector('.status');
    if (own) own.style.visibility = 'hidden';
    if (!device.statusBar) {
      const holder = h('div', 'mk-ui phone');
      holder.style.cssText = 'position:absolute;left:0;right:0;top:0;bottom:auto;height:54px;background:transparent;z-index:15;overflow:visible';
      holder.appendChild(statusBar());
      device.screen.appendChild(holder);
      device.statusBar = holder;
    }
  }
  const layer = h('div', 'mk-layer');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;border-radius:inherit';
  layer.appendChild(screen.el);
  device.screen.insertBefore(layer, device.screen.querySelector('.mk-glare'));
  device.screen.dataset.crisp = '';
  screen.layer = layer;
  return layer;
}

function touchDot(device) {
  const d = h('div', device.kind === 'phone' || device.kind === 'tablet' ? 'mk-touch' : 'mk-cursor');
  if (d.className === 'mk-cursor') {
    d.innerHTML = '<svg viewBox="0 0 28 28" width="56" height="56"><path d="M6 3.5v19.2l5.1-4.9 3.3 7.4 3.4-1.5-3.3-7.3 7-.2z" fill="#111" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  }
  device.screen.appendChild(d);
  return d;
}

// ---------------------------------------------------------------------------------------------
// The film

/**
 * buildFilm(ctx) lays out every scene and writes the timeline.
 * ctx: { spec, plan, T, W, H, stage, tl, cue }
 */
export function buildFilm(ctx) {
  const { spec, plan, W, H, stage, tl } = ctx;
  const app = spec.app || {};
  const brand = { ...(spec.brand || {}), name: spec.brand?.name || app.name || '' };
  const screensSpec = app.screens || spec.screens || {};
  const finish = brand.device || ctx.T.device;
  const groups = [];
  let group = null;
  const entr = { i: 0 };
  const ST = { ...STYLES.clean, ...(STYLES[ctx.style] || {}), letterbox: styleSet(ctx.style, 'letterbox'), pace: styleSet(ctx.style, 'pace'), pitch: styleSet(ctx.style, 'pitch'), textScale: styleSet(ctx.style, 'textScale'), cut: styleSet(ctx.style, 'cut') };
  const nextEntrance = (want) => want || ST.entrance || ENTRANCES[entr.i++ % ENTRANCES.length];
  // the accent colour marks the film's first and last lines: on every line it reads as a formula
  // (the middle lines keep their words, in ink)
  if (ST.emphasis !== 'every') {
    const unstar = (t) => (Array.isArray(t) ? t.map(unstar) : typeof t === 'string' ? t.replace(/\*/g, '') : t);
    const marked = spec.scenes.map((s, i) => [s, i]).filter(([s]) => /\*/.test(JSON.stringify([s.text, s.tagline, recipeName(s) === 'endcard' ? (s.tagline ?? spec.brand?.tagline) : null]))).map(([, i]) => i);
    for (const i of marked.slice(1, -1)) { const s = spec.scenes[i]; if (s.text) s.text = unstar(s.text); if (s.tagline) s.tagline = unstar(s.tagline); }
  }

  plan.scenes.forEach((P, i) => {
    const s = spec.scenes[i];
    const keep = s.stage === 'keep' || s.continue === true;
    if (!group || !keep) { group = { scenes: [], devices: {}, host: null, world: null }; groups.push(group); }
    group.scenes.push({ s, P, i });
  });

  const out = { cues: [], notes: [] };

  for (const G of groups) {
    const first = G.scenes[0].P, last = G.scenes[G.scenes.length - 1].P;
    const gStart = first.start, gEnd = last.start + last.dur;
    const layer = h('div', 'mk-scene');
    stage.appendChild(layer);
    G.layer = layer;
    // devices this group needs, in the order first mentioned
    const want = [];
    for (const { s } of G.scenes) {
      for (const d of deviceList(s, screensSpec)) if (!want.find((x) => x.kind === d.kind)) want.push(d);
    }
    if (want.length) {
      const host = h('div', 'mk-world-host');
      host.dataset.allowOverflow = '';
      const world = h('div', 'mk-world');
      host.appendChild(world);
      layer.appendChild(host);
      G.host = host; G.world = world;
      const spots = arrange(want.map((d) => d.kind), W, H, { real: !!ctx.real });
      for (const d of want) {
        const spot = spots[d.kind] || { x: 0, y: 0, width: 0.5 * W };
        const dev = makeDevice(d.kind, { finish: d.finish || finish, height: spot.height, width: spot.width });
        dev.el.style.left = `${spot.x}px`;
        dev.el.style.top = `${spot.y}px`;
        if (spot.z) dev.el.style.transform = `translateZ(${spot.z}px)`;
        world.appendChild(dev.el);
        dev.spot = spot;
        dev.layers = {};
        G.devices[d.kind] = dev;
      }
    }
    // the place they stand in (3D sets): its floor, scale and the counter card's spot, before any timing
    if (ctx.real && G.world && spec.set && spec.set !== 'studio') G.set = layoutSet(Object.values(G.devices));
    // the scenes, each with its own flat layer for words
    G.scenes.forEach((sc) => {
      const hud = h('div', 'mk-hud');
      layer.appendChild(hud);
      sc.hud = hud;
    });
    G.start = gStart; G.end = gEnd;
  }

  // a reveal that leads into its dashboard's own scene shows the product on another page first (its
  // list of records), so the dashboard's figures build in their own scene, when the pointer opens it:
  // the reveal is never a loading screen, and the dashboard beat is where the numbers arrive
  spec.scenes.forEach((s, i) => {
    const next = spec.scenes[i + 1];
    // only when the reveal asks for it ("show": "list"): reviewers want the dashboard itself in the hero shot
    if (recipeName(s) !== 'reveal' || s.show !== 'list' || !Array.isArray(s.devices) || !next || recipeName(next) !== 'screen' || !(next.stage === 'keep' || next.continue)) return;
    const dash = screensSpec[next.screen];
    const rows = Array.isArray(dash?.list) ? dash.list : dash?.list?.rows || [];
    if (!dash || (dash.on || 'desktop') === 'phone' || !dash.stats?.length || rows.length < 3 || !(dash.nav?.length > 1)) return;
    const words = String(dash.list?.title || '').toLowerCase().split(/\s+/).filter((w) => w.length > 3).map((w) => w.replace(/s$/, ''));
    const home = dash.navActive ?? 0;
    let idx = dash.nav.findIndex((n, k) => k !== home && words.some((w) => n.toLowerCase().includes(w)));
    if (idx < 0) idx = home === 0 ? 1 : 0;
    const statuses = [...new Set(rows.map((r) => (Array.isArray(r) ? r[3] : r?.status)).filter(Boolean))].slice(0, 3);
    const listName = `${next.screen}~list`;
    screensSpec[listName] = { on: dash.on || 'desktop', title: dash.nav[idx], subtitle: dash.subtitle, nav: dash.nav, navActive: idx, user: dash.user, action: dash.action, range: statuses.length > 1 ? ['All', ...statuses] : undefined, list: { title: dash.list?.title, rows }, page: 'list' };
    s.devices = s.devices.map((d) => {
      const n = typeof d === 'string' ? d : d?.screen;
      if (n === next.screen) return typeof d === 'string' ? listName : { ...d, screen: listName };
      const sp = screensSpec[n];
      if (!sp || sp.on !== 'phone' || !(sp.hero || sp.stats?.length)) return d;
      const pn = `${n}~list`;
      screensSpec[pn] = { on: 'phone', title: dash.nav[idx], search: `Search ${String(dash.nav[idx]).toLowerCase()}`, list: { title: dash.list?.title, rows: rows.slice(0, 5) }, button: sp.button, tabs: sp.tabs, avatar: sp.avatar };
      return typeof d === 'string' ? pn : { ...d, screen: pn };
    });
    next.__opens = { from: listName, nav: dash.nav[home] };
  });

  // screens: every screen a device shows in its group, built and laid out before anything is timed
  for (const G of groups) {
    for (const { s } of G.scenes) {
      for (const d of deviceList(s, screensSpec)) {
        const dev = G.devices[d.kind];
        for (const name of d.screens) ensureScreen(dev, name);
      }
    }
  }
  function enrich(sp, kind) {
    if (kind !== 'phone' || sp.form || sp.success || sp.chat || sp.image || sp.list) return sp;
    const desk = Object.values(screensSpec).find((x) => x !== sp && (x.nav || (x.on && x.on !== 'phone')) && x.list);
    if (!desk) return sp;
    const rows = Array.isArray(desk.list) ? desk.list : desk.list.rows || [];
    return rows.length ? { ...sp, list: { title: (!Array.isArray(desk.list) && desk.list.title) || 'Recent', rows: rows.slice(0, 3) } } : sp;
  }
  function ensureScreen(dev, name) {
    if (!dev || dev.layers[name]) return dev?.layers[name];
    const spec0 = enrich(screensSpec[name] || { title: name }, dev.kind);
    const scr = buildScreen(spec0, { on: dev.kind, brand: { ...brand, user: app.user || brand.user }, fps: +spec.fps || 30 });
    addLayer(dev, scr);
    scr.name = name;
    dev.layers[name] = scr;
    if (!dev.current) dev.current = scr;
    else tl.set(scr.layer, { opacity: 0 }, 0);
    return scr;
  }
  // charts need the real size, so lay out once everything is on the page
  for (const G of groups) for (const dev of Object.values(G.devices)) for (const scr of Object.values(dev.layers)) scr.layout();
  // the sketch style draws every edge, card, button and chart line by hand
  let sketch = null;
  if (ctx.rough) {
    sketch = sketchify({ stage, rough: ctx.rough, T: ctx.T });
    let k = 11;
    for (const G of groups) for (const dev of Object.values(G.devices)) for (const scr of Object.values(dev.layers)) for (const ch of scr.parts.charts) sketchChart(ch, ctx.rough, ctx.T, k += 7);
  }

  // a large-format film: scope bars for words, the frame opening to full height for the product
  const bars = [...stage.querySelectorAll('.mk-letterbox')];
  if (bars.length && ST.letterbox) {
    const shut = Math.max(0, (H - W / ST.letterbox) / 2);
    const open = (P) => ['reveal', 'screen', 'flow'].includes(P.scene);
    let state = null;
    plan.scenes.forEach((P) => {
      const want = open(P) ? 0 : shut;
      if (state === null) tl.set(bars, { height: `${want}px` }, 0);
      else if (want !== state) tl.to(bars, { height: `${want}px`, duration: 0.9, ease: 'power2.inOut' }, P.start - 0.45);
      state = want;
    });
  }

  // the scenes' timelines
  groups.forEach((G, gi) => {
    const nextG = groups[gi + 1];
    const cam = { x: 0, y: 0, scale: 1 };
    G.cam = cam;
    if (G.world) {
      const rest = restFrame(G, W, H);
      tl.set(G.world, { x: rest.x, y: rest.y, scale: rest.scale, rotateX: 0, rotateY: 0 }, 0);
      Object.assign(cam, rest);
    }
    G.scenes.forEach((sc, k) => {
      const ctx2 = { ...ctx, G, sc, s: sc.s, P: sc.P, brand, app, screensSpec, ensureScreen, nextEntrance, ST, sketch, isFirstInGroup: k === 0, isLastInGroup: k === G.scenes.length - 1, nextGroup: nextG };
      const R = RECIPES[recipeName(sc.s)] || RECIPES.statement;
      R(ctx2);
    });
    // the group's layer: visible only while it plays, with a soft blur swap into the next
    const tIn = G.start, tOut = G.end;
    const kind = transitionOf(G.scenes[0].s, gi, ST);
    if (gi > 0) enterLayer(tl, G.layer, tIn, kind);
    else tl.set(G.layer, { opacity: 1 }, 0);
    if (nextG) exitLayer(tl, G.layer, tOut, transitionOf(nextG.scenes[0].s, gi + 1, ST));
    else tl.set(G.layer, { opacity: 1 }, tOut);
  });
  // the groups, for layers drawn after the scenes are timed (the 3D devices in real.js)
  out.groups = groups;
  return out;
}

function recipeName(s) {
  const n = String(s.scene || s.type || 'statement').toLowerCase();
  return ALIASES[n] || n;
}

/** Devices a scene uses, with the screens it shows on each. */
function deviceList(s, screensSpec) {
  const out = [];
  const add = (kind, screen) => {
    if (!kind) return;
    let d = out.find((x) => x.kind === kind);
    if (!d) { d = { kind, screens: [] }; out.push(d); }
    if (screen && !d.screens.includes(screen)) d.screens.push(screen);
  };
  const onOf = (name) => screensSpec[name]?.on || (screensSpec[name]?.nav ? 'desktop' : null);
  if (Array.isArray(s.devices)) for (const d of s.devices) {
    if (typeof d === 'string') add(onOf(d) || d, screensSpec[d] ? d : null);
    else add(d.device || onOf(d.screen) || 'phone', d.screen);
  }
  if (s.screen) add(s.device || onOf(s.screen) || 'phone', s.screen);
  else if (s.device) add(s.device, null);
  if (Array.isArray(s.steps)) {
    const kind = s.device || onOf(s.screen) || 'phone';
    for (const st of s.steps) {
      if (typeof st === 'string') add(kind, st);
      else if (st && (st.then || st.screen || st.show)) add(kind, st.then || st.screen || st.show);
    }
  }
  return out;
}

/** The framing of a group's devices before any scene moves the camera. */
function restFrame(G, W, H) {
  return { x: 0, y: 0, scale: 1 };
}

function transitionOf(s, gi, ST = null) {
  if (s.transition) return s.transition;
  return gi === 0 ? 'none' : ST?.cut || 'blur';
}

function enterLayer(tl, el, t, kind) {
  if (kind === 'cut' || kind === 'none') { tl.set(el, { opacity: 0 }, 0); tl.set(el, { opacity: 1 }, t); return; }
  // through black: the frame goes dark for a breath, then the next shot comes up out of it
  if (kind === 'black') { tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.55, ease: 'sine.inOut' }, t + 0.08); return; }
  if (kind === 'fade') { tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power1.inOut' }, t - 0.2); return; }
  if (kind === 'push') { tl.fromTo(el, { xPercent: 100 }, { xPercent: 0, duration: 0.6, ease: 'expo.out' }, t - 0.05); return; }
  if (kind === 'zoom') { tl.fromTo(el, { opacity: 0, scale: 0.9, blur: 10 }, { opacity: 1, scale: 1, blur: 0, duration: 0.55, ease: 'expo.out' }, t - 0.12); return; }
  // blur swap: the ground never cuts; the new layer sharpens out of a blur
  tl.fromTo(el, { opacity: 0, blur: 10 }, { opacity: 1, blur: 0, duration: 0.42, ease: 'power2.out' }, t - 0.14);
}
function exitLayer(tl, el, t, kind) {
  if (kind === 'cut' || kind === 'none') { tl.set(el, { opacity: 0 }, t); return; }
  if (kind === 'black') { tl.to(el, { opacity: 0, duration: 0.3, ease: 'power2.in' }, t - 0.3); return; }
  if (kind === 'fade') { tl.to(el, { opacity: 0, duration: 0.4, ease: 'power1.inOut' }, t - 0.2); return; }
  if (kind === 'push') { tl.to(el, { xPercent: -30, opacity: 0, duration: 0.6, ease: 'expo.out' }, t - 0.05); return; }
  if (kind === 'zoom') { tl.to(el, { scale: 1.14, opacity: 0, blur: 12, duration: 0.4, ease: 'power3.in' }, t - 0.3); return; }
  tl.to(el, { opacity: 0, blur: 10, duration: 0.3, ease: 'power2.in' }, t - 0.22);
}

// ---------------------------------------------------------------------------------------------
// Recipes

const ALIASES = {
  hook: 'statement', problem: 'statement', question: 'statement', title: 'statement', line: 'statement', text: 'statement',
  dashboard: 'screen', feature: 'screen', showcase: 'screen', product: 'screen',
  demo: 'flow', interaction: 'flow', tap: 'flow',
  number: 'stat', figure: 'stat',
  finale: 'endcard', end: 'endcard', outro: 'endcard', logo: 'endcard', close: 'endcard',
  brand: 'reveal', intro: 'reveal', turn: 'hero', 'product-hero': 'hero',
  custom: 'html',
};

/** Size of the main line: about 5.6% of the frame's height, less in a narrow frame. */
const lineSize = (W, H, k = 1) => Math.round(Math.min(H * 0.058, W * 0.074) * k);

export const RECIPES = {
  statement(c) {
    const { tl, W, H, s, P, sc } = c;
    const t0 = P.start, t1 = P.start + P.dur;
    const lines = Array.isArray(s.lines) && s.lines.length ? s.lines : null;
    // a short line is set larger: hero words should own the frame
    const n = words(s.text || (lines || []).join(' ')) / (lines ? lines.length : 1);
    // a line with nothing around it (no props, notes or objects) owns the frame: set larger
    const bare = !(s.props || (Array.isArray(s.notes) && s.notes.length) || (Array.isArray(s.objects) && s.objects.length));
    const size = lineSize(W, H, (s.size || 1) * (n <= 7 ? 1.5 : n <= 11 ? 1.2 : 1) * (bare ? 1.22 : 1) * c.ST.textScale);
    const style = c.nextEntrance(s.entrance);
    const wantsPapers = s.props === 'papers' || s.props === 'paper' || s.props === 'invoices' || s.props === 'documents';
    let pile = false;
    const notes = Array.isArray(s.notes) ? s.notes.slice(0, 4) : [];
    if (wantsPapers && c.style !== 'sketch') {
      // the problem as the product's own language: a few documents far off in soft focus, and the questions
      // that pile up in a business run by hand, as cards in depth around the line
      // (beside a pile of questions, real paper lies in the two lower corners, in soft focus, behind it all)
      if (!(notes.length && W > H)) softPapers(c, t0, t1);
      else if (c.real) softPapers(c, t0, t1, { piles: [[-0.36, 0.36], [0.4, 0.38]] });
      if (notes.length && W > H) { pile = true; questionPile(c, notes, t0 + 0.12, t1); }
      else if (notes.length) questionCards(c, notes, t0 + 0.3, t1);
    } else if (wantsPapers) {
      const pp = papers(sc.hud, W, H, { count: s.count || 7, seed: 7 + P.i });
      if (c.rough) pp.forEach((p, k) => { const lines = sketchPaper(p.el, c.rough, c.T, 31 + k); tl.fromTo(lines, { draw: 0 }, { draw: 1, duration: 0.8, ease: 'power2.inOut' }, t0 + 0.1 + p.depth * 0.25); });
      // the problem, shown: handwritten notes stuck on the piles, one after another
      if (notes.length) stickNotes(c, pp, notes, t0 + 0.45);
      for (const p of pp) {
        // crisp paper, near and far, never a grey haze
        const blur = p.depth * 1.4, sc0 = 0.86 + (1 - p.depth) * 0.16;
        tl.fromTo(p.el, { opacity: 0, y: 40 * p.dir, rotate: p.rot - 4 * p.dir, scale: sc0, blur: blur + 4 }, { opacity: 0.82 + (1 - p.depth) * 0.18, y: 0, rotate: p.rot, scale: sc0, blur, duration: 1.0, ease: 'expo.out' }, t0 + p.depth * 0.25);
        tl.to(p.el, { y: -p.drift * p.dir, rotate: p.rot + 2 * p.dir, duration: Math.max(0.5, P.dur - 1.15), ease: 'none' }, t0 + 1.15 + p.depth * 0.35);
      }
    }
    if (Array.isArray(s.objects) && s.objects.length) placeObjects(c, s.objects, t0, t1);
    if (lines) {
      // one line after another in the same place, the last one in the accent
      let t = t0 + 0.12;
      const per = (P.dur - 0.5) / lines.length;
      lines.forEach((ln, i) => {
        const B = textBlock(sc.hud, { text: i === lines.length - 1 && !/\*/.test(ln) ? `*${ln}*` : ln, size, width: W * 0.8 });
        B.el.style.left = `${W * 0.1}px`;
        B.el.style.top = `${H / 2 - size * 0.6}px`;
        const end = enterWords(tl, B.words, t, i % 2 ? 'line' : style);
        // gone before the next line arrives: two lines in one place never overlap
        if (i < lines.length - 1) exitWords(tl, B.words, Math.min(Math.max(end + readTime(ln) * 0.6, t + per - 0.22), t + per - 0.32));
        else holdOrLeave(c, B.words, t1);
        t += per;
      });
      return;
    }
    // beside a pile of questions the line is set large on the left, the pile on the right: one composition
    const B = pile
      ? textBlock(sc.hud, { text: s.text || '', kicker: s.kicker, sub: s.sub, size: Math.round(size * 1.16), width: W * 0.5, align: 'left' })
      : textBlock(sc.hud, { text: s.text || '', kicker: s.kicker, sub: s.sub, size, width: W * 0.8 });
    B.el.style.left = `${W * (pile ? 0.075 : 0.1)}px`;
    // centred on the frame's optical centre, slightly above the middle
    const blockH = B.el.offsetHeight;
    B.el.style.top = `${H * (pile ? 0.5 : 0.47) - blockH / 2}px`;
    let t = t0 + (P.i === 0 ? 0.02 : 0.1);
    if (B.kicker) { tl.fromTo(B.kicker, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, t); t += 0.18; }
    const landed = enterWords(tl, B.words, t, style);
    if (B.sub) tl.fromTo(B.sub, { opacity: 0, y: 8, blur: 4 }, { opacity: 1, y: 0, blur: 0, duration: 0.55, ease: 'power3.out' }, landed - 0.1);
    // a line alone on the frame is never frozen: the camera leans in on it the whole time it holds
    if (!pile) { B.el.style.transformOrigin = '50% 50%'; tl.fromTo(B.el, { scale: 1 }, { scale: 1.045, duration: P.dur, ease: 'sine.inOut' }, t0); }
    if (landed + 0.4 > t1) c.notes?.push(`Scene ${P.i + 1}: the line needs ${(landed + 0.4 - t0).toFixed(1)} s to land and be read.`);
    holdOrLeave(c, [B.kicker, ...B.words, B.sub].filter(Boolean), t1);
  },

  reveal(c) {
    const { tl, W, H, s, P, sc, G, brand } = c;
    const t0 = P.start;
    const devs = Object.values(G.devices);
    const vertical = H > W;
    // the brand above, the devices rising into place under it
    const size = Math.round(Math.min(H * 0.072, W * 0.06) * (c.ST.textScale === 1 ? 1 : 0.8));
    const L = lockup(sc.hud, brand, { size, tagline: s.tagline || s.sub || s.text || null });
    L.el.style.top = `${vertical ? H * 0.08 : H * 0.075}px`;
    if (s.kicker) {
      const k = h('div', 'mk-kicker', s.kicker);
      k.style.cssText += 'text-align:center;margin-bottom:14px';
      L.el.prepend(k);
      tl.fromTo(k, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, t0);
    }
    if (c.rough) sketchMark(L.mark, c.rough, c.T, 5);
    performLockup(tl, L, t0 - 0.12, c.ST.entrance || 'blur');
    // every device's figures start together, so the same figure always reads the same on both
    // the figures build through the whole reveal and land, exact, as the camera reaches the product
    const introAt = t0 + 0.25;
    const span = Math.max(1.2, (c.isLastInGroup ? P.start + P.dur - 0.3 : P.start + P.dur + 0.55) - introAt);
    const tilt = c.ST.tilt;
    devs.forEach((d, i) => {
      const at = t0 - 0.06 + i * 0.16;
      const z = d.spot?.z || 0;
      // a pair turned toward each other, so each reads as an object with sides, never a flat cut-out
      const rest = devs.length > 1 ? (d.kind === 'phone' ? -16 : 13) * tilt : 0;
      // real hardware enters turning toward the viewer from well round, so its side and edges show as
      // it comes; drawn devices turn only a little (a cut-out seen edge-on reads as paper)
      const from = c.real ? (d.kind === 'phone' ? -46 : 30) * tilt : (i % 2 ? -9 : 7) * tilt * 1.6;
      if (c.real) {
        // out of the depth of the stage, turning toward the viewer; seen whole at once (never a ghost)
        tl.fromTo(d.el, { y: H * 0.12, z: z - 700, rotateX: 10 * tilt, rotateY: from }, { y: 0, z, rotateX: 0, rotateY: rest, duration: 2.1, ease: 'power2.out' }, at);
        tl.fromTo(d.el, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power1.out' }, at);
      } else tl.fromTo(d.el, { y: H * 0.3, z, rotateX: 14 * tilt, rotateY: from, opacity: 0 }, { y: 0, z, rotateX: 0, rotateY: rest, opacity: 1, duration: 1.5, ease: c.ST.bounce ? 'back.out(1.5)' : 'power3.out' }, at);
      const drawn = c.sketch?.devices.find((x) => x.el === d.el);
      if (drawn) tl.fromTo(drawn.strokes, { draw: 0 }, { draw: 1, duration: 1.0, ease: 'power2.inOut' }, at + 0.05);
      tl.fromTo(d.shadow, { opacity: 0, scaleX: 0.6 }, { opacity: 1, scaleX: 1, duration: 1.2, ease: 'power2.out' }, at + 0.25);
      if (d.sweep) tl.fromTo(d.sweep, { xPercent: -120 }, { xPercent: 330, duration: 1.1, ease: 'power2.inOut' }, at + 0.55);
      // the screens rise in finished: every figure exact, the chart drawn, the records in place (reviewers
      // punish zeros, loading bars and counts in a hero shot, and two devices that disagree)
      if (d.current && !d.current.introduced) d.current.intro(tl, introAt, { span, count: false, draw: false, rows: false });
      for (const scr of Object.values(d.layers)) scr.introduced = true;
    });
    // the camera drifts the whole time, so no two moments of the reveal are the same picture
    if (c.isFirstInGroup && G.world) {
      const from = t0 - 0.06, until = c.isLastInGroup ? P.start + P.dur : P.start + P.dur - 0.14;
      const pitch = c.ST.pitch;
      // from a wider, lower, turned view to the two-shot, the whole time: 2.6 s and 3.6 s are different pictures
      tl.fromTo(G.world, { scale: G.cam.scale * (pitch ? 0.84 : 0.86), y: (G.cam.y || 0) + H * 0.04, rotateY: 9 * tilt, rotateX: 4 * tilt + pitch * 1.4 }, { scale: G.cam.scale * (c.real ? 1 : 1.03), y: (G.cam.y || 0) + (c.real ? H * 0.012 : 0), rotateY: 0, rotateX: pitch, duration: Math.max(0.6, until - from), ease: 'sine.inOut' }, from);
    }
    // a short punch on the brand's arrival
    c.cue?.(t0 + 0.05, 'whoosh');
    // the lockup gives way when the next scene moves in on the product
    const keepNext = !c.isLastInGroup;
    if (keepNext) {
      const t1 = P.start + P.dur;
      tl.to(L.el, { opacity: 0, y: -24, blur: 6, duration: 0.4, ease: 'power2.in' }, t1 - 0.25);
    } else holdOrLeave(c, [L.el], P.start + P.dur);
  },

  screen(c) {
    const { tl, W, H, s, P, G } = c;
    const t0 = P.start, t1 = P.start + P.dur;
    const kind = pickDevice(c);
    const dev = G.devices[kind];
    if (!dev) return RECIPES.statement(c);
    const name = s.screen || dev.current?.name;
    const scr = c.ensureScreen(dev, name);
    const fromPage = s.__opens ? dev.layers[s.__opens.from] : null;
    if (!fromPage) showLayer(tl, dev, scr, t0, 'cut');
    if (c.isFirstInGroup) entrance(tl, G, dev, t0, H, c);
    // the camera: frame the device, or the part asked for, and hold there while the screen acts
    const caption = s.text || s.kicker;
    const card = null;
    const side = s.side || 'left';
    const room = caption && !s.focus ? (side === 'left' ? 0.17 : -0.17) * W : 0;
    // a dashboard on a big screen is read by a pointer: a figure, then the chart, point by point. A focus
    // on its figures is then the reading's order, not a crop: the whole screen stays in frame
    const chart = scr.parts.charts.find((x) => x.pts && x.pts.length > 2 && x.cross);
    const reads = dev.kind !== 'phone' && !!chart && !caption && (!s.focus || /^(stats|chart)$/i.test(String(s.focus)));
    const focus = reads ? null : s.focus;
    // a dashboard that is read opens on the whole device, stand and all: the reading then moves in
    const target = card && !focus ? cardShot(c, dev, G) : focus ? partRect(scr, dev, focus, c) : reads ? worldRect(dev.inner || dev.screen, c.stage, W, H) : deviceRect(dev, c);
    const fill = s.zoom ? Math.min(0.95, 0.5 * s.zoom) : focus ? 0.62 : caption ? 0.62 : 0.86;
    const fr = card && !focus ? frameFor(target, W, H, { fill: caption ? 0.64 : 0.78, at: [0, caption ? H * 0.13 : 0] }) : frameFor(target, W, H, { fill, at: [room, focus ? 0 : H * 0.015] });
    const move = Math.min((reads ? 0.9 : 1.2) * c.ST.pace, P.dur * 0.45);
    const camAt = t0 - (c.isFirstInGroup ? 0 : 0.12);
    tl.to(G.world, { x: fr.x, y: fr.y, scale: fr.scale, rotateX: c.ST.pitch * 0.5, rotateY: 0, duration: move, ease: c.ST.pace > 1 ? 'sine.inOut' : 'power2.inOut' }, camAt);
    if (kind !== 'phone') tl.to(dev.el, { rotateY: 11 * c.ST.tilt, rotateX: 2 * c.ST.tilt, duration: move + 0.4, ease: 'power2.inOut' }, camAt);
    blurOthers(tl, G, dev, camAt, move, true);
    if (!c.isFirstInGroup) c.cue?.(camAt, 'whoosh');
    // the screen performs once the camera has nearly landed
    const live = camAt + move * 0.55;
    let acted = live;
    let lead = null;
    if (fromPage) {
      // the pointer opens the dashboard from the page the reveal showed; its figures count up on arrival
      lead = openPage(c, dev, fromPage, scr, s.__opens.nav, camAt + 0.08);
      acted = scr.intro(tl, lead.at + 0.06, { pace: 0.62 });
      scr.introduced = true;
    }
    const counted = !fromPage && s.count !== false && !scr.introduced;
    if (counted) { acted = scr.intro(tl, c.isFirstInGroup ? live : t0 + 0.05); scr.introduced = true; }
    const readAt = lead ? lead.at + 0.62 : counted ? acted - 0.25 : live + 0.05;
    if (reads && t1 - readAt >= (lead ? 1.2 : 1.6)) acted = readDashboard(c, dev, scr, chart, fr, readAt, t1, lead || {});
    else if (!counted && !lead) acted = scr.spotlight(tl, live + 0.15, t1 - 0.3);
    // with time to spare, the camera punches in on the part that matters and holds there
    if (!reads && !s.focus && !caption && t1 - acted >= 1.1) {
      const part = scr.el.querySelector('.main') || scr.el.querySelector('.body');
      if (part) {
        const fr2 = frameFor(worldRect(part, c.stage, W, H), W, H, { fill: 0.94 });
        tl.to(G.world, { x: fr2.x, y: fr2.y, scale: fr2.scale, duration: 1.4, ease: 'sine.inOut' }, Math.max(live + 0.9, acted - 0.6));
      }
    }
    if (caption) captionBlock(c, H > W ? 'top' : side === 'left' ? 'left' : 'right', t0 + 0.25, t1);
  },

  flow(c) {
    const { tl, W, H, s, P, G } = c;
    const t0 = P.start, t1 = P.start + P.dur;
    const kind = pickDevice(c) || 'phone';
    const dev = G.devices[kind];
    if (!dev) return RECIPES.statement(c);
    const steps = Array.isArray(s.steps) ? s.steps : [];
    const firstName = s.screen || (typeof steps[0] === 'string' ? steps[0] : dev.current?.name);
    const first = c.ensureScreen(dev, firstName);
    showLayer(tl, dev, first, t0, 'cut');
    if (c.isFirstInGroup) entrance(tl, G, dev, t0, H, c);
    const caption = s.text || s.kicker;
    // (the counter card stands well along the counter: a phone close-up leaves it whole, out of the shot)
    const card = null;
    const tall = H > W;
    // a two-line caption on a wide frame splits around a phone held in the middle: the action on the
    // left, the payoff on the right as it lands, the words framing what the hand does
    // (reviewers read a line split around the phone as broken: stacked beside it is the default)
    const split = !tall && kind === 'phone' && Array.isArray(s.text) && s.text.length === 2 && s.side === 'split';
    const side = tall ? 'top' : split ? 'split' : s.side || (caption ? 'left' : 'center');
    const at = side === 'left' ? 0.15 * W : side === 'right' ? -0.15 * W : 0;
    // split: while only the first line is up the phone stands right of centre, beside it, so the frame
    // is never half empty; the payoff makes the room for itself when it lands (below)
    const frameOpts = tall ? { fill: caption ? 0.66 : 0.8, at: [0, caption ? H * 0.09 : 0] } : { fill: kind === 'phone' ? 0.86 : 0.66, at: [split ? W * 0.1 : at, H * 0.005] };
    const shot = card ? cardShot(c, dev, G) : deviceRect(dev, c);
    const fr = frameFor(shot, W, H, card ? { ...frameOpts, fill: caption ? 0.64 : 0.78, at: [0, caption ? H * 0.13 : 0] } : frameOpts);
    // the move to this device starts just before the cut, so the scene's own time goes to the product acting
    const move = 0.85 * Math.min(1.25, c.ST.pace);
    const camAt = t0 - (c.isFirstInGroup ? 0 : 0.4);
    tl.to(G.world, { x: fr.x, y: fr.y, scale: fr.scale, rotateX: c.ST.pitch * 0.6, rotateY: 0, duration: move, ease: c.ST.pace > 1 ? 'sine.inOut' : 'power2.inOut' }, camAt);
    // a phone held at an angle, facing the words, that keeps turning a little while it is used: never a flat cut-out
    // real hardware turns further and stays turned, so its metal side reads (a drawn phone turns a little:
    // seen edge-on a cut-out reads as paper)
    const realK = c.real && kind === 'phone' ? 1.4 : 1;
    const turn = (kind !== 'phone' ? (side === 'right' ? 5 : -5) : side === 'left' ? -18 : side === 'right' ? 18 : -15) * c.ST.tilt * realK;
    tl.to(dev.el, { rotateY: turn, rotateX: (kind === 'phone' ? 3.5 : 2) * c.ST.tilt, duration: move + 0.3, ease: 'power2.inOut' }, camAt);
    tl.to(dev.el, { rotateY: turn * (c.real ? 0.8 : 0.55), rotateX: 1.5 * c.ST.tilt, duration: Math.max(0.5, t1 - (camAt + move + 0.3)), ease: 'sine.inOut' }, camAt + move + 0.3);
    if (dev.sweep) tl.fromTo(dev.sweep, { xPercent: -120 }, { xPercent: 330, duration: 1.0, ease: 'power2.inOut' }, camAt + move * 0.6);
    blurOthers(tl, G, dev, camAt, move, true);
    if (!c.isFirstInGroup) c.cue?.(camAt, 'whoosh');
    const captionSide = side === 'right' ? 'right' : side === 'top' ? 'top' : side === 'split' ? 'split' : 'left';
    let resultAt = null, firstAt = null;
    // the steps: the finger arrives once the camera has landed and the phone is sharp; each step waits
    // for the screen before it to settle and be read; the last screen keeps time to be read
    let cur = first;
    let t = camAt + move - 0.1;
    const acts = steps.filter((x, i) => !(i === 0 && typeof x === 'string'));
    const dot = touchDot(dev);
    const isCursor = dot.className === 'mk-cursor';
    const LEAD0 = isCursor ? 0.55 : 0.34, CHANGE0 = 0.45, WORK0 = 0.4;
    let LEAD = LEAD0, CHANGE = CHANGE0, WORK = WORK0;
    if (!isCursor && H > W) dot.style.cssText += 'width:58px;height:58px;margin:-29px 0 0 -29px';
    const working = (st) => !!((st.then || st.screen) && c.screensSpec[st.then || st.screen]?.success);
    const cost = (st, k = 1) => (typeof st === 'string' ? CHANGE0 * k : st.scan ? 1.25 + CHANGE0 * k : st.tap ? (LEAD0 + 0.08 + (st.then || st.screen ? CHANGE0 : 0.2) + (working(st) ? WORK0 : 0)) * k : st.type ? Math.max(0.5, String(st.type.text ?? st.type).length / 16) * k : st.toast ? 0.55 : st.scroll ? 0.6 : +st.wait || 0);
    const endsOnResult = acts.length && (() => { const L = acts[acts.length - 1]; const n = typeof L === 'string' ? L : L.then || L.screen; return !!(n && c.screensSpec[n]?.success); })();
    const lastHold = endsOnResult ? 1.0 : 0.7;
    // when the steps cannot fit at their own pace, they start as the camera settles and every step after
    // the first quickens (to 60% at most): the first tap stays easy to see, and the result always lands
    // with time to be read
    let room = t1 - 0.22 - lastHold - t;
    const need = (k) => acts.reduce((a, st, i) => a + cost(st, i === 0 ? 1 : k), 0) + 0.15 * acts.length;
    if (need(1) > room) { const t2 = Math.max(camAt + move * 0.7, t - 0.3); room += t - t2; t = t2; }
    let quick = 1;
    if (need(1) > room && acts.length > 1) {
      const first = cost(acts[0]), rest = need(1) - first - 0.15 * acts.length;
      quick = Math.max(0.6, Math.min(1, (room - 0.15 * acts.length - first) / Math.max(0.01, rest)));
    }
    const fixed = acts.reduce((a, st, i) => a + cost(st, i === 0 ? 1 : quick), 0);
    const read = acts.length ? Math.min(0.9, Math.max(0.15, (t1 - 0.22 - lastHold - t - fixed) / acts.length)) : 0;
    let stepNo = 0;
    for (const st of acts) {
      const k = stepNo++ === 0 ? 1 : quick;
      LEAD = LEAD0 * k; CHANGE = CHANGE0 * k; WORK = WORK0 * k;
      if (typeof st === 'string') { const nx = c.ensureScreen(dev, st); showLayer(tl, dev, nx, t, 'push', cur); nx.intro(tl, t + 0.1, { count: !!nx.spec.stats && !nx.spec.success }); nx.introduced = true; cur = nx; c.cue?.(t, 'swish'); t += CHANGE + read; continue; }
      if (st.wait) { t += +st.wait; continue; }
      if (st.scan) {
        // the phone's camera reads the counter card: a viewfinder over the screen, the code framed and read,
        // its link offered, then the page it opens. The card's picture is the film's own printed card.
        const vf = h('div', 'mk-viewfinder');
        const shot = h('div', 'shot');
        const box = h('div', 'box');
        for (let k = 0; k < 4; k++) box.appendChild(h('i', `c c${k}`));
        const line = h('i', 'scanline');
        let host = '';
        try { host = new URL(String(c.spec.card?.url || '')).host.replace(/^www\./, ''); } catch { host = ''; }
        const chip = h('div', 'link');
        chip.append(h('b', '', host || String(st.scan)), h('span', '', 'Open'));
        vf.append(shot, box, line, chip);
        dev.screen.appendChild(vf);
        tl.set(vf, { opacity: 0 }, 0);
        tl.fromTo(vf, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power1.out' }, t);
        tl.fromTo(shot, { scale: 1.18, blur: 7 }, { scale: 1, blur: 0, duration: 0.7, ease: 'power2.out' }, t);
        tl.fromTo(box, { scale: 1.25, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(1.6)' }, t + 0.35);
        tl.fromTo(line, { yPercent: -40, opacity: 0 }, { yPercent: 340, opacity: 1, duration: 0.7, ease: 'sine.inOut' }, t + 0.3);
        tl.to(line, { opacity: 0, duration: 0.15 }, t + 1.0);
        tl.fromTo(chip, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }, t + 0.85);
        c.cue?.(t + 0.85, 'pop');
        // the phone leans toward the card while it reads it
        tl.to(dev.el, { rotateX: 9 * c.ST.tilt, duration: 0.5, ease: 'power2.out' }, t);
        tl.to(dev.el, { rotateX: 1.5 * c.ST.tilt, duration: 0.6, ease: 'power2.inOut' }, t + 1.2);
        const go = t + 1.25;
        const then = st.then || st.screen;
        if (then) {
          const nx = c.ensureScreen(dev, then);
          showLayer(tl, dev, nx, go, 'push', cur);
          nx.intro(tl, go + 0.1, { count: false });
          nx.introduced = true;
          cur = nx;
          if (firstAt == null) firstAt = go;
        }
        tl.to(vf, { opacity: 0, duration: 0.22, ease: 'power1.in' }, go);
        t = go + CHANGE + read;
        continue;
      }
      if (st.tap) {
        const hit = cur.find(st.tap);
        if (hit) {
          const box = boxIn(hit.el, dev);
          // a fingertip lands a little below the label's middle, so the word stays readable
          const px0 = box.x + box.w / 2 + (isCursor ? 0 : box.w * 0.18), py0 = box.y + box.h / 2 + (isCursor ? 0 : box.h * 0.12);
          const sx = px0 + 260, sy = py0 + 210;
          tl.set(dot, { left: `${isCursor ? sx : px0}px`, top: `${isCursor ? sy : py0}px` }, t);
          if (isCursor) {
            tl.fromTo(dot, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' }, t);
            tl.to(dot, { left: `${px0 - 8}px`, top: `${py0 - 6}px`, duration: 0.5, ease: 'power3.inOut' }, t);
          } else {
            tl.fromTo(dot, { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.18, ease: 'power3.out' }, t);
          }
          const press = t + LEAD;
          tl.to(dot, { scale: 0.82, duration: 0.09, ease: 'power2.out' }, press);
          tl.to(dot, { scale: 1, duration: 0.16, ease: 'power2.out' }, press + 0.09);
          if (hit.press) { tl.to(hit.press, { opacity: 0.16, duration: 0.08 }, press); tl.to(hit.press, { opacity: 0, duration: 0.2 }, press + 0.12); }
          tl.to(hit.el, { scale: 0.965, duration: 0.09, ease: 'power2.out' }, press);
          // a chip fills when chosen; stars fill one after another
          if (hit.kind === 'chip' && hit.fill) tl.fromTo(hit.fill, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: 'power2.out' }, press);
          if (hit.kind === 'rating' && hit.fills) hit.fills.forEach((f, k) => tl.fromTo(f, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.26, ease: 'back.out(2.2)' }, press + k * 0.07));
          tl.to(hit.el, { scale: 1, duration: 0.22, ease: 'power2.out' }, press + 0.09);
          tl.to(dot, { opacity: 0, duration: 0.16, ease: 'power1.in' }, press + 0.14);
          c.cue?.(press, 'click');
          if (hit.sw) { tl.to(hit.sw.querySelector('i'), { x: 20, duration: 0.25, ease: 'power3.out' }, press); }
          const then = st.then || st.screen;
          // a tap that leads to a confirmation shows the button working first
          let go = press + 0.08;
          if (then && working(st) && hit.spin) {
            tl.to(hit.body, { opacity: 0, duration: 0.1, ease: 'power1.out' }, press + 0.06);
            tl.fromTo(hit.spin, { opacity: 0, rotate: 0 }, { opacity: 1, rotate: 0, duration: 0.1 }, press + 0.06);
            tl.fromTo(hit.spin, { rotate: 0 }, { rotate: 300, duration: WORK + 0.05, ease: 'none' }, press + 0.06);
            go = press + 0.06 + WORK;
          }
          if (then) {
            const nx = c.ensureScreen(dev, then);
            // the click causes the next screen on its rebound frame
            const titles = (scr) => JSON.stringify((scr.spec.list?.rows || scr.spec.list || []).map((r) => (Array.isArray(r) ? r[0] : r?.title ?? r)));
            const sameRows = !!(nx.spec.list && cur.spec.list && titles(nx) === titles(cur));
            const auto = sameRows ? 'state' : (nx.spec.success || nx.spec.form) && dev.kind === 'phone' ? 'sheet' : nx.spec.success ? 'fade' : 'push';
            showLayer(tl, dev, nx, go, st.transition || auto, cur);
            if (nx.spec.success) c.cue?.(go + 0.22, 'chime');
            nx.intro(tl, go + 0.04, { count: !!nx.spec.stats && !nx.spec.success && !sameRows, rows: !sameRows, settled: (st.transition || auto) === 'sheet' });
            if (sameRows) nx.el.querySelectorAll('.pill').forEach((pl, k) => tl.fromTo(pl, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' }, go + 0.08 + k * 0.08));
            nx.introduced = true;
            cur = nx;
            resultAt = go;
            if (firstAt == null) firstAt = go;
            t = go + CHANGE + read;
          } else t = press + 0.28 + read;
        } else { c.notes?.push(`Scene ${P.i + 1}: no "${st.tap}" to tap on the screen "${cur.name}".`); t += read; }
        continue;
      }
      if (st.type) {
        const o = typeof st.type === 'string' ? { text: st.type } : st.type;
        const field = (o.field && cur.find(o.field)) || cur.parts.find.find((x) => x.kind === 'field');
        if (field?.value) {
          const full = String(o.text ?? '');
          const k = { n: 0 };
          // typed at a person's pace; quicker with the other steps when the scene is short
          const dur = Math.max(0.5, full.length / 16) * (CHANGE / CHANGE0);
          tl.fromTo(k, { n: 0 }, { n: full.length, duration: dur, ease: 'none' }, t);
          const caret = h('span', 'caret');
          tl.live(t, t + dur + 0.45);
          const t0t = t;
          tl.onSeek((tt) => {
            if (tt < t0t) { field.value.textContent = ''; return; }
            const n = Math.floor(k.n);
            field.value.textContent = full.slice(0, n);
            if (tt < t0t + dur + 0.4 && Math.floor(tt * 2.4) % 2 === 0) field.value.appendChild(caret);
          });
          c.cue?.(t, 'typing');
          t += dur;
        }
        t += read;
        continue;
      }
      if (st.toast) {
        const toast = h('div', 'toast');
        const ic = h('span', 'mark');
        ic.style.cssText = 'width:38px;height:38px;border-radius:10px;font-size:17px';
        ic.textContent = (c.brand.name || '•')[0];
        const tx = h('div', '');
        tx.appendChild(h('div', '', st.toast)); tx.lastChild.style.cssText = 'font-weight:600;font-size:14px;white-space:normal';
        if (st.sub) { tx.appendChild(h('div', 'muted', st.sub)); tx.lastChild.style.fontSize = '13px'; }
        toast.append(ic, tx);
        cur.el.appendChild(toast);
        tl.fromTo(toast, { y: -120, opacity: 0 }, { y: 0, opacity: 1, duration: 0.55, ease: 'back.out(1.2)' }, t);
        c.cue?.(t, 'pop');
        t += 0.55 + read;
        continue;
      }
      if (st.scroll) {
        const body = cur.el.querySelector('.body') || cur.el;
        tl.to(body, { y: -Math.abs(+st.scroll || 200), duration: 0.6, ease: 'power3.inOut' }, t);
        t += 0.6 + read;
      }
    }
    // the payoff lands with the result it names, never before it (a line such as "Payment received." must
    // not appear while the invoice is still being written)
    if (caption) captionBlock(c, captionSide, t0 - 0.1, t1, resultAt);
    // the result is never a still picture: while it holds, the camera leans in on it
    // split: the same move glides the phone to the middle as the payoff lands on the right
    const landAt = resultAt ?? (split ? t1 - 1.2 : null);
    const pushAt = landAt != null ? (split ? landAt - 0.4 : landAt + 0.45) : null;
    const pushEnd = c.isLastInGroup ? t1 : t1 - 0.45;
    if (pushAt != null && pushEnd - pushAt >= 0.7) {
      const fr2 = card ? { scale: fr.scale * 1.06, x: fr.x * 1.06, y: fr.y * 1.06 } : frameFor(deviceRect(dev, c), W, H, { ...frameOpts, at: split ? [0, frameOpts.at[1]] : frameOpts.at, fill: frameOpts.fill * 1.13 });
      tl.to(G.world, { x: fr2.x, y: fr2.y, scale: fr2.scale, duration: pushEnd - pushAt, ease: 'sine.inOut' }, pushAt);
    }
  },

  hero(c) {
    const { tl, W, H, s, P, G } = c;
    const t0 = P.start, t1 = P.start + P.dur;
    const kind = pickDevice(c) || 'phone';
    const dev = G.devices[kind];
    if (!dev) return RECIPES.statement(c);
    const name = s.screen || dev.current?.name;
    if (name) {
      const scr = c.ensureScreen(dev, name);
      showLayer(tl, dev, scr, t0, 'cut');
      // the screen is finished when it turns to face us: nothing loads in a hero shot
      if (!scr.introduced) { scr.intro(tl, t0, { count: false, draw: false, rows: false }); scr.introduced = true; }
    }
    const card = G.set?.stand && c.spec.card ? G.set.stand : null;
    const tall = H > W || !!card;
    const caption = s.text || s.kicker;
    const side = tall ? 'top' : s.side || (caption ? 'left' : 'center');
    const at = side === 'left' ? 0.16 * W : side === 'right' ? -0.16 * W : 0;
    let target = deviceRect(dev, c);
    if (card) {
      // the phone and the card on the counter beside it, as one picture
      const floor = G.set.floorCss;
      target = unionRect([worldRect(dev.inner || dev.screen, c.stage, W, H), { cx: card.x, cy: floor - card.h / 2, w: card.w, h: card.h }]);
    }
    const fr = frameFor(target, W, H, tall ? { fill: caption ? (card ? 0.66 : 0.6) : 0.78, at: [0, caption ? H * (card ? 0.15 : 0.1) : 0] } : { fill: 0.82, at: [at, H * 0.005] });
    // the camera: a slow push for the whole shot (or a move from the last scene's devices)
    if (c.isFirstInGroup) tl.fromTo(G.world, { x: fr.x * 0.93, y: fr.y * 0.93, scale: fr.scale * 0.93, rotateX: 0, rotateY: 0 }, { x: fr.x, y: fr.y, scale: fr.scale, duration: P.dur, ease: 'sine.out' }, t0);
    else tl.to(G.world, { x: fr.x, y: fr.y, scale: fr.scale, rotateX: 0, rotateY: 0, duration: 0.9, ease: 'power2.inOut' }, t0 - 0.4);
    blurOthers(tl, G, dev, t0 - 0.4, 0.9, true);
    // real hardware rises out of the depth of the stage and turns from its back to its face; a drawn
    // device only turns a little (seen from behind, a cut-out has nothing to show)
    const tilt = c.ST.tilt;
    const rest = (side === 'right' ? 16 : -16) * tilt;
    const turn = Math.min(2.1, P.dur * 0.62);
    const z = dev.spot?.z || 0;
    if (c.real) {
      tl.fromTo(dev.el, { y: H * 0.05, z: z - 420, rotateY: rest + 180, rotateX: 6 * tilt }, { y: 0, z, rotateY: rest, rotateX: 2 * tilt, duration: turn, ease: 'power3.inOut' }, t0);
      tl.fromTo(dev.el, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' }, t0);
      c.cue?.(t0 + turn * 0.45, 'whoosh');
    } else tl.fromTo(dev.el, { y: H * 0.3, rotateY: rest + 30, opacity: 0 }, { y: 0, rotateY: rest, opacity: 1, duration: 1.4, ease: 'power3.out' }, t0);
    tl.to(dev.el, { rotateY: rest * 0.65, duration: Math.max(0.5, t1 - t0 - turn), ease: 'sine.inOut' }, t0 + turn);
    if (dev.shadow) tl.fromTo(dev.shadow, { opacity: 0 }, { opacity: 1, duration: 0.8, ease: 'power2.out' }, t0 + turn * 0.5);
    if (caption) captionBlock(c, side === 'center' ? 'left' : side, t0 + turn * 0.55, t1);
  },

  stat(c) {
    const { tl, W, H, s, P, sc } = c;
    const t0 = P.start, t1 = P.start + P.dur;
    const size = Math.round(Math.min(H * 0.2, W * 0.15));
    const wrap = h('div', 'mk-text mk-center');
    wrap.style.cssText += `left:0;width:${W}px;top:${H * 0.5 - size * 0.75}px`;
    if (s.kicker) { const k = h('div', 'mk-kicker', s.kicker); k.style.marginBottom = '22px'; wrap.appendChild(k); tl.fromTo(k, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' }, t0 + 0.05); }
    const num = h('div', 'mk-line', String(s.value));
    num.style.cssText += `font-size:${size}px;font-weight:700;letter-spacing:-0.045em;font-variant-numeric:tabular-nums;line-height:1`;
    wrap.appendChild(num);
    const lab = h('div', 'mk-sub', s.label || '');
    lab.style.fontSize = `${Math.round(size * 0.2)}px`;
    lab.style.marginTop = `${Math.round(size * 0.18)}px`;
    wrap.appendChild(lab);
    sc.hud.appendChild(wrap);
    const fig = parseFigure(s.value);
    tl.fromTo(num, { opacity: 0, blur: 8, scale: 0.94 }, { opacity: 1, blur: 0, scale: 1, duration: 0.5, ease: 'expo.out' }, t0 + 0.1);
    // the count, read once a frame so a shutter never blends two frames' digits
    const fps = +c.spec.fps || 30, cd = Math.min(1.6, P.dur * 0.45), ce = parseEase('power3.out'), c0 = t0 + 0.12;
    tl.live(c0, c0 + cd);
    tl.onSeek((t) => { if (!fig) return; const u = (Math.floor(t * fps + 1e-6) / fps - c0) / cd; num.textContent = figureAt(fig, u <= 0 ? 0 : u >= 1 ? 1 : ce(u)); });
    tl.fromTo(lab, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, t0 + 0.6);
    c.cue?.(t0 + 0.12, 'riser');
    holdOrLeave(c, [wrap], t1);
  },

  endcard(c) {
    const { tl, W, H, s, P, sc, brand } = c;
    const t0 = P.start, t1 = P.start + P.dur;
    let t = t0 - 0.12;
    const size = Math.round((H > W ? W * 0.13 : Math.min(H * 0.12, W * 0.085)) * (c.ST.textScale === 1 ? 1 : 0.72));
    if (s.text) {
      const B = textBlock(sc.hud, { text: s.text, size: lineSize(W, H), width: W * 0.8 });
      B.el.style.left = `${W * 0.1}px`;
      B.el.style.top = `${H * 0.45 - B.el.offsetHeight / 2}px`;
      const landed = enterWords(tl, B.words, t, c.nextEntrance(s.entrance));
      const leave = Math.max(landed + readTime(s.text), t0 + P.dur * 0.42);
      exitWords(tl, B.words, leave);
      t = leave + 0.25;
    }
    const L = lockup(sc.hud, brand, { size, tagline: s.tagline || brand.tagline || null, bar: true });
    L.el.style.top = `${H * 0.5 - L.el.offsetHeight / 2}px`;
    if (c.rough) sketchMark(L.mark, c.rough, c.T, 9);
    const done = performLockup(tl, L, t, c.ST.entrance || 'blur');
    c.cue?.(t, 'impact');
    if (s.url || s.cta) {
      const u = h('div', 'mk-sub', s.url || s.cta);
      u.style.cssText += `text-align:center;margin-top:${Math.round(size * 0.3)}px;font-size:${Math.round(size * 0.26)}px;color:var(--accent);font-weight:600`;
      L.el.appendChild(u);
      tl.fromTo(u, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, done + 0.05);
    }
    if (done + 1.2 > t1) c.notes?.push(`Scene ${P.i + 1}: the end card holds ${(t1 - done).toFixed(1)} s after it lands; 1.5 s or more reads better.`);
  },

  html(c) {
    const { tl, s, P, sc, W, H } = c;
    const el = h('div', 'mk-custom');
    el.style.cssText = 'position:absolute;inset:0';
    sc.hud.appendChild(el);
    const src = c.custom?.[s.file];
    if (!src) { c.notes?.push(`Scene ${P.i + 1}: the custom scene "${s.file}" could not be read.`); return; }
    const tmp = document.createElement('div');
    tmp.innerHTML = src;
    const scripts = [...tmp.querySelectorAll('script')];
    scripts.forEach((x) => x.remove());
    el.append(...tmp.childNodes);
    for (const x of scripts) {
      // the scene's script gets the timeline, its start and length, its own element, the tokens and the kit's helpers
      const fn = new Function('tl', 'at', 'dur', 'el', 'T', 'MK', 'W', 'H', x.textContent);
      fn(tl, P.start, P.dur, el, c.T, c.MK, W, H);
    }
  },
};

function holdOrLeave(c, els, t1) {
  // the last group ends the film on its final frame; otherwise words leave just before the cut
  if (!c.nextGroup && c.isLastInGroup) return;
  exitWords(c.tl, els.filter(Boolean), t1 - 0.32, { each: 0.02, duration: 0.2 });
}

function pickDevice(c) {
  const { s, G, screensSpec } = c;
  if (s.device && G.devices[s.device]) return s.device;
  const on = s.screen && (screensSpec[s.screen]?.on || (screensSpec[s.screen]?.nav ? 'desktop' : null));
  if (on && G.devices[on]) return on;
  if (s.steps || s.scene === 'flow' || s.scene === 'demo') return G.devices.phone ? 'phone' : Object.keys(G.devices)[0];
  return Object.keys(G.devices).find((k) => k !== 'phone') || Object.keys(G.devices)[0];
}

function deviceRect(dev, c) {
  return worldRect(dev.screen, c.stage, c.W, c.H);
}
function partRect(scr, dev, focus, c) {
  const want = String(focus).toLowerCase();
  let el = null;
  if (want === 'stats') el = scr.el.querySelector('.stats') || scr.el.querySelector('.hero');
  else if (want === 'chart') el = scr.el.querySelector('.chart');
  else if (want === 'list') el = scr.el.querySelector('.list');
  else el = scr.find(focus)?.el;
  return el ? worldRect(el, c.stage, c.W, c.H) : deviceRect(dev, c);
}

function showLayer(tl, dev, scr, t, kind = 'cut', from = null) {
  // any screen that is not a sheet clears a sheet's scrim
  if (kind !== 'sheet' && dev.scrim) tl.to(dev.scrim, { opacity: 0, duration: 0.25, ease: 'power1.out' }, t);
  const L = scr.layer;
  const prev = from?.layer || null;
  if (prev === L) return;
  if (kind === 'cut' || !prev) {
    for (const other of Object.values(dev.layers)) if (other !== scr) tl.set(other.layer, { opacity: 0 }, t);
    tl.set(L, { opacity: 1, x: 0, y: 0, scale: 1 }, t);
    return;
  }
  const [sw, sh] = dev.native;
  if (kind === 'sheet') {
    // a card from the bottom, as tall as what it holds: the screen it came from stays in sight above it,
    // full size under a soft scrim (as an app shows a sheet); a sheet that follows a sheet takes its place
    const fromSheet = !!from?.sheet;
    const top = sheetTop(scr, sh);
    L.style.top = `${top}px`;
    L.style.borderRadius = '30px 30px 0 0';
    L.style.boxShadow = '0 -4px 22px rgba(0,0,0,0.08)';
    L.style.zIndex = String(fromSheet ? 7 : 6);
    L.classList.add('mk-sheet');
    scr.sheet = true;
    scr.sheetTopPx = top;
    tl.set(L, { opacity: 1 }, t);
    if (fromSheet) {
      // as an app does it: the sheet stays, its content turns into the result in place
      const dy = (from?.sheetTopPx ?? top) - top;
      tl.to(prev, { opacity: 0, duration: 0.1, ease: 'power1.in' }, t);
      tl.fromTo(L, { y: dy }, { y: 0, duration: 0.34, ease: 'power3.out' }, t);
      const body = scr.el.querySelector('.body') || scr.el;
      tl.fromTo(body, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' }, t + 0.06);
    } else {
      tl.fromTo(L, { y: sh - top + 40 }, { y: 0, duration: 0.5, ease: 'expo.out' }, t);
      // never a filter or a shrink on the screen behind (they read as a grey shadow): a scrim over it
      if (!dev.scrim) {
        const scrim = document.createElement('div');
        scrim.className = 'mk-scrim';
        dev.screen.appendChild(scrim);
        dev.scrim = scrim;
        tl.set(scrim, { opacity: 0 }, 0);
      }
      tl.to(dev.scrim, { opacity: 1, duration: 0.45, ease: 'power2.out' }, t);
    }
    return;
  }
  if (kind === 'fade') {
    tl.fromTo(L, { opacity: 0, scale: 1.04 }, { opacity: 1, scale: 1, duration: 0.42, ease: 'power3.out' }, t);
    tl.to(prev, { opacity: 0, duration: 0.3, ease: 'power1.in' }, t);
    return;
  }
  if (kind === 'state') {
    // the same screen in a new state: a short dissolve, nothing moves
    tl.fromTo(L, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power1.out' }, t);
    tl.set(prev, { opacity: 0 }, t + 0.22);
    return;
  }
  // push: the new screen arrives from the side and settles
  tl.set(L, { opacity: 1 }, t);
  tl.fromTo(L, { x: sw }, { x: 0, duration: 0.45, ease: 'expo.out' }, t);
  tl.to(prev, { x: -sw * 0.28, brightness: 0.92, duration: 0.45, ease: 'expo.out' }, t);
  tl.set(prev, { opacity: 0 }, t + 0.45);
}

function entrance(tl, G, dev, t, H, c) {
  const z = dev.spot?.z || 0;
  const ST = c?.ST || STYLES.clean;
  tl.fromTo(dev.el, { y: H * 0.5, z, rotateX: 16 * ST.tilt, opacity: 0 }, { y: 0, z, rotateX: 0, opacity: 1, duration: 1.1, ease: ST.bounce ? 'back.out(1.5)' : 'expo.out' }, t);
  tl.fromTo(dev.shadow, { opacity: 0 }, { opacity: 1, duration: 0.9, ease: 'power2.out' }, t + 0.25);
  const drawn = c?.sketch?.devices.find((x) => x.el === dev.el);
  if (drawn) tl.fromTo(drawn.strokes, { draw: 0 }, { draw: 1, duration: 1.0, ease: 'power2.inOut' }, t + 0.05);
}

/** Devices the camera is not on go soft, like a lens focused on the one that matters. */
function blurOthers(tl, G, dev, at, dur, on, { keep = false } = {}) {
  for (const other of Object.values(G.devices)) {
    // the device the camera goes to is sharp at once; the others soften over the move (or, kept, stay
    // in the shot behind it, out of focus, like a lens pulling focus from one to the other)
    if (other === dev) tl.to(other.el, { blur: 0, opacity: 1, duration: Math.min(0.35, dur), ease: 'power2.out' }, at);
    else tl.to(other.el, { blur: on ? (keep ? 18 : 12) : 0, opacity: on ? (keep ? 0.2 : 0) : 1, duration: dur, ease: 'power2.inOut' }, at);
  }
}

/**
 * Named objects around a line: above and below it (never across it), near ones larger and sharp, far
 * ones smaller and soft, each floating its own way. The clean and cinematic styles show the lit 3D
 * render, the toon and sketch styles the flat drawing.
 */
function placeObjects(c, names, t0, t1) {
  const { tl, W, H, sc } = c;
  const flat = c.style === 'toon' || c.style === 'sketch';
  const r = rng(29 + c.P.i);
  const list = names.slice(0, 6);
  const k0 = Math.min(W, H) / 1080;
  const tall = H > W;
  list.forEach((name, i) => {
    // alternate the arcs above and below the words, spread across each
    const top = i % 2 === 0, j = Math.floor(i / 2), m = Math.ceil(list.length / 2);
    const u = m === 1 ? 0.5 : j / (m - 1);
    const a = top ? -Math.PI + 0.55 + u * (Math.PI - 1.1) : 0.55 + (1 - u) * (Math.PI - 1.1);
    const rx = W * (tall ? 0.34 : 0.38), ry = H * (tall ? 0.3 : 0.34);
    const depth = r();
    const size = Math.round((140 + (1 - depth) * 120) * k0);
    const x = W / 2 + Math.cos(a) * rx + (r() - 0.5) * W * 0.05, y = H * 0.47 + Math.sin(a) * ry;
    const img = document.createElement('img');
    img.className = 'mk-object';
    img.src = flat ? `/mk-objects/flat/${name}.svg` : `/mk-objects/3d/${name}.webp`;
    img.alt = '';
    img.style.cssText = `position:absolute;left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;object-fit:contain`;
    img.dataset.allowOverflow = '';
    sc.hud.appendChild(img);
    const at = t0 + 0.12 + i * 0.08, blur = flat ? 0 : depth * 1.6;
    // vector drawings spring in by moving, not by growing: a scaled SVG is re-rastered differently
    // depending on the scale it was last drawn at, and every frame must draw the same on its own
    if (c.ST.bounce) tl.fromTo(img, { opacity: 0, y: 70, rotate: -14 }, { opacity: 1, y: 0, rotate: 0, duration: 0.55, ease: 'back.out(2)' }, at);
    else tl.fromTo(img, { opacity: 0, y: 46, scale: 0.9, blur: blur + 6 }, { opacity: 1, y: 0, scale: 1, blur, duration: 0.9, ease: 'expo.out' }, at);
    tl.to(img, { y: -12 - 18 * (1 - depth), rotate: (r() - 0.5) * 10, duration: Math.max(0.6, t1 - at - 0.9), ease: 'sine.inOut' }, at + 0.9);
  });
}

/** Documents far off in soft focus behind the words: a desk's worth of paper as atmosphere, not clutter. */
function softPapers(c, t0, t1, { piles = null } = {}) {
  const { tl, W, H, sc } = c;
  const pp = papers(sc.hud, W, H, { count: 4, seed: 41 + c.P.i, piles });
  pp.forEach((p, i) => {
    const sc0 = 1.15 + p.depth * 0.25, blur = c.real ? 1.2 + p.depth * 2.6 : 3 + p.depth * 4;
    const op = c.real ? 0.94 - p.depth * 0.18 : 0.5 - p.depth * 0.15;
    tl.fromTo(p.el, { opacity: 0, y: 30, rotate: p.rot - 3, scale: sc0, blur: blur + 6 }, { opacity: op, y: 0, rotate: p.rot, scale: sc0, blur, duration: 1.1, ease: 'expo.out' }, t0 + i * 0.06);
    tl.to(p.el, { y: -p.drift * 0.6 * p.dir, duration: Math.max(0.5, t1 - t0 - 1.1), ease: 'none' }, t0 + 1.1);
  });
}

/**
 * The questions pile up: cards slide in from the right one after another and stack, each new one in
 * front and the earlier ones pushed back, a little smaller and softer, the way unanswered things build up.
 */
function questionPile(c, notes, at, t1) {
  const { tl, W, H, sc } = c;
  const r = rng(61 + c.P.i);
  const k0 = Math.min(W, H) / 1080;
  const n = notes.length;
  const fs = Math.round((n <= 2 ? 50 : 40) * k0);
  const step = Math.min(0.2, Math.max(0.12, (t1 - at - 1.2) / Math.max(1, n)));
  const cards = notes.map((text, i) => {
    const card = h('div', 'mk-qcard pile');
    card.append(h('span', 'q', '?'), h('span', 't', String(text)));
    card.style.fontSize = `${fs}px`;
    card.dataset.allowOverflow = '';
    sc.hud.appendChild(card);
    // a column on the right, each card a little lower and further across than the one before
    const x = W * 0.615 + i * W * 0.034 + (r() - 0.5) * W * 0.02;
    const y = H * 0.5 + (i - (n - 1) / 2) * fs * 2.45;
    card.style.left = `${x}px`;
    card.style.top = `${y - card.offsetHeight / 2}px`;
    return { card, rot: (r() - 0.5) * 6 };
  });
  cards.forEach(({ card, rot }, i) => {
    const when = at + i * step;
    tl.fromTo(card, { opacity: 0, x: W * 0.1, rotate: rot + 4, blur: 5 }, { opacity: 1, x: 0, rotate: rot, blur: 0, duration: 0.5, ease: 'expo.out' }, when);
    // each later card pushes this one back
    for (let j = i + 1; j < n; j++) tl.to(card, { scale: 1 - 0.035 * (j - i), opacity: 1 - 0.14 * (j - i), duration: 0.45, ease: 'power2.out' }, at + j * step + 0.05);
    tl.to(card, { y: -10 - r() * 10, duration: Math.max(0.6, t1 - when - 0.6), ease: 'sine.inOut' }, when + 0.6);
    c.cue?.(when + 0.08, 'pop');
  });
}

/**
 * The questions a business run by hand keeps asking ("Who paid?", "Invoice #??"), as clean cards in the
 * product's own language, floating in depth above and below the line: near ones sharp, far ones soft.
 */
function questionCards(c, notes, at, t1) {
  const { tl, W, H, sc } = c;
  const r = rng(53 + c.P.i);
  const k0 = Math.min(W, H) / 1080;
  const tall = H > W;
  notes.forEach((text, i) => {
    const top = i % 2 === 0, j = Math.floor(i / 2), m = Math.ceil(notes.length / 2);
    const u = m === 1 ? 0.5 : j / (m - 1);
    const a = top ? -Math.PI + 0.75 + u * (Math.PI - 1.5) : 0.75 + (1 - u) * (Math.PI - 1.5);
    const depth = i === 0 ? 0.05 : r() * 0.8;
    const fs = Math.round((46 - depth * 12) * k0);
    const card = h('div', 'mk-qcard');
    const ic = h('span', 'q', '?');
    card.append(ic, h('span', 't', String(text)));
    card.style.fontSize = `${fs}px`;
    card.dataset.allowOverflow = '';
    sc.hud.appendChild(card);
    const rx = W * (tall ? 0.26 : 0.27), ry = H * (tall ? 0.24 : 0.27);
    const x = W / 2 + Math.cos(a) * rx + (r() - 0.5) * W * 0.06, y = H * 0.47 + Math.sin(a) * ry;
    card.style.left = `${x - card.offsetWidth / 2}px`;
    card.style.top = `${y - card.offsetHeight / 2}px`;
    const rot = (r() - 0.5) * 7, blur = depth * 2.2, when = at + i * 0.16;
    const st = c.ST || {};
    if (st.bounce) tl.fromTo(card, { opacity: 0, y: 60, rotate: rot - 10 }, { opacity: 1, y: 0, rotate: rot, duration: 0.55, ease: 'back.out(1.8)' }, when);
    else tl.fromTo(card, { opacity: 0, y: 34, rotate: rot, blur: blur + 8 }, { opacity: 1 - depth * 0.35, y: 0, rotate: rot, blur, duration: 0.85, ease: 'expo.out' }, when);
    tl.to(card, { y: -10 - 14 * (1 - depth), rotate: rot + (r() - 0.5) * 3, duration: Math.max(0.6, t1 - when - 0.85), ease: 'sine.inOut' }, when + 0.85);
    c.cue?.(when + 0.1, 'pop');
  });
}

/**
 * Handwritten notes stuck on the papers ("Who paid?"), each slapped down after the last: the problem
 * shown, not only said. Colours: a sticky-note yellow and a pale tint of the brand colour.
 */
function stickNotes(c, pp, notes, at) {
  const { tl, W, H, sc, T } = c;
  const r = rng(17);
  const k0 = Math.min(W, H) / 1080;
  const tints = ['#fff0a0', mixHex(T.accent, '#ffffff', 0.8), '#ffe1b8', '#fff0a0'];
  notes.forEach((text, i) => {
    const p = pp[(i * 2 + 1) % pp.length] || pp[0];
    const n = h('div', 'mk-note', String(text));
    const size = Math.round(150 * k0), fs = Math.round(size * (String(text).length > 10 ? 0.17 : 0.22));
    const left = parseFloat(p.el.style.left) + parseFloat(p.el.style.width) * (0.2 + r() * 0.4);
    const top = parseFloat(p.el.style.top) + parseFloat(p.el.style.height) * (0.18 + r() * 0.35);
    n.style.cssText += `left:${Math.min(W - size - 12, Math.max(12, left))}px;top:${Math.min(H - size - 12, Math.max(12, top))}px;width:${size}px;height:${size}px;font-size:${fs}px;background:${tints[i % tints.length]}`;
    n.dataset.allowOverflow = '';
    sc.hud.appendChild(n);
    const rot = (r() - 0.5) * 16, when = at + i * 0.22;
    tl.fromTo(n, { opacity: 0, scale: 1.35, rotate: rot - 8, y: -14 }, { opacity: 1, scale: 1, rotate: rot, y: 0, duration: 0.34, ease: 'power3.out' }, when);
    c.cue?.(when + 0.28, 'click');
  });
}

/**
 * A pointer opens another page of the app: it glides to the page's item in the sidebar and clicks, and
 * the new page replaces the old one (the sidebar stays). Returns { at: when the new page shows, cur, pt }.
 */
function openPage(c, dev, from, to, label, at) {
  const { tl } = c;
  const cur = touchDot(dev);
  cur.classList.add('small');
  const tipAt = [7.7, 4.5];
  const [sw, sh] = dev.native;
  const hit = from.find(label);
  const hb = hit ? boxIn(hit.el, dev) : { x: sw * 0.08, y: sh * 0.2, w: 160, h: 36 };
  const pt = [hb.x + Math.min(hb.w * 0.5, 70), hb.y + hb.h * 0.55];
  const start = [sw * 0.3, sh * 0.82];
  const tArrive = at + 0.42, tPress = tArrive + 0.08;
  const io = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; };
  tl.fromTo(cur, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' }, at);
  tl.live(at, tPress + 0.2);
  // set at every moment (before it starts, it waits where it begins; after, where it clicked), so any
  // frame draws the same whatever was drawn before it; a later reader of the page takes over from there
  tl.onSeek((t) => {
    const u = io((t - at) / (tArrive - at));
    cur.style.left = `${start[0] + (pt[0] - start[0]) * u - tipAt[0]}px`;
    cur.style.top = `${start[1] + (pt[1] - start[1]) * u - tipAt[1]}px`;
  });
  tl.to(cur, { scale: 0.86, duration: 0.07, ease: 'power2.out' }, tPress);
  tl.to(cur, { scale: 1, duration: 0.14, ease: 'power2.out' }, tPress + 0.07);
  if (hit) { tl.to(hit.el, { scale: 0.97, duration: 0.07 }, tPress); tl.to(hit.el, { scale: 1, duration: 0.16 }, tPress + 0.07); }
  c.cue?.(tPress, 'click');
  showLayer(tl, dev, to, tPress + 0.05, 'state', from);
  return { at: tPress + 0.05, cur, pt };
}

/**
 * A two-line caption split around a phone in the middle of the frame: the first line (and its kicker)
 * to its left, set flush right against it; the payoff to its right, flush left, landing with the result.
 */
function splitCaption(c, at, t1, payoffAt) {
  const { tl, W, H, s, sc } = c;
  const size = lineSize(W, H, (s.size || 1.06) * (c.ST?.textScale === 1 ? 1 : Math.min(1, (c.ST?.textScale ?? 1) * 1.25)));
  const entrance = s.entrance || c.ST?.entrance || 'mask';
  const A = textBlock(sc.hud, { text: s.text[0], kicker: s.kicker, size, width: W * 0.29, align: 'right' });
  A.el.style.left = `${W * 0.035}px`;
  A.el.style.top = `${H * 0.5 - A.el.offsetHeight / 2}px`;
  let t = at;
  if (A.kicker) { tl.fromTo(A.kicker, { opacity: 0, x: 12 }, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out' }, t); t += 0.16; }
  const landed = enterWords(tl, A.words, t, entrance);
  const B = textBlock(sc.hud, { text: s.text[1], size, width: W * 0.3, align: 'left' });
  B.el.style.left = `${W * 0.665}px`;
  // the payoff sits level with the first line's words, below its kicker
  const lineTop = parseFloat(A.el.style.top) + (A.kicker ? A.kicker.offsetHeight + parseFloat(A.kicker.style.marginBottom || '0') : 0);
  B.el.style.top = `${lineTop}px`;
  // a beat after the result, once the phone has moved over to make room for it
  const when = Math.max(landed + 0.3, (payoffAt ?? t1 - 1.2) + 0.2);
  enterWords(tl, B.words, when + 0.05, entrance);
  holdOrLeave(c, [A.kicker, ...A.words, ...B.words].filter(Boolean), t1);
}

/** Where a sheet's top edge sits so the sheet is as tall as its content (in the screen's own pixels). */
function sheetTop(scr, sh) {
  const el = scr.el;
  const own = el.querySelector('.status');
  if (own) own.style.display = 'none';
  const tabs = el.querySelector('.tabs');
  if (tabs) tabs.style.display = 'none';
  if (!el.querySelector('.grab')) el.prepend(h('i', 'grab'));
  const body = el.querySelector('.body');
  if (body) body.style.zoom = '';
  const bar = el.querySelector('.bar'), dock = el.querySelector('.dock'), grab = el.querySelector('.grab');
  const kids = body ? [...body.children].filter((k) => !k.classList.contains('toast')) : [];
  const content = kids.reduce((a, k) => a + k.offsetHeight, 0) + Math.max(0, kids.length - 1) * 14;
  const need = (grab ? grab.offsetHeight + 12 : 0) + (bar ? bar.offsetHeight : 0) + content + 22 + (dock ? dock.offsetHeight : 0);
  return Math.round(Math.max(54, Math.min(sh * 0.42, sh - need)));
}

/**
 * A pointer reads a dashboard: it comes to rest on the first figure (the card lifts), then follows the
 * chart from its first point to its last while a crosshair and a tooltip snap to each point, and the
 * camera eases in. The tooltip shows only values the description gave. Returns when it is done.
 */
function readDashboard(c, dev, scr, chart, fr, at, t1, { cur: given = null, pt = null } = {}) {
  const { tl, W, H, G } = c;
  const cur = given || touchDot(dev);
  cur.classList.add('small');
  const tipAt = [7.7, 4.5];   // where the arrow's point is inside the 36 px pointer
  const n = chart.pts.length;
  const box = boxIn(chart.svg, dev);
  const kx = box.w / chart.vb[0], ky = box.h / chart.vb[1];
  const xAt = (p) => { const i = Math.max(0, Math.min(n - 2, Math.floor(p))); return chart.pts[i][0] + (chart.pts[i + 1][0] - chart.pts[i][0]) * Math.min(1, p - i); };
  const onCurve = (p) => { const x = xAt(p); return [box.x + x * kx, box.y + chart.yAt(x) * ky - 14]; };
  const cards = scr.parts.cards.slice(0, 4);
  const card = cards[0] || null;
  const cb = card ? boxIn(card, dev) : null;
  // the beats, fitted to the time there is: a short rest on each figure, then the chart
  const span = t1 - 0.2 - at;
  const tIn = at, tCard = at + Math.min(0.45, span * 0.16);
  const per = cards.length ? Math.min(0.34, (span * 0.36) / cards.length) : 0;
  const tLeave = cb ? tCard + per * cards.length : tCard;
  const tStart = tLeave + Math.min(0.45, span * 0.17);
  const tEnd = Math.max(tStart + 0.6, t1 - 0.2 - Math.min(0.4, span * 0.15));
  const [sw, sh] = dev.native;
  const startPt = pt || [sw * 0.64, sh * 0.96];
  const cardPts = cards.map((cd) => { const b = boxIn(cd, dev); return [b.x + b.w * 0.6, b.y + b.h * 0.62]; });
  const cardPt = cardPts[0] || startPt;
  const lastCardPt = cardPts[cardPts.length - 1] || startPt;
  const firstPt = onCurve(0);
  const k = { p: 0 };
  tl.fromTo(k, { p: 0 }, { p: n - 1, duration: tEnd - tStart, ease: 'sine.inOut' }, tStart);
  const io = (x) => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; };
  const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const onCards = (t) => {
    // rests on each card for most of its share, gliding to the next for the rest
    const f = (t - tCard) / per, i = Math.min(cardPts.length - 1, Math.floor(f)), u = f - i;
    return i >= cardPts.length - 1 ? lastCardPt : u < 0.62 ? cardPts[i] : mix(cardPts[i], cardPts[i + 1], io((u - 0.62) / 0.38));
  };
  // from the last figure to the chart the pointer swings through the chart's own space, never across the list
  const cbx = boxIn(chart.card, dev);
  // first along the row of figures, then down into the chart: the list beside it is never crossed
  const via = [cbx.x + cbx.w * 0.35, lastCardPt[1]];
  const arc = (u) => { const v = 1 - u; return [v * v * lastCardPt[0] + 2 * v * u * via[0] + u * u * firstPt[0], v * v * lastCardPt[1] + 2 * v * u * via[1] + u * u * firstPt[1]]; };
  const pathAt = (t) => (t <= tCard ? mix(startPt, cardPt, io((t - tIn) / Math.max(0.01, tCard - tIn))) : t <= tLeave ? onCards(t) : t <= tStart ? arc(io((t - tLeave) / Math.max(0.01, tStart - tLeave))) : onCurve(k.p));
  if (!given) tl.fromTo(cur, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power1.out' }, tIn);
  tl.to(cur, { opacity: 0, duration: 0.2, ease: 'power1.in' }, t1 - 0.12);
  cards.forEach((cd, i) => {
    const on = tCard + i * per - 0.06, off = tCard + (i + 0.62) * per + (i === cards.length - 1 ? 0.12 : 0);
    const ring = scr.parts.rings[i];
    tl.to(cd, { y: -4, scale: 1.035, duration: 0.24, ease: 'power3.out' }, on);
    if (ring) tl.fromTo(ring, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power2.out' }, on);
    tl.to(cd, { y: 0, scale: 1, duration: 0.3, ease: 'power2.inOut' }, off);
    if (ring) tl.to(ring, { opacity: 0, duration: 0.24, ease: 'power2.in' }, off);
  });
  // the crosshair and a tooltip with the point's own label and value
  const like = scr.parts.figures.map((f) => f.fig).find((f) => f && f.prefix && /\S/.test(f.prefix)) || null;
  // values given in thousands (or lakhs) of a figure on the screen are written that way: ₹20.1k, never ₹20.1
  const sum = chart.values.reduce((a, v) => a + (+v || 0), 0);
  const scales = /** @type {[number, string][]} */ ([[1e3, 'k'], [1e5, 'L']]);
  const unitOf = like && sum > 0 ? scales.find(([m]) => Math.abs(sum * m - like.value) <= like.value * 0.01) : null;
  const text = (i) => {
    const lab = chart.labels?.[i];
    if (!chart.given) return lab != null ? String(lab) : '';
    const v = i === n - 1 && chart.spec.value ? String(chart.spec.value) : unitOf ? `${chart.spec.unit ?? like.prefix}${+(+chart.values[i]).toFixed(1)}${unitOf[1]}` : formatLike(chart.values[i], like, chart.spec.unit ?? null);
    return lab != null ? `${lab}  ${v}` : v;
  };
  const tip = h('div', 'tip hover num');
  chart.card.appendChild(tip);
  const shows = !!text(0);
  tl.fromTo(chart.cross.g, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' }, tStart - 0.04);
  if (shows) tl.fromTo(tip, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out' }, tStart);
  else tl.set(tip, { opacity: 0 }, 0);
  if (chart.tip) tl.to(chart.tip, { opacity: 0, duration: 0.15 }, tStart - 0.1);
  const cardW = chart.card.clientWidth;
  tl.live(tIn - 0.05, t1);
  tl.onSeek((t) => {
    if (t < tIn - 0.05) {
      // before it starts: where it will start (a pointer carried over from opening a page is placed by that)
      if (!given) { cur.style.left = `${startPt[0] - tipAt[0]}px`; cur.style.top = `${startPt[1] - tipAt[1]}px`; }
      return;
    }
    const [x, y] = pathAt(Math.min(t, t1));
    cur.style.left = `${x - tipAt[0]}px`;
    cur.style.top = `${y - tipAt[1]}px`;
    const i = Math.max(0, Math.min(n - 1, Math.round(k.p)));
    const [px, py] = chart.pts[i];
    for (const e of [chart.cross.line]) { e.setAttribute('x1', px); e.setAttribute('x2', px); }
    for (const e of [chart.cross.halo, chart.cross.ring]) { e.setAttribute('cx', px); e.setAttribute('cy', py); }
    if (shows) {
      tip.textContent = text(i);
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(8, Math.min(cardW - tw - 8, chart.origin[0] + px - tw / 2))}px`;
      tip.style.top = `${chart.origin[1] + py - 54}px`;
    }
  });
  // the camera: in on the row of figures while the pointer rests on each, so the numbers fill the frame,
  // then down to the chart while it is read. Both shots lie wholly inside the screen: a close-up, never a
  // crop of the device's edge.
  const scrRect = worldRect(dev.screen, c.stage, W, H);
  void scrRect; void keepInside; void fr; void unionRect;
  // the whole screen with its bezel, as large as the frame allows: every figure and the chart stay in view
  // and the device's own edges stay in the shot (a close-up of hardware, never a crop of its interface),
  // then a slow lean in while the chart is read
  const panel = worldRect(dev.screen, c.stage, W, H);
  const pad = { cx: panel.cx, cy: panel.cy, w: panel.w * 1.05, h: panel.h * 1.06 };
  const fP = frameFor(pad, W, H, { fill: 0.9, at: [0, H * 0.012] });
  // three different pictures, none cropping the interface: the device with its stand as the pointer
  // sets out, the whole panel as it reaches the figures, then a lean toward the chart as it reads it
  tl.to(G.world, { x: fP.x, y: fP.y, scale: fP.scale, duration: 0.55, ease: 'power2.inOut' }, tCard + 0.1);
  const cr = worldRect(chart.card, c.stage, W, H);
  const k2 = 1.06;
  const lean = { cx: pad.cx + (cr.cx - pad.cx) * 0.35, cy: pad.cy };
  // never past the panel's own edge on the far side: the bezel stays in the shot
  const sL = fP.scale * k2, halfW = W / (2 * sL);
  lean.cx = Math.max(pad.cx - pad.w / 2 + halfW * 0.98, Math.min(pad.cx + pad.w / 2 - halfW * 0.98, lean.cx));
  tl.to(G.world, { x: +(-sL * lean.cx).toFixed(2), y: +(H * 0.012 - sL * lean.cy).toFixed(2), scale: +sL.toFixed(4), duration: Math.max(0.8, t1 - tLeave), ease: 'sine.inOut' }, tLeave);
  // the screen keeps turning toward the viewer while it is read: a slow orbit, never a flat plate
  tl.to(dev.el, { rotateY: 8 * c.ST.tilt, rotateX: 1 * c.ST.tilt, duration: Math.max(0.8, t1 - tLeave), ease: 'sine.inOut' }, tLeave);
  return tEnd + 0.2;
}

function captionBlock(c, side, at, t1, payoffAt = null) {
  const { tl, W, H, s, sc } = c;
  if (side === 'split') return splitCaption(c, at, t1, payoffAt);
  const size = lineSize(W, H, (s.size || 1.24) * (c.ST?.textScale === 1 ? 1 : Math.min(1, (c.ST?.textScale ?? 1) * 1.25)));
  const top = side === 'top';
  const lines = Array.isArray(s.text) ? s.text : [s.text || ''];
  // the two lines are the story; an eyebrow above them reads as a landing-page template
  const B = textBlock(sc.hud, { text: lines[0], kicker: lines[1] ? '' : s.kicker, sub: s.sub, size: top ? Math.round(size * 1.05) : size, width: top ? W * 0.86 : W * 0.4, align: top ? 'center' : 'left' });
  // beside the device, not at the frame's far edge: the words and the phone read as one composition
  const x = top ? W * 0.07 : side === 'left' ? W * 0.125 : W * 0.53;
  B.el.style.left = `${x}px`;
  B.el.style.top = top ? `${H * 0.085}px` : `${H * 0.5 - B.el.offsetHeight / 2}px`;
  let t = at;
  if (B.kicker) { tl.fromTo(B.kicker, { opacity: 0, x: -12 }, { opacity: 1, x: 0, duration: 0.5, ease: 'power3.out' }, t); t += 0.16; }
  const landed = enterWords(tl, B.words, t, s.entrance || c.ST?.entrance || 'mask');
  if (B.sub) tl.fromTo(B.sub, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }, landed - 0.05);
  const all = [B.kicker, ...B.words, B.sub].filter(Boolean);
  if (lines[1]) {
    // the payoff: the first line steps back as the second lands, beside the result
    const B2 = textBlock(sc.hud, { text: lines[1], size: top ? Math.round(size * 1.05) : size, width: top ? W * 0.86 : W * 0.4, align: top ? 'center' : 'left' });
    B2.el.style.left = B.el.style.left;
    B2.el.style.top = `${parseFloat(B.el.style.top) + B.el.offsetHeight + size * 0.18}px`;
    if (!top) B.el.style.top = `${parseFloat(B.el.style.top) - (B2.el.offsetHeight + size * 0.18) / 2}px`, B2.el.style.top = `${parseFloat(B.el.style.top) + B.el.offsetHeight + size * 0.18}px`;
    const when = Math.max(landed + 0.3, payoffAt ?? t1 - 1.2);
    tl.to(B.words, { opacity: 0.32, duration: 0.35, ease: 'power2.out' }, when);
    const e2 = s.entrance || c.ST?.entrance || 'mask';
    enterWords(tl, B2.words, when + 0.05, e2 === 'mask' ? 'lift' : e2);
    all.push(...B2.words);
  }
  holdOrLeave(c, all, t1);
}
