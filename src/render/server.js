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
export function serve(root, { mounts = {}, port = 0 } = {}) {
  const table = [['/mk/', KIT_SRC], ...fontMounts(), ...Object.entries(mounts)];
  const three = threeDir();
  if (three) table.push(['/three/', three]);
  table.push(['/', path.resolve(root)]);
  const server = http.createServer((req, res) => {
    let u;
    try { u = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
    for (const [prefix, dir] of table) {
      if (!u.startsWith(prefix)) continue;
      // a mount can be one file (a font) or a folder
      if (!prefix.endsWith('/')) {
        if (u !== prefix || !fs.existsSync(dir)) break;
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(dir).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(dir).pipe(res);
        return;
      }
      const base = path.resolve(dir);
      const file = path.resolve(base, '.' + path.sep + u.slice(prefix.length));
      // nothing outside the mounted folder, whatever the request says
      if (file !== base && !file.startsWith(base + path.sep)) break;
      let target = file;
      if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(target).pipe(res);
        return;
      }
      break;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    const { port: p } = server.address();
    // keep-alive connections would hold close() open: drop them first
    resolve({ url: `http://127.0.0.1:${p}`, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) });
  }));
}
