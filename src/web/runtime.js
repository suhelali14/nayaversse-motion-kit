// The seekable timeline: every property on screen is a function of time, nothing else.
//
// The method names follow the timeline API most people and AI assistants already know
// (to, from, fromTo, set, call, add, stagger, named eases such as "power3.out"), so a custom
// scene needs no new vocabulary. It is written from scratch: no animation library is loaded.
//
// A timeline is registered as window.__timelines[id] with play, pause, paused, seek, time,
// duration, totalTime, progress, add and set, the surface HyperFrames' runtime drives, so a film
// compiled by the kit also plays in tools that read that open HTML video format.
//
// Semantics, chosen for video: a tween's start value is the property's value just before the tween
// begins (computed from the tweens before it, never from the last rendered frame), and a `from`
// tween shows its start value until it begins. seek(t) can be called in any order and gives the
// same picture every time.

// ---------------------------------------------------------------------------------------------
// Easing

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const inOut = (fIn) => (x) => (x < 0.5 ? fIn(x * 2) / 2 : 1 - fIn((1 - x) * 2) / 2);
const outOf = (fIn) => (x) => 1 - fIn(1 - x);
const family = (fIn) => ({ in: fIn, out: outOf(fIn), inOut: inOut(fIn) });

function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const e = X(t) - x, d = dX(t); if (Math.abs(e) < 1e-6) return Y(t); if (Math.abs(d) < 1e-6) break; t -= e / d; }
    let lo = 0, hi = 1; t = x;
    for (let i = 0; i < 40; i++) { const v = X(t); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return Y(t);
  };
}

/** A damped spring from 0 to 1 over the tween, settled by its end. bounce 0 = no overshoot. */
function springEase(bounce = 0.15) {
  const z = Math.max(0.05, 1 - bounce * 1.6); // damping ratio
  const w = 9.5 / Math.max(0.25, z); // reaches rest near x = 1
  const step = (x) => {
    if (z >= 1) return 1 - Math.exp(-w * x) * (1 + w * x);
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + ((z * w) / wd) * Math.sin(wd * x));
  };
  const end = step(1);
  return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : step(x) / end);
}

const BASE = {
  linear: { in: (x) => x, out: (x) => x, inOut: (x) => x },
  power1: family((x) => x * x),
  power2: family((x) => x * x * x),
  power3: family((x) => x * x * x * x),
  power4: family((x) => x * x * x * x * x),
  sine: family((x) => 1 - Math.cos((x * Math.PI) / 2)),
  expo: family((x) => (x === 0 ? 0 : Math.pow(2, 10 * x - 10))),
  circ: family((x) => 1 - Math.sqrt(1 - x * x)),
};
BASE.none = BASE.linear;
BASE.quad = BASE.power1; BASE.cubic = BASE.power2; BASE.quart = BASE.power3; BASE.quint = BASE.power4;

const NAMED_CURVES = {
  smooth: cubicBezier(0.4, 0, 0.2, 1), // general purpose
  emphasized: cubicBezier(0.2, 0, 0, 1), // a confident arrival
  gentle: cubicBezier(0.45, 0.05, 0.25, 1), // camera moves
  snappy: cubicBezier(0.3, 0.9, 0.2, 1), // UI responses
  anticipate: cubicBezier(0.6, -0.28, 0.74, 0.05),
};

function backIn(s = 1.70158) { return (x) => x * x * ((s + 1) * x - s); }
function elasticIn(a = 1, p = 0.3) {
  return (x) => {
    if (x === 0 || x === 1) return x;
    const amp = Math.max(1, a), s = (p / (2 * Math.PI)) * Math.asin(1 / amp);
    return -(amp * Math.pow(2, 10 * (x - 1)) * Math.sin(((x - 1 - s) * (2 * Math.PI)) / p));
  };
}
function bounceOut(x) {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
}

const easeCache = new Map();
/** "power3.out", "back.out(1.6)", "elastic.out(1, 0.4)", "steps(6)", "spring(0.2)", "cubic-bezier(.2,0,0,1)", "smooth", or a function. */
export function parseEase(e) {
  if (typeof e === 'function') return e;
  if (e == null) return BASE.power2.out;
  const key = String(e).trim();
  if (easeCache.has(key)) return easeCache.get(key);
  let f = null;
  const m = key.match(/^([a-z0-9-]+)(?:\.(in|out|inOut))?(?:\(([^)]*)\))?$/i);
  if (m) {
    const [, name, dir = 'out', argStr] = m;
    const args = argStr ? argStr.split(',').map((x) => parseFloat(x)) : [];
    const n = name.toLowerCase();
    if (BASE[n]) f = BASE[n][dir];
    else if (NAMED_CURVES[n]) f = NAMED_CURVES[n];
    else if (n === 'back') { const i = backIn(args[0] ?? 1.70158); f = dir === 'in' ? i : dir === 'inOut' ? inOut(i) : outOf(i); }
    else if (n === 'elastic') { const i = elasticIn(args[0] ?? 1, args[1] ?? 0.3); f = dir === 'in' ? i : dir === 'inOut' ? inOut(i) : outOf(i); }
    else if (n === 'bounce') { const o = bounceOut; f = dir === 'in' ? (x) => 1 - o(1 - x) : dir === 'inOut' ? (x) => (x < 0.5 ? (1 - o(1 - 2 * x)) / 2 : (1 + o(2 * x - 1)) / 2) : o; }
    else if (n === 'steps') { const k = Math.max(1, Math.round(args[0] ?? 4)); f = (x) => Math.min(1, Math.floor(x * k) / k); }
    else if (n === 'spring') f = springEase(args[0] ?? 0.15);
    else if (n === 'cubic-bezier' && args.length === 4) f = cubicBezier(...args);
  }
  if (!f) throw new Error(`Unknown ease "${key}". Use power1-4, sine, expo, circ, back, elastic, bounce (.in/.out/.inOut), steps(n), spring(bounce), cubic-bezier(a,b,c,d), smooth, emphasized, gentle, snappy.`);
  easeCache.set(key, f);
  return f;
}

// ---------------------------------------------------------------------------------------------
// Values: numbers with units, colours, transforms, filters

const TRANSFORM = { x: 'px', y: 'px', z: 'px', xPercent: '%', yPercent: '%', scale: '', scaleX: '', scaleY: '', rotate: 'deg', rotation: 'deg', rotateX: 'deg', rotationX: 'deg', rotateY: 'deg', rotationY: 'deg', skewX: 'deg', skewY: 'deg' };
const ALIAS = { rotation: 'rotate', rotationX: 'rotateX', rotationY: 'rotateY' };
const FILTER = { blur: 'px', brightness: '', saturate: '', grayscale: '', contrast: '' };
const FILTER_REST = { blur: 0, brightness: 1, saturate: 1, grayscale: 0, contrast: 1 };
const TRANSFORM_REST = { x: 0, y: 0, z: 0, xPercent: 0, yPercent: 0, scale: 1, scaleX: 1, scaleY: 1, rotate: 0, rotateX: 0, rotateY: 0, skewX: 0, skewY: 0 };
const COLOR_PROPS = /color$|^fill$|^stroke$|^background$/i;
const UNITLESS = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flexGrow', 'scale', 'draw']);
const RESERVED = new Set(['duration', 'ease', 'delay', 'stagger', 'at', 'immediateRender', 'onUpdate', 'overwrite', 'transformOrigin', 'textContent']);

function parseColor(s) {
  if (Array.isArray(s)) return s;
  s = String(s).trim();
  let m = s.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p[3] ?? 1]; }
  if (s === 'transparent') return [0, 0, 0, 0];
  return null;
}
const colorStr = (c) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${+c[3].toFixed(4)})`;

function parseNum(v) {
  if (typeof v === 'number') return { n: v, u: '' };
  const m = String(v).trim().match(/^(-?[\d.]+(?:e-?\d+)?)([a-z%]*)$/i);
  return m ? { n: parseFloat(m[1]), u: m[2] } : null;
}

/** Kinds: t (transform part), f (filter part), c (colour), n (number + unit), v (CSS variable), o (plain object field), d (SVG draw 0..1). */
function kindOf(target, prop) {
  if (!isEl(target)) return 'o';
  if (prop in TRANSFORM) return 't';
  if (prop in FILTER) return 'f';
  if (prop === 'draw') return 'd';
  if (prop.startsWith('--')) return 'v';
  if (COLOR_PROPS.test(prop)) return 'c';
  return 'n';
}

// per-element transform/filter state the tweens write into, and the order a transform is composed in
const STATE = new WeakMap();
const isEl = (x) => typeof Element !== 'undefined' && x instanceof Element;
function stateOf(el) {
  let s = STATE.get(el);
  if (!s) { s = { t: null, f: null }; STATE.set(el, s); }
  return s;
}
function composeTransform(t) {
  const tx = t.xPercent ? `calc(${t.x}px + ${t.xPercent}%)` : `${t.x}px`;
  const ty = t.yPercent ? `calc(${t.y}px + ${t.yPercent}%)` : `${t.y}px`;
  let s = `translate3d(${tx}, ${ty}, ${t.z}px)`;
  if (t.rotateX) s += ` rotateX(${t.rotateX}deg)`;
  if (t.rotateY) s += ` rotateY(${t.rotateY}deg)`;
  if (t.rotate) s += ` rotate(${t.rotate}deg)`;
  if (t.skewX || t.skewY) s += ` skew(${t.skewX}deg, ${t.skewY}deg)`;
  const sx = t.scale * t.scaleX, sy = t.scale * t.scaleY;
  if (sx !== 1 || sy !== 1) s += ` scale(${sx}, ${sy})`;
  return s;
}
function composeFilter(f) {
  const parts = [];
  if (f.blur > 0.01) parts.push(`blur(${f.blur.toFixed(2)}px)`);
  if (f.brightness !== 1) parts.push(`brightness(${f.brightness})`);
  if (f.contrast !== 1) parts.push(`contrast(${f.contrast})`);
  if (f.saturate !== 1) parts.push(`saturate(${f.saturate})`);
  if (f.grayscale) parts.push(`grayscale(${f.grayscale})`);
  return parts.join(' ') || 'none';
}

function pathLength(el) {
  if (el.__mkLen) return el.__mkLen;
  let L = 0;
  try { L = el.getTotalLength(); } catch { L = 0; }
  el.__mkLen = L || 1;
  return el.__mkLen;
}

// ---------------------------------------------------------------------------------------------
// Targets

function toTargets(target, root) {
  if (target == null) return [];
  if (typeof target === 'string') return typeof document === 'undefined' ? [] : [...(root || document).querySelectorAll(target)];
  if (isEl(target) || !(Symbol.iterator in Object(target)) || (typeof target === 'object' && !Array.isArray(target) && !(typeof NodeList !== 'undefined' && target instanceof NodeList) && !(typeof HTMLCollection !== 'undefined' && target instanceof HTMLCollection))) {
    return [target];
  }
  return [...target].flatMap((t) => toTargets(t, root));
}

function staggerOffsets(n, stagger, seed = 1) {
  if (!stagger) return new Array(n).fill(0);
  const o = typeof stagger === 'number' ? { each: stagger } : stagger;
  const each = o.amount != null ? o.amount / Math.max(1, n - 1) : o.each ?? 0.05;
  const from = o.from ?? 'start';
  const idx = [...Array(n).keys()];
  let order;
  if (from === 'end') order = idx.map((i) => n - 1 - i);
  else if (from === 'center') order = idx.map((i) => Math.abs(i - (n - 1) / 2));
  else if (from === 'edges') order = idx.map((i) => (n - 1) / 2 - Math.abs(i - (n - 1) / 2));
  else if (from === 'random') { let s = seed >>> 0 || 1; order = idx.map(() => { s = (s * 1664525 + 1013904223) >>> 0; return (s / 4294967296) * (n - 1); }); }
  else if (typeof from === 'number') order = idx.map((i) => Math.abs(i - from));
  else order = idx;
  const e = o.ease ? parseEase(o.ease) : null;
  const max = Math.max(1e-9, ...order);
  return order.map((k) => (e ? e(k / max) * max * each : k * each));
}

// ---------------------------------------------------------------------------------------------
// The timeline

let TL_ID = 0;

export class Timeline {
  constructor({ id = `tl${++TL_ID}`, root = null, defaults = {} } = {}) {
    this.id = id;
    this.root = root;
    this.defaults = { duration: 0.6, ease: 'power2.out', ...defaults };
    this.tracks = new Map(); // key -> { target, prop, kind, segs, base, unit }
    this.calls = [];
    this.children = [];
    this.onSeeks = [];
    this.end = 0; // end of the last thing added
    this.lastStart = 0;
    this._dur = null;
    this._time = 0;
    this._paused = true;
    this._compiled = false;
    this.labels = {};
    /** @type {Array<[number, number]>} */
    this.lives = [];
  }

  // ---- position: 2.5 (seconds), ">" (after the last), "<" (with the last), "+=0.2", "-=0.1", "<+=0.3", "label", "label+=0.5"
  _at(pos) {
    if (pos == null || pos === '>') return this.end;
    if (typeof pos === 'number') return pos;
    const s = String(pos).trim();
    let m = s.match(/^([<>])?([+-]=)?(-?[\d.]+)?$/);
    if (m && (m[1] || m[2])) {
      const base = m[1] === '<' ? this.lastStart : this.end;
      const d = m[3] ? parseFloat(m[3]) : 0;
      return m[2] === '-=' ? base - d : base + d;
    }
    m = s.match(/^([a-z_][\w-]*)(?:([+-]=)(-?[\d.]+))?$/i);
    if (m && m[1] in this.labels) return this.labels[m[1]] + (m[2] ? (m[2] === '-=' ? -1 : 1) * parseFloat(m[3]) : 0);
    const n = parseFloat(s);
    if (Number.isFinite(n)) return n;
    throw new Error(`Cannot read the position "${pos}": use seconds (2.5), ">", "<", "+=0.2", "<+=0.3" or a label.`);
  }

  addLabel(name, pos) { this.labels[name] = this._at(pos); return this; }

  _track(target, prop) {
    let byProp = this.tracks.get(target);
    if (!byProp) { byProp = new Map(); this.tracks.set(target, byProp); }
    let tr = byProp.get(prop);
    if (!tr) {
      const kind = kindOf(target, prop);
      tr = { target, prop, kind, segs: [], base: null, unit: '' };
      byProp.set(prop, tr);
    }
    return tr;
  }

  _base(tr) {
    if (tr.base != null) return tr.base;
    const { target: el, prop, kind } = tr;
    if (kind === 'o') tr.base = typeof el[prop] === 'number' ? el[prop] : parseFloat(el[prop]) || 0;
    else if (kind === 't') tr.base = TRANSFORM_REST[ALIAS[prop] || prop];
    else if (kind === 'f') tr.base = FILTER_REST[prop];
    else if (kind === 'd') tr.base = 1;
    else if (kind === 'c') {
      const v = el.style[prop] || (el.isConnected ? getComputedStyle(el)[prop] : '') || el.getAttribute?.(prop);
      tr.base = parseColor(v) || [0, 0, 0, 0];
    } else if (kind === 'v') {
      const v = el.style.getPropertyValue(prop) || (el.isConnected ? getComputedStyle(el).getPropertyValue(prop) : '');
      const c = parseColor(v);
      if (c) { tr.base = c; tr.color = true; } else { const p = parseNum(v || '0') || { n: 0, u: '' }; tr.base = p.n; tr.unit = tr.unit || p.u; }
    } else {
      if (prop === 'opacity') tr.base = el.style.opacity !== '' ? +el.style.opacity : el.isConnected ? +getComputedStyle(el).opacity : 1;
      else {
        const v = el.style[prop] || (el.isConnected ? getComputedStyle(el)[prop] : '');
        const p = parseNum(v) || { n: 0, u: '' };
        tr.base = p.n; tr.unit = tr.unit || p.u;
      }
    }
    return tr.base;
  }

  _norm(tr, v) {
    if (tr.kind === 'c' || (tr.kind === 'v' && (tr.color || parseColor(v)))) { tr.color = true; return parseColor(v) || [0, 0, 0, 0]; }
    const p = parseNum(v);
    if (!p) throw new Error(`"${tr.prop}" cannot animate to "${v}".`);
    if (tr.kind === 'n' || tr.kind === 'v') {
      if (p.u) tr.unit = p.u;
      else if (!tr.unit && !UNITLESS.has(tr.prop) && tr.kind === 'n') tr.unit = 'px';
    }
    return p.n;
  }

  _add(type, target, from, to, pos) {
    const vars = { ...this.defaults, ...(type === 'from' ? from : to) };
    const fromVars = type === 'fromTo' ? from : null;
    const start0 = this._at(pos ?? vars.at);
    const dur = type === 'set' ? 0 : Math.max(0, +vars.duration);
    const ease = parseEase(vars.ease);
    const targets = toTargets(target, this.root);
    if (!targets.length && typeof target === 'string') throw new Error(`Nothing on the page matches "${target}".`);
    const offs = staggerOffsets(targets.length, vars.stagger, targets.length);
    let last = start0;
    targets.forEach((el, i) => {
      const start = start0 + (+vars.delay || 0) + offs[i];
      if (vars.transformOrigin && isEl(el)) el.style.transformOrigin = vars.transformOrigin;
      if (type === 'fromTo') {
        for (const [prop, raw] of Object.entries(fromVars)) {
          if (RESERVED.has(prop) || raw === undefined || prop in vars) continue;
          const key = ALIAS[prop] || prop;
          const tr = this._track(el, key);
          const v = this._norm(tr, typeof raw === 'function' ? raw(i, el, targets) : raw);
          tr.segs.push({ start, dur: 0, ease, order: tr.segs.length, to: v, immediate: vars.immediateRender !== false });
        }
      }
      for (const [prop, raw] of Object.entries(vars)) {
        if (RESERVED.has(prop) || raw === undefined) continue;
        const key = ALIAS[prop] || prop;
        const tr = this._track(el, key);
        const v = this._norm(tr, typeof raw === 'function' ? raw(i, el, targets) : raw);
        const seg = { start, dur, ease, order: tr.segs.length };
        if (type === 'from') { seg.from = v; seg.to = undefined; seg.immediate = vars.immediateRender !== false; }
        else if (type === 'fromTo') {
          const fr = fromVars[prop] ?? fromVars[key];
          seg.from = fr === undefined ? undefined : this._norm(tr, typeof fr === 'function' ? fr(i, el, targets) : fr);
          seg.to = v;
          seg.immediate = vars.immediateRender !== false;
        } else seg.to = v;
        tr.segs.push(seg);
      }
      last = Math.max(last, start + dur);
    });
    this.lastStart = start0;
    this.end = Math.max(this.end, last);
    this._compiled = false;
    return this;
  }

  to(target, vars, pos) { return this._add('to', target, null, vars, pos); }
  from(target, vars, pos) { return this._add('from', target, vars, null, pos); }
  fromTo(target, fromVars, toVars, pos) { return this._add('fromTo', target, fromVars, toVars, pos); }
  set(target, vars, pos) { return this._add('set', target, null, { ...vars, duration: 0 }, pos); }

  /** fn(t, local) runs on every seek once its time has come; local = seconds since it started. */
  call(fn, pos, { until = Infinity } = {}) {
    const at = this._at(pos);
    this.calls.push({ at, until, fn });
    this.lastStart = at;
    this.end = Math.max(this.end, at);
    return this;
  }

  /** fn(t) runs on every seek, after every tween is applied: draw a canvas, place a camera. */
  onSeek(fn) { this.onSeeks.push(fn); return this; }

  /** Nests a timeline at a position: add(child, 4) plays child from 4 s. */
  add(child, pos) {
    if (typeof child === 'function') return this.call(child, pos);
    const at = this._at(pos);
    this.children.push({ at, tl: child });
    this.lastStart = at;
    this.end = Math.max(this.end, at + child.duration());
    this._compiled = false;
    return this;
  }

  /** Makes the timeline last at least `seconds`. */
  hold(seconds) { this.end = Math.max(this.end, seconds); return this; }

  _compile() {
    if (this._compiled) return;
    for (const byProp of this.tracks.values()) {
      for (const tr of byProp.values()) {
        tr.segs.sort((a, b) => a.start - b.start || a.order - b.order);
        const base = this._base(tr);
        // the value just before each segment, from the segments before it
        const done = [];
        for (const s of tr.segs) {
          const before = done.length ? valueAt(done, s.start, base, true) : base;
          s.v0 = s.from !== undefined ? s.from : before;
          s.v1 = s.to !== undefined ? s.to : before;
          done.push(s);
        }
        tr.pre = tr.segs.length && tr.segs[0].immediate && tr.segs[0].from !== undefined ? tr.segs[0].v0 : base;
      }
    }
    this._compiled = true;
  }

  /** Marks [a, b] as changing even when no tween runs (a blinking caret drawn from the time itself). */
  live(a, b) { this.lives.push([a, b]); return this; }

  /** True when anything on screen can differ between times a and b: the renderer reuses a frame when it cannot. */
  changes(a, b) {
    this._compile();
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (const [x, y] of this.lives) if (x < hi && y > lo) return true;
    for (const c of this.calls) if (c.at <= hi && c.at + c.until >= lo) return true;
    for (const byProp of this.tracks.values()) for (const tr of byProp.values()) for (const s of tr.segs) {
      const x = s.start, y = s.start + s.dur;
      if (s.dur <= 0 ? x > lo && x <= hi : x < hi && y > lo) return true;
    }
    for (const c of this.children) if (c.tl.changes(lo - c.at, hi - c.at)) return true;
    return false;
  }

  /** About how many pixels the fastest thing moves between t and t + dt: how much motion blur a frame needs. */
  motionAt(t, dt = 1 / 30) {
    this._compile();
    let m = 0;
    for (const byProp of this.tracks.values()) for (const tr of byProp.values()) {
      if (!tr.segs.length) continue;
      if (tr.crisp ?? (tr.crisp = !!tr.target?.closest?.('[data-crisp]'))) continue;
      const p = tr.prop;
      let k = 0;
      if (tr.kind === 't') k = p.startsWith('scale') ? 500 : p.startsWith('rotate') || p.startsWith('skew') ? 9 : p.endsWith('Percent') ? 9 : 1;
      else if (tr.kind === 'n' && (p === 'left' || p === 'top')) k = 1;
      else continue;
      const a = valueAt(tr.segs, t, tr.pre), b = valueAt(tr.segs, t + dt, tr.pre);
      if (typeof a === 'number' && typeof b === 'number') m = Math.max(m, Math.abs(b - a) * k);
    }
    for (const c of this.children) m = Math.max(m, c.tl.motionAt(t - c.at, dt));
    return m;
  }

  duration() { return this._dur ?? Math.max(this.end, ...this.children.map((c) => c.at + c.tl.duration()), 0); }
  totalDuration() { return this.duration(); }
  time() { return this._time; }

  seek(t = 0) {
    this._compile();
    this._time = +t;
    for (const byProp of this.tracks.values()) for (const tr of byProp.values()) apply(tr, valueAt(tr.segs, t, tr.pre, false));
    for (const byEl of this.tracks.keys()) flush(byEl);
    for (const c of this.children) c.tl.seek(t - c.at);
    for (const c of this.calls) if (t >= c.at && t <= c.at + c.until) c.fn(t, t - c.at);
    for (const f of this.onSeeks) f(t);
    return this;
  }
  totalTime(t) { return t === undefined ? this._time : this.seek(t); }
  progress(p) { return p === undefined ? this._time / Math.max(1e-9, this.duration()) : this.seek(p * this.duration()); }
  play() { this._paused = false; return this; }
  pause() { this._paused = true; return this; }
  paused(v) { if (v === undefined) return this._paused; this._paused = !!v; return this; }
  timeScale() { return this; }
  getChildren() { return []; }
}

const lerp = (a, b, k) => a + (b - a) * k;
function mix(a, b, k) {
  if (Array.isArray(a)) return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
  return lerp(a, b, k);
}

/** The value of a property at time t from its sorted segments. beforeStart: evaluate just before t (for chaining). */
function valueAt(segs, t, pre, beforeStart) {
  let v = pre;
  let cur = null;
  for (const s of segs) {
    if (beforeStart ? s.start >= t : s.start > t) break;
    cur = s;
  }
  if (!cur) return v;
  if (cur.dur <= 0 || t >= cur.start + cur.dur) return cur.v1;
  const k = cur.ease(clamp01((t - cur.start) / cur.dur));
  return mix(cur.v0, cur.v1, k);
}

const dirty = new Set();
function apply(tr, v) {
  const el = tr.target, p = tr.prop;
  switch (tr.kind) {
    case 'o': el[p] = v; return;
    case 't': { const s = stateOf(el); if (!s.t) s.t = { ...TRANSFORM_REST }; s.t[p] = v; dirty.add(el); return; }
    case 'f': { const s = stateOf(el); if (!s.f) s.f = { ...FILTER_REST }; s.f[p] = v; dirty.add(el); return; }
    case 'd': {
      const L = pathLength(el);
      el.style.strokeDasharray = `${L} ${L}`;
      el.style.strokeDashoffset = `${L * (1 - clamp01(v))}`;
      return;
    }
    case 'c': el.style[p] = colorStr(v); return;
    case 'v': el.style.setProperty(p, tr.color ? colorStr(v) : `${+v.toFixed(4)}${tr.unit}`); return;
    default:
      if (p === 'opacity') el.style.opacity = String(+clamp01(v).toFixed(4));
      else el.style[p] = `${+v.toFixed(4)}${tr.unit}`;
  }
}
function flush(el) {
  if (!dirty.has(el)) return;
  dirty.delete(el);
  const s = STATE.get(el);
  if (s?.t) el.style.transform = composeTransform(s.t);
  if (s?.f) el.style.filter = composeFilter(s.f);
}

export function timeline(opts) { return new Timeline(opts); }

/** Registers a timeline where tools that read the open HTML video format look for it. */
export function register(id, tl) {
  window.__timelines = window.__timelines || {};
  window.__timelines[id] = tl;
  return tl;
}

// ---------------------------------------------------------------------------------------------
// Helpers every scene uses

/** Seeded random numbers: rng(7)() -> 0..1, the same on every machine. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const seg = (t, a, b) => clamp((t - a) / Math.max(1e-9, b - a));
export { lerp, cubicBezier };
