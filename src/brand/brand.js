// motion-kit brand: a product's name, description, colours, fonts and logo, read from its website, so
// a film starts from the real brand. Everything found is listed with where it came from; facts on
// screen (prices, claims) still come from the person.
import fs from 'node:fs';
import path from 'node:path';

const attr = (tag, name) => { const m = tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i')); return m ? m[1] : null; };
const metas = (html) => [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
const meta = (html, key) => { for (const t of metas(html)) { const k = attr(t, 'property') || attr(t, 'name'); if (k && k.toLowerCase() === key) return attr(t, 'content'); } return null; };
const decodeHtml = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

function hexOf(c) {
  c = c.trim().toLowerCase();
  let m = c.match(/^#([0-9a-f]{3})$/);
  if (m) return '#' + m[1].split('').map((x) => x + x).join('');
  m = c.match(/^#([0-9a-f]{6})$/);
  if (m) return '#' + m[1];
  m = c.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (m) return '#' + [m[1], m[2], m[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, '0')).join('');
  return null;
}
function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  const s = mx === mn ? 0 : l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn);
  return { s, l };
}

/**
 * extractBrand(html, url, css[]) -> { name, description, colors, accent, fonts, logos, sources }
 * Pure: give it the page's HTML and the text of its stylesheets.
 */
export function extractBrand(html, url, css = []) {
  const sources = {};
  const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1];
  let name = meta(html, 'og:site_name') || meta(html, 'application-name');
  if (name) sources.name = 'og:site_name'; else if (title) { name = title.split(/\s[|\-–—:·]\s/)[0]; sources.name = '<title>'; }
  const description = meta(html, 'description') || meta(html, 'og:description');
  if (description) sources.description = 'meta description';
  // colours: theme-color first, then the most used saturated colours in the CSS
  const counts = new Map();
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).concat(css, [...html.matchAll(/style\s*=\s*"([^"]*)"/gi)].map((m) => m[1]));
  for (const s of styles) for (const m of s.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)/g)) { const h = hexOf(m[0]); if (h) counts.set(h, (counts.get(h) || 0) + 1); }
  const saturated = [...counts].filter(([h]) => { const { s, l } = hsl(h); return s > 0.35 && l > 0.2 && l < 0.8; }).sort((a, b) => b[1] - a[1]).map(([h]) => h);
  // theme-color counts only when it is a real colour (many sites set it to white or black for the browser bar)
  const themeRaw = hexOf(meta(html, 'theme-color') || '');
  const theme = themeRaw && hsl(themeRaw).s > 0.35 && hsl(themeRaw).l > 0.2 && hsl(themeRaw).l < 0.8 ? themeRaw : null;
  const colors = [...new Set([theme, ...saturated].filter(Boolean))].slice(0, 5);
  if (theme) sources.accent = 'theme-color'; else if (colors.length) sources.accent = 'most used colour in the CSS';
  // fonts: Google Fonts links, then the most used font-family in the CSS
  const fonts = new Map();
  for (const m of html.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'>]+)/gi)) for (const f of m[1].matchAll(/family=([^:&;]+)/g)) fonts.set(decodeURIComponent(f[1]).replace(/\+/g, ' '), 100);
  for (const s of styles) for (const m of s.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) { const f = m[1].split(',')[0].trim().replace(/^["']|["']$/g, ''); if (f && !/^(inherit|initial|var\(|sans-serif|serif|monospace|system-ui|-apple-system)/i.test(f)) fonts.set(f, (fonts.get(f) || 0) + 1); }
  // logo candidates: an <img> that says logo, an svg/png icon, the share image
  const abs = (u) => { try { return new URL(decodeHtml(u), url).href; } catch { return null; } };
  const logos = [];
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) { const t = m[0]; const src = attr(t, 'src'); if (src && /logo/i.test(`${src} ${attr(t, 'alt') || ''} ${attr(t, 'class') || ''}`)) logos.push({ url: abs(src), from: 'img logo' }); }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) { const t = m[0]; const rel = (attr(t, 'rel') || '').toLowerCase(); const href = attr(t, 'href'); if (href && /icon/.test(rel)) logos.push({ url: abs(href), from: rel }); }
  const og = meta(html, 'og:image');
  if (og) logos.push({ url: abs(og), from: 'og:image (often a share card, not a logo)' });
  const rank = (l) => (/\.svg(\?|$)/i.test(l.url) ? 0 : 1) + (l.from === 'img logo' ? 0 : l.from.includes('apple') ? 1 : 2);
  return {
    url, name: decodeHtml(name), description: decodeHtml(description), accent: colors[0] || null, colors,
    fonts: [...fonts].sort((a, b) => b[1] - a[1]).map(([f]) => f).slice(0, 3),
    logos: logos.filter((l) => l.url).sort((a, b) => rank(a) - rank(b)).slice(0, 5), sources,
  };
}

const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd])/i;

/** Fetches the page (and up to 4 of its stylesheets), extracts the brand, downloads the best logo. */
export async function brandFromUrl(url, { out = null, logoDir = null, allowPrivate = true } = {}) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Give a web address starting with http:// or https://.');
  if (!allowPrivate && PRIVATE.test(u.hostname)) throw new Error('That address is on this computer or a private network.');
  const get = async (h, as = 'text') => { const r = await fetch(h, { headers: { 'user-agent': 'motion-kit brand reader' }, redirect: 'follow', signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`${h} answered ${r.status}`); return as === 'buf' ? Buffer.from(await r.arrayBuffer()) : r.text(); };
  const html = await get(u.href);
  const cssLinks = [...html.matchAll(/<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*>/gi)].map((m) => attr(m[0], 'href')).filter(Boolean).slice(0, 4);
  const css = [];
  for (const h of cssLinks) { try { css.push((await get(new URL(h, u).href)).slice(0, 400_000)); } catch { /* skip a stylesheet that will not load */ } }
  const brand = extractBrand(html, u.href, css);
  if (logoDir && brand.logos[0]) {
    try {
      const l = brand.logos[0];
      const ext = (l.url.match(/\.(svg|png|jpe?g|webp|ico)(\?|$)/i) || [, 'png'])[1].toLowerCase();
      const file = path.join(path.resolve(logoDir), `logo.${ext}`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, await get(l.url, 'buf'));
      brand.logoFile = path.basename(file);
    } catch { /* the logo stays a link */ }
  }
  if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(path.resolve(out), JSON.stringify(brand, null, 2)); }
  return brand;
}
