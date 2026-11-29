// A small static server for film pages (WebGL textures do not load from file://).
// Serves the page's folder at /, the kit at /mk/, three.js at /three/, and any extra mounts.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const KIT_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.css': 'text/css', '.mp4': 'video/mp4',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary',
};

/** The kit's embedded fonts (OFL), so text renders the same everywhere: /mk-fonts/inter.woff2, /mk-fonts/jakarta.woff2. */
function fontMounts() {
  const out = [];
  for (const [name, pkg] of [['inter', '@fontsource-variable/inter'], ['jakarta', '@fontsource-variable/plus-jakarta-sans']]) {
    try {
      const root = pkgDir(pkg);
      if (!root) continue;
      const dir = path.join(root, 'files');
      const file = fs.readdirSync(dir).find((f) => /-latin-wght-normal\.woff2$/.test(f));
      if (file) out.push([`/mk-fonts/${name}.woff2`, path.join(dir, file)]);
    } catch { /* not installed */ }
  }
  // a tall condensed display face and an elegant serif italic, for big words and kicker lines
  for (const [name, pkg, re] of [['anton', '@fontsource/anton', /^anton-latin-400-normal\.woff2$/], ['playfair-italic', '@fontsource/playfair-display', /^playfair-display-latin-600-italic\.woff2$/]]) {
    try {
      const root = pkgDir(pkg);
      const file = root && fs.readdirSync(path.join(root, 'files')).find((f) => re.test(f));
      if (file) out.push([`/mk-fonts/${name}.woff2`, path.join(root, 'files', file)]);
    } catch { /* not installed */ }
  }
  return out;
}

/** A package's folder, even when its package.json is not exported (three.js). */
function pkgDir(name) {
  try { return path.dirname(require.resolve(`${name}/package.json`)); } catch { /* not exported */ }
  try {
    let d = path.dirname(require.resolve(name));
    while (d !== path.dirname(d)) {
      const pj = path.join(d, 'package.json');
      if (fs.existsSync(pj) && JSON.parse(fs.readFileSync(pj, 'utf8')).name === name) return d;
      d = path.dirname(d);
    }
  } catch { /* not installed */ }
  return null;
}

function threeDir() {
  return pkgDir('three');
}

/** mounts: { '/fonts/': '/abs/dir/' } extra folders to serve. */
/**
 * Serves a film's folder and the kit on 127.0.0.1. `routes` adds handlers by exact path
 * ({ '/__mk/events': (req, res) => ... }), answered before files; the preview uses them.
 */
export function serve(root, { mounts = {}, port = 0, routes = {} } = {}) {
  // a mount given without a trailing slash that points at a folder is a folder mount
  const userMounts = Object.entries(mounts).map(([prefix, dir]) => {
    try { if (!prefix.endsWith('/') && fs.statSync(dir).isDirectory()) return [prefix + '/', dir]; } catch { /* missing: 404s */ }
    return [prefix, dir];
  });
  const table = [['/mk/', KIT_SRC], ...fontMounts(), ...userMounts];
  const three = threeDir();
  if (three) table.push(['/three/', three]);
  table.push(['/', path.resolve(root)]);
  let port0 = 0;
  // a file stream that fails (an online-only synced file, a locked file) answers 500 instead of crashing
  const send = (res, file) => {
    const s = fs.createReadStream(file);
    s.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    s.pipe(res);
  };
  const server = http.createServer((req, res) => {
    // only this machine, by its own address (no DNS rebinding)
    if (req.headers.host !== `127.0.0.1:${port0}` && req.headers.host !== `localhost:${port0}`) { res.writeHead(403); return res.end(); }
    let u;
    try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
    if (Object.hasOwn(routes, u)) return routes[u](req, res);
    for (const [prefix, dir] of table) {
      if (!u.startsWith(prefix)) continue;
      // a mount can be one file (a font) or a folder
      if (!prefix.endsWith('/')) {
        if (u !== prefix || !fs.existsSync(dir)) break;
        send(res, dir);
        return;
      }
      const base = path.resolve(dir);
      const file = path.resolve(base, '.' + path.sep + u.slice(prefix.length));
      // nothing outside the mounted folder, whatever the request says
      if (file !== base && !file.startsWith(base + path.sep)) break;
      let target = file;
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        send(res, target);
        return;
      }
      break;
    }
    // a film with no saved content yet: an empty content.json, so content() just uses its defaults
    if (/\/(content|film\.timeline)\.json$/.test(u)) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end('{}'); }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', () => {
    const { port: p } = server.address();
    port0 = p;
    // keep-alive connections would hold close() open: drop them first
    resolve({ url: `http://127.0.0.1:${p}`, port: p, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) });
  }));
}
