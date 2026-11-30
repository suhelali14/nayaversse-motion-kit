// Product screens from a few fields: a desktop app (sidebar, stat cards, chart, list) or a phone app
// (status bar, title, hero figure, stats, button, list, tabs, forms, success, chat), drawn as real
// HTML so text stays sharp and exact. Each screen knows its parts, so a scene can count its figures
// up, draw its chart, tap its buttons by their label and type into its fields.
import { icon, iconFor, parseFigure, figureAt } from './look.js';
import { parseFigure as figureOf, formatMoney } from './figures.js';
import { parseEase } from './runtime.js';

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const initials = (s) => String(s).split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '•';

/** Rows given as arrays or objects, made into objects. */
function rowOf(r) {
  if (Array.isArray(r)) return { title: r[0], sub: r[1], value: r[2], status: r[3] };
  if (typeof r === 'string') return { title: r };
  return r || {};
}
function statOf(s) {
  if (Array.isArray(s)) return { label: s[0], value: s[1], note: s[2] };
  return s || {};
}
function pairOf(p) { return Array.isArray(p) ? { k: p[0], v: p[1] } : { k: p.label ?? p.k, v: p.value ?? p.v }; }
function statusClass(s = '') {
  const x = String(s).toLowerCase();
  if (/paid|done|success|active|complete|sent|delivered|approved|live|confirmed|received/.test(x)) return 'good';
  if (/pending|due|wait|draft|review|processing|scheduled/.test(x)) return 'warn';
  if (/overdue|fail|cancel|declin|error|late|refund/.test(x)) return 'bad';
  return 'info';
}

// ---------------------------------------------------------------------------------------------
// Charts: monotone cubic curves (Fritsch-Carlson), so a line never overshoots between its points.

/** The curve's slope at each point (Fritsch-Carlson), shared by the drawn path and by curveAt. */
export function monotoneTangents(pts) {
  const n = pts.length;
  const dx = [], dy = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / dx[i]; }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  return t;
}

/** The height of the drawn curve at x: the same cubic the path draws, so a dot placed with it sits on the line. */
export function curveAt(pts, t, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0;
  while (i < n - 2 && x > pts[i + 1][0]) i++;
  const dx = pts[i + 1][0] - pts[i][0], s = (x - pts[i][0]) / dx;
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * pts[i][1] + (s3 - 2 * s2 + s) * dx * t[i] + (-2 * s3 + 3 * s2) * pts[i + 1][1] + (s3 - s2) * dx * t[i + 1];
}

function monotonePath(pts) {
  const n = pts.length;
  if (n < 2) return '';
  const dx = [];
  for (let i = 0; i < n - 1; i++) dx[i] = pts[i + 1][0] - pts[i][0];
  const t = monotoneTangents(pts);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const c1x = pts[i][0] + dx[i] / 3, c1y = pts[i][1] + (t[i] * dx[i]) / 3;
    const c2x = pts[i + 1][0] - dx[i] / 3, c2y = pts[i + 1][1] - (t[i + 1] * dx[i]) / 3;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

/** A gentle rising series when the description gives a chart but no numbers (a shape, not a claim). */
function defaultSeries(n = 7, seed = 3) {
  let s = seed;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  for (let i = 0; i < n; i++) out.push(0.42 + 0.5 * (i / (n - 1)) ** 1.15 + (r() - 0.5) * 0.12 * (i > 0 && i < n - 1 ? 1 : 0));
  return out;
}

let gradId = 0;
/** Draws a chart into an <svg> sized by its box. Returns its animatable parts. */
function drawChart(svg, spec, { compact = false } = {}) {
  const W = Math.max(40, svg.clientWidth || svg.parentElement.clientWidth), H = Math.max(30, svg.clientHeight || 120);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = '';
  const values = Array.isArray(spec.values) && spec.values.length > 1 ? spec.values.map(Number) : defaultSeries(spec.points || (compact ? 9 : 7));
  const labels = Array.isArray(spec.labels) ? spec.labels : null;
  const type = spec.type || 'area';
  const padL = compact ? 2 : 6, padR = compact ? 4 : 14, padT = compact ? 6 : 26, padB = labels && !compact ? 26 : 6;
  const lo = Math.min(...values), hi = Math.max(...values);
  // an area or bars stand on zero, as a real dashboard draws them: the shape is the truth, not a ramp
  const zero = (type === 'bars' || type === 'area') && lo >= 0;
  const min = zero ? 0 : lo - (hi - lo) * 0.25, max = zero ? hi * 1.14 || 1 : hi + (hi - lo) * 0.12 || hi + 1;
  const X = (i) => padL + (i / (values.length - 1)) * (W - padL - padR);
  const Y = (v) => padT + (1 - (v - min) / (max - min || 1)) * (H - padT - padB);
  const parts = { line: null, area: null, dot: null, bars: [], grid: [], labels: [] };
  const given = Array.isArray(spec.values) && spec.values.length > 1;
  if (!compact && !given) {
    for (let g = 0; g < 4; g++) {
      const y = padT + (g / 3) * (H - padT - padB);
      const ln = svgEl('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: 'var(--ui-line)', 'stroke-width': 1, 'stroke-dasharray': g === 3 ? '' : '3 5' });
      svg.appendChild(ln); parts.grid.push(ln);
    }
  }
  if (!compact && Array.isArray(spec.values) && spec.values.length > 1) {
    const lakh = spec.unit === '₹' || /₹|Rs|INR/.test(spec.unit || '');
    const fmt = (v) => (Math.abs(v) >= 1e5 && lakh ? `${+(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${+(v / 1e3).toFixed(0)}k` : `${+v.toFixed(0)}`);
    // round ticks (1, 2 or 5 times a power of ten) inside the drawn range
    // round ticks (1, 2, 2.5 or 5 times a power of ten), as many as fit between 3 and 5
    const span = max - min, pow = 10 ** Math.floor(Math.log10(span / 4 || 1));
    const count = (s) => Math.floor(max / s + 1e-9) - Math.ceil(min / s - 1e-9) + 1;
    const step = [1, 2, 2.5, 5, 10, 20, 25, 50].map((m) => m * pow).find((s) => count(s) <= 5) || span / 4;
    for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + 1e-9; v += step) {
      // a gridline on every labelled value, so labels and lines agree
      const gl = svgEl('line', { x1: padL, x2: W - padR, y1: Y(v), y2: Y(v), stroke: 'var(--ui-line)', 'stroke-width': 1, 'stroke-dasharray': '3 5' });
      svg.appendChild(gl); parts.grid.push(gl);
      const tx = svgEl('text', { x: padL, y: Y(v) - 6, fill: 'var(--ui-muted)', 'font-size': 12, 'font-weight': 550 });
      tx.textContent = `${spec.unit || ''}${fmt(v)}`;
      svg.appendChild(tx); parts.labels.push(tx);
    }
  }
  const barX = (i) => padL + ((i + 0.5) / values.length) * (W - padL - padR);
  if (labels && !compact) labels.forEach((t, i) => {
    const bars = type === 'bars';
    const tx = svgEl('text', { x: bars ? barX(i) : X(i), y: H - 6, 'text-anchor': bars ? 'middle' : i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle', fill: 'var(--ui-muted)', 'font-size': 11.5, 'font-weight': 500 });
    tx.textContent = t; svg.appendChild(tx); parts.labels.push(tx);
  });
  if (type === 'bars') {
    const bw = Math.min(42, ((W - padL - padR) / values.length) * 0.56);
    values.forEach((v, i) => {
      const x = padL + ((i + 0.5) / values.length) * (W - padL - padR) - bw / 2;
      const y = Y(v), bh = H - padB - y;
      const r = svgEl('rect', { x, y, width: bw, height: Math.max(2, bh), rx: Math.min(8, bw / 3), fill: i === values.length - 1 ? 'var(--accent)' : 'var(--accent-soft)' });
      r.style.transformBox = 'fill-box'; r.style.transformOrigin = '50% 100%';
      svg.appendChild(r); parts.bars.push(r);
    });
    parts.end = [padL + ((values.length - 0.5) / values.length) * (W - padL - padR), Y(values[values.length - 1])];
    return parts;
  }
  const pts = values.map((v, i) => [X(i), Y(v)]);
  const d = monotonePath(pts);
  const id = `mkg${++gradId}`;
  const defs = svgEl('defs');
  const lg = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  lg.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'var(--accent)', 'stop-opacity': 0.22 }));
  lg.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'var(--accent)', 'stop-opacity': 0 }));
  defs.appendChild(lg); svg.appendChild(defs);
  if (type === 'area') {
    const area = svgEl('path', { d: `${d} L${pts[pts.length - 1][0]},${H - padB} L${pts[0][0]},${H - padB} Z`, fill: `url(#${id})` });
    // a clip that grows left to right with the line, so the fill never runs ahead of the stroke
    const clipId = `${id}c`;
    const clip = svgEl('clipPath', { id: clipId });
    const reveal = svgEl('rect', { x: 0, y: 0, width: W, height: H });
    reveal.style.transformBox = 'view-box'; reveal.style.transformOrigin = `${pts[0][0]}px 0px`;
    clip.appendChild(reveal); defs.appendChild(clip);
    area.setAttribute('clip-path', `url(#${clipId})`);
    svg.appendChild(area); parts.area = area; parts.areaReveal = reveal;
  }
  const line = svgEl('path', { d, fill: 'none', stroke: 'var(--accent)', 'stroke-width': compact ? 2.2 : 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  svg.appendChild(line); parts.line = line;
  const [ex, ey] = pts[pts.length - 1];
  const dot = svgEl('g');
  dot.appendChild(svgEl('circle', { cx: ex, cy: ey, r: compact ? 7 : 9, fill: 'var(--accent)', 'fill-opacity': 0.18 }));
  dot.appendChild(svgEl('circle', { cx: ex, cy: ey, r: compact ? 3.6 : 4.6, fill: 'var(--ui-panel)', stroke: 'var(--accent)', 'stroke-width': 2.4 }));
  dot.style.transformBox = 'fill-box'; dot.style.transformOrigin = '50% 50%';
  svg.appendChild(dot); parts.dot = dot;
  parts.end = [ex, ey];
  // what a pointer reading the chart needs: the points, the curve, the labels and values as given
  const tan = monotoneTangents(pts);
  Object.assign(parts, { pts, values, labels, given, padB, vb: [W, H], yAt: (x) => curveAt(pts, tan, x) });
  if (!compact) {
    // a crosshair: a dashed line down to the axis and a ring on the curve, hidden until a pointer reads the chart
    const cross = svgEl('g', { opacity: 0 });
    const vline = svgEl('line', { x1: ex, x2: ex, y1: padT - 8, y2: H - padB, stroke: 'var(--ui-muted)', 'stroke-width': 1.2, 'stroke-dasharray': '3 4', 'stroke-opacity': 0.75 });
    const halo = svgEl('circle', { cx: ex, cy: ey, r: 11, fill: 'var(--accent)', 'fill-opacity': 0.16 });
    const ring = svgEl('circle', { cx: ex, cy: ey, r: 5.6, fill: 'var(--ui-panel)', stroke: 'var(--accent)', 'stroke-width': 2.8 });
    cross.append(vline, halo, ring);
    svg.appendChild(cross);
    parts.cross = { g: cross, line: vline, halo, ring };
    const box = svg.getBoundingClientRect(), host = svg.parentElement.getBoundingClientRect();
    const k = box.width / W || 1;
    parts.origin = [(box.left - host.left) / k, (box.top - host.top) / k];
  }
  if (spec.value && !compact) {
    const tip = document.createElement('div');
    tip.className = 'tip num';
    tip.textContent = String(spec.value);
    svg.parentElement.appendChild(tip);
    const box = svg.getBoundingClientRect(), host = svg.parentElement.getBoundingClientRect();
    const k = box.width / W || 1;
    tip.style.left = `${(box.left - host.left) / k + ex - 60}px`;
    tip.style.top = `${(box.top - host.top) / k + ey - 46}px`;
    parts.tip = tip;
  }
  return parts;
}

// ---------------------------------------------------------------------------------------------
// Blocks

export function statusBar() {
  const s = h('div', 'status');
  s.appendChild(h('span', 'num', '9:41'));
  const sig = h('span', 'sig');
  const bars = svgEl('svg', { width: 18, height: 12, viewBox: '0 0 18 12' });
  [[0, 8, 3, 4], [5, 6, 3, 6], [10, 3, 3, 9], [15, 0, 3, 12]].forEach(([x, y, w, hh]) => bars.appendChild(svgEl('rect', { x, y, width: w, height: hh, rx: 1, fill: 'currentColor' })));
  const wifi = svgEl('svg', { width: 16, height: 12, viewBox: '0 0 16 12' });
  wifi.appendChild(svgEl('path', { d: 'M8 11.2 5.6 8.8a3.4 3.4 0 0 1 4.8 0zM3.4 6.6a6.5 6.5 0 0 1 9.2 0l-1.1 1.1a4.9 4.9 0 0 0-7 0zM1.2 4.4a9.6 9.6 0 0 1 13.6 0l-1.1 1.1a8 8 0 0 0-11.4 0z', fill: 'currentColor' }));
  const bat = svgEl('svg', { width: 26, height: 12, viewBox: '0 0 26 12' });
  bat.appendChild(svgEl('rect', { x: 0.5, y: 0.5, width: 22, height: 11, rx: 3.2, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.4 }));
  bat.appendChild(svgEl('rect', { x: 2, y: 2, width: 17, height: 8, rx: 2, fill: 'currentColor' }));
  bat.appendChild(svgEl('rect', { x: 23.5, y: 4, width: 1.6, height: 4, rx: 0.8, fill: 'currentColor', 'fill-opacity': 0.4 }));
  sig.append(bars, wifi, bat);
  s.appendChild(sig);
  return s;
}

function statCard(s, i, parts, { compact = false } = {}) {
  const st = statOf(s);
  const c = h('div', 'card stat');
  const lab = h('div', 'lab');
  if (!compact) { const ic = h('span', 'ic'); ic.appendChild(icon(st.icon || iconFor(st.label), 16, 2)); lab.appendChild(ic); }
  lab.appendChild(h('span', '', st.label));
  const wrap = h('div', 'valwrap');
  const val = h('div', 'val num', String(st.value ?? ''));
  const skel = h('i', 'skel-bar');
  wrap.append(skel, val);
  c.append(lab, wrap);
  if (st.note) c.appendChild(h('div', 'note', st.note));
  const ring = h('i', 'focus-ring');
  c.appendChild(ring);
  parts.rings.push(ring);
  parts.figures.push({ el: val, skel, fig: parseFigure(st.value ?? ''), label: st.label });
  parts.cards.push(c);
  parts.find.push({ label: st.label, el: c, kind: 'stat' });
  return c;
}

function listCard(spec, parts, { max = 6, foot = false, table = false } = {}) {
  const L = Array.isArray(spec) ? { rows: spec } : spec;
  const c = h('div', 'card list');
  if (foot) c.classList.add('tall');
  if (L.title) { const hd = h('div', 'head'); hd.appendChild(h('h3', '', L.title)); if (L.action) hd.appendChild(h('span', 'muted', L.action)); c.appendChild(hd); }
  if (table) {
    const th = h('div', 'th');
    const first = rowOf((L.rows || [])[0] || {});
    const idLike = /^[A-Z]{2,5}-?\d{2,6}$/.test(String(first.title ?? '').trim());
    th.append(h('span', '', idLike ? 'Invoice' : 'Name'), h('span', '', first.status ? 'Amount · Status' : 'Amount'));
    c.appendChild(th);
  }
  (L.rows || []).slice(0, max).forEach((r0) => {
    const r = rowOf(r0);
    const row = h('div', 'row');
    // a row titled by its number (INV-0128) shows whose it is: the initials of its second line
    const idLike = /^[A-Z]{2,5}-?\d{2,6}$/.test(String(r.title ?? '').trim());
    const av = h('span', 'avatar', initials((idLike && r.sub ? String(r.sub).split(/[·•|,]/)[0] : r.title) || '?'));
    const size = 34;
    av.style.cssText = `width:${size}px;height:${size}px;font-size:12px;background:var(--accent-soft);color:var(--accent)`;
    const tx = h('div', '');
    tx.appendChild(h('div', 't', r.title ?? ''));
    if (r.sub) tx.appendChild(h('div', 's', r.sub));
    row.append(av, tx);
    const right = h('div', 'v');
    if (r.value != null) right.appendChild(h('div', 'num', String(r.value)));
    if (r.status) { const p = h('span', `pill ${statusClass(r.status)}`, r.status); p.style.marginTop = '4px'; right.appendChild(p); }
    row.appendChild(right);
    c.appendChild(row);
    parts.rows.push(row);
    parts.find.push({ label: r.title, el: row, kind: 'row' });
  });
  if (table) {
    // the rows' own total, added up from the amounts shown: a figure that is true by arithmetic
    const vals = (L.rows || []).slice(0, max).map((r0) => figureOf(rowOf(r0).value)).filter((f) => f && f.currency);
    if (vals.length > 1 && vals.every((f) => f.currency === vals[0].currency && !f.unit)) {
      const sum = h('div', 'sum');
      sum.append(h('span', '', `${vals.length} ${String(L.title || 'records').replace(/^(recent|latest|today'?s|new)\s+/i, '').toLowerCase()}`), h('b', 'num', formatMoney(vals.reduce((a, f) => a + f.value, 0), vals[0])));
      c.appendChild(sum);
    }
  }
  if (foot && L.title) {
    // "View all invoices": the list's own words, as an app's list ends
    const what = String(L.title).replace(/^(recent|latest|today'?s|new)\s+/i, '').toLowerCase();
    const f = h('div', 'foot', `View all ${what}`);
    f.appendChild(icon('chevron', 15, 2.2));
    c.appendChild(f);
  }
  return c;
}

/** A five-point star, outlined or filled (the colour is the text colour). */
function starSvg(filled) {
  const s = svgEl('svg', { viewBox: '0 0 24 24', width: 34, height: 34 });
  s.appendChild(svgEl('path', { d: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z', fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': filled ? 0 : 1.6, 'stroke-linejoin': 'round' }));
  return s;
}

function chartCard(spec, parts, figures = []) {
  const C0 = typeof spec === 'object' ? spec : {};
  let C = C0;
  if (C0.unit == null && Array.isArray(C0.values) && C0.values.length > 1) {
    const sum = C0.values.reduce((a, v) => a + (+v || 0), 0);
    const match = figures.map(parseFigure).find((f) => f && f.prefix && /\S/.test(f.prefix) && Math.abs(f.value - sum) <= Math.max(1, f.value * 0.005));
    if (match) C = { ...C0, unit: match.prefix.trim() };
  }
  const c = h('div', 'card chart');
  const hd = h('div', 'head');
  hd.appendChild(h('h3', '', C.title || 'Overview'));
  if (C.legend !== false) { const lg = h('span', 'muted', C.legend || (C.labels ? `${C.labels[0]} – ${C.labels[C.labels.length - 1]}` : 'This year')); lg.style.fontSize = '12.5px'; hd.appendChild(lg); }
  c.appendChild(hd);
  const svg = svgEl('svg');
  c.appendChild(svg);
  parts.charts.push({ svg, spec: C, card: c });
  parts.find.push({ label: C.title || 'chart', el: c, kind: 'chart' });
  return c;
}

function button(label, parts, cls = '') {
  const b = h('div', `btn ${cls}`.trim());
  if (/^\+|create|new|add/i.test(label) && !/^\+/.test(label)) b.appendChild(icon('plus', 18, 2.4));
  b.appendChild(h('span', '', label.replace(/^\+\s*/, '')));
  if (/^\+/.test(label)) b.prepend(icon('plus', 18, 2.4));
  const press = h('i', 'press');
  // a working state: the label steps aside for a spinner while the action runs
  const spin = svgEl('svg', { viewBox: '0 0 24 24', width: 22, height: 22, class: 'spin' });
  spin.appendChild(svgEl('circle', { cx: 12, cy: 12, r: 9, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-dasharray': '38 60' }));
  b.append(press, spin);
  const body = [...b.children].filter((n) => n !== press && n !== spin);
  parts.buttons.push({ label, el: b, press, spin, body });
  parts.find.push({ label, el: b, kind: 'button', press, spin, body });
  return b;
}

// ---------------------------------------------------------------------------------------------
// Screens

/** Which layout a device uses. */
export const LAYOUT = { desktop: 'desk', laptop: 'desk', browser: 'desk', tablet: 'desk', phone: 'phone' };

/**
 * buildScreen(spec, { on, brand }) -> { el, parts, layout(), intro(tl, at), find(label) }
 * spec: { title, subtitle, nav, tabs, action, hero, stats, chart, list, form, toggle, total, button, success, chat, search, image, back, toast }
 */
export function buildScreen(spec = {}, { on = 'phone', brand = {}, fps = 30 } = {}) {
  const kind = LAYOUT[on] || 'phone';
  const parts = { figures: [], cards: [], rows: [], charts: [], buttons: [], fields: [], find: [], success: null, toggles: [], messages: [], drawn: [], rings: [] };
  const el = h('div', `mk-ui ${kind}`);
  if (spec.image) {
    const img = h('img', 'shot');
    img.src = spec.image;
    el.appendChild(img);
    parts.image = img;
  } else if (kind === 'desk') { buildDesk(el, spec, parts, brand); if (spec.page === 'list') el.classList.add('page-list'); }
  else buildPhone(el, spec, parts, brand);

  const screen = {
    el, spec, parts, kind,
    /** Draws what needs the screen's real size (charts). Call once it is on the page. */
    layout() {
      if (kind === 'phone' && !spec.image) {
        const body = /** @type {HTMLElement} */ (el.querySelector('.body'));
        if (body) {
          const kids = [...body.children].filter((k) => !k.classList.contains('toast'));
          const used = kids.reduce((a, k) => a + /** @type {HTMLElement} */ (k).offsetHeight, 0) + Math.max(0, kids.length - 1) * 14;
          const room = body.clientHeight;
          // a sparse screen is set larger, but rows of records only a little: their amounts sit at the
          // right edge and must never be pushed past it
          const rows = !!body.querySelector('.list .row');
          if (used > 0 && used < room * 0.62 && !spec.form && !spec.success) body.style.zoom = String(Math.min(rows ? 1.1 : 1.4, (room * 0.8) / used));
        }
      }
      for (const ch of parts.charts) Object.assign(ch, drawChart(ch.svg, ch.spec, { compact: !!ch.compact }));
      return screen;
    },
    /** The element with this label (a button, a row, a field, a stat, a tab), best match first. */
    find(label) {
      const want = String(label).trim().toLowerCase().replace(/^\+\s*/, '');
      const score = (x) => { const l = String(x.label ?? '').toLowerCase().replace(/^\+\s*/, ''); return l === want ? 3 : l.startsWith(want) ? 2 : l.includes(want) ? 1 : 0; };
      const pref = { button: 4, field: 3, row: 2, tab: 2, nav: 2, stat: 1, chart: 1 };
      const hits = parts.find.map((x) => ({ x, s: score(x) })).filter((o) => o.s > 0).sort((a, b) => b.s - a.s || (pref[b.x.kind] || 0) - (pref[a.x.kind] || 0));
      return hits[0]?.x || null;
    },
    /** Puts every figure, chart and row at its starting state (values at zero, lines undrawn) from `at` back. */
    empty(tl, at = 0) {
      for (const f of parts.figures) { if (!f.fig) continue; f.k = { k: 0 }; tl.set(f.k, { k: 0 }, at); }
      return screen;
    },
    /** A finished screen presented: each figure pointed out in turn, then the chart's last point. Returns when it is done. */
    spotlight(tl, at, until = at + 3) {
      const n = parts.rings.length;
      const step = n ? Math.min(0.62, Math.max(0.4, (until - at - 0.6) / n)) : 0;
      parts.rings.forEach((ring, i) => {
        const t = at + i * step;
        tl.fromTo(ring, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power2.out' }, t);
        tl.fromTo(parts.cards[i], { scale: 1 }, { scale: 1.035, duration: 0.3, ease: 'power3.out' }, t);
        if (i < n - 1) { tl.to(ring, { opacity: 0, duration: 0.3, ease: 'power2.in' }, t + step); tl.to(parts.cards[i], { scale: 1, duration: 0.3, ease: 'power2.inOut' }, t + step); }
      });
      let end = at + n * step;
      for (const ch of parts.charts) {
        if (ch.dot) { tl.to(ch.dot, { scale: 1.7, duration: 0.25, ease: 'power2.out' }, end); tl.to(ch.dot, { scale: 1, duration: 0.35, ease: 'power2.inOut' }, end + 0.25); }
        if (ch.tip) tl.fromTo(ch.tip, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, end);
        end += 0.4;
      }
      return end;
    },
    /** The screen comes alive: figures count up, charts draw, rows arrive. Returns when it is done. */
    intro(tl, at = 0, { count = true, draw = true, rows = true, pace = 1, settled = false, span = null } = {}) {
      let end = at;
      // span: one long, slow build where the figures count and the chart draws together and land at
      // at + span (a reveal that ends on the exact figures as the camera arrives)
      // in a reveal the chart is drawn early (most of it within a second), so no hero frame shows it empty
      const countFor = span ?? 0.9 * pace, drawFor = span ? Math.min(span, 1.25) : 1.4 * pace;
      const countEase = parseEase(span ? 'sine.inOut' : 'power3.out');
      parts.figures.forEach((f) => {
        if (!f.fig || !count) return;
        // every figure starts together, so the same figure on two devices always reads the same
        const t0 = at;
        // a loading bar holds the place until the figure starts counting, never a bare zero
        if (f.skel) { tl.fromTo(f.skel, { opacity: 1 }, { opacity: 0, duration: 0.22, ease: 'power1.out' }, t0); tl.fromTo(f.el, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: 'power1.out' }, t0); }
        f.runs = [...(f.runs || []), { t0, dur: countFor, ease: countEase }];
        tl.live(t0, t0 + countFor);
        end = Math.max(end, t0 + countFor + 0.35 * pace);
        if (!f.bound) {
          f.bound = true;
          // the digits change once a frame, never inside one: a shutter that blends two frames' digits
          // would smear them
          tl.onSeek((t) => {
            const tq = Math.floor(t * fps + 1e-6) / fps;
            let k = 1;
            for (const r of f.runs) if (tq < r.t0 + r.dur) { k = tq <= r.t0 ? 0 : r.ease((tq - r.t0) / r.dur); break; }
            f.el.textContent = figureAt(f.fig, k);
          });
        }
      });
      if (draw) parts.charts.forEach((c) => {
        const t0 = at + (span ? 0.05 : 0.15 * pace);
        if (c.line) { tl.fromTo(c.line, { draw: 0 }, { draw: 1, duration: drawFor, ease: span ? 'power2.out' : 'power2.inOut' }, t0); end = Math.max(end, t0 + drawFor); }
        if (c.area && c.areaReveal && c.line) tl.fromTo(c.areaReveal, { scaleX: 0 }, { scaleX: 1, duration: drawFor, ease: span ? 'power2.out' : 'power2.inOut' }, t0);
        else if (c.area) tl.fromTo(c.area, { opacity: 0 }, { opacity: 1, duration: span ? span * 0.6 : 0.9 * pace, ease: 'power1.out' }, t0 + (span ? span * 0.25 : 0.5 * pace));
        if (c.dot) tl.fromTo(c.dot, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2)' }, t0 + (span ? drawFor - 0.05 : 1.35 * pace));
        if (c.bars?.length) { tl.fromTo(c.bars, { scaleY: 0 }, { scaleY: 1, duration: 0.7 * pace, ease: 'power3.out', stagger: 0.06 }, t0); end = Math.max(end, t0 + 0.7 * pace + 0.06 * c.bars.length); }
        if (c.tip) tl.fromTo(c.tip, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, t0 + (span ? drawFor : 1.45 * pace));
      });
      // in a reveal (a long span) the records are there from the start, so no frame shows a half-filled list
      if (rows && parts.rows.length) {
        const r0 = span ? at - 0.1 : at + 0.2 * pace, st = span ? 0.03 : 0.06;
        tl.fromTo(parts.rows, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: span ? 0.35 : 0.5, ease: 'power3.out', stagger: st }, r0);
        end = Math.max(end, r0 + 0.5 + st * parts.rows.length);
      }
      if (parts.success) end = Math.max(end, introSuccess(tl, parts.success, at, settled));
      return end;
    },
  };
  return screen;
}

function buildDesk(el, spec, parts, brand) {
  const side = h('div', 'side');
  const bd = h('div', 'brand');
  const mk = h('span', 'mark', (brand.name || spec.app || 'A')[0]);
  mk.style.cssText = 'width:30px;height:30px;font-size:16px;';
  bd.append(mk, h('span', '', brand.name || spec.app || ''));
  side.appendChild(bd);
  (spec.nav || ['Overview', 'Reports', 'Settings']).forEach((n, i) => {
    const it = h('div', `nav${i === (spec.navActive ?? 0) ? ' on' : ''}`);
    it.append(icon(iconFor(n), 18, 1.9), h('span', '', n));
    side.appendChild(it);
    parts.find.push({ label: n, el: it, kind: 'nav' });
  });
  if (spec.user !== false) {
    const who = h('div', 'who');
    const name = spec.user || brand.user || 'Your team';
    const av = h('span', 'avatar', initials(name));
    av.style.cssText = 'width:32px;height:32px;font-size:12px;background:var(--accent)';
    const t = h('div', '');
    t.appendChild(h('div', '', name)); t.lastChild.style.cssText = 'font-weight:600;font-size:13px';
    who.append(av, t);
    side.appendChild(who);
  }
  const main = h('div', 'main');
  const top = h('div', 'top');
  const tl = h('div', '');
  tl.appendChild(h('h1', '', spec.title || 'Overview'));
  if (spec.subtitle) { const s = h('div', 'muted', spec.subtitle); s.style.cssText = 'margin-top:5px;font-size:13.5px'; tl.appendChild(s); }
  top.appendChild(tl);
  const right = h('div', '');
  right.style.cssText = 'display:flex;align-items:center';
  if (Array.isArray(spec.range) && spec.range.length) {
    const seg = h('div', 'seg');
    // on a page of records each filter says how many of them it holds: counted from the rows shown
    const rows = spec.page === 'list' ? (Array.isArray(spec.list) ? spec.list : spec.list?.rows || []).map(rowOf) : null;
    const count = (r) => (!rows ? '' : ` ${r === spec.range[0] ? rows.length : rows.filter((x) => String(x.status).toLowerCase() === String(r).toLowerCase()).length}`);
    (spec.range || ['This month', 'Quarter', 'Year']).forEach((r, i) => seg.appendChild(h('span', i === 0 ? 'on' : '', `${r}${count(r)}`)));
    right.appendChild(seg);
  }
  if (spec.action) right.appendChild(button(`+ ${String(spec.action).replace(/^\+\s*/, '')}`, parts));
  top.appendChild(right);
  main.appendChild(top);
  if (spec.stats?.length) {
    const stats = h('div', 'stats');
    stats.style.gridTemplateColumns = `repeat(${Math.min(4, spec.stats.length)}, 1fr)`;
    spec.stats.slice(0, 4).forEach((s, i) => stats.appendChild(statCard(s, i, parts)));
    main.appendChild(stats);
  }
  const hasChart = !!spec.chart, hasList = !!spec.list;
  // a page of records can open its first one beside the list (spec.detail), the way a records app does
  const detail = spec.page === 'list' && spec.detail && hasList ? detailCard(spec.list, parts) : null;
  if (hasChart || hasList) {
    const grid = h('div', 'grid');
    if (!hasChart && !detail) grid.style.gridTemplateColumns = '1fr';
    if (detail) grid.style.gridTemplateColumns = '1.5fr 1fr';
    if (hasChart) grid.appendChild(chartCard(spec.chart, parts, (spec.stats || []).map((s) => statOf(s).value)));
    if (hasList) grid.appendChild(listCard(spec.list, parts, { max: spec.page === 'list' ? 7 : 6, foot: hasChart || spec.page === 'list', table: spec.page === 'list' }));
    if (detail) grid.appendChild(detail);
    main.appendChild(grid);
  }
  el.append(side, main);
}

/**
 * The first record of a list, opened beside it the way a records app shows the one you are on: its
 * number, its status, who it is for, its amount and its date, all from the row itself, nothing added.
 */
function detailCard(spec, parts) {
  const rows = (Array.isArray(spec) ? spec : spec.rows || []).map(rowOf);
  const r = rows[0];
  if (!r) return null;
  const c = h('div', 'card detail');
  // the record's number may be its title (INV-0131 · Kapoor Traders) or sit in its second line
  // (Kapoor Traders · INV-0131 · 28 Nov); whichever it is, the card is headed by it
  const ID = /^[A-Z]{2,5}-?\d{2,6}$/;
  const idLike = ID.test(String(r.title ?? '').trim());
  const bits = String(r.sub ?? '').split(/\s*[·•|]\s*/).filter(Boolean);
  const subId = bits.find((b) => ID.test(b));
  const rest = bits.filter((b) => b !== subId);
  const who = idLike ? rest[0] : r.title;
  const when = idLike ? rest[1] : rest[0];
  const head = h('div', 'dh');
  head.appendChild(h('h3', '', idLike ? String(r.title) : subId || String(r.title ?? '')));
  if (r.status) head.appendChild(h('span', `pill ${statusClass(r.status)}`, r.status));
  c.appendChild(head);
  const field = (k, v, cls = '') => { if (v == null || v === '') return; const f = h('div', `df ${cls}`.trim()); f.append(h('div', 'k', k), h('div', 'v', String(v))); c.appendChild(f); };
  field(idLike || subId ? 'Billed to' : 'Name', who);
  if (r.value != null) field(/paid/i.test(String(r.status)) ? 'Amount' : 'Amount due', r.value, 'big num');
  if (when) field(/due/i.test(when) ? 'Due' : 'Date', when.replace(/^due\s+/i, ''));
  // the document itself, as a faint preview below its fields
  const doc = h('div', 'doc');
  for (let i = 0; i < 6; i++) { const ln = h('i'); ln.style.width = `${[72, 54, 88, 64, 80, 46][i]}%`; doc.appendChild(ln); }
  c.appendChild(doc);
  parts.find.push({ label: r.title, el: c, kind: 'row' });
  return c;
}

function buildPhone(el, spec, parts, brand) {
  el.appendChild(statusBar());
  const small = !!(spec.back || spec.form || spec.success);
  // a result screen speaks for itself: no title bar unless one is given
  if (spec.title !== false && !(spec.success && spec.title == null)) {
    const bar = h('div', `bar${small ? ' small' : ''}`);
    if (small && spec.back !== false && !spec.success) { const b = h('span', 'back'); b.appendChild(icon('back', 22, 2.2)); bar.appendChild(b); }
    if (!small && spec.avatar !== false && (brand.user || spec.user)) {
      const name = spec.user || brand.user;
      const av = h('span', 'avatar', initials(name));
      av.style.cssText = 'width:38px;height:38px;font-size:13px;background:var(--accent)';
      bar.appendChild(av);
    }
    bar.appendChild(h('h2', '', spec.title ?? brand.name ?? ''));
    if (!small) { const sp = h('span', ''); sp.style.flex = '1'; bar.appendChild(sp); const bell = h('span', 'muted'); bell.appendChild(icon('bell', 22, 1.9)); bar.appendChild(bell); }
    el.appendChild(bar);
  }
  const body = h('div', 'body');
  if (spec.search) { const s = h('div', 'search'); s.append(icon('search', 18, 2), h('span', '', spec.search)); body.appendChild(s); }
  if (spec.hero) {
    const H = statOf(spec.hero);
    const c = h('div', 'card hero');
    c.appendChild(h('div', 'lab', H.label || ''));
    const wrap = h('div', 'valwrap');
    const v = h('div', 'val num', String(H.value ?? ''));
    const skel = h('i', 'skel-bar');
    wrap.append(skel, v);
    c.appendChild(wrap);
    parts.figures.push({ el: v, skel, fig: parseFigure(H.value ?? ''), label: H.label });
    if (H.note) { const n = h('div', 'muted', H.note); n.style.fontSize = '12.5px'; c.appendChild(n); }
    if (spec.hero.chart !== false) { const svg = svgEl('svg'); c.appendChild(svg); parts.charts.push({ svg, spec: { type: 'area', ...(spec.hero.chart || {}) }, compact: true, card: c }); }
    body.appendChild(c);
    parts.find.push({ label: H.label, el: c, kind: 'stat' });
  }
  if (spec.stats?.length) {
    const g = h('div', 'stats');
    spec.stats.slice(0, 4).forEach((s, i) => g.appendChild(statCard(s, i, parts, { compact: true })));
    body.appendChild(g);
  }
  if (spec.chart) { const c = chartCard(spec.chart, parts); c.style.height = '210px'; body.appendChild(c); }
  if (spec.rating) {
    // stars to tap: empty outlines that fill one after another when tapped (a tap on "stars" or on the label)
    const R = Array.isArray(spec.rating) ? { label: spec.rating[0], value: spec.rating[1] ?? 5 } : typeof spec.rating === 'object' ? spec.rating : { label: String(spec.rating), value: 5 };
    const card = h('div', 'card rating');
    if (R.label) card.appendChild(h('div', 'k', String(R.label)));
    const row = h('div', 'stars');
    const fills = [];
    for (let i = 0; i < 5; i++) {
      const st = h('span', 'star');
      st.appendChild(starSvg(false));
      const f = h('span', 'fill');
      f.appendChild(starSvg(true));
      st.appendChild(f);
      row.appendChild(st);
      if (i < Math.max(0, Math.min(5, Math.round(+R.value || 5)))) fills.push(f);
    }
    card.appendChild(row);
    body.appendChild(card);
    parts.find.push({ label: 'stars', el: row, kind: 'rating', fills });
    if (R.label) parts.find.push({ label: String(R.label), el: row, kind: 'rating', fills });
  }
  if (Array.isArray(spec.chips) && spec.chips.length) {
    // things to say, to tap: each fills with the brand colour when chosen
    const wrap = h('div', 'chips');
    for (const t of spec.chips.slice(0, 8)) {
      const ch = h('span', 'chip');
      const on = h('i', 'on');
      ch.append(on, h('span', '', String(t)));
      wrap.appendChild(ch);
      parts.find.push({ label: String(t), el: ch, kind: 'chip', fill: on });
    }
    body.appendChild(wrap);
  }
  if (spec.form) {
    const F = Array.isArray(spec.form) ? spec.form : spec.form.fields || [];
    const card = h('div', 'card form');
    F.forEach((p0) => {
      const p = pairOf(p0);
      const f = h('div', /amount|total|price|fee/i.test(String(p.k)) ? 'field big' : 'field');
      const v = h('div', 'v', p.v == null ? '' : String(p.v));
      f.append(h('div', 'k', p.k), v);
      card.appendChild(f);
      parts.fields.push({ label: p.k, el: f, value: v, text: p.v == null ? '' : String(p.v) });
      parts.find.push({ label: p.k, el: f, kind: 'field', value: v });
    });
    body.appendChild(card);
  }
  if (spec.toggle) {
    const T = Array.isArray(spec.toggle) ? { label: spec.toggle[0], on: spec.toggle[1] !== false } : spec.toggle;
    const card = h('div', 'card toggle');
    const sw = h('span', `switch${T.on ? ' on' : ''}`);
    sw.appendChild(h('i'));
    card.append(h('span', '', T.label), sw);
    body.appendChild(card);
    parts.toggles.push({ label: T.label, el: sw });
    parts.find.push({ label: T.label, el: card, kind: 'toggle', sw });
  }
  const amounts = Array.isArray(spec.form) ? spec.form.map((p0) => figureOf(pairOf(p0).v)).filter((f) => f && f.currency) : [];
  const totalFig = spec.total ? figureOf(pairOf(spec.total).v) : null;
  const repeats = !!(totalFig && amounts.length === 1 && Math.abs(amounts[0].value - totalFig.value) < 0.5);
  if (spec.total && !repeats) {
    const p = pairOf(spec.total);
    const t = h('div', 'total');
    const b = h('b', 'num', String(p.v));
    t.append(h('span', 'muted', p.k), b);
    body.appendChild(t);
  }
  if (spec.success) {
    const S = typeof spec.success === 'object' ? spec.success : { title: String(spec.success) };
    const d = h('div', 'done');
    const ring = h('div', 'ring');
    ring.appendChild(h('div', 'disc'));
    const svg = svgEl('svg', { viewBox: '0 0 92 92' });
    const circ = svgEl('circle', { cx: 46, cy: 46, r: 40, fill: 'none', stroke: 'var(--good)', 'stroke-width': 4, 'stroke-linecap': 'round', transform: 'rotate(-90 46 46)' });
    const tick = svgEl('path', { d: 'M29 47.5 41 59 63 35', fill: 'none', stroke: 'var(--good)', 'stroke-width': 5.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    svg.append(circ, tick);
    ring.appendChild(svg);
    d.appendChild(ring);
    const title = h('div', 'title', S.title || 'Done');
    d.appendChild(title);
    let amount = null;
    if (S.value) { amount = h('div', 'amount num', String(S.value)); d.appendChild(amount); }
    if (S.note) { const n = h('div', 'muted', S.note); n.style.fontSize = '14px'; d.appendChild(n); }
    let details = null;
    if (S.rows?.length) { details = h('div', 'card'); S.rows.forEach((r) => { const p = pairOf(r); const kv = h('div', 'kv'); kv.append(h('span', '', p.k), h('span', 'num', String(p.v))); details.appendChild(kv); }); d.appendChild(details); }
    body.appendChild(d);
    parts.success = { ring, circ, tick, title, amount, details, disc: ring.firstChild, fig: S.value ? parseFigure(S.value) : null };
  }
  if (spec.chat) {
    const c = h('div', 'chat');
    spec.chat.forEach((m) => { const me = (m.from || m.who) === 'me' || m.me; const b = h('div', `msg ${me ? 'me' : 'them'}`, m.text || m); c.appendChild(b); parts.messages.push(b); });
    body.appendChild(c);
  }
  if (spec.list) body.appendChild(listCard(spec.list, parts, { max: spec.button && !spec.dock ? 3 : 4 }));
  el.appendChild(body);
  if (spec.button) {
    // the main action sits right under the figures, where a thumb would find it; with no figures, in a dock at the bottom
    const anchor = body.querySelector('.stats') || body.querySelector('.hero');
    const dock = spec.dock !== false && (spec.form || spec.success || spec.dock || !anchor);
    const b = button(String(spec.button), parts);
    if (dock) { const d = h('div', 'dock'); d.appendChild(b); el.appendChild(d); }
    else anchor.after(b);
  }
  if (spec.tabs !== false && !small) {
    const tabs = h('div', 'tabs');
    (spec.tabs || ['Home', 'Activity', 'Payments', 'Profile']).slice(0, 5).forEach((t, i) => {
      const s = h('span', i === 0 ? 'on' : '');
      s.append(icon(iconFor(t), 24, 1.9), h('span', '', t));
      tabs.appendChild(s);
      parts.find.push({ label: t, el: s, kind: 'tab' });
    });
    el.appendChild(tabs);
  }
}

/** The result arrives: the ring closes and the tick draws. settled: the words are already there (a sheet carries them up). */
function introSuccess(tl, S, at, settled = false) {
  tl.fromTo(S.disc, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(1.6)' }, at);
  tl.fromTo(S.circ, { draw: 0 }, { draw: 1, duration: 0.4, ease: 'power2.inOut' }, at);
  tl.fromTo(S.tick, { draw: 0 }, { draw: 1, duration: 0.25, ease: 'power3.out' }, at + 0.3);
  if (settled) return at + 0.6;
  tl.fromTo(S.title, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, at + 0.12);
  if (S.amount) tl.fromTo(S.amount, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, at + 0.16);
  if (S.details) tl.fromTo(S.details, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power3.out' }, at + 0.24);
  return at + 0.64;
}
