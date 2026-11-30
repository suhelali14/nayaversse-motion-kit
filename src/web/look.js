// Looks, colours, type, numbers and icons for described films.
//
// A look is a small set of tokens (background, ink, surfaces, accent, shadow strength, device finish)
// written as CSS variables on the stage, so every scene, screen and device reads the same values.
// The brand's accent replaces the look's own; everything else is derived from it, never hand-picked.

/** Looks. light ones are bright studio stages; dark ones are black stages lit per scene. */
export const LOOKS = {
  studio: { dark: false, bg: '#fbfbfc', bg2: '#ffffff', floor: '#efeff2', ink: '#1d1d1f', muted: '#6e6e73', accent: '#0071e3', device: 'silver', about: 'bright white studio, soft shadows (premium product ads)' },
  paper: { dark: false, bg: '#f4eee3', bg2: '#fbf8f2', floor: '#e9e1d3', ink: '#1f1b16', muted: '#756c61', accent: '#c2410c', device: 'graphite', about: 'warm off-white, editorial' },
  mist: { dark: false, bg: '#eef2f7', bg2: '#fbfcfe', floor: '#e1e7ef', ink: '#0f1729', muted: '#5b6576', accent: '#2563eb', device: 'silver', about: 'cool pale blue-grey, calm and technical' },
  midnight: { dark: true, bg: '#04050b', bg2: '#10142a', floor: '#0a0c18', ink: '#f4f6ff', muted: '#8f95b2', accent: '#5b8cff', accent2: '#a35cff', device: 'graphite', about: 'near-black with blue light' },
  graphite: { dark: true, bg: '#0a0a0b', bg2: '#1b1b1f', floor: '#121214', ink: '#f5f5f7', muted: '#8e8e93', accent: '#0a84ff', device: 'graphite', about: 'neutral black, light from above' },
  aurora: { dark: true, bg: '#03080a', bg2: '#0b2027', floor: '#061215', ink: '#effbf8', muted: '#86a7a0', accent: '#2fd6a3', accent2: '#3d9bff', device: 'graphite', about: 'black with green-blue light' },
  ember: { dark: true, bg: '#0b0605', bg2: '#2a120c', floor: '#140a08', ink: '#fff5f0', muted: '#b08d82', accent: '#ff7a3d', accent2: '#ff3d77', device: 'graphite', about: 'black with warm orange light' },
  gold: { dark: true, bg: '#080705', bg2: '#241c0e', floor: '#121009', ink: '#fffaf0', muted: '#ab9f86', accent: '#f0b24a', accent2: '#ff7a3d', device: 'graphite', about: 'black with gold light' },
  mono: { dark: true, bg: '#050506', bg2: '#17181d', floor: '#0d0d10', ink: '#f4f5fa', muted: '#8d90a0', accent: '#cfd3e6', accent2: '#8d93bd', device: 'graphite', about: 'black and silver' },
};

/** Fonts the kit serves: name in film.json -> CSS family. */
export const FONTS = {
  inter: { family: 'MK Inter', file: 'inter', about: 'clean UI sans (default)' },
  jakarta: { family: 'MK Jakarta', file: 'jakarta', about: 'friendly geometric sans' },
  anton: { family: 'MK Anton', file: 'anton', about: 'tall condensed display, for big words' },
  playfair: { family: 'MK Playfair', file: 'playfair-italic', about: 'elegant serif italic, for kicker lines' },
  kalam: { family: 'MK Kalam', file: 'kalam', weights: { 400: 'kalam', 700: 'kalam-bold' }, deva: true, about: 'handwriting (the sketch style)' },
  baloo: { family: 'MK Baloo', file: 'baloo', deva: true, about: 'round and friendly (the toon style)' },
};

/**
 * Styles: how a film is drawn, apart from what it shows. Each is a set of parameters (palette rule,
 * line, shadow, type, motion), so the same film.json renders in any of them.
 * tilt: how far devices turn (1 = the clean film's angles); bounce: springy arrivals; rough: hand-drawn lines.
 */
export const STYLES = {
  clean: { about: 'a premium product film: real 3D devices around the live screens, soft studio light and shadow (default)', font: null, look: 'studio', entrance: null, tilt: 1, bounce: false, rough: false, devices: '3d' },
  toon: { about: 'a cartoon: flat colours worked out from the brand colour, bold ink outlines, hard shadows, springy motion', font: 'baloo', look: 'studio', entrance: 'pop', tilt: 0.5, bounce: true, rough: false },
  sketch: { about: 'drawn by hand: pencil outlines and marker fills on paper, lines that draw themselves on', font: 'kalam', look: 'paper', entrance: 'write', tilt: 0, bounce: false, rough: true },
  cinematic: { about: 'large-format cinema: a letterboxed wide frame that opens to full height for the product, low-key light, low camera angles, slow heavy moves, cuts through black, quiet title cards', font: null, look: 'graphite', entrance: 'fade', tilt: 1.2, bounce: false, rough: false, letterbox: 2.39, pace: 1.35, pitch: 6, textScale: 0.6, cut: 'black', devices: '3d' },
};
/** A style's setting, with the clean film's value when the style does not name one. */
export const styleSet = (style, key) => (STYLES[style] || STYLES.clean)[key] ?? { letterbox: null, pace: 1, pitch: 0, textScale: 1, cut: null, devices: 'html' }[key] ?? null;
export const styleOf = (spec) => (spec && Object.hasOwn(STYLES, spec.style) ? spec.style : 'clean');

/** sRGB hex to hue (degrees), saturation and lightness (0..1), and back. */
export function toHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
export function fromHsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/**
 * A style's changes to the tokens. The toon palette is the brand colour's complement (the hue opposite
 * it): saturated for device bodies and highlights, pale for the ground, with a near-black ink.
 */
export function styleTokens(T, style) {
  if (style === 'toon') {
    const [h, s] = toHsl(T.accent);
    const c = (h + 180) % 360;
    const ink = '#1a1720';
    return {
      ...T, bg: fromHsl(c, 0.72, 0.935), bg2: fromHsl(c, 0.8, 0.965), floor: fromHsl(c, 0.5, 0.86), ink, muted: '#4f4a58',
      accent2: fromHsl(c, Math.max(0.72, s), 0.6),
      ui: { ...T.ui, dark: false, bg: '#fffdf9', panel: '#ffffff', panel2: fromHsl(c, 0.6, 0.96), ink, ink2: '#3a3542', muted: '#655f6e', line: 'rgba(26,23,32,0.16)' },
    };
  }
  if (style === 'cinematic') {
    // a dark stage lit from above; the product's own screens stay light, so they glow in it
    return {
      ...T, dark: true, bg: '#050608', bg2: '#161b22', floor: '#0b0d11', ink: '#eef1f5', muted: '#8a929e', line: 'rgba(255,255,255,0.10)',
      device: 'graphite',
      ui: { dark: false, bg: '#f6f7f9', panel: '#ffffff', panel2: '#f2f4f7', ink: '#14161a', ink2: '#3b4049', muted: '#7a808c', line: 'rgba(16,24,40,0.08)' },
    };
  }
  if (style === 'sketch') {
    const ink = '#27231e';
    return { ...T, ink, muted: '#6b645a', ui: { ...T.ui, dark: false, bg: '#fffdf8', panel: '#fffdf8', panel2: '#f5efe3', ink, ink2: '#3d3832', muted: '#7a7268', line: 'rgba(39,35,30,0.2)' } };
  }
  return T;
}

// ---------------------------------------------------------------------------------------------
// Colour arithmetic (sRGB hex in, hex or rgba out)

export function hexToRgb(h) {
  let s = String(h).replace('#', '');
  if (s.length === 3) s = [...s].map((c) => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export function mixHex(a, b, k) { const x = hexToRgb(a), y = hexToRgb(b); return rgbToHex(...x.map((v, i) => v + (y[i] - v) * k)); }
export function alpha(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r}, ${g}, ${b}, ${a})`; }
function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
export function luminance(h) { const [r, g, b] = hexToRgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** The ink that reads on a colour: near-white or near-black. */
export const inkOn = (h) => (contrast(h, '#ffffff') >= 3 || contrast(h, '#ffffff') >= contrast(h, '#111111') ? '#ffffff' : '#111111');

/**
 * Every token a film needs, from a look name and the brand's colours.
 * ui: "light" | "dark" for the product's own screens (default: same as the look).
 */
export function tokens(lookName = 'studio', brand = {}, ui = null, style = 'clean') {
  const L = LOOKS[lookName] || LOOKS.studio;
  const S = STYLES[style] || STYLES.clean;
  const accent = brand.accent || L.accent;
  const accent2 = brand.accent2 || L.accent2 || mixHex(accent, L.dark ? '#ffffff' : '#000000', 0.25);
  const uiDark = ui ? ui === 'dark' : L.dark;
  // a style's own face unless the brand names one
  const font = FONTS[(S.font || brand.font || 'inter').toLowerCase()] || FONTS.inter;
  const display = FONTS[(brand.display || S.font || brand.font || 'inter').toLowerCase()] || font;
  const T = {
    dark: L.dark, bg: L.bg, bg2: L.bg2, floor: L.floor, ink: L.ink, muted: L.muted,
    accent, accent2, accentInk: inkOn(accent), accentSoft: alpha(accent, L.dark ? 0.18 : 0.1),
    line: L.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
    font: font.family, display: display.family, device: brand.device || L.device,
    // the product's screens
    ui: uiDark ? {
      dark: true, bg: '#0d0e12', panel: '#16171c', panel2: '#1d1f26', ink: '#f3f4f7', ink2: '#c9ccd6', muted: '#8a8f9e', line: 'rgba(255,255,255,0.08)',
    } : lookName === 'paper' ? {
      dark: false, bg: '#f7f3ec', panel: '#fffdf9', panel2: '#f1ece3', ink: '#1f1b16', ink2: '#463f36', muted: '#857b6f', line: 'rgba(60,40,20,0.10)',
    } : {
      dark: false, bg: '#f6f7f9', panel: '#ffffff', panel2: '#f2f4f7', ink: '#14161a', ink2: '#3b4049', muted: '#7a808c', line: 'rgba(16,24,40,0.08)',
    },
    good: '#16a34a', warn: '#d97706', bad: '#dc2626',
  };
  return styleTokens(T, style);
}

/** The tokens as CSS variables on an element. */
export function applyTokens(el, T) {
  const v = {
    '--bg': T.bg, '--bg2': T.bg2, '--floor': T.floor, '--ink': T.ink, '--muted': T.muted, '--line': T.line,
    '--accent': T.accent, '--accent2': T.accent2, '--accent-ink': T.accentInk, '--accent-soft': T.accentSoft,
    '--font': `'${T.font}', 'MK Inter', system-ui, sans-serif`, '--display': `'${T.display}', '${T.font}', 'MK Inter', system-ui, sans-serif`,
    '--ui-bg': T.ui.bg, '--ui-panel': T.ui.panel, '--ui-panel2': T.ui.panel2, '--ui-ink': T.ui.ink, '--ui-ink2': T.ui.ink2,
    '--ui-muted': T.ui.muted, '--ui-line': T.ui.line, '--good': T.good, '--warn': T.warn, '--bad': T.bad,
  };
  for (const [k, x] of Object.entries(v)) el.style.setProperty(k, x);
  el.classList.toggle('mk-dark', !!T.dark);
  el.classList.toggle('mk-ui-dark', !!T.ui.dark);
}

/** @font-face rules for the kit's fonts, Latin and Latin Extended (₹, €, ł ...). */
export function fontFaces(base = '/mk-fonts/') {
  const out = [];
  for (const f of Object.values(FONTS)) {
    // a variable face covers every weight; a static one (handwriting) gives each weight its own file
    const files = f.weights ? Object.entries(f.weights) : [[null, f.file]];
    for (const [w, file] of files) {
      const weight = w ? `font-weight:${w};` : 'font-weight:100 900;';
      out.push(`@font-face{font-family:'${f.family}';src:url(${base}${file}.woff2) format('woff2');${weight}font-display:block;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}`);
      out.push(`@font-face{font-family:'${f.family}';src:url(${base}${file}-ext.woff2) format('woff2');${weight}font-display:block;unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF;}`);
      if (f.deva) out.push(`@font-face{font-family:'${f.family}';src:url(${base}${file}-deva.woff2) format('woff2');${weight}font-display:block;unicode-range:U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF;}`);
    }
  }
  return out.join('\n');
}

// ---------------------------------------------------------------------------------------------
// Numbers: a figure given as text ("₹2,48,500", "38%", "4.2x", "$1.2M") counts up and lands on
// exactly that text. The grouping (Indian lakh/crore or thousands) is read from the text itself.

export function parseFigure(text) {
  const s = String(text).trim();
  const m = s.match(/^(.*?)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!m) return null;
  const [, prefix, num, suffix] = m;
  // only a real figure counts: a currency mark or code before it, a unit after it. Times, dates and
  // phrases ("11:15 am", "Thu, 10 Dec", "2 taps") stay exactly as written.
  if (!/^(|[^\p{L}\d\s]{1,2}\s?|(Rs\.?|INR|USD|EUR|AED|SGD)\s?)$/u.test(prefix)) return null;
  if (!/^(\s?(%|x|×|k|K|M|B|L|Cr|lakh|crore|\+|\/mo|\/month|\/yr|\/year))?$/.test(suffix)) return null;
  const digits = num.replace(/,/g, '');
  const value = parseFloat(digits);
  const decimals = (digits.split('.')[1] || '').length;
  let grouping = 'none';
  const intPart = num.replace('-', '').split('.')[0];
  if (intPart.includes(',')) {
    // 2,48,500 or 1,00,00,000: lakh and crore groups of two before the last three
    const gs = intPart.split(','), mids = gs.slice(1, -1);
    grouping = gs[gs.length - 1].length === 3 && mids.length && mids.every((g) => g.length === 2) ? 'indian' : 'thousands';
  }
  return { prefix, suffix, value, decimals, grouping, text: s };
}

function group(intStr, grouping) {
  if (grouping === 'none' || intStr.length <= 3) return intStr;
  if (grouping === 'thousands') return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const last3 = intStr.slice(-3), rest = intStr.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
}

/**
 * Any value written the way a figure on the same screen is written: its currency mark and its digit
 * grouping (2,48,500 beside ₹; 248,500 otherwise). For values the description gave, such as a chart's.
 */
export function formatLike(value, like = null, unit = null) {
  const prefix = unit ?? like?.prefix ?? '';
  const grouping = like?.grouping && like.grouping !== 'none' ? like.grouping : /₹|Rs|INR/.test(prefix) ? 'indian' : 'thousands';
  const v = Math.abs(+value);
  const dec = Number.isInteger(v) ? 0 : Math.min(2, Math.max(1, like?.decimals || 1));
  const [i, d] = v.toFixed(dec).split('.');
  return `${+value < 0 ? '-' : ''}${prefix}${group(i, grouping)}${d ? `.${d}` : ''}${like?.suffix && !unit ? like.suffix : ''}`;
}

/** The figure's text at a fraction k (0..1) of its count-up; k = 1 gives the original text exactly. */
export function figureAt(fig, k, from = 0) {
  if (!fig) return '';
  if (k >= 1) return fig.text;
  const v = from + (fig.value - from) * k;
  const neg = v < 0;
  const abs = Math.abs(v);
  const fixed = abs.toFixed(fig.decimals);
  const [i, d] = fixed.split('.');
  return `${fig.prefix}${neg ? '-' : ''}${group(i, fig.grouping)}${d ? '.' + d : ''}${fig.suffix}`;
}

// ---------------------------------------------------------------------------------------------
// Icons: simple 24x24 line drawings, drawn for the kit (stroke = currentColor).

const P = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10',
  invoice: 'M6 3h9l3 3v15H6zM15 3v3h3M9 10h6M9 14h6M9 18h4',
  file: 'M6 3h9l3 3v15H6zM15 3v3h3',
  card: 'M3 6.5h18v11H3zM3 10h18M7 14.5h4',
  wallet: 'M4 7h15v12H4zM4 7l11-3v3M15 13h4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.8c2 .7 3.2 2.4 3.5 5.2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6',
  chart: 'M4 4v16h16M8 15l3.5-4 3 2.5L19 8',
  bars: 'M5 20V11M10 20V5M15 20v-6M20 20V9',
  pie: 'M12 3v9h9A9 9 0 1 1 12 3zM15 3.5A9 9 0 0 1 20.5 9H15z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2.2 1.3L14.5 21h-4l-.4-2.3a7 7 0 0 1-2.2-1.3l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7 7 0 0 1 2.2-1.3L10.5 3h4l.4 2.3a7 7 0 0 1 2.2 1.3l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  chevron: 'M9 6l6 6-6 6',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.5l3.5 2',
  cart: 'M3 4h2.5l2.2 11h10.6L20.5 7H7M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  message: 'M4 5h16v11H9l-5 4z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.8z',
  shield: 'M12 3l7.5 3v6c0 4.5-3.2 7.8-7.5 9-4.3-1.2-7.5-4.5-7.5-9V6z',
  lock: 'M6 11h12v9.5H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  send: 'M20.5 3.5 10 14M20.5 3.5l-6.5 17-3.9-6.6L3.5 10z',
  download: 'M12 4v11M7 10.5l5 5 5-5M4.5 20h15',
  upload: 'M12 20V9M7 13.5l5-5 5 5M4.5 4h15',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  filter: 'M4 5h16l-6 7.5V19l-4 1.5v-8z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  phone: 'M7 3h10v18H7zM11 18h2',
  mail: 'M3.5 5.5h17v13h-17zM3.5 6l8.5 7 8.5-7',
  tag: 'M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5zM8 8.5h.01',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  truck: 'M3 6h11v10H3zM14 9.5h4l3 3.5v3h-7M7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17.5 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  heart: 'M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z',
  map: 'M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6zM9 4v14M15 6v14',
  pin: 'M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z',
  camera: 'M4 7.5h3.5L9 5h6l1.5 2.5H20V19H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01',
  play: 'M8 5v14l11-7z',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11.5a6 6 0 0 0 12 0M12 17.5V21',
  doc: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h6',
  receipt: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3',
  rupee: 'M7 5h10M7 9h10M9.5 5c3 0 4.5 1.6 4.5 4s-1.5 4-4.5 4H8l7 7',
  trend: 'M4 17l5.5-5.5 3.5 3.5L20 8M15 8h5v5',
  refresh: 'M19.5 8A8 8 0 0 0 5 9.5M4.5 16A8 8 0 0 0 19 14.5M19.5 4v4h-4M4.5 20v-4h4',
};
export const ICON_NAMES = Object.keys(P);

/** An inline SVG icon element. */
export function icon(name, size = 20, stroke = 1.8) {
  const d = P[name] || P.spark;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(stroke)); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  svg.classList.add('mk-icon');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', d);
  svg.appendChild(p);
  return svg;
}

/** A guess at an icon for a label ("Invoices" -> invoice), so descriptions rarely need to name one. */
export function iconFor(label = '') {
  const s = String(label).toLowerCase();
  /** @type {Array<[RegExp, string]>} */
  const table = [
    [/invoice|bill/, 'invoice'], [/receipt/, 'receipt'], [/pay|card|billing/, 'card'], [/revenue|sales|income|earn/, 'trend'], [/wallet|balance|cash/, 'wallet'],
    [/customer|client|team|member|people|users|staff/, 'users'], [/profile|account|me$/, 'user'], [/report|analytic|insight|stat/, 'chart'], [/overview|dashboard|home/, 'home'],
    [/setting|prefer/, 'settings'], [/notif|alert/, 'bell'], [/search|find/, 'search'], [/order|cart|shop|store/, 'cart'], [/message|chat|inbox|support/, 'message'],
    [/review|rating|star/, 'star'], [/activity|history|feed/, 'list'], [/sales|earning/, 'trend'], [/inbox/, 'mail'], [/menu|catalog/, 'grid'], [/secur|safe|privacy/, 'shield'], [/calendar|schedule|appoint|booking/, 'calendar'], [/time|hour/, 'clock'],
    [/product|inventory|stock|item/, 'box'], [/deliver|ship/, 'truck'], [/document|file|doc/, 'doc'], [/map|location|address|branch/, 'pin'], [/qr|scan/, 'qr'],
    [/photo|image|gallery/, 'image'], [/video|play/, 'play'], [/mail|email/, 'mail'], [/price|offer|discount|tag/, 'tag'], [/grow|trend|up/, 'trend'],
  ];
  for (const [re, n] of table) if (re.test(s)) return n;
  return 'spark';
}
