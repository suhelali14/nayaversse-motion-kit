// Product UI, drawn on a 2D canvas from a short description: one believable app (a browser window, a
// side navigation, a page) seen on four of its pages, and its phone app. Every screen animates from u
// (seconds since it appeared). Screens are designed on a 1280x800 grid and drawn at the canvas's own
// size, so they stay sharp when a panel fills the frame (callers may pass a smaller grid for larger type). Sample titles and numbers are marked
// "Sample data" in the side bar unless the film gives its own.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const outCubic = (x) => 1 - (1 - clamp(x)) ** 3;
const outBack = (x) => { x = clamp(x); const c = 1.4; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };

export const theme = (accent = '#6d7dff', accent2 = '#a35cff') => ({ bg: '#080a17', side: 'rgba(255,255,255,0.028)', card: 'rgba(255,255,255,0.055)', card2: 'rgba(255,255,255,0.105)', line: 'rgba(255,255,255,0.13)', text: '#f4f5ff', dim: '#a9aed8', faint: 'rgba(169,174,216,0.6)', accent, accent2, good: '#3ddc97' });

/** A canvas for a screen: 1280x800 on the design grid, drawn at 1.5x. */
export function makeScreen(w = 1920, h = 1200) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// ---------------------------------------------------------------- drawing helpers

function rr(g, x, y, w, h, r, fill, stroke, lw = 1.5) { g.beginPath(); g.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } }
function txt(g, s, x, y, font, color, align = 'left') { g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }
function grad(g, x0, y0, x1, y1, a, b) { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, a); gr.addColorStop(1, b); return gr; }
const hue = (g, T, x0, x1) => grad(g, x0, 0, x1, 0, T.accent, T.accent2);
function fit(g, s, maxW, font) { g.font = font; if (g.measureText(s).width <= maxW) return s; let t = String(s); while (t.length > 2 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1); return `${t.trimEnd()}…`; }
function wrap(g, s, maxW, font, maxLines = 3) {
  g.font = font;
  const out = []; let line = '';
  for (const w of String(s).split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line);
  return out.slice(0, maxLines);
}
/** A value such as "24.8K", "1,930" or "+38%" counting up from 0. */
export function counting(value, k) {
  return String(value).replace(/\d[\d,]*(\.\d+)?/, (n) => {
    const plain = n.replace(/,/g, ''), dec = (plain.split('.')[1] || '').length;
    const v = (parseFloat(plain) * outCubic(k)).toFixed(dec);
    return n.includes(',') ? v.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : v;
  });
}
function tick(g, x, y, s, color, k = 1) { g.save(); g.strokeStyle = color; g.lineWidth = s * 0.2; g.lineCap = g.lineJoin = 'round'; g.setLineDash([s * 2, s * 2]); g.lineDashOffset = s * 2 * (1 - clamp(k)); g.beginPath(); g.moveTo(x - s * 0.45, y); g.lineTo(x - s * 0.1, y + s * 0.35); g.lineTo(x + s * 0.5, y - s * 0.35); g.stroke(); g.restore(); }
function pill(g, s, x, y, T, { color = T.dim, bg = 'rgba(255,255,255,0.07)', font = '600 17px Inter', align = 'left', stroke = null, h = 32 } = {}) {
  g.font = font; const w = g.measureText(s).width + 26;
  const x0 = align === 'right' ? x - w : x;
  rr(g, x0, y - h / 2, w, h, h / 2, bg, stroke);
  txt(g, s, x0 + w / 2, y + 6, font, color, 'center');
  return w;
}
/** The brand mark in small: a faceted gem (the same crystal the film uses), white on its tile. */
function gem(g, cx, cy, r) {
  const pts = Array.from({ length: 6 }, (_, i) => [cx + Math.sin((i * Math.PI) / 3) * r * 0.88, cy - Math.cos((i * Math.PI) / 3) * r]);
  g.save(); g.lineJoin = 'round'; g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); [0, 2, 4].forEach((i) => { g.moveTo(cx, cy + r * 0.12); g.lineTo(pts[i][0], pts[i][1]); }); g.stroke();
  g.restore();
}

// small line icons for the side navigation, on a 20 px grid
const NAV_ICONS = [
  (g) => { g.strokeRect(3, 3, 6, 6); g.strokeRect(11, 3, 6, 6); g.strokeRect(3, 11, 6, 6); g.strokeRect(11, 11, 6, 6); },
  (g) => { g.beginPath(); g.moveTo(3, 12); g.lineTo(12, 5); g.lineTo(12, 15); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(15, 8); g.lineTo(17, 7); g.moveTo(15, 12); g.lineTo(17, 13); g.stroke(); },
  (g) => { g.beginPath(); g.moveTo(3, 16); g.lineTo(8, 10); g.lineTo(12, 13); g.lineTo(17, 5); g.stroke(); },
  (g) => { g.beginPath(); g.arc(10, 10, 7, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(10, 10, 2.5, 0, Math.PI * 2); g.stroke(); },
];

/** The page behind everything: near-black, tinted by the film's two colours, with a soft sheen like glass. */
function page(g, W, H, T) {
  rr(g, 0, 0, W, H, 0, T.bg);
  const a = g.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, W * 0.7); a.addColorStop(0, `${T.accent2}26`); a.addColorStop(1, `${T.accent2}00`);
  g.fillStyle = a; g.fillRect(0, 0, W, H);
  const b = g.createRadialGradient(W * 0.1, H, 0, W * 0.1, H, W * 0.6); b.addColorStop(0, `${T.accent}1f`); b.addColorStop(1, `${T.accent}00`);
  g.fillStyle = b; g.fillRect(0, 0, W, H);
  const sh = g.createLinearGradient(0, 0, W * 0.6, H); sh.addColorStop(0, 'rgba(255,255,255,0.05)'); sh.addColorStop(0.35, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(0, 0, W, H);
}

/**
 * The app everyone sees: a browser bar, a side navigation with the brand, and the page area.
 * Returns the page area { x, y, w, h } on the 1280x800 grid.
 */
function shell(g, W, H, T, { brand = 'App', nav = ['Overview', 'Campaigns', 'Analytics', 'Opportunities'], active = 0, url = '', sample = true } = {}) {
  const k = g.canvas.width / W;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, W, H);
  page(g, W, H, T);
  g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(0, 0, W, 54);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.beginPath(); g.arc(28 + i * 22, 27, 6.5, 0, Math.PI * 2); g.fillStyle = c; g.fill(); });
  rr(g, W / 2 - 210, 12, 420, 30, 15, 'rgba(255,255,255,0.06)');
  txt(g, url || `${String(brand).toLowerCase()} / ${String(nav[active] || '').toLowerCase()}`, W / 2, 33, '500 16px Inter', T.dim, 'center');
  g.fillStyle = T.line; g.fillRect(0, 54, W, 1.5);
  // side navigation
  const sw = 212;
  g.fillStyle = T.side; g.fillRect(0, 56, sw, H - 56);
  g.fillStyle = T.line; g.fillRect(sw, 56, 1.5, H - 56);
  rr(g, 24, 80, 36, 36, 10, grad(g, 24, 80, 60, 116, T.accent, T.accent2));
  gem(g, 42, 98, 11);
  txt(g, fit(g, brand, 120, '800 23px Jakarta'), 72, 106, '800 23px Jakarta', T.text);
  nav.slice(0, 5).forEach((n, i) => {
    const y = 152 + i * 52, on = i === active;
    if (on) { rr(g, 14, y - 2, sw - 28, 44, 11, `${T.accent}30`); rr(g, 14, y + 8, 4, 24, 2, T.accent); }
    g.save(); g.translate(30, y + 10); g.strokeStyle = on ? T.text : T.dim; g.lineWidth = 1.8; g.lineJoin = g.lineCap = 'round'; NAV_ICONS[i % NAV_ICONS.length](g); g.restore();
    txt(g, fit(g, n, 130, '500 18px Inter'), 62, y + 27, `${on ? 700 : 500} 18px Inter`, on ? T.text : T.dim);
  });
  if (sample) txt(g, 'Sample data', 28, H - 26, '500 15px Inter', T.faint);
  return { x: sw + 30, y: 56, w: W - sw - 58, h: H - 56 };
}

const SAMPLE = {
  dashboard: {
    title: 'Campaign overview', period: 'Last 30 days',
    kpis: [{ label: 'Reach', value: '128.4K', delta: '+12%' }, { label: 'Engagement rate', value: '6.4%', delta: '+0.8 pts' }, { label: 'New leads', value: '1,842', delta: '+18%' }, { label: 'Conversions', value: '312', delta: '+9%' }],
    chart: { title: 'Growth analytics', tag: 'This month', points: [22, 26, 24, 31, 35, 33, 42, 47, 45, 56, 63, 72], labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4'] },
    engagement: { title: 'Engagement metrics', rows: [{ label: 'Likes', value: '8,214', share: 0.86 }, { label: 'Comments', value: '1,306', share: 0.44 }, { label: 'Shares', value: '944', share: 0.33 }, { label: 'Saves', value: '2,087', share: 0.58 }] },
    bars: { title: 'Marketing performance', unit: 'Conversions', items: [{ label: 'Email', value: 133 }, { label: 'Social', value: 97 }, { label: 'Search', value: 62 }] },
  },
  flow: { title: 'New campaign', channels: ['Email', 'Social', 'Search ads'], steps: ['Audience', 'Message', 'Schedule', 'Launch'], draft: 'Draft', done: 'Campaign live' },
  chart: { title: 'Growth analytics', period: 'Last 8 weeks', metric: 'Total leads', value: '1,284', delta: '+38%', points: [18, 22, 21, 27, 30, 29, 37, 41, 40, 49, 55, 64], labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'], channels: [{ label: 'Social', value: 38 }, { label: 'Search', value: 31 }, { label: 'Email', value: 19 }, { label: 'Referral', value: 12 }] },
  radar: { title: 'Opportunity finder', tag: 'Scanning', cta: 'Create campaign', blips: [{ a: 5.3, r: 0.62 }, { a: 2.5, r: 0.7 }, { a: 0.9, r: 0.5 }], cards: [{ label: 'A new audience is searching for you', score: 87 }, { label: 'Rising search interest', score: 78 }, { label: 'Win-back list', score: 64 }] },
};
/** The sample content a screen shows when a film gives none (also read by callers that want a call-out). */
export const sampleOf = (kind, data) => ({ ...(SAMPLE[kind] || {}), ...(data || {}) });

function area(g, x, y, w, h, pts, T, k, { labels = [], grid = 3 } = {}) {
  const mn = Math.min(...pts), mx = Math.max(...pts);
  const px = (i) => x + (i / (pts.length - 1)) * w, py = (v) => y + h - ((v - mn) / (mx - mn || 1)) * h * 0.84 - h * 0.06;
  g.save();
  g.strokeStyle = T.line; g.lineWidth = 1;
  for (let i = 0; i <= grid; i++) { g.beginPath(); g.moveTo(x, y + (h * i) / grid); g.lineTo(x + w, y + (h * i) / grid); g.stroke(); }
  labels.forEach((l, i) => txt(g, l, x + ((i + 0.5) / labels.length) * w, y + h + 26, '500 15px Inter', T.faint, 'center'));
  g.beginPath(); g.rect(x, y - 12, w * clamp(k) + 4, h + 24); g.clip();
  const path = () => { g.beginPath(); pts.forEach((v, i) => (i ? g.lineTo(px(i), py(v)) : g.moveTo(px(i), py(v)))); };
  path(); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fillStyle = grad(g, 0, y, 0, y + h, `${T.accent}66`, `${T.accent}00`); g.fill();
  path(); g.strokeStyle = hue(g, T, x, x + w); g.lineWidth = 4; g.lineJoin = 'round'; g.shadowColor = T.accent; g.shadowBlur = 16; g.stroke();
  g.restore();
  if (k > 0.02) {
    const f = clamp(k) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), q = f - i;
    const cx = px(i) + (px(i + 1) - px(i)) * q, cy = py(pts[i]) + (py(pts[i + 1]) - py(pts[i])) * q;
    g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fillStyle = '#fff'; g.shadowColor = T.accent2; g.shadowBlur = 20; g.fill(); g.shadowBlur = 0;
    return [cx, cy];
  }
  return null;
}
const cardBox = (g, x, y, w, h, T, title, tag) => {
  rr(g, x, y, w, h, 16, T.card, T.line);
  if (!title) return;
  const t = fit(g, title, w - 40, '700 20px Jakarta');
  txt(g, t, x + 20, y + 36, '700 20px Jakarta', T.text);
  g.font = '700 20px Jakarta'; const tw = g.measureText(t).width; g.font = '600 15px Inter';
  if (tag && tw + g.measureText(tag).width + 64 < w) txt(g, tag, x + w - 20, y + 35, '600 15px Inter', T.accent2, 'right');
};

// ---------------------------------------------------------------- screens

/** The overview: four numbers, a growth line, engagement metrics and channel performance. */
export function drawDashboard(g, W, H, T, d0, u, { brand = 'App' } = {}) {
  const d = sampleOf('dashboard', d0);
  // an older description may still give a donut: read it as the engagement card's title
  const eng = { ...SAMPLE.dashboard.engagement, ...(d.engagement || {}), ...(d.donut?.title ? { title: d.donut.title } : {}) };
  const a = shell(g, W, H, T, { brand, nav: d.nav, active: 0, url: d.url, sample: d.sample !== false });
  txt(g, d.title, a.x, a.y + 56, '800 31px Jakarta', T.text);
  pill(g, d.period, a.x + a.w, a.y + 46, T, { align: 'right' });
  const tw = (a.w - 3 * 16) / 4;
  d.kpis.slice(0, 4).forEach((kp, i) => {
    const k = outBack(seg(u, 0.1 + i * 0.09, 0.55 + i * 0.09)), x = a.x + i * (tw + 16), y = a.y + 82 + (1 - k) * 20;
    g.globalAlpha = clamp(seg(u, 0.1 + i * 0.09, 0.35 + i * 0.09));
    rr(g, x, y, tw, 112, 16, T.card, T.line);
    txt(g, fit(g, kp.label, tw - 36, '500 17px Inter'), x + 18, y + 33, '500 17px Inter', T.dim);
    txt(g, counting(kp.value, seg(u, 0.25 + i * 0.09, 1.4 + i * 0.09)), x + 18, y + 77, '800 34px Jakarta', T.text);
    if (kp.delta) txt(g, kp.delta, x + 18, y + 99, '700 15px Inter', T.good);
    g.globalAlpha = 1;
  });
  const cy = a.y + 212, ch = a.y + a.h - cy - 24, cw = a.w * 0.56;
  g.globalAlpha = seg(u, 0.45, 0.75);
  cardBox(g, a.x, cy, cw, ch, T, d.chart.title, d.chart.tag);
  g.globalAlpha = 1;
  area(g, a.x + 22, cy + 62, cw - 44, ch - 118, d.chart.points, T, seg(u, 0.75, 2.2), { labels: d.chart.labels || [] });
  // engagement metrics: a row per measure
  const rx = a.x + cw + 16, rw = a.w - cw - 16, eh = ch * 0.54;
  g.globalAlpha = seg(u, 0.55, 0.85);
  cardBox(g, rx, cy, rw, eh, T, eng.title);
  g.globalAlpha = 1;
  const rows = eng.rows.slice(0, Math.max(2, Math.min(4, Math.floor((eh - 62) / 34)))), rh = (eh - 62) / rows.length;
  rows.forEach((r, i) => {
    const y = cy + 56 + i * rh, k = outCubic(seg(u, 0.85 + i * 0.1, 1.7 + i * 0.1));
    txt(g, r.label, rx + 20, y + 15, '500 16px Inter', T.dim);
    txt(g, counting(r.value, seg(u, 0.85 + i * 0.1, 1.7 + i * 0.1)), rx + rw - 20, y + 15, '700 16px Inter', T.text, 'right');
    rr(g, rx + 20, y + 24, rw - 40, 7, 3.5, 'rgba(255,255,255,0.07)');
    rr(g, rx + 20, y + 24, Math.max(7, (rw - 40) * (r.share ?? 0.5) * k), 7, 3.5, hue(g, T, rx, rx + rw));
  });
  // marketing performance: channels with their numbers
  const by = cy + eh + 16, bh = ch - eh - 16;
  g.globalAlpha = seg(u, 0.65, 0.95);
  cardBox(g, rx, by, rw, bh, T, d.bars.title, d.bars.unit);
  g.globalAlpha = 1;
  const items = d.bars.items.slice(0, Math.max(2, Math.min(3, Math.floor((bh - 54) / 24)))), mx = Math.max(...items.map((b) => b.value), 1), ih = (bh - 54) / items.length;
  items.forEach((b, i) => {
    const y = by + 50 + i * ih, k = outCubic(seg(u, 1.0 + i * 0.12, 1.9 + i * 0.12));
    txt(g, b.label, rx + 20, y + 14, '500 16px Inter', T.dim);
    rr(g, rx + 92, y + 3, rw - 168, 12, 6, 'rgba(255,255,255,0.07)');
    rr(g, rx + 92, y + 3, Math.max(12, (rw - 168) * (b.value / mx) * 0.96 * k), 12, 6, hue(g, T, rx + 92, rx + rw));
    txt(g, String(Math.round(b.value * k)), rx + rw - 20, y + 15, '700 16px Inter', T.text, 'right');
  });
}

/** A campaign being set up: channels switch on, the steps tick off, and the campaign goes live. */
export function drawFlow(g, W, H, T, d0, u, { brand = 'App' } = {}) {
  const d = sampleOf('flow', d0);
  const a = shell(g, W, H, T, { brand, nav: d.nav, active: 1, url: d.url, sample: d.sample !== false });
  const steps = d.steps.slice(0, 5).map((s) => (typeof s === 'string' ? { name: s } : s)), n = steps.length;
  const t0 = 1.15, per = 0.42, live = seg(u, t0 + n * per, t0 + n * per + 0.35);
  txt(g, d.title, a.x, a.y + 56, '800 31px Jakarta', T.text);
  pill(g, live > 0.5 ? d.done : d.draft, a.x + a.w, a.y + 46, T, live > 0.5 ? { align: 'right', color: T.good, bg: 'rgba(61,220,151,0.14)', stroke: T.good, font: '700 17px Inter' } : { align: 'right' });
  // channels: three switches that turn on
  txt(g, 'Channels', a.x, a.y + 104, '600 16px Inter', T.dim);
  const chans = d.channels.slice(0, 3), cw = (a.w - (chans.length - 1) * 14) / chans.length;
  chans.forEach((c, i) => {
    const on = outCubic(seg(u, 0.3 + i * 0.22, 0.55 + i * 0.22)), x = a.x + i * (cw + 14), y = a.y + 120;
    rr(g, x, y, cw, 58, 14, T.card, on > 0.5 ? T.accent : T.line);
    txt(g, c, x + 20, y + 36, '600 19px Inter', T.text);
    rr(g, x + cw - 72, y + 16, 52, 26, 13, on > 0.5 ? hue(g, T, x + cw - 72, x + cw - 20) : 'rgba(255,255,255,0.12)');
    g.beginPath(); g.arc(x + cw - 59 + 26 * on, y + 29, 10, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  });
  // automation: the steps, ticked one by one
  txt(g, 'Automation', a.x, a.y + 220, '600 16px Inter', T.dim);
  const top = a.y + 236, rh = Math.min(66, (a.y + a.h - top - 118) / n);
  steps.forEach((s, i) => {
    const on = seg(u, t0 + i * per, t0 + i * per + 0.3), y = top + i * rh, inK = seg(u, 0.15 + i * 0.07, 0.4 + i * 0.07);
    g.globalAlpha = inK;
    rr(g, a.x, y, a.w, rh - 10, 13, on > 0 ? T.card2 : T.card, on > 0 ? `${T.accent}99` : T.line);
    const cyy = y + (rh - 10) / 2;
    g.beginPath(); g.arc(a.x + 34, cyy, 15, 0, Math.PI * 2); g.fillStyle = on > 0 ? hue(g, T, a.x + 19, a.x + 49) : 'rgba(255,255,255,0.08)'; g.fill();
    if (on > 0) tick(g, a.x + 34, cyy, 13, '#fff', on);
    txt(g, s.name, a.x + 64, cyy + 7, '600 20px Inter', on > 0 ? T.text : T.dim);
    txt(g, s.detail || (on > 0.9 ? 'Done' : on > 0 ? 'Working' : 'Waiting'), a.x + a.w - 22, cyy + 6, '500 17px Inter', on > 0.9 ? T.good : T.faint, 'right');
    g.globalAlpha = 1;
  });
  // progress, then live
  const done = seg(u, t0, t0 + n * per), by = a.y + a.h - 100;
  rr(g, a.x, by, a.w, 76, 16, T.card, live > 0.5 ? T.good : T.line);
  txt(g, live > 0.5 ? d.done : 'Building the campaign', a.x + 22, by + 32, '700 19px Jakarta', T.text);
  txt(g, `${Math.round(done * 100)}%`, a.x + a.w - 22, by + 32, '800 19px Jakarta', live > 0.5 ? T.good : T.text, 'right');
  rr(g, a.x + 22, by + 46, a.w - 44, 10, 5, 'rgba(255,255,255,0.08)');
  rr(g, a.x + 22, by + 46, Math.max(10, (a.w - 44) * done), 10, 5, live > 0.5 ? T.good : hue(g, T, a.x, a.x + a.w));
}

/** Growth analytics: a headline number, the line behind it, where it comes from, and what to notice. */
export function drawChart(g, W, H, T, d0, u, { brand = 'App' } = {}) {
  const d = sampleOf('chart', d0);
  const a = shell(g, W, H, T, { brand, nav: d.nav, active: 2, url: d.url, sample: d.sample !== false });
  txt(g, d.title, a.x, a.y + 56, '800 31px Jakarta', T.text);
  pill(g, d.period, a.x + a.w, a.y + 46, T, { align: 'right' });
  const chans = (d.channels || []).slice(0, 4), hasCh = chans.length > 0;
  const cy = a.y + 82, ch = a.h - 82 - (hasCh ? 196 : 24);
  cardBox(g, a.x, cy, a.w, ch, T);
  txt(g, d.metric, a.x + 22, cy + 34, '500 17px Inter', T.dim);
  const v = counting(d.value, seg(u, 0.4, 1.9));
  txt(g, v, a.x + 22, cy + 82, '800 46px Jakarta', T.text);
  g.font = '800 46px Jakarta'; const vw = g.measureText(v).width;
  if (d.delta) pill(g, d.delta, a.x + 36 + vw, cy + 66, T, { color: T.good, bg: 'rgba(61,220,151,0.14)', font: '700 17px Inter' });
  const tip = area(g, a.x + 22, cy + 108, a.w - 44, ch - 156, d.points, T, seg(u, 0.35, 2.3), { labels: d.labels || [], grid: 4 });
  if (tip && seg(u, 2.2, 2.5) > 0) {   // a tooltip on the last point
    g.globalAlpha = seg(u, 2.2, 2.5);
    const s = `${d.metric}: ${d.value}`; g.font = '600 16px Inter'; const w = g.measureText(s).width + 26;
    rr(g, tip[0] - w - 14, tip[1] - 46, w, 34, 10, '#10142c', T.accent);
    txt(g, s, tip[0] - 14 - w / 2, tip[1] - 24, '600 16px Inter', T.text, 'center');
    g.globalAlpha = 1;
  }
  if (!hasCh) return;
  // where it comes from: a tile per source, the largest marked
  const top = Math.max(...chans.map((c) => c.value)), sy = cy + ch + 14, sw = (a.w - (chans.length - 1) * 12) / chans.length;
  chans.forEach((c, i) => {
    const k = outBack(seg(u, 1.3 + i * 0.1, 1.75 + i * 0.1)), x = a.x + i * (sw + 12), best = c.value === top;
    g.globalAlpha = clamp(k);
    rr(g, x, sy + (1 - k) * 14, sw, 78, 14, best ? T.card2 : T.card, best ? T.accent : T.line);
    txt(g, c.label, x + 16, sy + 30 + (1 - k) * 14, '500 16px Inter', T.dim);
    txt(g, `${Math.round(c.value * outCubic(seg(u, 1.4 + i * 0.1, 2.2 + i * 0.1)))}%`, x + sw - 16, sy + 31 + (1 - k) * 14, '800 20px Jakarta', T.text, 'right');
    rr(g, x + 16, sy + 50 + (1 - k) * 14, sw - 32, 8, 4, 'rgba(255,255,255,0.07)');
    rr(g, x + 16, sy + 50 + (1 - k) * 14, Math.max(8, (sw - 32) * (c.value / top) * outCubic(seg(u, 1.4 + i * 0.1, 2.2 + i * 0.1))), 8, 4, hue(g, T, x, x + sw));
    g.globalAlpha = 1;
  });
  const best = chans.find((c) => c.value === top), ik = seg(u, 2.3, 2.7);
  if (ik > 0) {
    g.globalAlpha = ik;
    rr(g, a.x, sy + 92, a.w, 48, 12, `${T.accent}26`, `${T.accent}66`);
    g.beginPath(); g.arc(a.x + 26, sy + 116, 6, 0, Math.PI * 2); g.fillStyle = T.accent2; g.fill();
    txt(g, d.insight || `${best.label} brings the most: ${best.value}% of the total`, a.x + 46, sy + 122, '600 17px Inter', T.text);
    g.globalAlpha = 1;
  }
}

/** A radar that sweeps and finds opportunities; the best one becomes a card with a score and a button. */
export function drawRadar(g, W, H, T, d0, u, { brand = 'App' } = {}) {
  const d = sampleOf('radar', d0);
  const a = shell(g, W, H, T, { brand, nav: d.nav, active: 3, url: d.url, sample: d.sample !== false });
  txt(g, d.title, a.x, a.y + 56, '800 31px Jakarta', T.text);
  pill(g, d.tag, a.x + a.w, a.y + 46, T, { align: 'right', color: T.accent2 });
  const cards = d.cards.slice(0, 3), lw = a.w * 0.5;
  const cx = a.x + lw / 2, cy = a.y + 82 + (a.h - 106) / 2, R = Math.min(lw / 2 - 16, (a.h - 130) / 2);
  cardBox(g, a.x, a.y + 82, lw, a.h - 106, T);
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.5;
  [1, 0.72, 0.44, 0.18].forEach((k) => { g.beginPath(); g.arc(cx, cy, R * k, 0, Math.PI * 2); g.stroke(); });
  g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
  const speed = 2.3, sweep = (u * speed) % (Math.PI * 2);
  g.save(); g.translate(cx, cy); g.rotate(sweep);
  const cg = g.createConicGradient(0, 0, 0); cg.addColorStop(0, `${T.accent}00`); cg.addColorStop(0.8, `${T.accent}00`); cg.addColorStop(1, `${T.accent}99`);
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, 0, Math.PI * 2); g.fillStyle = cg; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(R, 0); g.stroke(); g.restore();
  d.blips.slice(0, cards.length).forEach((b, i) => {
    const found = u * speed - b.a;                       // the sweep has passed this one
    if (found < 0) return;
    const k = outBack(clamp(found / 0.6)), x = cx + Math.cos(b.a) * R * b.r, y = cy + Math.sin(b.a) * R * b.r, ph = (found * 0.55) % 1;
    g.beginPath(); g.arc(x, y, 12 + 22 * ph, 0, Math.PI * 2); g.strokeStyle = `${T.accent2}${Math.round(150 * (1 - ph)).toString(16).padStart(2, '0')}`; g.lineWidth = 2.5; g.stroke();
    g.beginPath(); g.arc(x, y, 9 * k, 0, Math.PI * 2); g.fillStyle = '#fff'; g.shadowColor = T.accent2; g.shadowBlur = 22; g.fill(); g.shadowBlur = 0;
    // its name beside it, kept inside the radar's card
    if (i > 0) return;
    const name = fit(g, cards[i].label, 190, '600 14px Inter'); g.font = '600 14px Inter';
    const w = g.measureText(name).width + 18, left = x + 16 + w > a.x + lw - 10;
    g.globalAlpha = clamp(found / 0.5 - 0.4);
    rr(g, left ? x - 16 - w : x + 16, y - 13, w, 26, 8, '#0b0d1e', `${T.accent}88`);
    txt(g, name, (left ? x - 16 - w : x + 16) + w / 2, y + 5, '600 14px Inter', T.text, 'center');
    g.globalAlpha = 1;
  });
  // the best one, as a card
  const rx = a.x + lw + 16, rw = a.w - lw - 16, tk = outBack(seg(u, 0.9, 1.45)), topCard = cards[0];
  if (tk > 0) {
    g.globalAlpha = clamp(tk);
    const y = a.y + 82 + (1 - tk) * 20;
    rr(g, rx, y, rw, 268, 16, T.card2, T.accent);
    txt(g, 'TOP OPPORTUNITY', rx + 22, y + 36, '700 14px Inter', T.accent2);
    wrap(g, topCard.label, rw - 44, '700 23px Jakarta', 2).forEach((ln, i) => txt(g, ln, rx + 22, y + 74 + i * 30, '700 23px Jakarta', T.text));
    const sk = outCubic(seg(u, 1.3, 2.3));
    txt(g, 'Opportunity score', rx + 22, y + 156, '500 15px Inter', T.dim);
    txt(g, String(Math.round(+topCard.score * sk)), rx + rw - 56, y + 160, '800 30px Jakarta', T.text, 'right');
    txt(g, '/100', rx + rw - 22, y + 159, '500 15px Inter', T.dim, 'right');
    rr(g, rx + 22, y + 172, rw - 44, 8, 4, 'rgba(255,255,255,0.08)');
    rr(g, rx + 22, y + 172, Math.max(8, (rw - 44) * (+topCard.score / 100) * sk), 8, 4, hue(g, T, rx, rx + rw));
    const bk = seg(u, 2.2, 2.5);
    rr(g, rx + 22, y + 202, rw - 44, 46, 12, hue(g, T, rx, rx + rw));
    g.globalAlpha = clamp(tk) * (0.55 + 0.45 * bk);
    txt(g, d.cta, rx + rw / 2, y + 232, '700 18px Inter', '#fff', 'center');
    g.globalAlpha = 1;
  }
  cards.slice(1).forEach((c, i) => {
    const k = outBack(seg(u, 1.5 + i * 0.35, 2.0 + i * 0.35)), y = a.y + 366 + i * 86 + (1 - k) * 18;
    if (k <= 0) return;
    g.globalAlpha = clamp(k);
    rr(g, rx, y, rw, 72, 14, T.card, T.line);
    txt(g, fit(g, c.label, rw - 110, '600 18px Inter'), rx + 20, y + 43, '600 18px Inter', T.text);
    rr(g, rx + rw - 72, y + 18, 54, 36, 10, `${T.accent}33`);
    txt(g, String(Math.round(+c.score * outCubic(seg(u, 1.6 + i * 0.35, 2.3 + i * 0.35)))), rx + rw - 45, y + 43, '800 18px Jakarta', T.text, 'center');
    g.globalAlpha = 1;
  });
}

/** The same product on a phone (390x844 grid): today's numbers, the growth line, the next opportunity. */
export function drawPhone(g, W, H, T, d0, u, { brand = 'App' } = {}) {
  const d = sampleOf('dashboard', d0), r = sampleOf('radar', null);
  const k = g.canvas.width / W;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, W, H);
  page(g, W, H, T);
  txt(g, '9:41', 34, 38, '600 16px Inter', T.text);
  rr(g, W / 2 - 58, 14, 116, 34, 17, '#03040a');
  rr(g, 24, 74, 36, 36, 10, grad(g, 24, 74, 60, 110, T.accent, T.accent2));
  gem(g, 42, 92, 11);
  txt(g, fit(g, brand, 240, '800 24px Jakarta'), 72, 101, '800 24px Jakarta', T.text);
  txt(g, 'Today', 24, 162, '800 30px Jakarta', T.text);
  d.kpis.slice(2, 4).forEach((kp, i) => {
    const kk = outBack(seg(u, 0.2 + i * 0.12, 0.65 + i * 0.12)), y = 184 + i * 112 + (1 - kk) * 16;
    g.globalAlpha = clamp(kk);
    rr(g, 20, y, W - 40, 98, 18, T.card, T.line);
    txt(g, kp.label, 40, y + 34, '500 16px Inter', T.dim);
    txt(g, counting(kp.value, seg(u, 0.35 + i * 0.12, 1.5 + i * 0.12)), 40, y + 76, '800 32px Jakarta', T.text);
    if (kp.delta) txt(g, kp.delta, W - 40, y + 74, '700 16px Inter', T.good, 'right');
    g.globalAlpha = 1;
  });
  rr(g, 20, 412, W - 40, 216, 18, T.card, T.line);
  txt(g, d.chart.title, 40, 446, '700 18px Jakarta', T.text);
  area(g, 40, 468, W - 80, 136, d.chart.points, T, seg(u, 0.8, 2.2), { grid: 2 });
  const ok = outBack(seg(u, 1.4, 1.9));
  g.globalAlpha = clamp(ok);
  rr(g, 20, 646 + (1 - ok) * 16, W - 40, 122, 18, `${T.accent}30`, T.accent);
  txt(g, 'NEW OPPORTUNITY', 40, 680 + (1 - ok) * 16, '700 13px Inter', T.accent2);
  wrap(g, r.cards[0].label, W - 80, '700 19px Jakarta', 2).forEach((ln, i) => txt(g, ln, 40, 710 + i * 26 + (1 - ok) * 16, '700 19px Jakarta', T.text));
  g.globalAlpha = 1;
  rr(g, W / 2 - 66, H - 22, 132, 5, 2.5, 'rgba(255,255,255,0.5)');
}

export const SCREENS = { dashboard: drawDashboard, flow: drawFlow, chart: drawChart, radar: drawRadar };
/** How long each screen's own animation runs, in seconds. */
export const SCREEN_RUN = { dashboard: 2.4, flow: 3.3, chart: 2.8, radar: 3.0 };
