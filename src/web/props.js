// Objects made from code: every prop is shapes by formula (turned, swept, bent, or a distance field
// meshed by surface nets) and physically based materials, so a film's objects are lit by the same studio
// as its devices and can turn in real 3D. No model files, no pictures of anyone's product.
//
// A prop is { about, size: [w, h, d] in millimetres, parts(seed) -> [[geometry, material]], paint? }.
// Materials are names from MATERIALS (parameters only); a material with `paint` gets a texture drawn by
// code on a canvas (the printing on a receipt, the chip on a card).
import * as S from './shapes.js';
import { sdf } from '../math/sdf.js';

/** Physically based materials as numbers (metalness workflow; colours in sRGB). */
export const MATERIALS = {
  // a little rough, so a highlight on it stays gold instead of blowing out to white
  gold: { color: '#eab84a', metalness: 1, gloss: 0.48 },
  silver: { color: '#dfe2e6', metalness: 1, gloss: 0.8 },
  steel: { color: '#b9bcc2', metalness: 1, gloss: 0.62 },
  copper: { color: '#d99a72', metalness: 1, gloss: 0.7 },
  ceramic: { color: '#f4f2ee', metalness: 0, gloss: 0.86, clearCoat: 0.6 },
  glaze: { color: '#3978f6', metalness: 0, gloss: 0.9, clearCoat: 0.8 },
  paper: { color: '#fbfaf7', metalness: 0, gloss: 0.18 },
  print: { color: '#ffffff', metalness: 0, gloss: 0.2, paint: 'receipt' },
  page: { color: '#ffffff', metalness: 0, gloss: 0.22, paint: 'page' },
  card: { color: '#1d2433', metalness: 0.15, gloss: 0.88, clearCoat: 1, paint: 'card' },
  chip: { color: '#d8b46a', metalness: 1, gloss: 0.7 },
  cardboard: { color: '#c79a62', metalness: 0, gloss: 0.22, paint: 'cardboard' },
  tape: { color: '#d9b27c', metalness: 0, gloss: 0.62 },
  glass: { color: '#e9f1f7', metalness: 0, gloss: 0.97, opacity: 0.28 },
  sand: { color: '#e0b26a', metalness: 0, gloss: 0.1 },
  wood: { color: '#a8774a', metalness: 0, gloss: 0.45 },
  plastic: { color: '#2b2f36', metalness: 0, gloss: 0.6 },
  accent: { color: 'accent', metalness: 0, gloss: 0.72, clearCoat: 0.5 },
  ink: { color: '#22252b', metalness: 0, gloss: 0.5 },
  cloth: { color: '#cfa255', metalness: 0, gloss: 0.15 },
  leaf: { color: '#4f8a4b', metalness: 0, gloss: 0.55 },
  soil: { color: '#4a3527', metalness: 0, gloss: 0.08 },
  // sets (sets.js): tile = the grain's repeat in world pixels; card = the film's printed counter card
  woodtop: { color: '#ffffff', metalness: 0, gloss: 0.46, paint: 'wood', tile: 1100 },
  darkwood: { color: '#ffffff', metalness: 0, gloss: 0.5, paint: 'darkwood', tile: 1100 },
  panelpaint: { color: '#f2f0ea', metalness: 0, gloss: 0.42 },
  cardback: { color: '#ffffff', metalness: 0, gloss: 0.62 },
  qrface: { color: '#ffffff', metalness: 0, gloss: 0.8, clearCoat: 0.5, card: true },
  acrylic: { color: '#eef5fa', metalness: 0, gloss: 0.97, opacity: 0.32 },
  notebook: { color: '#ffffff', metalness: 0, gloss: 0.3, paint: 'notebook' },
};

const R = (rr, y) => [rr, y];

/** The props, by the names films use for objects (the same names as the picture library). */
export const PROPS = {
  coin: {
    about: 'a gold coin with a raised rim',
    size: [28, 28, 2.6],
    pose: [-12, 0], flat: true,
    parts: () => {
      // a profile turned about the axis: the rim raised above the face
      // the face in relief, a raised ring and a shallow dome: its slopes catch different parts of the
      // studio, which is what makes metal read as gold rather than as a flat tint
      const p = [R(0, 0), R(12.2, 0), R(13.6, 0.25), R(14, 0.9), R(14, 1.7), R(13.6, 2.35), R(12.6, 2.6), R(12.2, 2.45), R(11.4, 2.0),
        R(10.2, 2.0), R(9.5, 2.4), R(8.3, 2.4), R(7.6, 2.0), R(6, 2.06), R(4, 2.3), R(2, 2.48), R(0, 2.52)];
      return [[S.place(S.lathe(p, { seg: 64 }), S.rotateX(Math.PI / 2)), 'gold']];
    },
  },
  'credit-card': {
    about: 'a bank card: rounded plastic, a chip, printing by code',
    size: [85.6, 53.98, 0.8],
    pose: [-24, -14], flat: true,
    parts: () => [
      [S.slab({ w: 85.6, h: 53.98, r: 3.2, d: 0.8, f: 0.3, seg: 6, fseg: 2 }), 'card'],
      [S.place(S.slab({ w: 11, h: 8.4, r: 1.2, d: 0.12, f: 0.05, seg: 3, fseg: 1, back: false }), S.translate(-28, 4, 0.12)), 'chip'],
    ],
  },
  receipt: {
    about: 'a printed till receipt curling at its ends',
    size: [58, 120, 6],
    pose: [-14, 8], flat: true,
    parts: () => [[S.grid({ w: 58, h: 120, nx: 12, ny: 48, height: (u, v) => 3.2 * Math.pow(Math.abs(v - 0.5) * 2, 2.2) + 0.6 * Math.sin(u * Math.PI) }), 'print']],
  },
  'page-facing-up': {
    about: 'an A4 invoice, gently bowed',
    size: [105, 148.5, 6],
    pose: [-18, -10], flat: true,
    parts: () => [[S.grid({ w: 105, h: 148.5, nx: 16, ny: 22, height: (u, v) => 4 * Math.pow(Math.abs(u - 0.5) * 2, 2) * 0.6 + 1.6 * Math.pow(1 - v, 3) }), 'page']],
  },
  'hot-beverage': {
    about: 'a ceramic mug with coffee',
    size: [110, 95, 82],
    pose: [6, -30],
    parts: () => {
      const outer = [R(0, 0), R(36, 0), R(39, 2), R(40, 8), R(41, 80), R(41.5, 90), R(40.2, 92)];
      const inner = [R(37.6, 92), R(37.2, 84), R(36.4, 14), R(0.01, 12)];
      const body = S.lathe([...outer, ...inner], { seg: 64, cap: false });
      // the coffee's surface: a profile from the wall in to the axis, so its face points up
      const coffee = S.place(S.lathe([R(36.6, 0), R(0.01, 0)], { seg: 48, cap: false }), S.translate(0, 74, 0));
      // the handle: a loop swept along a curve, its ends buried in the wall
      const path = Array.from({ length: 28 }, (_, i) => { const a = -Math.PI / 2 + (i / 27) * Math.PI; return [40 + 18 * Math.cos(a), 48 + 24 * Math.sin(a), 0]; });
      return [[body, 'ceramic'], [coffee, 'ink'], [S.tube(path, { rad: 5.2, seg: 18 }), 'ceramic']];
    },
  },
  package: {
    about: 'a cardboard box sealed with tape',
    size: [120, 80, 90],
    pose: [10, 32],
    parts: () => [
      [S.place(S.slab({ w: 120, h: 80, r: 3, d: 90, f: 2.5, seg: 4, fseg: 3 }), S.translate(0, 0, 45)), 'cardboard'],
      [S.place(S.slab({ w: 24, h: 81, r: 0.6, d: 91, f: 0.4, seg: 2, fseg: 1 }), S.translate(0, 0, 45.5)), 'tape'],
    ],
  },
  'hourglass-not-done': {
    about: 'an hourglass: glass bulbs on a wooden frame, sand running',
    size: [70, 120, 70],
    parts: () => {
      const bulb = [R(0.01, 6), R(14, 8), R(24, 18), R(26, 32), R(18, 48), R(4, 58), R(2.4, 60), R(4, 62), R(18, 72), R(26, 88), R(24, 102), R(14, 112), R(0.01, 114)];
      const sandLow = [R(0.01, 8), R(18, 10), R(23, 20), R(20, 28), R(0.01, 34)];
      const sandTop = [R(0.01, 84), R(16, 82), R(20, 88), R(0.01, 96)];
      const plate = (y) => S.place(S.lathe([R(0.01, 0), R(32, 0), R(33, 1.5), R(33, 4.5), R(32, 6), R(0.01, 6)], { seg: 48 }), S.translate(0, y, 0));
      const post = (a) => S.place(S.lathe([R(0.01, 0), R(3, 0), R(3.6, 30), R(2.6, 54), R(3.6, 78), R(3, 108), R(0.01, 108)], { seg: 16 }), S.translate(Math.cos(a) * 27, 6, Math.sin(a) * 27));
      return [
        [S.lathe(bulb, { seg: 48, cap: false }), 'glass'],
        [S.lathe(sandLow, { seg: 40 }), 'sand'], [S.lathe(sandTop, { seg: 40 }), 'sand'],
        [S.merge(plate(0), plate(114), post(0.4), post(0.4 + (2 * Math.PI) / 3), post(0.4 + (4 * Math.PI) / 3)), 'wood'],
      ];
    },
  },
  'money-bag': {
    about: 'a cloth money bag tied at the neck, written as one distance formula',
    size: [90, 110, 80],
    parts: () => {
      // a squashed sphere for the body, a short neck, a flared top and a torus for the tie, melted
      // together by smooth unions (distance fields compose by min and smooth min)
      const f = (p) => {
        const body = sdf.sphere([p[0] / 1.0, (p[1] - 38) / 0.92, p[2] / 0.9], 40) * 0.9;
        const neck = sdf.capsule(p, [0, 72, 0], [0, 86, 0], 9);
        const top = sdf.sphere([p[0] / 1.5, (p[1] - 96) / 0.7, p[2] / 1.5], 12) * 0.7;
        const tie = sdf.torus([p[0], p[1] - 80, p[2]], 11, 3.4);
        return sdf.smoothUnion(sdf.smoothUnion(sdf.smoothUnion(body, neck, 8), top, 6), tie, 1.5);
      };
      return [[S.surfaceNets(f, [[-48, -6, -42], [48, 110, 42]], 72), 'cloth']];
    },
  },
  'bar-chart': {
    about: 'three rising bars on a base: growth, without a number',
    size: [110, 100, 40],
    pose: [4, -22], flat: true,
    parts: () => {
      const bar = (x, h2) => S.place(S.slab({ w: 24, h: h2, r: 5, d: 24, f: 3, seg: 6, fseg: 3 }), S.translate(x, h2 / 2 + 6, 12));
      return [
        [S.place(S.slab({ w: 110, h: 40, r: 8, d: 6, f: 2, seg: 6, fseg: 2 }), S.mul(S.translate(0, 6, 0), S.rotateX(-Math.PI / 2))), 'ceramic'],
        [S.merge(bar(-34, 34), bar(0, 58), bar(34, 88)), 'accent'],
      ];
    },
  },
};

/** The props a picture name maps to (the picture library's names for the same things). */
export const PROP_ALIASES = {
  'dollar-banknote': null, coin: 'coin', 'coin-3d': 'coin', 'credit-card': 'credit-card', receipt: 'receipt',
  'page-facing-up': 'page-facing-up', 'page-with-curl': 'page-facing-up', memo: 'page-facing-up', 'hot-beverage': 'hot-beverage',
  package: 'package', 'hourglass-not-done': 'hourglass-not-done', 'hourglass-done': 'hourglass-not-done', 'money-bag': 'money-bag',
  'bar-chart': 'bar-chart', 'chart-increasing': 'bar-chart',
};

/** The prop for an object name, or null. */
export function propFor(name) {
  const k = PROP_ALIASES[name] ?? (PROPS[name] ? name : null);
  return k ? PROPS[k] : null;
}

// ---------------------------------------------------------------------------------------------
// Printing by code: textures drawn on a 2D canvas (u to the right, v up)

/** Draws a material's printing into a 2D context of size w x h. accent: the brand colour. */
export function paint(kind, g, w, h, { accent = '#3978f6', seed = 7 } = {}) {
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  if (kind === 'receipt' || kind === 'page') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    // fibres: faint noise so the paper is not a flat white
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(120,110,90,${0.02 + rnd() * 0.03})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1); }
    const ink = '#2a2d33';
    const line = (x, y, lw, a = 0.55, th = h * 0.012) => { g.fillStyle = `rgba(42,45,51,${a})`; g.fillRect(x, y, lw, th); };
    if (kind === 'receipt') {
      line(w * 0.3, h * 0.06, w * 0.4, 0.8, h * 0.018);
      for (let y = h * 0.14, i = 0; y < h * 0.7; y += h * 0.045, i++) { line(w * 0.1, y, w * (0.3 + rnd() * 0.25)); line(w * 0.74, y, w * 0.16); }
      g.fillStyle = ink; g.fillRect(w * 0.1, h * 0.74, w * 0.8, h * 0.004);
      line(w * 0.1, h * 0.78, w * 0.3, 0.85, h * 0.02); line(w * 0.66, h * 0.78, w * 0.24, 0.85, h * 0.02);
      // a barcode
      for (let x = w * 0.18; x < w * 0.82; x += w * (0.008 + rnd() * 0.014)) { g.fillStyle = ink; g.fillRect(x, h * 0.86, w * (0.004 + rnd() * 0.008), h * 0.07); }
    } else {
      g.fillStyle = accent; g.fillRect(w * 0.1, h * 0.06, w * 0.14, w * 0.14);
      line(w * 0.6, h * 0.07, w * 0.3, 0.7, h * 0.014);
      line(w * 0.6, h * 0.1, w * 0.22, 0.4, h * 0.01);
      line(w * 0.1, h * 0.2, w * 0.35, 0.8, h * 0.02);
      for (let y = h * 0.3; y < h * 0.62; y += h * 0.05) { line(w * 0.1, y, w * (0.35 + rnd() * 0.2), 0.45); line(w * 0.76, y, w * 0.14, 0.55); }
      g.fillStyle = ink; g.fillRect(w * 0.1, h * 0.66, w * 0.8, h * 0.003);
      line(w * 0.56, h * 0.7, w * 0.16, 0.6); line(w * 0.76, h * 0.7, w * 0.14, 0.9, h * 0.016);
    }
  } else if (kind === 'card') {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#1c2433'); gr.addColorStop(1, '#2d3a55');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // soft waves of the brand colour, and the card's own number printed as groups of dots
    g.globalAlpha = 0.35;
    for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(w * (0.75 + k * 0.08), h * (0.2 - k * 0.05), w * 0.5, h * 0.55, 0.4, 0, Math.PI * 2); g.fillStyle = accent; g.fill(); g.globalAlpha *= 0.6; }
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.86)';
    for (let k = 0; k < 4; k++) for (let d = 0; d < 4; d++) { g.beginPath(); g.arc(w * (0.12 + k * 0.17 + d * 0.03), h * 0.68, h * 0.012, 0, Math.PI * 2); g.fill(); }
    g.fillRect(w * 0.12, h * 0.8, w * 0.28, h * 0.035);
  } else if (kind === 'wood' || kind === 'darkwood') {
    const dark = kind === 'darkwood';
    g.fillStyle = dark ? '#5e4330' : '#d8b98f'; g.fillRect(0, 0, w, h);
    // the grain: long fibres along the board, each a gentle wave, darker and lighter by turns
    for (let i = 0; i < 240; i++) {
      const y0 = rnd() * h, amp = 2 + rnd() * 7, f = 0.003 + rnd() * 0.009, ph = rnd() * 6.28;
      g.strokeStyle = dark ? `rgba(${200 + Math.round(rnd() * 30)},${150 + Math.round(rnd() * 30)},110,${(0.04 + rnd() * 0.06).toFixed(3)})` : `rgba(${110 + Math.round(rnd() * 30)},${70 + Math.round(rnd() * 20)},40,${(0.04 + rnd() * 0.07).toFixed(3)})`;
      g.lineWidth = 0.6 + rnd() * 2.2;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) { const yy = y0 + Math.sin(x * f + ph) * amp; if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy); }
      g.stroke();
    }
  } else if (kind === 'notebook') {
    g.fillStyle = '#2e3a4e'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(w * 0.82, 0, w * 0.035, h);
  } else if (kind === 'cardboard') {
    g.fillStyle = '#c79a62'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,60,30,${0.03 + rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1); }
  }
}

// ---------------------------------------------------------------------------------------------
// A business's counter card, printed by code: their colours, name and words, and a real QR code

const hexRgb = (hx) => { const m = String(hx).trim().replace('#', ''); return m.length === 3 ? m.split('').map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16)); };
/** Two colours mixed: k = 0 gives a, 1 gives b. */
export const mixHex = (a, b, k) => { const A = hexRgb(a), B = hexRgb(b); return `#${A.map((x, i) => Math.round(x + (B[i] - x) * k).toString(16).padStart(2, '0')).join('')}`; };
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrapLines(g, text, max) { const out = []; let line = ''; for (const w of String(text).split(' ')) { const n = line ? `${line} ${w}` : w; if (g.measureText(n).width > max && line) { out.push(line); line = w; } else line = n; } if (line) out.push(line); return out; }
function starAt(g, cx, cy, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.46 : r; g.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a)); } g.closePath(); g.fill(); }

/**
 * The card's printed face (85.6 x 54 mm, w pixels wide) from film.json's "card": { title, line, call,
 * url, colors, mark, by } and the code's rows (from the kit's /mk-qr). Without colours, the brand colour
 * from light to deep. Returns a canvas, for the 3D card and for a phone camera's view of it.
 */
export function paintCard(card = {}, rows = null, { w = 1280, accent = '#3978f6', display = 'sans-serif', text = 'sans-serif' } = {}) {
  const h = Math.round((w * 54) / 85.6);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const k = w / 1280;
  const cols = Array.isArray(card.colors) && card.colors.length ? card.colors : [mixHex(accent, '#ffffff', 0.18), accent, mixHex(accent, '#000000', 0.3)];
  const bg = g.createLinearGradient(0, 0, w, h);
  cols.forEach((col, i) => bg.addColorStop(cols.length === 1 ? 0 : i / (cols.length - 1), col));
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const sh = g.createRadialGradient(w * 0.18, h * 0.08, 0, w * 0.18, h * 0.08, w * 0.7);
  sh.addColorStop(0, 'rgba(255,255,255,0.16)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(0, 0, w, h);
  const pad = 84 * k, qrSize = 470 * k, qrX = w - pad - qrSize, qrY = (h - qrSize) / 2, textW = qrX - pad - 48 * k;
  const mark = card.mark || '#ffd34d', deep = cols[cols.length - 1];
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#ffffff'; g.font = `800 ${50 * k}px ${display}`;
  g.fillText(String(card.title || ''), pad, pad + 40 * k);
  g.fillStyle = mark; g.fillRect(pad, pad + 66 * k, 64 * k, 6 * k);
  g.fillStyle = '#ffffff'; g.font = `800 ${66 * k}px ${display}`;
  let y = pad + 190 * k;
  for (const line of wrapLines(g, card.line || 'Enjoyed your visit?', textW).slice(0, 2)) { g.fillText(line, pad, y); y += 78 * k; }
  g.fillStyle = mark;
  for (let i = 0; i < 5; i++) starAt(g, pad + 30 * k + i * 70 * k, y + 4 * k, 30 * k);
  // the call to action: a white pill with an arrow toward the code
  g.font = `700 ${33 * k}px ${text}`;
  const padX = 30 * k, padY = 18 * k, lh = 44 * k, arrowW = 30 * k;
  const lines = wrapLines(g, card.call || 'Scan to review us on Google', textW - padX * 2 - arrowW - 16 * k).slice(0, 2);
  const lineW = Math.max(...lines.map((l) => g.measureText(l).width));
  const pillW = Math.min(textW, lineW + padX * 2 + arrowW + 16 * k), pillH = padY * 2 + lh * lines.length, top = y + 74 * k;
  g.fillStyle = '#ffffff'; rrect(g, pad, top, pillW, pillH, Math.min(pillH / 2, 40 * k)); g.fill();
  g.fillStyle = deep; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, pad + padX, top + padY + lh * (i + 0.5)));
  const ax = pad + pillW - padX - arrowW, ay = top + pillH / 2;
  g.strokeStyle = deep; g.lineWidth = 4.5 * k; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + arrowW, ay); g.moveTo(ax + arrowW - 11 * k, ay - 10 * k); g.lineTo(ax + arrowW, ay); g.lineTo(ax + arrowW - 11 * k, ay + 10 * k); g.stroke();
  // the code itself, on white with its quiet zone of four modules
  g.fillStyle = '#ffffff'; rrect(g, qrX, qrY, qrSize, qrSize, qrSize * 0.06); g.fill();
  if (Array.isArray(rows) && rows.length) {
    const n = rows.length + 8, cell = qrSize / n;
    g.fillStyle = '#16181d';
    rows.forEach((row, r) => { for (let i = 0; i < row.length; i++) if (row[i] === '1') g.fillRect(qrX + (i + 4) * cell, qrY + (r + 4) * cell, cell + 0.6, cell + 0.6); });
  }
  if (card.by) { g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = `600 ${24 * k}px ${text}`; g.fillText(String(card.by), pad, h - pad * 0.5); }
  return c;
}
