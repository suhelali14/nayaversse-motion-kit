// motion-kit preview: the film in the browser with a timeline, reloading when a file changes.
//
// The film page runs inside an iframe at its true stage size, scaled to fit. The timeline drives
// window.SCENE.frame(t) exactly as the renderer does, so what plays here is what renders. Errors
// from the page (script errors, missing files) show in the bar instead of hiding in a console.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { serve } from '../render/server.js';

// injected first into the film page: report errors and missing files to the preview
const CATCH = `<script>(function(){var send=function(m){try{parent.postMessage({mk:'error',msg:String(m).slice(0,300)},location.origin)}catch(e){}};
addEventListener('error',function(e){if(e.target&&e.target!==window){send('Missing file: '+(e.target.currentSrc||e.target.src||e.target.href||e.target.tagName));return}send((e.message||'Error')+(e.filename?' ('+e.filename.split('/').pop()+':'+e.lineno+')':''))},true);
addEventListener('unhandledrejection',function(e){send(e.reason&&e.reason.message||e.reason)});
var ce=console.error;console.error=function(){send([].map.call(arguments,String).join(' '));return ce.apply(console,arguments)};})();</script>`;

const IGNORE = /(^|[\\/])(node_modules|out|frames|\.git|[^\\/]*\.parts)([\\/]|$)|\.(mp4|wav|mp3|tmp|log)$|cues\.json$/i;

function shell(name, pageUrl, token) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} · motion-kit preview</title>
<style>
  @font-face { font-family: Inter; src: url(/mk-fonts/inter.woff2) format('woff2'); font-weight: 100 900; }
  :root { --bg: #0e0f12; --panel: #16171c; --line: #262830; --text: #e8e9ee; --dim: #8b8e9a; --accent: #6d8bff; --cue: #f2b84b; --bad: #ff6b6b; }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: var(--bg); color: var(--text); font: 13px/1.4 Inter, system-ui, sans-serif; }
  body { display: grid; grid-template-rows: 44px 1fr auto; }
  header { display: flex; align-items: center; gap: 14px; padding: 0 16px; border-bottom: 1px solid var(--line); background: var(--panel); min-width: 0; }
  header b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  header .meta { color: var(--dim); white-space: nowrap; }
  header .grow { flex: 1; }
  .badge { padding: 3px 9px; border-radius: 999px; background: #1f2a1f; color: #8fd18f; font-weight: 500; white-space: nowrap; transition: none; }
  .badge.bad { background: #3a1d1f; color: var(--bad); cursor: pointer; }
  main { position: relative; overflow: hidden; display: grid; place-items: center; padding: 16px; }
  #box { position: relative; box-shadow: 0 20px 60px rgba(0,0,0,.5); background: #000; }
  #film { position: absolute; left: 0; top: 0; border: 0; transform-origin: 0 0; background: #000; }
  #safe { position: absolute; inset: 0; pointer-events: none; display: none; }
  #safe.on { display: block; }
  #safe i { position: absolute; left: 0; right: 0; background: rgba(255,80,80,.16); border: 1px dashed rgba(255,120,120,.6); }
  #errors { position: absolute; left: 16px; right: 16px; bottom: 12px; display: none; white-space: pre-wrap; background: #2a1517; border: 1px solid #5a2a2e; color: #ffd6d6; border-radius: 8px; padding: 10px 12px; max-height: 40%; overflow: auto; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
  #errors.on { display: block; }
  footer { border-top: 1px solid var(--line); background: var(--panel); padding: 10px 16px 14px; display: grid; gap: 8px; }
  .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  button, select { font: inherit; color: var(--text); background: #20222a; border: 1px solid var(--line); border-radius: 6px; height: 30px; padding: 0 10px; cursor: pointer; }
  button:hover, select:hover { border-color: #3a3d48; }
  button.on { background: #24304f; border-color: #3b4f88; color: #cfdaff; }
  #play { width: 44px; font-size: 14px; }
  .time { font-variant-numeric: tabular-nums; min-width: 150px; }
  .time span { color: var(--dim); }
  .grow { flex: 1; }
  #track { position: relative; height: 34px; cursor: pointer; touch-action: none; user-select: none; }
  #rail { position: absolute; left: 0; right: 0; top: 18px; height: 6px; border-radius: 3px; background: #2a2c35; }
  #done { position: absolute; left: 0; top: 18px; height: 6px; border-radius: 3px; background: var(--accent); }
  #head { position: absolute; top: 12px; width: 2px; height: 18px; margin-left: -1px; background: #fff; border-radius: 1px; }
  .cue { position: absolute; top: 2px; width: 9px; height: 9px; margin-left: -4.5px; transform: rotate(45deg); background: var(--cue); border-radius: 2px; }
  .sec { position: absolute; top: 28px; width: 1px; height: 6px; background: #3a3d48; }
  .hint { color: var(--dim); }
  @media (max-width: 640px) { .hint { display: none; } .time { min-width: 0; } }
  #edit { display: none; position: absolute; right: 12px; top: 12px; bottom: 12px; width: 320px; overflow: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 14px; z-index: 5; }
  #edit.on { display: block; }
  #edit h3 { margin: 0 0 4px; font-size: 14px; }
  #edit p { margin: 0 0 12px; color: var(--dim); font-size: 12px; }
  #edit label { display: block; margin: 10px 0 4px; color: var(--dim); font-size: 12px; }
  #edit input, #edit textarea { width: 100%; font: inherit; color: var(--text); background: #0f1014; border: 1px solid var(--line); border-radius: 6px; padding: 8px; }
  #edit input[type=color] { height: 36px; padding: 2px; }
  #edit .saved { color: #8fd18f; font-size: 12px; min-height: 16px; margin-top: 10px; }
  @media (max-width: 640px) { #edit { left: 8px; right: 8px; width: auto; top: auto; height: 55%; } }
</style></head>
<body>
<header><b id="name">${name}</b><span class="meta" id="meta">loading…</span><span class="grow"></span><button id="editBtn" style="display:none" title="Change the words, numbers and colours">Edit</button><span class="badge" id="status">Live</span></header>
<main id="main"><div id="box"><iframe id="film" title="film" src="${pageUrl}"></iframe><div id="safe"><i style="top:0;height:14%"></i><i style="bottom:0;height:20%"></i></div></div><div id="errors"></div><div id="edit"><h3>Edit this film</h3><p>Change the words, numbers and colours. The film updates as you type and the changes are saved.</p><div id="fields"></div><div class="saved" id="saved"></div></div></main>
<footer>
  <div id="track"><div id="rail"></div><div id="done"></div><div id="head"></div></div>
  <div class="row">
    <button id="play" title="Play or pause (Space)">▶</button>
    <span class="time" id="time">0.00 s <span>/ 0.00 s · frame 0</span></span>
    <button id="loop" class="on" title="Loop (L)">Loop</button>
    <select id="speed" title="Speed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option></select>
    <button id="safeBtn" title="Where Reels and Shorts put their buttons (S)">Safe zones</button>
    <span class="grow"></span>
    <span class="hint">Space play · ← → one frame · Shift 1 s · Home/End</span>
  </div>
</footer>
<script>
const $ = (id) => document.getElementById(id);
const film = $('film'), box = $('box'), main = $('main');
let S = null, t = 0, playing = false, loop = true, speed = 1, last = 0, busy = false, dirty = true, errors = [];
const fmt = (x) => x.toFixed(2) + ' s';
function fit() {
  if (!S) return;
  const r = main.getBoundingClientRect();
  const k = Math.min((r.width - 32) / S.width, (r.height - 32) / S.height);
  film.style.width = S.width + 'px'; film.style.height = S.height + 'px'; film.style.transform = 'scale(' + k + ')';
  box.style.width = S.width * k + 'px'; box.style.height = S.height * k + 'px';
}
function showErrors() {
  const st = $('status');
  if (errors.length) { st.textContent = errors.length + ' error' + (errors.length > 1 ? 's' : ''); st.className = 'badge bad'; }
  else { st.textContent = 'Live'; st.className = 'badge'; $('errors').classList.remove('on'); }
  $('errors').textContent = errors.join('\\n');
}
addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.mk === 'error') { if (!errors.includes(e.data.msg)) errors.push(e.data.msg); showErrors(); $('errors').classList.add('on'); } });
$('status').onclick = () => $('errors').classList.toggle('on');
function marks() {
  const tr = $('track');
  tr.querySelectorAll('.cue,.sec').forEach((n) => n.remove());
  for (let s = 1; s < S.duration; s++) { const d = document.createElement('div'); d.className = 'sec'; d.style.left = (s / S.duration * 100) + '%'; tr.appendChild(d); }
  for (const c of S.cues) { const d = document.createElement('div'); d.className = 'cue'; d.style.left = (c.t / S.duration * 100) + '%'; d.title = c.t.toFixed(2) + ' s · ' + c.kind + (c.note ? ' · ' + c.note : ''); tr.appendChild(d); }
}
function ready() {
  const w = film.contentWindow;
  if (!w || !w.SCENE || !w.READY) return setTimeout(ready, 40);
  const sc = w.SCENE;
  S = { width: sc.width, height: sc.height, duration: sc.duration, fps: sc.fps, cues: sc.cues ? sc.cues() : [], frame: sc.frame };
  $('meta').textContent = S.width + '×' + S.height + ' · ' + S.duration + ' s · ' + S.fps + ' fps · ' + S.cues.length + ' cues';
  $('safeBtn').style.display = S.height / S.width > 1.5 ? '' : 'none';
  buildEditor(w.MK_CONTENT);
  t = Math.min(t, S.duration); dirty = true; fit(); marks();
}
film.addEventListener('load', () => { S = null; busy = false; errors = []; showErrors(); ready(); });
function ui() {
  if (!S) return;
  const f = Math.round(t * S.fps);
  $('time').innerHTML = fmt(t) + ' <span>/ ' + fmt(S.duration) + ' · frame ' + f + '</span>';
  const p = (t / S.duration * 100) + '%';
  $('done').style.width = p; $('head').style.left = p;
  $('play').textContent = playing ? '❚❚' : '▶';
}
async function tick(now) {
  requestAnimationFrame(tick);
  const dt = last ? (now - last) / 1000 : 0; last = now;
  if (!S) return;
  if (playing) {
    t += dt * speed; dirty = true;
    if (t >= S.duration) { if (loop) t = t % S.duration; else { t = S.duration; playing = false; } }
  }
  if (dirty && !busy) {
    dirty = false; busy = true;
    try { await S.frame(t); } catch (e) { const why = String(e && e.message || e); if (!errors.some((x) => x.endsWith(why))) { errors.push('frame(t) failed at ' + t.toFixed(2) + ' s: ' + why); showErrors(); $('errors').classList.add('on'); } }
    busy = false; ui();
  }
}
requestAnimationFrame(tick);
const seek = (x) => { if (!S) return; t = Math.max(0, Math.min(S.duration, x)); dirty = true; ui(); };
const step = (n) => { playing = false; seek((Math.round(t * S.fps) + n) / S.fps); };
$('play').onclick = () => { if (S && t >= S.duration && !loop) t = 0; playing = !playing; ui(); };
$('loop').onclick = () => { loop = !loop; $('loop').classList.toggle('on', loop); };
$('speed').onchange = (e) => { speed = +e.target.value; };
$('safeBtn').onclick = () => { $('safe').classList.toggle('on'); $('safeBtn').classList.toggle('on'); };
const tr = $('track');
const at = (e) => { const r = tr.getBoundingClientRect(); return (e.clientX - r.left) / r.width * S.duration; };
tr.addEventListener('pointerdown', (e) => { if (!S) return; tr.setPointerCapture(e.pointerId); playing = false; seek(at(e)); });
tr.addEventListener('pointermove', (e) => { if (tr.hasPointerCapture(e.pointerId)) seek(at(e)); });
addEventListener('keydown', (e) => {
  if (!S || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? seek(t + 1) : step(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? seek(t - 1) : step(-1); }
  else if (e.key === 'Home') seek(0);
  else if (e.key === 'End') seek(S.duration);
  else if (e.key === 'l' || e.key === 'L') $('loop').click();
  else if ((e.key === 's' || e.key === 'S') && $('safeBtn').style.display !== 'none') $('safeBtn').click();
});
addEventListener('resize', fit);
// the edit panel: one field per content() value; saves to content.json (with this session's token)
const TOKEN = '${token}';
let saveTimer = null, built = '';
function buildEditor(mc) {
  $('editBtn').style.display = mc ? '' : 'none';
  if (!mc) return;
  const sig = JSON.stringify(Object.keys(mc.defaults));
  const box = $('fields');
  if (built === sig) { for (const [k, v] of Object.entries(mc.values)) { const f = box.querySelector('[data-k="' + k + '"]'); if (f && document.activeElement !== f) f.value = v; } return; }
  built = sig; box.innerHTML = '';
  for (const [k, d] of Object.entries(mc.defaults)) {
    const v = mc.values[k];
    const lab = document.createElement('label'); lab.textContent = ({ cta: 'Call to action', url: 'Web address' })[k] || k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
    const isColor = typeof d === 'string' && /^#[0-9a-f]{6}$/i.test(d);
    const f = document.createElement(typeof d === 'string' && d.length > 40 ? 'textarea' : 'input');
    if (f.tagName === 'INPUT') f.type = isColor ? 'color' : typeof d === 'number' ? 'number' : 'text';
    f.value = v; f.dataset.k = k;
    f.addEventListener('input', () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 450); });
    box.append(lab, f);
  }
}
async function save() {
  const out = {};
  $('fields').querySelectorAll('[data-k]').forEach((f) => { out[f.dataset.k] = f.type === 'number' ? Number(f.value) : f.value; });
  const r = await fetch('/__mk/content', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MK-Token': TOKEN }, body: JSON.stringify(out) });
  $('saved').textContent = r.ok ? 'Saved' : 'Could not save';
}
$('editBtn').onclick = () => { $('edit').classList.toggle('on'); $('editBtn').classList.toggle('on'); };
const es = new EventSource('/__mk/events');
es.onmessage = (e) => {
  if (e.data !== 'reload') return;
  const st = $('status'); st.textContent = 'Updated'; st.className = 'badge';
  film.contentWindow.location.reload();
};
</script>
</body></html>`;
}

/** Starts the preview. Returns { url, close }. */
export async function startPreview(pageFile, { port = 4173, open = false, mounts, log = () => {} } = {}) {
  const file = path.resolve(pageFile);
  if (!fs.existsSync(file)) throw new Error(`There is no page at ${file}.`);
  const root = path.dirname(file);
  const base = path.basename(file);
  const clients = new Set();
  const token = crypto.randomBytes(16).toString('hex');
  const routes = {
    '/__mk/preview': (req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "frame-ancestors 'self'" }); res.end(shell(base, `/${encodeURIComponent(base)}`, token)); },
    // the edit panel saves here: only with this session's token (a custom header other sites cannot send),
    // only flat text, number and true/false values, only into content.json next to the page
    '/__mk/content': (req, res) => {
      if (req.method !== 'POST' || req.headers['x-mk-token'] !== token) { res.writeHead(403); return res.end(); }
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 65536) req.destroy(); });
      req.on('end', () => {
        try {
          const j = JSON.parse(body);
          if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('not an object');
          const clean = {};
          for (const [k, v] of Object.entries(j)) if (/^[\w-]{1,40}$/.test(k) && ['string', 'number', 'boolean'].includes(typeof v)) clean[k] = typeof v === 'string' ? v.slice(0, 400) : v;
          fs.writeFileSync(path.join(root, 'content.json'), JSON.stringify(clean, null, 2));
          res.writeHead(204); res.end();
        } catch { res.writeHead(400); res.end(); }
      });
    },
    '/__mk/events': (req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 1000\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
    },
    // the film page itself, with the error catcher first
    [`/${base}`]: (req, res) => {
      let html;
      try { html = fs.readFileSync(file, 'utf8'); } catch { res.writeHead(500); return res.end(); }
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + CATCH) : CATCH + html;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "frame-ancestors 'self'" });
      res.end(html);
    },
  };
  let srv;
  try {
    srv = await serve(root, { mounts, port, routes });
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    srv = await serve(root, { mounts, port: 0, routes });
  }
  let timer = null;
  const changed = (name) => {
    if (name && IGNORE.test(String(name))) return;
    clearTimeout(timer);
    timer = setTimeout(() => { for (const c of clients) c.write('data: reload\n\n'); log('Changed: reloading the preview'); }, 150);
  };
  let watcher;
  try { watcher = fs.watch(root, { recursive: true }, (ev, name) => changed(name)); } catch { watcher = fs.watch(root, (ev, name) => changed(name)); }
  watcher.on('error', () => {});
  const beat = setInterval(() => { for (const c of clients) c.write(': keep-alive\n\n'); }, 25_000);
  const url = `${srv.url}/__mk/preview`;
  if (open) openInBrowser(url);
  return {
    url,
    close: async () => { clearInterval(beat); clearTimeout(timer); watcher.close(); for (const c of clients) c.end(); await srv.close(); },
  };
}

/** Opens a link in the person's default browser. */
export function openInBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: process.platform === 'win32' }).unref(); } catch { /* the link is printed anyway */ }
}
