// The scenes of a described film (see plan.js for what each one reads). A scene is built once from its
// description and returns frame(u): everything set from u, the seconds since the scene began. Scenes
// are art-directed here, in one place, so a description never has to say how anything moves.
import { clamp, ease, lerp, seg, spring, springs } from '../core/time.js';
import { rng } from '../core/rng.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { drawPhone, makeScreen, sampleOf, SCREEN_RUN, SCREENS } from './ui.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inCubic = (x) => clamp(x) ** 3;
const set = (el, s) => Object.assign(el.style, s);
const HEAD_FONT = (size) => `800 ${size}px Jakarta`;
const TRACK = -0.035; // headline letter spacing, in em

// ---------------------------------------------------------------- type

/** "Launch *smarter* campaigns." -> [{ w: 'Launch' }, { w: 'smarter', acc: true }, ...]; "\n" forces a break. */
function tokens(text) {
  const out = [];
  let acc = false;
  for (const part of String(text).split(/(\*|\n)/)) {
    if (part === '*') { acc = !acc; continue; }
    if (part === '\n') { if (out.length) out[out.length - 1].br = true; continue; }
    for (const w of part.split(/\s+/).filter(Boolean)) out.push({ w, acc });
  }
  return out;
}

const meter = document.createElement('canvas').getContext('2d');
function widthOf(word, size, font = HEAD_FONT(size), track = TRACK) {
  meter.font = font;
  meter.letterSpacing = `${(track * size).toFixed(2)}px`;
  return meter.measureText(word).width;
}

/** Lines of words that fit maxW, as even as possible, breaking after a full stop or comma when it can. */
function wrap(toks, size, maxW, maxLines, font, track) {
  const n = toks.length, sp = size * 0.26;
  const w = toks.map((t) => widthOf(t.w, size, font, track));
  const lineW = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += w[i] + (i > a ? sp : 0); return s; };
  const total = lineW(0, n);
  for (let lines = Math.max(1, Math.ceil(total / maxW)); lines <= maxLines; lines++) {
    const target = total / lines;
    const cost = Array.from({ length: n + 1 }, () => new Array(lines + 1).fill(Infinity));
    const from = Array.from({ length: n + 1 }, () => new Array(lines + 1).fill(-1));
    cost[0][0] = 0;
    for (let k = 1; k <= lines; k++) {
      for (let i = 1; i <= n; i++) {
        for (let j = k - 1; j < i; j++) {
          if (cost[j][k - 1] === Infinity) continue;
          if (toks.slice(j, i - 1).some((t) => t.br)) continue; // a forced break inside the line
          const lw = lineW(j, i);
          if (lw > maxW) continue;
          const end = toks[i - 1];
          let c = cost[j][k - 1] + (lw - target) ** 2;
          if (i < n) c -= /[.!?,:;]$/.test(end.w) || end.br ? (target * 0.3) ** 2 : 0;
          if (i < n && toks[i - 1].acc !== toks[i].acc) c -= (target * 0.5) ** 2; // break where the emphasis starts
          if (c < cost[i][k]) { cost[i][k] = c; from[i][k] = j; }
        }
      }
    }
    if (cost[n][lines] === Infinity) continue;
    const out = [];
    for (let i = n, k = lines; k > 0; k--) { const j = from[i][k]; out.unshift(toks.slice(j, i)); i = j; }
    return out;
  }
  return null;
}

/**
 * A headline: words rise out of their own line, emphasised words carry the accent gradient.
 * x, y: where it sits in stage px (y is its vertical centre, or its top with anchor: 'top'); align: left | center.
 */
function headline(ctx, text, { x, y, size = 88, maxW = 900, align = 'left', maxLines = 3, anchor = 'middle' }) {
  const toks = tokens(text);
  // a slightly smaller size is better than one more line
  const tries = [1, 0.94, 0.88, 0.82, 0.74, 0.66, 0.58, 0.5].map((k) => Math.round(size * k));
  const fits = tries.map((s) => wrap(toks, s, maxW, maxLines));
  const near = fits.slice(0, 4).filter(Boolean);
  const fewest = near.length ? Math.min(...near.map((l) => l.length)) : 0;
  const pick = near.length ? fits.findIndex((l, i) => i < 4 && l && l.length === fewest) : fits.findIndex(Boolean);
  const lines = fits[pick] || [toks], sz = tries[Math.max(0, pick)];
  const lh = 1.08;
  const h = lines.length * sz * lh;
  const top = anchor === 'top' ? y : y - h / 2;
  const html = lines.map((ln) => `<div class="ln">${ln.map((t) => `<span class="w"><span class="i${t.acc ? ' acc' : ''}">${esc(t.w)}</span></span>`).join(' ')}</div>`).join('');
  const pos = align === 'center' ? `left:${x}px;transform:translateX(-50%);text-align:center` : `left:${x}px;text-align:left`;
  const el = ctx.el(`<div class="fl-h" style="${pos};top:${top.toFixed(1)}px;font-size:${sz}px;line-height:${lh}">${html}</div>`);
  const words = [...el.querySelectorAll('.i')];
  const width = Math.max(...lines.map((ln) => ln.reduce((a, t, i) => a + widthOf(t.w, sz) + (i ? sz * 0.26 : 0), 0)));
  return {
    el, size: sz, lines: lines.length, width, height: h, top, bottom: top + h,
    /** Words rise in from u0; with out, they leave upward from that time. */
    rise(u, u0, { gap = 0.055, dur = 0.8, out = Infinity, times = null } = {}) {
      const at = times && times.length === words.length ? times : null;
      words.forEach((wd, i) => {
        const w0 = at ? Math.max(0.05, at[i] - 0.14) : u0 + i * gap;
        const k = ease.outExpo(seg(u, w0, w0 + dur));
        const o = inCubic(seg(u, out + i * 0.02, out + i * 0.02 + 0.32));
        set(wd, {
          opacity: k > 0.001 && o < 0.999 ? '1' : '0',
          transform: `translateY(${((1 - k) * 108 - o * 108).toFixed(2)}%)`,
          filter: k < 0.999 || o > 0.001 ? `blur(${((1 - k) * 7 + o * 7).toFixed(2)}px)` : 'none',
        });
      });
    },
    dim(o) { el.style.opacity = clamp(o).toFixed(3); },
  };
}

/** A quieter line under a headline, wrapped to maxW. top: its top edge in px. */
function subline(ctx, text, { x, top, maxW = 560, align = 'left', size = 30 }) {
  const font = `500 ${size}px Inter`;
  const lines = wrap(String(text).split(/\s+/).filter(Boolean).map((w) => ({ w })), size, maxW, 3, font, 0) || [[{ w: text }]];
  const pos = align === 'center' ? `left:${x}px;transform:translateX(-50%);text-align:center` : `left:${x}px`;
  const el = ctx.el(`<div class="fl-sub" style="${pos};top:${top.toFixed(1)}px;font-size:${size}px">${lines.map((ln) => `<div class="ln">${esc(ln.map((t) => t.w).join(' '))}</div>`).join('')}</div>`);
  const rows = [...el.children];
  return {
    el, height: lines.length * size * 1.42,
    show(u, u0) {
      rows.forEach((r, i) => {
        const k = ease.outExpo(seg(u, u0 + i * 0.09, u0 + i * 0.09 + 0.7));
        set(r, { opacity: clamp((u - u0 - i * 0.09) / 0.3).toFixed(3), transform: `translateY(${((1 - k) * 16).toFixed(2)}px)` });
      });
    },
  };
}

/** A small spaced label above a headline: with a number it carries a number tile, otherwise an accent rule. */
function kicker(ctx, text, { x, y, align = 'left', num = null }) {
  const pos = align === 'center' ? `left:${x}px;transform:translateX(-50%)` : `left:${x}px`;
  const lead = num != null ? `<b>${esc(num)}</b>` : '<i></i>';
  const el = ctx.el(`<div class="fl-kick" style="${pos};top:${y.toFixed(1)}px">${lead}<span>${esc(text)}</span></div>`);
  const mark = el.firstElementChild, label = el.lastElementChild;
  return {
    el,
    show(u, u0, out = Infinity) {
      const k = ease.outExpo(seg(u, u0, u0 + 0.7)), o = 1 - seg(u, out, out + 0.25);
      el.style.opacity = (clamp((u - u0) / 0.25) * o).toFixed(3);
      mark.style.transform = num != null ? `scale(${(0.6 + 0.4 * k).toFixed(4)})` : `scaleX(${k.toFixed(4)})`;
      label.style.transform = `translateX(${((1 - k) * -18).toFixed(2)}px)`;
    },
  };
}

/** A glass call-out with a tick: the proof under a headline ("Campaign live"). */
function chip(ctx, text, { x, y, align = 'left' }) {
  const el = ctx.el(`<div class="fl-chip" style="left:${x}px;top:${y.toFixed(1)}px"><span class="ck"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M4 10.5 L8.4 14.6 L16 6.4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="20" stroke-dashoffset="20"/></svg></span><span>${esc(text)}</span></div>`);
  const tick = el.querySelector('path');
  return {
    el,
    pop(u, u0) {
      const k = spring(u - u0, 2.2, 0.5);
      set(el, { opacity: clamp((u - u0) / 0.18).toFixed(3), transform: `${align === 'center' ? 'translateX(-50%) ' : ''}translateY(${((1 - clamp(k)) * 18).toFixed(2)}px) scale(${(0.82 + 0.18 * k).toFixed(4)})` });
      tick.setAttribute('stroke-dashoffset', (20 * (1 - ease.outCubic(seg(u, u0 + 0.18, u0 + 0.5)))).toFixed(2));
    },
  };
}

/** The brand name as outlined letters that draw themselves on over dark letters, then fill white. */
function wordmark(ctx, name, { size = 170 } = {}) {
  const ls = size * 0.06;
  meter.font = HEAD_FONT(size); meter.letterSpacing = `${ls.toFixed(2)}px`;
  const w = Math.ceil(meter.measureText(name).width + size * 0.12), h = Math.ceil(size * 1.24);
  const id = `flg${ctx.index}`;
  const at = `x="${(size * 0.06).toFixed(1)}" y="${(size * 0.93).toFixed(1)}" font-family="Jakarta" font-weight="800" font-size="${size}" letter-spacing="${ls.toFixed(2)}"`;
  // the dark fill hides the overlapping contours every variable font has inside its glyphs
  const el = ctx.el(`<div class="fl-mark" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="visible">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${ctx.look.accentLight}"/><stop offset="1" stop-color="${ctx.look.accent2}"/></linearGradient></defs>
    <text class="o" ${at} fill="${ctx.look.base}" stroke="url(#${id})" stroke-width="${Math.max(3, size * 0.03).toFixed(2)}" stroke-linejoin="round" paint-order="stroke">${esc(name)}</text>
    <text class="f" ${at} fill="#ffffff">${esc(name)}</text></svg></div>`);
  const text = el.querySelector('text.o'), fill = el.querySelector('text.f');
  return {
    el, w, h,
    /** Places its centre at (x, y) px at scale k; the outline draws from u0 and the letters fill at fillAt. */
    set(u, u0, x, y, k = 1, { dur = 0.95, fillAt = null } = {}) {
      el.style.transform = `translate(${(x - w / 2).toFixed(2)}px, ${(y - h / 2).toFixed(2)}px) scale(${k.toFixed(4)})`;
      const len = Math.round(size * 9), dk = ease.inOutCubic(seg(u, u0, u0 + dur));
      text.setAttribute('stroke-dasharray', String(len));
      text.setAttribute('stroke-dashoffset', ((1 - dk) * len).toFixed(1));
      text.style.opacity = u >= u0 ? '1' : '0';
      text.style.fillOpacity = (0.55 * seg(u, u0, u0 + dur * 0.5)).toFixed(3);
      const f0 = fillAt ?? u0 + dur * 0.62;
      fill.style.opacity = ease.outCubic(seg(u, f0, f0 + 0.45)).toFixed(3);
    },
  };
}

// ---------------------------------------------------------------- 3D pieces

function glow(ctx, color, size, opacity = 0.4) {
  const { THREE } = ctx;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(color), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); s.renderOrder = -10;
  return s;
}

/** A thin ring of light that grows and fades: set(k), k from 0 (born) to 1 (gone). */
function wave(ctx, r = 1.5) {
  const { THREE, look } = ctx;
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.8, 'rgba(255,255,255,0)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.06)');
  gr.addColorStop(0.955, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(look.accentLight), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.userData.set = (k) => { m.visible = k > 0 && k < 1; m.scale.setScalar(0.15 + 1.85 * ease.outCubic(k)); m.material.opacity = 0.55 * (1 - k) ** 1.6; };
  m.visible = false;
  return m;
}

/** The film's hero: a faceted crystal with a lit core, two glowing orbit rings with beads, and a halo. set(t) turns it. */
function hero(ctx, { r = 0.7 } = {}) {
  const { THREE, X, look } = ctx;
  const g = new THREE.Group();
  const halo = glow(ctx, look.accent, r * 6.2, 0.34);
  const c = X.crystal({ r, color: look.accent });
  c.scale.set(0.88, 1.16, 0.88);
  const r1 = X.ring({ r: r * 1.36, tube: r * 0.011, color: look.accent });
  const r2 = X.ring({ r: r * 1.64, tube: r * 0.008, color: look.accent2 });
  // two small lights of the film's own colours, so every facet catches something different
  const l1 = new THREE.PointLight(look.accent, 14 * r * r, 0, 2), l2 = new THREE.PointLight(look.accent2, 12 * r * r, 0, 2);
  l1.position.set(-r * 1.5, r * 1.7, r * 2.2); l2.position.set(r * 1.9, -r * 1.2, r * 1.8);
  r1.material.transparent = r2.material.transparent = true;
  const a1 = new THREE.Group(), a2 = new THREE.Group();
  a1.rotation.set(1.22, 0.18, 0); a2.rotation.set(1.02, -0.52, 0.3);
  a1.add(r1); a2.add(r2);
  // a small bead riding each ring, so the orbit reads as motion
  const bead = () => new THREE.Mesh(new THREE.SphereGeometry(r * 0.045, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(2.2), toneMapped: false }));
  const b1 = bead(), b2 = bead();
  a1.add(b1); a2.add(b2);
  g.add(halo, c, a1, a2, l1, l2);
  g.userData.set = (t, open = 1) => {
    c.rotation.set(0.3 + Math.sin(t * 0.45) * 0.14, t * 0.6, 0.12 + Math.sin(t * 0.3) * 0.05);
    c.userData.core.scale.setScalar(1 + 0.18 * Math.sin(t * 2.2));
    c.userData.inner.rotation.set(0.4 + t * 0.35, 0.6 - t * 0.5, 0.2);
    const k = clamp(open);
    a1.scale.setScalar(0.25 + 0.75 * k); a2.scale.setScalar(0.25 + 0.75 * k);
    a1.visible = a2.visible = k > 0.01;
    r1.material.opacity = k; r2.material.opacity = k;
    b1.position.set(Math.cos(t * 1.3) * r * 1.36, Math.sin(t * 1.3) * r * 1.36, 0);
    b2.position.set(Math.cos(-t * 0.95 + 2) * r * 1.64, Math.sin(-t * 0.95 + 2) * r * 1.64, 0);
    halo.material.opacity = 0.3 + 0.06 * Math.sin(t * 1.7);
  };
  g.userData.r = r;
  g.userData.halo = halo;
  return g;
}

/** Small crystals that drift near something, for depth: set(t). */
function shards(ctx, spots) {
  const { THREE, X, look } = ctx;
  const g = new THREE.Group();
  const items = spots.map(([x, y, z, r], i) => {
    const s = X.crystal({ r, color: i % 2 ? look.accent2 : look.accent });
    s.scale.set(0.8, 1.2, 0.8);
    s.userData.at = [x, y, z, i * 2.1];
    g.add(s);
    return s;
  });
  g.userData.set = (t) => items.forEach((s) => {
    const [x, y, z, ph] = s.userData.at;
    s.position.set(x + Math.sin(t * 0.6 + ph) * 0.05, y + Math.cos(t * 0.75 + ph) * 0.07, z);
    s.rotation.set(t * 0.5 + ph, t * 0.7 + ph * 2, 0.3);
  });
  return g;
}

/** A product screen on a glass panel: draw(u) redraws it. */
function screenPanel(ctx, kind, data, { w = 3.2, radius = 0.085, reflect = false } = {}) {
  const canvas = makeScreen();
  const g = canvas.getContext('2d');
  const draw = SCREENS[kind] || SCREENS.dashboard;
  const panel = ctx.X.panel(canvas, { w, h: w * 0.625, radius, reflect });
  panel.userData.draw = (u) => { draw(g, 960, 600, ctx.T, data || null, Math.max(0, u), { brand: ctx.brand.name }); panel.userData.redraw(); };
  panel.userData.kind = kind;
  return panel;
}
/** The product's phone app on a phone: draw(u) redraws its screen. */
function phonePanel(ctx, data, { scale = 1.2 } = {}) {
  const canvas = makeScreen(780, 1688);
  const g = canvas.getContext('2d');
  const tex = ctx.S.canvasTex(canvas);
  const phone = ctx.S.phone(tex);
  phone.scale.setScalar(scale);
  phone.userData.s0 = scale;
  phone.userData.draw = (u) => { drawPhone(g, 390, 844, ctx.T, data || null, Math.max(0, u), { brand: ctx.brand.name }); tex.needsUpdate = true; };
  return phone;
}
const screenSpeed = (kind, room) => Math.max(1, (SCREEN_RUN[kind] || 2.5) / Math.max(0.8, room));
/** What a feature's call-out says, from its screen's own content. */
function calloutOf(kind, data) {
  const d = sampleOf(kind, data), own = Boolean(data) && data.sample === false;
  if (kind === 'flow') return d.done;
  if (kind === 'chart') return own ? `${d.delta || d.value} ${String(d.metric).toLowerCase()}` : 'Trends and sources, one view';
  if (kind === 'radar') return own ? `${d.cards.length} opportunities found` : 'Next steps, ranked';
  return null;
}
const PAGE = { dashboard: 'Overview', flow: 'Campaigns', chart: 'Analytics', radar: 'Opportunities' };

// ---------------------------------------------------------------- scenes

function hook(ctx, s) {
  const { W, H, portrait: P } = ctx;
  const h = hero(ctx, { r: P ? 0.72 : 0.74 });
  const far = shards(ctx, P ? [[-0.9, 1.2, -1.5, 0.1], [1.0, -0.2, -2, 0.13]] : [[-1.25, 1.0, -1.6, 0.11], [1.3, -0.95, -1.2, 0.09], [1.55, 0.9, -2.4, 0.14]]);
  h.add(far);
  ctx.group.add(h);
  const at = P ? ctx.place(0.5, 0.33) : ctx.place(0.735, 0.5);
  const hasSub = typeof s.sub === 'string' && s.sub.trim();
  const head = headline(ctx, s.text, P ? { x: W / 2, y: H * 0.63, align: 'center', size: 88, maxW: W - 150, maxLines: 4 } : { x: 132, y: H * 0.5 + (s.kicker ? 22 : 0) - (hasSub ? 34 : 0), size: 96, maxW: W * 0.485 });
  const kick = s.kicker ? kicker(ctx, s.kicker, P ? { x: W / 2, y: head.top - 62, align: 'center' } : { x: 136, y: head.top - 62 }) : null;
  const sub = hasSub ? subline(ctx, s.sub, P ? { x: W / 2, top: head.bottom + 22, align: 'center', maxW: W - 200 } : { x: 136, top: head.bottom + 24, maxW: W * 0.4 }) : null;
  const t0 = ctx.when(0, 0.45);
  const spoken = ctx.wordTimes(s.text);
  ctx.cue(0.3, 'swish', 'the crystal arrives');
  return {
    frame(u) {
      ctx.shafts?.(1);
      ctx.light(P ? [0.5, 0.33] : [0.76, 0.5], P ? [0.2, 0.8] : [0.95, 0.12], 0.36);
      const k = springs.heavy(u + 0.22);
      h.position.set(at[0] + (1 - k) * (P ? 0 : 0.9), at[1] + (1 - k) * (P ? 0.8 : 0) + Math.sin(u * 0.8) * 0.05, -(1 - k) * 2.2);
      h.scale.setScalar(0.5 + 0.5 * k);
      h.userData.set(u, spring(u - 0.1, 1.1, 0.75));
      far.userData.set(u);
      ctx.cam([lerp(-0.26, 0.2, u / ctx.dur), 0.06, ctx.D + 0.9 * (1 - ease.outCubic(u / ctx.dur))], [0, 0, 0]);
      kick?.show(u, Math.max(0.1, t0 - 0.2));
      head.rise(u, t0, { times: spoken });
      sub?.show(u, t0 + 0.7);
    },
  };
}

const TOOLS = ['Ads', 'Email', 'Analytics', 'CRM', 'Social', 'Reports', 'Chat', 'Sheets'];
const GLYPHS = [
  (g) => { g.beginPath(); g.moveTo(-16, 8); g.lineTo(8, -14); g.lineTo(8, 14); g.closePath(); g.fill(); g.fillRect(10, -5, 9, 10); },
  (g) => { g.lineWidth = 5; g.strokeRect(-19, -13, 38, 26); g.beginPath(); g.moveTo(-19, -13); g.lineTo(0, 4); g.lineTo(19, -13); g.stroke(); },
  (g) => { [[-15, 14], [-3, 22], [9, 30]].forEach(([x, h]) => g.fillRect(x, 15 - h, 8, h)); },
  (g) => { g.beginPath(); g.arc(0, -7, 9, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(0, 21, 18, Math.PI, 0); g.fill(); },
  (g) => { g.lineWidth = 5; g.beginPath(); g.moveTo(-10, 8); g.lineTo(10, -8); g.stroke(); [[-13, 10], [13, -10]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill(); }); },
  (g) => { g.lineWidth = 5; g.strokeRect(-15, -19, 30, 38); [-8, 0, 8].forEach((y) => g.fillRect(-8, y - 2, 16, 4)); },
  (g) => { g.beginPath(); g.roundRect(-19, -15, 38, 26, 8); g.fill(); g.beginPath(); g.moveTo(-8, 9); g.lineTo(-12, 20); g.lineTo(2, 9); g.fill(); },
  (g) => { g.lineWidth = 4; g.strokeRect(-18, -15, 36, 30); g.beginPath(); g.moveTo(-18, -4); g.lineTo(18, -4); g.moveTo(-18, 6); g.lineTo(18, 6); g.moveTo(-5, -15); g.lineTo(-5, 15); g.stroke(); },
];

/** One tool's card: its name, a little of what it holds (bars, a line or rows), and an unread dot. */
function toolCard(ctx, label, i, R) {
  const { look } = ctx;
  const c = makeScreen(560, 320), g = c.getContext('2d');
  g.fillStyle = '#10132b'; g.fillRect(0, 0, 560, 320);
  const gr = g.createLinearGradient(0, 0, 560, 320); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(255,255,255,0.02)');
  g.fillStyle = gr; g.fillRect(0, 0, 560, 320);
  g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.roundRect(32, 32, 80, 80, 22); g.fill();
  g.save(); g.translate(72, 72); g.scale(1.3, 1.3); g.fillStyle = g.strokeStyle = '#c9cdf0'; GLYPHS[i % GLYPHS.length](g); g.restore();
  g.fillStyle = '#eef0ff'; g.textBaseline = 'alphabetic';
  let size = 50; g.font = `700 ${size}px Jakarta`;
  while (g.measureText(label).width > 380 && size > 28) { size -= 3; g.font = `700 ${size}px Jakarta`; }
  g.fillText(label, 132, 90);
  // what it holds: a different small picture per card, in the film's own colour
  g.fillStyle = g.strokeStyle = look.accentLight;
  const kind = i % 3;
  if (kind === 0) { for (let b = 0; b < 9; b++) { const h = 22 + R() * 82; g.globalAlpha = 0.45 + 0.5 * (b / 9); g.beginPath(); g.roundRect(36 + b * 54, 278 - h, 34, h, 7); g.fill(); } } else if (kind === 1) {
    g.globalAlpha = 0.9; g.lineWidth = 6; g.lineJoin = g.lineCap = 'round'; g.beginPath();
    for (let p = 0; p <= 8; p++) { const y = 250 - R() * 90 - p * 4; if (p) g.lineTo(36 + p * 61, y); else g.moveTo(36, y); }
    g.stroke();
  } else { [0, 1, 2].forEach((r) => { g.globalAlpha = 0.28; g.beginPath(); g.roundRect(36, 160 + r * 42, 488, 22, 11); g.fill(); g.globalAlpha = 0.85; g.beginPath(); g.roundRect(36, 160 + r * 42, 130 + R() * 300, 22, 11); g.fill(); }); }
  g.globalAlpha = 1;
  if (i % 2 === 0) { g.fillStyle = '#ff5d8f'; g.beginPath(); g.arc(508, 58, 16, 0, Math.PI * 2); g.fill(); }
  return c;
}

function problem(ctx, s) {
  const { W, H, THREE, X, portrait: P, look } = ctx;
  const items = (Array.isArray(s.items) && s.items.length ? s.items : TOOLS).slice(0, 8);
  const n = items.length;
  const R = rng(11 + ctx.index);
  const rx = ctx.visW * (P ? 0.36 : 0.4), ry = ctx.visH * (P ? 0.35 : 0.365);
  const cw = P ? 0.86 : 1.06;
  const cards = items.map((label, i) => {
    const p = X.panel(toolCard(ctx, label, i, R), { w: cw, h: cw * 0.571, radius: 0.07 });
    const a = (i / n) * Math.PI * 2 + (R() - 0.5) * 0.3 + 0.42;
    p.userData.base = [Math.cos(a) * rx * (0.96 + R() * 0.1), Math.sin(a) * ry * (0.96 + R() * 0.1), -0.3 - R() * 1.1];
    p.userData.ph = [R() * 6.28, R() * 6.28, R() * 6.28];
    p.userData.rot = [(R() - 0.5) * 0.3, (R() - 0.5) * 0.5, (R() - 0.5) * 0.16];
    ctx.group.add(p);
    return p;
  });
  // the tangle: every card wired to others, each wire bowing outward so the words in the middle stay clear
  const SEG = 28;
  const wires = [];
  for (let i = 0; i < n; i++) {
    for (const step of i % 2 ? [2] : [2, 3]) {
      const j = (i + step) % n;
      if (j === i) continue;
      const geo = new LineGeometry();
      geo.setPositions(new Float32Array((SEG + 1) * 3));
      const mat = new LineMaterial({ color: new THREE.Color(wires.length % 2 ? look.accent : look.accent2).multiplyScalar(1.6), linewidth: 2.6, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
      mat.resolution.set(W, H);
      const line = new Line2(geo, mat);
      line.frustumCulled = false; line.renderOrder = -5;
      line.userData = { a: i, b: j, out: 1.55 + R() * 0.4, sag: -0.5 - R() * 0.8, pts: new Float32Array((SEG + 1) * 3) };
      ctx.group.add(line); wires.push(line);
    }
  }
  const shock = wave(ctx, 1.7);
  ctx.group.add(shock);

  // the last line is the point: it carries the accent unless the description marked its own emphasis
  const lines = s.lines.slice(0, 3).map((ln, i, all) => (i === all.length - 1 && all.length > 1 && !ln.includes('*') ? `*${ln}*` : ln));
  const size = P ? 80 : 96;
  const gapY = size * 1.18;
  const heads = lines.map((ln, i) => headline(ctx, ln, { x: W / 2, y: H / 2 + (i - (lines.length - 1) / 2) * gapY, align: 'center', size, maxW: P ? W - 120 : W * 0.46, maxLines: 1 }));
  const scrimW = Math.max(...heads.map((h) => h.width)) + 300, scrimH = lines.length * gapY + 240;
  const scrim = ctx.el(`<div class="fl-scrim" style="left:${(W - scrimW) / 2}px;top:${(H - scrimH) / 2}px;width:${scrimW}px;height:${scrimH}px"></div>`);
  ctx.layer.insertBefore(scrim, ctx.layer.firstChild);
  // each line lands as it is spoken, or evenly through the scene
  const end = ctx.dur + ctx.pre;
  const fold = end - 0.52;
  const when = lines.map((ln, i) => ctx.whenText(ln, 0.45 + i * ((fold - 1.3) / lines.length)));
  when.forEach((t, i) => ctx.cue(Math.max(0.05, t - 0.12), i === lines.length - 1 ? 'impact' : 'tick', `line ${i + 1}`, i === lines.length - 1 ? -8 : 0));
  ctx.cue(end - 0.12, 'riser', 'everything collapses');
  ctx.fast(fold, end, 4);
  const v = new THREE.Vector3();
  return {
    out: 'impact',
    frame(u) {
      const chaos = 0.35 + 0.65 * seg(u, 0.6, fold), k = ease.inExpo(seg(u, fold, end - 0.04));
      ctx.shafts?.(0.35);
      // stays in the film's own colours, only cooler and more restless
      ctx.light([0.18, 0.78], [0.84, 0.2], 0.2 + 0.12 * chaos, true);
      ctx.cam([Math.sin(u * 0.5) * 0.12, 0, ctx.D + 0.5 - 0.5 * ease.inOutSine(seg(u, 0, fold)) - k * 1.2], [0, 0, 0]);
      cards.forEach((p, i) => {
        const [bx, by, bz] = p.userData.base, [p1, p2, p3] = p.userData.ph, [rx0, ry0, rz0] = p.userData.rot;
        const inK = springs.soft(u + 0.25 - i * 0.05);
        const amp = 0.04 + 0.09 * chaos;
        const x = bx * (1.5 - 0.5 * inK) + Math.sin(u * (1.1 + chaos) + p1) * amp, y = by * (1.5 - 0.5 * inK) + Math.cos(u * (1.3 + chaos) + p2) * amp;
        p.position.set(lerp(x, 0, k), lerp(y, 0, k), lerp(bz, 0, k));
        p.rotation.set(rx0 + Math.sin(u * 1.7 + p3) * 0.08 * chaos, ry0 + Math.cos(u * 1.4 + p1) * 0.14 * chaos + k * 2.4, rz0 + Math.sin(u * 2.3 + p2) * 0.07 * chaos);
        p.scale.setScalar((0.6 + 0.4 * clamp(inK)) * (1 - 0.93 * k));
      });
      wires.forEach((ln, i) => {
        const d = ln.userData, A = cards[d.a].position, B = cards[d.b].position;
        const t1 = 0.5 + i * ((fold - 1.6) / wires.length);
        const grow = ease.inOutCubic(seg(u, t1, t1 + 0.7));
        // the control point sits outside the ring of cards, on the side the two cards share
        const mx0 = (A.x + B.x) / 2, my0 = (A.y + B.y) / 2, ml = Math.hypot(mx0 / rx, my0 / ry) || 1;
        const mx = (mx0 / ml) * d.out * (1 - k) + Math.sin(u * 1.2 + i) * 0.1 * chaos, my = (my0 / ml) * d.out * (1 - k) + Math.cos(u * 1.5 + i * 2) * 0.1 * chaos, mz = d.sag * (1 - k);
        for (let q = 0; q <= SEG; q++) {
          const f = q / SEG, g1 = (1 - f) * (1 - f), g2 = 2 * f * (1 - f), g3 = f * f;
          d.pts[q * 3] = g1 * A.x + g2 * mx + g3 * B.x; d.pts[q * 3 + 1] = g1 * A.y + g2 * my + g3 * B.y; d.pts[q * 3 + 2] = g1 * (A.z - 0.03) + g2 * mz + g3 * (B.z - 0.03);
        }
        ln.geometry.setPositions(d.pts);
        ln.geometry.instanceCount = Math.round(SEG * grow);
        ln.visible = grow > 0.01;
        ln.material.opacity = 0.7 * (1 - k);
      });
      shock.userData.set(seg(u, end - 0.12, end + 0.5));
      shock.position.set(0, 0, 0.2); v.copy(ctx.S.camera.position); shock.lookAt(v);
      heads.forEach((h, i) => {
        h.rise(u, when[i], { gap: 0.05, dur: 0.6 });
        const later = when[i + 1] ?? Infinity;
        h.dim((1 - 0.42 * ease.outCubic(seg(u, later - 0.1, later + 0.35))) * (1 - seg(u, fold + 0.12, fold + 0.32)));
      });
      scrim.style.opacity = (seg(u, when[0] - 0.2, when[0] + 0.3) * (1 - seg(u, fold + 0.12, fold + 0.32))).toFixed(3);
    },
  };
}

function reveal(ctx, s) {
  const { W, H, portrait: P, look } = ctx;
  const kind = s.screen || 'dashboard';
  const pw = P ? ctx.visW * 0.92 : 3.56;
  const panel = screenPanel(ctx, kind, s.data, { w: pw });
  const phone = P ? null : phonePanel(ctx, kind === 'dashboard' ? s.data : null, { scale: 1.18 });
  const back = glow(ctx, look.accent2, pw * 2.1, 0.3);
  const mark = hero(ctx, { r: 0.3 });
  ctx.group.add(back, panel, mark);
  if (phone) ctx.group.add(phone);
  const size = P ? 150 : 176;
  const wm = wordmark(ctx, ctx.brand.name, { size });
  const markPx = size * 0.92, gapPx = size * 0.2;
  const lock = markPx + gapPx + wm.w;                       // mark, gap, name
  const kick = s.kicker ? kicker(ctx, s.kicker, { x: W / 2, y: H / 2 - size * 0.98, align: 'center' }) : null;
  const tName = Math.max(0.8, ctx.whenText(ctx.brand.name, 0.9));   // the name fills as it is spoken
  const up = Math.max(1.6, tName + 0.95);                    // then it moves up and the window rises
  const rest = P ? ctx.place(0.5, 0.57) : ctx.place(0.435, 0.57);
  const phoneAt = P ? null : ctx.place(0.862, 0.6, 0.45);
  const topY = P ? H * 0.2 : H * 0.094, small = P ? 0.52 : 0.4;
  const speed = screenSpeed(kind, ctx.dur + ctx.pre - up - 1.5);
  ctx.cue(Math.max(0.1, tName - 0.15), 'chime', 'the name', -8);
  ctx.cue(up + 0.4, 'whoosh', 'the window rises');
  ctx.cue(up + 1.0, 'tick', 'the numbers start', 2);
  ctx.fast(up, up + 0.9, 3);
  return {
    frame(u) {
      ctx.shafts?.(0.8 * (1 - 0.5 * seg(u, up, up + 1)));
      ctx.light([0.46, 0.56], [0.86, 0.3], 0.34);
      const m = ease.inOutCubic(seg(u, up, up + 0.7));
      ctx.cam([lerp(0.3, -0.24, u / ctx.dur), 0.05, ctx.D + 0.55 - 0.5 * ease.inOutSine(u / ctx.dur)], [0, 0, 0]);
      const k = lerp(1, small, m), cy = lerp(H / 2, topY, m);
      const x0 = W / 2 - (lock * k) / 2;                    // left edge of the lockup
      wm.set(u, 0.06, x0 + (markPx + gapPx + wm.w / 2) * k, cy, k, { dur: 0.8, fillAt: tName });
      kick?.show(u, 0.05, up - 0.15);
      // the crystal arrives large in the middle of the frame (what the last scene collapsed into), then takes its place
      const land = ease.outCubic(seg(u, -0.1, 0.5));
      const wp = ctx.unproj(lerp(W / 2, x0 + (markPx / 2) * k, land), cy);
      mark.position.set(wp[0], wp[1], 0);
      mark.scale.setScalar(Math.max(0.001, (markPx / 2 / ctx.px / (0.3 * 1.22)) * lerp(1, 1.25, m) * k * lerp(2.3, 1, land)));
      mark.userData.set(u, spring(u - 0.15, 1.2, 0.7) * (1 - m));
      mark.userData.halo.material.opacity *= 1 - 0.85 * m;
      // the window: up from below the frame, tipping upright, then a slow turn with real perspective
      const r = spring(u - up - 0.2, 0.95, 1);
      panel.visible = back.visible = u > up + 0.18;
      panel.position.set(rest[0], lerp(-ctx.visH * 1.15, rest[1], r), lerp(-1.2, 0, r));
      panel.rotation.set(lerp(-1.05, -0.04, r), lerp(0.5, P ? 0 : 0.13, r) + Math.sin((u - up) * 0.4) * 0.04, 0);
      back.position.set(rest[0], rest[1] - 0.2, -1.4);
      back.material.opacity = 0.34 * clamp(r);
      panel.userData.draw((u - up - 0.7) * speed);
      if (phone) {
        const pr = spring(u - up - 0.55, 1.0, 0.85);
        phone.visible = u > up + 0.5;
        phone.position.set(phoneAt[0] + (1 - pr) * 1.6, phoneAt[1] - (1 - pr) * 0.5, phoneAt[2]);
        phone.rotation.set(0.03, lerp(-1.2, -0.42, pr) + Math.sin((u - up) * 0.4 + 1) * 0.04, lerp(0.14, 0.02, pr));
        phone.userData.draw((u - up - 1.0) * speed);
      }
    },
  };
}

function feature(ctx, s) {
  const { W, H, portrait: P, look } = ctx;
  const kind = s.visual || ['flow', 'chart', 'radar', 'dashboard'][ctx.featureIndex % 4];
  const right = s.side ? s.side === 'right' : ctx.featureIndex % 2 === 0;
  const dir = right ? 1 : -1;
  const pw = P ? ctx.visW * 0.92 : 3.12;
  const panel = screenPanel(ctx, kind, s.data, { w: pw });
  const back = glow(ctx, ctx.featureIndex % 2 ? look.accent2 : look.accent, pw * 2.2, 0.3);
  const rest = P ? ctx.place(0.5, 0.6) : ctx.place(0.5 + dir * 0.172, 0.5);
  const bits = shards(ctx, P ? [[-pw * 0.42, pw * 0.36, 0.5, 0.09], [pw * 0.4, -pw * 0.36, 0.4, 0.07]] : [[-dir * pw * 0.5, pw * 0.3, 0.55, 0.1], [dir * pw * 0.36, -pw * 0.34, 0.7, 0.08], [dir * pw * 0.26, pw * 0.37, -0.9, 0.12]]);
  ctx.group.add(back, panel, bits);
  // the words: a numbered label, the headline, an optional quieter line, and a call-out that proves it
  const colW = P ? W - 150 : Math.round(W * 0.31);
  const tx = P ? W / 2 : right ? 112 : W - 112 - colW;
  const al = P ? 'center' : 'left';
  const hasSub = typeof s.sub === 'string' && s.sub.trim();
  const call = s.chip === false ? null : (typeof s.chip === 'string' && s.chip.trim() ? s.chip : calloutOf(kind, s.data));
  const probe = headline(ctx, s.text, { x: tx, y: 0, anchor: 'top', align: al, size: P ? 84 : 78, maxW: colW, maxLines: 3 });
  probe.el.remove();
  const subH = hasSub ? 26 + Math.min(3, Math.ceil(widthOf(s.sub, 30, '500 30px Inter', 0) / (colW - 20))) * 30 * 1.42 : 0;
  const blockH = 34 + 26 + probe.height + subH + (call ? 40 + 66 : 0);
  const top = P ? H * 0.2 : (H - blockH) / 2;
  const kick = kicker(ctx, s.kicker || PAGE[kind] || 'Feature', { x: tx + (P ? 0 : 2), y: top, align: al, num: String(ctx.featureIndex + 1).padStart(2, '0') });
  const head = headline(ctx, s.text, { x: tx, y: top + 60, anchor: 'top', align: al, size: P ? 84 : 78, maxW: colW, maxLines: 3 });
  const sub = hasSub ? subline(ctx, s.sub, { x: tx + (P ? 0 : 2), top: head.bottom + 22, maxW: colW - 20, align: al }) : null;
  const tag = call ? chip(ctx, call, { x: tx + (P ? 0 : 2), y: head.bottom + (sub ? 22 + sub.height + 18 : 38), align: al }) : null;
  const speed = screenSpeed(kind, ctx.dur + ctx.pre - 1.3);
  const doneAt = (SCREEN_RUN[kind] || 2.5) / speed - 0.55;
  // three stagings, in turn: from the side, up from below with a lean back, forward out of the depth
  const stage = [{ s: 1, rx: 0.04, from: [dir * 2.4, 0, -1.6], push: 0.44 }, { s: 1.07, rx: -0.05, from: [0, -1.9, -0.6], push: 0.2 }, { s: 0.96, rx: 0.07, from: [dir * 0.5, 0.2, -4.2], push: 0.7 }][ctx.featureIndex % 3];
  ctx.cue(0.5, 'tick', 'the screen starts', 2);
  ctx.cue(Math.min(ctx.dur - 0.3, doneAt - 0.1), call ? 'pop' : 'tick', 'the proof', call ? -6 : 0);
  return {
    frame(u) {
      ctx.shafts?.(0.35);
      ctx.light(P ? [0.5, 0.6] : [0.5 + dir * 0.22, 0.52], P ? [0.5, 0.1] : [0.5 - dir * 0.34, 0.1], 0.33, ctx.featureIndex % 2 === 1);
      const r = springs.heavy(u + 0.2);
      ctx.cam([dir * lerp(-0.14, 0.16, u / ctx.dur), 0.04, ctx.D + 0.34 - stage.push * ease.inOutSine(u / ctx.dur)], [0, 0, 0]);
      panel.position.set(rest[0] + (1 - r) * (P ? 0 : stage.from[0]), rest[1] + (1 - r) * (P ? -1.6 : stage.from[1]), (1 - r) * (P ? -1.6 : stage.from[2]));
      panel.rotation.set(stage.rx + (P ? (1 - r) * -0.6 : (1 - r) * (stage.from[1] ? -0.5 : 0)), -dir * (P ? 0 : 0.3) - dir * (1 - r) * (stage.from[0] ? 0.7 : 0.2) + Math.sin(u * 0.55) * 0.04, P ? 0 : dir * 0.012);
      panel.scale.setScalar(P ? 1 : stage.s);
      back.position.set(rest[0], rest[1] - 0.1, -1.5);
      back.material.opacity = 0.42 * clamp(r);
      bits.position.set(rest[0] + (1 - r) * dir * 1.2, rest[1], 0);
      bits.userData.set(u);
      panel.userData.draw((u + 0.55) * speed);
      kick.show(u, 0.05);
      head.rise(u, 0.12, { gap: 0.045, dur: 0.7 });
      sub?.show(u, 0.55);
      tag?.pop(u, Math.min(ctx.dur - 0.5, doneAt - 0.15));
    },
  };
}

function stat(ctx, s) {
  const { W, H, THREE, X, portrait: P, look } = ctx;
  const r1 = X.ring({ r: 1.55, tube: 0.008, color: look.accent }), r2 = X.ring({ r: 2.05, tube: 0.006, color: look.accent2 });
  const back = glow(ctx, look.accent, 6, 0.3);
  const g = new THREE.Group(); g.add(back, r1, r2); g.position.set(0, 0.1, -1.2); ctx.group.add(g);
  const size = P ? 250 : 300;
  const value = String(s.value);
  const num = ctx.el(`<div class="fl-num" style="left:${W / 2}px;top:${(H * 0.46 - size * 0.62).toFixed(1)}px;font-size:${size}px">${esc(value)}</div>`);
  const label = headline(ctx, s.label, { x: W / 2, y: H * 0.46 + size * 0.72, align: 'center', size: P ? 50 : 54, maxW: W * (P ? 0.84 : 0.6), maxLines: 2 });
  const kick = s.kicker ? kicker(ctx, s.kicker, { x: W / 2, y: H * 0.46 - size * 0.82, align: 'center' }) : null;
  const t0 = ctx.when(0, 0.35);
  ctx.cue(t0 + 1.1, 'impact', 'the number lands', -4);
  return {
    frame(u) {
      ctx.shafts?.(0.7);
      ctx.light([0.5, 0.46], [0.82, 0.2], 0.34);
      ctx.cam([Math.sin(u * 0.4) * 0.15, 0, ctx.D + 0.5 - 0.5 * ease.outCubic(u / ctx.dur)], [0, 0, 0]);
      r1.rotation.set(1.1, u * 0.3, u * 0.2); r2.rotation.set(0.9, -u * 0.25, -u * 0.15);
      const k = ease.outCubic(seg(u, t0, t0 + 1.1));
      num.textContent = value.replace(/\d[\d,]*(\.\d+)?/, (n) => {
        const plain = n.replace(/,/g, ''), dec = (plain.split('.')[1] || '').length, v = (parseFloat(plain) * k).toFixed(dec);
        return n.includes(',') ? v.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : v;
      });
      const inK = ease.outExpo(seg(u, t0 - 0.2, t0 + 0.5));
      set(num, { opacity: clamp((u - t0 + 0.2) / 0.2).toFixed(3), transform: `translateX(-50%) scale(${(0.86 + 0.14 * inK).toFixed(4)})`, filter: inK < 0.999 ? `blur(${((1 - inK) * 10).toFixed(2)}px)` : 'none' });
      label.rise(u, t0 + 0.45);
      kick?.show(u, Math.max(0.05, t0 - 0.2));
    },
  };
}

function title(ctx, s) {
  const { W, H, THREE, X, portrait: P, look } = ctx;
  const r1 = X.ring({ r: 1.9, tube: 0.008, color: look.accent }), r2 = X.ring({ r: 2.5, tube: 0.006, color: look.accent2 });
  const back = glow(ctx, look.accent2, 7, 0.26);
  const g = new THREE.Group(); g.add(back, r1, r2); g.position.set(0, 0, -1.6); ctx.group.add(g);
  const head = headline(ctx, s.text, { x: W / 2, y: H / 2 + (s.kicker ? 20 : 0), align: 'center', size: P ? 92 : 108, maxW: W * (P ? 0.86 : 0.72), maxLines: P ? 4 : 3 });
  const kick = s.kicker ? kicker(ctx, s.kicker, { x: W / 2, y: head.top - 64, align: 'center' }) : null;
  const t0 = ctx.when(0, 0.35);
  return {
    frame(u) {
      ctx.shafts?.(0.7);
      ctx.light([0.5, 0.5], [0.2, 0.2], 0.34, true);
      ctx.cam([Math.sin(u * 0.4) * 0.14, 0, ctx.D + 0.6 - 0.6 * ease.outCubic(u / ctx.dur)], [0, 0, 0]);
      r1.rotation.set(1.15, u * 0.28, u * 0.2); r2.rotation.set(0.95, -u * 0.22, -u * 0.14);
      kick?.show(u, Math.max(0.05, t0 - 0.2));
      head.rise(u, t0);
    },
  };
}

function finale(ctx, s) {
  const { W, H, THREE, X, portrait: P, look } = ctx;
  const hasText = typeof s.text === 'string' && s.text.trim().length > 0;
  const kinds = hasText ? (Array.isArray(s.screens) && s.screens.length ? s.screens : ctx.usedScreens.length ? ctx.usedScreens : ['dashboard', 'flow', 'chart']).slice(0, 3) : [];
  // the product together: the main screen in the middle, the phone in front, two more screens behind, on a ring of light
  const set3 = new THREE.Group();
  const baseY = P ? 0.1 : -0.2;
  set3.position.set(0, baseY, 0);
  ctx.group.add(set3);
  const pieces = [];
  if (hasText) {
    const main = screenPanel(ctx, kinds[0], null, { w: P ? ctx.visW * 0.9 : 2.7, reflect: !P });
    main.userData.rest = { x: P ? 0 : -0.12, y: 0, z: 0, ry: P ? 0 : 0.08 };
    pieces.push(main);
    if (!P) kinds.slice(1, 3).forEach((kind, i) => {
      const side = i ? 1 : -1;
      const p = screenPanel(ctx, kind, null, { w: 1.9, reflect: true });
      p.userData.rest = { x: side * 2.2, y: 0.06, z: -1.0, ry: -side * 0.6 };
      pieces.push(p);
    });
    const phone = phonePanel(ctx, null, { scale: P ? 1.25 : 1.02 });
    phone.userData.rest = P ? { x: 0.95, y: -1.75, z: 0.6, ry: -0.35 } : { x: 1.32, y: -0.14, z: 0.8, ry: -0.4 };
    pieces.push(phone);
    pieces.forEach((p) => set3.add(p));
  }
  const floor = hasText && !P ? X.ring({ r: 2.5, tube: 0.006, color: look.accent2 }) : null;
  if (floor) { floor.material.transparent = true; floor.rotation.x = Math.PI / 2; floor.position.set(0, -0.76, 0.2); set3.add(floor); }
  const h = hero(ctx, { r: P ? 0.46 : 0.4 });
  const shock = wave(ctx, 0.85);
  ctx.group.add(h, shock);
  const head = hasText ? headline(ctx, s.text, { x: W / 2, y: H * (P ? 0.17 : 0.135), align: 'center', size: P ? 76 : 84, maxW: W * (P ? 0.86 : 0.82), maxLines: P ? 3 : 2 }) : null;
  const size = P ? 132 : 150;
  const wm = wordmark(ctx, ctx.brand.name, { size });
  const wmY = H * (P ? 0.52 : 0.585), markY = H * (P ? 0.36 : 0.31);
  const tagY = wmY + size * 0.7;
  // the tagline's last sentence carries the accent, unless the description marked its own words
  const tagText = ctx.brand.tagline && !ctx.brand.tagline.includes('*') ? ctx.brand.tagline.replace(/^(.*[.!?])\s+([^.!?]+[.!?]?)$/, '$1 *$2*') : ctx.brand.tagline;
  const tag = tagText ? ctx.el(`<div class="fl-tag" style="left:${W / 2}px;top:${tagY.toFixed(1)}px;font-size:${P ? 50 : 64}px">${tokens(tagText).map((t) => `<span class="w"><span class="i${t.acc ? ' acc' : ''}">${esc(t.w)}</span></span>`).join(' ')}</div>`) : null;
  const tagWords = tag ? [...tag.querySelectorAll('.i')] : [];
  const url = s.url ? ctx.el(`<div class="fl-url" style="left:${W / 2}px;top:${(tagY + (tag ? 96 : 10)).toFixed(1)}px">${esc(s.url)}</div>`) : null;
  const fold = ctx.beats.fold + ctx.pre, logo = ctx.beats.logo + ctx.pre;
  const t0 = ctx.when(0, 0.45);
  if (hasText) { ctx.cue(fold + 0.12, 'whoosh', 'the screens fold in'); ctx.fast(fold, fold + 0.7, 4); }
  ctx.cue(logo, 'impact', 'the crystal', -6);
  ctx.cue(logo + 0.75, 'chime', 'the name', -7);
  const v = new THREE.Vector3();
  let drawn = false;
  return {
    frame(u) {
      const f = hasText ? seg(u, fold, fold + 0.62) : 1;
      ctx.shafts?.(0.9);
      ctx.light([0.5, lerp(0.8, 0.4, f)], [0.5, 0.25], 0.36);
      ctx.cam([hasText ? lerp(-0.2, 0.2, ease.inOutSine(seg(u, 0, fold))) * (1 - f) : 0, 0.1, ctx.D + 0.9 - 0.9 * ease.inOutSine(u / (ctx.dur + ctx.pre))], [0, 0, 0]);
      set3.rotation.y = hasText ? lerp(0.04, -0.04, ease.inOutSine(seg(u, 0, fold + 0.3))) : 0;
      const wp = ctx.unproj(W / 2, markY);
      pieces.forEach((p, i) => {
        // they arrive out of the depth of the room (never cut by the frame's edge), and fold into the crystal
        const r = p.userData.rest, inK = spring(u + 0.3 - i * 0.09, 1.0, 0.82), k = ease.inOutCubic(seg(u, fold + i * 0.03, fold + 0.36 + i * 0.03));
        p.visible = k < 0.9;
        p.position.set(lerp(r.x, wp[0], k), lerp(r.y - (1 - inK) * 0.35, wp[1] - baseY, k), lerp(r.z - (1 - inK) * 3.2, 0, k));
        p.rotation.set((1 - inK) * -0.25, r.ry * (1 - k) + (1 - inK) * 0.4 * (i % 2 ? 1 : -1), k * 0.9 * (i % 2 ? -1 : 1));
        p.scale.setScalar(Math.max(0.001, (p.userData.s0 || 1) * (0.55 + 0.45 * clamp(inK)) * (1 - 0.98 * k)));
        // the screens are already full: this shot is the product at rest (only a radar keeps sweeping)
        if (p.visible && (!drawn || p.userData.kind === 'radar')) p.userData.draw(8 + u);
      });
      drawn = pieces.length > 0;
      if (floor) { const gone = seg(u, fold - 0.05, fold + 0.2); floor.material.opacity = 1 - gone; floor.visible = gone < 0.99; floor.rotation.z = u * 0.2; floor.scale.setScalar(0.6 + 0.4 * springs.soft(u + 0.1)); }
      head?.rise(u, t0, { out: fold - 0.12 });
      // the crystal: its light gathers where the screens meet, then it is the mark above the name
      const born = hasText ? fold + 0.12 : -0.3;
      const bk = hasText ? springs.ui(u - born) : springs.soft(u + 0.3);
      h.visible = u >= born;
      h.position.set(wp[0], wp[1] + Math.sin(u * 0.9) * 0.03, 0);
      h.scale.setScalar(Math.max(0.001, clamp(bk, 0, 1.25)));
      h.userData.set(u, spring(u - born - 0.25, 1.2, 0.7));
      shock.userData.set(seg(u, born + 0.15, born + 0.95));
      shock.position.set(wp[0], wp[1], 0.1); v.copy(ctx.S.camera.position); shock.lookAt(v);
      wm.set(u, logo + 0.1, W / 2, wmY, 1, { dur: 0.62, fillAt: logo + 0.42 });
      tagWords.forEach((wd, i) => {
        const k = ease.outExpo(seg(u, logo + 0.9 + i * 0.07, logo + 1.6 + i * 0.07));
        set(wd, { opacity: k > 0.001 ? '1' : '0', transform: `translateY(${((1 - k) * 105).toFixed(2)}%)` });
      });
      if (url) url.style.opacity = seg(u, logo + 1.7, logo + 2.2).toFixed(3);
    },
  };
}

export const RECIPES = { hook, problem, reveal, feature, stat, title, finale };
