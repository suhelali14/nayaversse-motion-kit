// Objects for films: about 3,000 named things (a money bag, a receipt, an hourglass, a rocket, people at
// work) from Microsoft's Fluent Emoji (MIT): a lit 3D render of each for the clean and cinematic styles,
// a flat drawing for the toon and sketch styles. Served by the kit's own page server, so a render needs
// no network and draws the same pixels every time.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let cache = null;

function pkgDir(name) {
  try { return path.dirname(require.resolve(`${name}/package.json`)); } catch { return null; }
}

/** The index: name -> { cp: codepoint file stem or null, body, width, height }. Loaded once. */
export function objectIndex() {
  if (cache) return cache;
  const flatDir = pkgDir('@iconify-json/fluent-emoji-flat');
  const dir3d = pkgDir('@lobehub/fluent-emoji-3d');
  const names = new Map();
  if (!flatDir) return (cache = { names, dir3d: null, available: false });
  const icons = JSON.parse(fs.readFileSync(path.join(flatDir, 'icons.json'), 'utf8'));
  const chars = JSON.parse(fs.readFileSync(path.join(flatDir, 'chars.json'), 'utf8'));
  const files = dir3d ? new Set(fs.readdirSync(path.join(dir3d, 'assets')).map((f) => f.replace(/\.webp$/, ''))) : new Set();
  const cpOf = new Map();
  for (const [cp, name] of Object.entries(chars)) if (!cpOf.has(name)) cpOf.set(name, cp);
  const W = icons.width || 32, H = icons.height || 32;
  for (const [name, icon] of Object.entries(icons.icons)) {
    const cp = cpOf.get(name);
    // the 3D file is named by its codepoints, with or without the emoji presentation selector
    const stem = cp ? [cp, cp.replace(/-fe0f/g, ''), `${cp}-fe0f`].find((x) => files.has(x)) || null : null;
    names.set(name, { cp: stem, body: icon.body, width: icon.width || W, height: icon.height || H });
  }
  for (const [alias, a] of Object.entries(icons.aliases || {})) if (!names.has(alias) && names.has(a.parent)) names.set(alias, names.get(a.parent));
  return (cache = { names, dir3d, available: true });
}

/** True when the object library is installed. */
export const objectsAvailable = () => objectIndex().available;

/** The flat drawing of an object as an SVG document, or null. */
export function objectSvg(name) {
  const o = objectIndex().names.get(name);
  if (!o) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.width} ${o.height}" width="${o.width * 8}" height="${o.height * 8}">${o.body}</svg>`;
}

/** The 3D render's file of an object, or null when it has none (then its flat drawing stands in). */
export function object3dFile(name) {
  const { names, dir3d } = objectIndex();
  const o = names.get(name);
  return o?.cp && dir3d ? path.join(dir3d, 'assets', `${o.cp}.webp`) : null;
}

/** Names that match every word of a search, best first (whole words before parts). */
export function searchObjects(query = '', limit = 60) {
  const words = String(query).toLowerCase().split(/[\s,]+/).filter(Boolean);
  const out = [];
  for (const name of objectIndex().names.keys()) {
    if (/-(light|medium-light|medium|medium-dark|dark)(-skin-tone)?$|skin-tone/.test(name)) continue;
    const parts = name.split('-');
    if (!words.every((w) => name.includes(w))) continue;
    const score = words.reduce((a, w) => a + (parts.includes(w) ? 2 : 1), 0) - parts.length * 0.05;
    out.push([name, score]);
  }
  return out.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([n]) => n);
}

/** Problems with the objects a description names, each with the closest names that exist. */
export function checkObjects(spec) {
  const out = [];
  const { names, available } = objectIndex();
  (spec?.scenes || []).forEach((s, i) => {
    if (!Array.isArray(s?.objects)) return;
    if (!available) { out.push(`Scene ${i + 1}: "objects" needs the object library (npm i @iconify-json/fluent-emoji-flat @lobehub/fluent-emoji-3d).`); return; }
    for (const n of s.objects) {
      if (names.has(n)) continue;
      const near = searchObjects(String(n).split(/[-\s]+/)[0], 5);
      out.push(`Scene ${i + 1}: there is no object "${n}". Fix: ${near.length ? `one of ${near.map((x) => `"${x}"`).join(', ')}, or ` : ''}search with: motion-kit objects --search ${String(n).split(/[-\s]+/)[0]}`);
    }
  });
  return out;
}
