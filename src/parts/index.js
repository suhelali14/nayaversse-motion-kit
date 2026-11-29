// Parts: the working pieces of every template, as functions you can combine into any film.
// Nothing here is tied to a template; each part takes its timing (t0) and look as arguments.
//
//   import { injectStyles, bigWords, kicker, glassChip, cursorPress, shots } from '/mk/parts/index.js';
//   import { orbit, dropStack, launch, slamDrop } from '/mk/parts/index.js';   // 3D set pieces (need world())
//
// See `npx @nayaverse/motion-kit parts` for the catalog, with working code from the examples.
import { clamp, ease, lerp, seg, spring, springs } from '../core/time.js';
import { pop } from '../core/text.js';
import { cutFx, maskRise, splitMasked, zoomBlur } from '../core/fx.js';

// ---------------------------------------------------------------- styles

/** Adds the parts' CSS once: Anton big words with a gradient on every letter, Playfair kickers, glass chips and buttons. */
export function injectStyles({ accent = '#ff8a2a', tint = '#ffd2ad' } = {}) {
  if (document.getElementById('mk-parts-css')) return;
  const css = `
  @font-face { font-family: Anton; src: url(/mk-fonts/anton.woff2) format('woff2'); font-display: block; }
  @font-face { font-family: Playfair; src: url(/mk-fonts/playfair-italic.woff2) format('woff2'); font-style: italic; font-weight: 600; font-display: block; }
  .mk-big { position: absolute; white-space: nowrap; font-family: Anton, sans-serif; text-transform: uppercase; line-height: .9; color: #fff; }
  .mk-big .mk-ch { background: linear-gradient(180deg, #fff 35%, ${tint} 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .mk-big .mk-acc .mk-ch, .mk-big .mk-acc { background: linear-gradient(180deg, #ffe0bf 0%, ${accent} 70%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .mk-kick { position: absolute; white-space: nowrap; font: italic 600 64px Playfair, serif; color: #fff; text-shadow: 0 4px 24px rgba(0,0,0,.45); }
  .mk-kick b { color: ${accent}; font-weight: 600; }
  .mk-chip { position: absolute; display: flex; align-items: center; gap: 20px; padding: 20px 30px 20px 22px; border-radius: 26px; white-space: nowrap;
    background: rgba(18,18,26,.46); border: 1px solid rgba(255,255,255,.22); box-shadow: inset 0 1px 0 rgba(255,255,255,.25), 0 20px 50px rgba(0,0,0,.35);
    backdrop-filter: blur(14px); font: 700 46px Jakarta, Inter, sans-serif; color: #fff; }
  .mk-chip .mk-ck { width: 52px; height: 52px; border-radius: 50%; background: ${accent}; display: grid; place-items: center; }
  .mk-btn { position: absolute; padding: 26px 64px; border-radius: 999px; white-space: nowrap; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.35);
    box-shadow: inset 0 1px 0 rgba(255,255,255,.4), 0 0 60px ${accent}59; backdrop-filter: blur(16px); font: 800 50px Jakarta, Inter, sans-serif; color: #fff; }
  .mk-touch { position: absolute; left: 0; top: 0; width: 76px; height: 76px; margin: -38px 0 0 -38px; border-radius: 50%; background: rgba(255,255,255,.35); border: 3px solid #fff; }`;
  const st = document.createElement('style');
  st.id = 'mk-parts-css';
  st.textContent = css;
  document.head.appendChild(st);
}

const make = (parent, html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const e = d.firstElementChild; parent.appendChild(e); return e; };

// ---------------------------------------------------------------- type

/**
 * Big condensed words (Anton, gradient letters). Words wrapped in *stars* get the accent gradient.
 * Returns { el, chars, rise(t, t0, opts), show(o) }. Place it with top/left or centre it.
 */
export function bigWords(parent, text, { size = 250, top = 400, left = null, align = 'center' } = {}) {
  const html = text.replace(/\*([^*]+)\*/g, '<span class="mk-acc">$1</span>');
  const pos = left == null ? `left:0;right:0;text-align:${align}` : `left:${left}px`;
  const el = make(parent, `<div class="mk-big" style="${pos};top:${top}px;font-size:${size}px">${html}</div>`);
  const chars = [];
  const walk = (node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3 && n.textContent.trim()) { const s = document.createElement('span'); s.textContent = n.textContent; n.replaceWith(s); chars.push(...splitMasked(s)); } else if (n.nodeType === 1) walk(n);
    }
  };
  walk(el);
  return { el, chars, rise: (t, t0, o) => maskRise(chars, t, t0, o), show: (o) => { el.style.opacity = String(clamp(o)); } };
}

/** A serif-italic kicker line (<b>word</b> in the accent). show(t, t0, tEnd) rises it in with a skew and blur. */
export function kicker(parent, html, { top = 300, size = 64, left = null } = {}) {
  const pos = left == null ? 'left:0;right:0;text-align:center' : `left:${left}px`;
  const el = make(parent, `<div class="mk-kick" style="${pos};top:${top}px;font-size:${size}px">${html}</div>`);
  return {
    el,
    show(t, t0, tEnd = Infinity) {
      const k = ease.outExpo(seg(t, t0, t0 + 0.5));
      const out = seg(t, tEnd - 0.2, tEnd);
      el.style.opacity = String(clamp((t - t0) / 0.2) * (1 - out));
      el.style.transform = `translateY(${((1 - k) * 30).toFixed(1)}px) skewX(${((1 - k) * -10).toFixed(1)}deg)`;
      el.style.filter = k < 1 ? `blur(${((1 - k) * 8).toFixed(1)}px)` : 'none';
    },
  };
}

// ---------------------------------------------------------------- UI

/** A glass chip with a tick that draws on. set(t, t0, tEnd, text?) pops it in, ticks it, and hides it after tEnd. */
export function glassChip(parent, text, { left = 120, top = 1150 } = {}) {
  const el = make(parent, `<div class="mk-chip" style="left:${left}px;top:${top}px"><span class="mk-ck"><svg width="30" height="30" viewBox="0 0 30 30"><path d="M6 15.5 L12.5 22 L24 9" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="30" stroke-dashoffset="30"/></svg></span><span>${text}</span></div>`);
  const tick = el.querySelector('path'), label = el.querySelector('span:last-child');
  return {
    el,
    set(t, t0, tEnd = Infinity, newText = null) {
      pop(el, t, t0);
      if (t >= tEnd) el.style.opacity = '0';
      tick.setAttribute('stroke-dashoffset', (30 * (1 - ease.outCubic(seg(t, t0 + 0.2, t0 + 0.5)))).toFixed(1));
      if (newText != null) label.textContent = newText;
    },
  };
}

/** True once a press at tPress has happened: set the target's pressed label from this BEFORE cursorPress measures it. */
export const pressedAt = (t, tPress) => t >= tPress + 0.05;

/**
 * A finger (or cursor) that comes in on a curve and presses a target element at tPress, with a press
 * squash on the target. Returns true once pressed. cursor: an element with class mk-touch.
 * Set the target's text and size for time t first (use pressedAt), so the finger aims at its final box.
 */
export function cursorPress(cursor, target, t, tPress, { stage = document.getElementById('stage'), from = [180, 260], W = window.SCENE?.width || stage.offsetWidth || 1080 } = {}) {
  const r = target.getBoundingClientRect(), sr = stage.getBoundingClientRect(), sc = sr.width / W;
  const bx = (r.left + r.width / 2 - sr.left) / sc, by = (r.top + r.height / 2 - sr.top) / sc;
  const k = ease.outCubic(seg(t, tPress - 0.5, tPress - 0.04));
  const down = t > tPress - 0.02 && t < tPress + 0.14;
  cursor.style.opacity = String(clamp((t - tPress + 0.5) / 0.15) * (1 - clamp((t - tPress - 0.3) / 0.25)));
  cursor.style.transform = `translate(${lerp(bx + from[0], bx, k).toFixed(1)}px, ${(lerp(by + from[1], by, k) - Math.sin(k * Math.PI) * 40).toFixed(1)}px) scale(${down ? 0.8 : 1})`;
  if (down) target.style.transform = `${target.style.transform.replace(/ ?scale\([^)]*\)/g, '')} scale(0.93)`;
  return t >= tPress + 0.05;
}

// ---------------------------------------------------------------- timeline

/**
 * A film in shots: cuts are the times where one shot hands off to the next.
 * at(t) is the shot index, local(t) the time inside it, handoff(el, t) applies the zoom-blur hand-off
 * to a wrapper element and returns the light-streak strength (0..1) for a streak element.
 */
export function shots(cuts, { dur = 0.26, zoom = 0.16, blur = 22 } = {}) {
  const at = (t) => cuts.filter((c) => t >= c).length;
  const start = (i) => (i === 0 ? 0 : cuts[i - 1]);
  const nearest = (t) => cuts.reduce((b, c) => (Math.abs(t - c) < Math.abs(t - b) ? c : b), cuts[0]);
  return {
    at, start, nearest,
    local: (t) => t - start(at(t)),
    handoff(el, t) {
      if (!cuts.length) return 0;
      const c = nearest(t);
      const fx = cutFx(t, c, { dur });
      zoomBlur(el, t < c ? fx.out : fx.in, { zoom, blur });
      return fx.streak;
    },
  };
}

// ---------------------------------------------------------------- 3D set pieces (S from makeStudio, X from world)

const vis = (objs, on) => objs.forEach((o) => { o.visible = on; });

/**
 * Coins orbiting a person on a tilted ring, some passing in front and some behind.
 * set(t, t0) places them; list is what to pass to X.renderSplit(back, front, (o) => o.userData.front, list).
 * The coins live in world space (they are added to the scene): do not put them under a moved or scaled parent.
 */
export function orbit(S, X, { icons = ['rocket', 'code', 'play', 'star'], radius = 1.3, center = [0, -0.32, 0], tilt = [-1.36, 0, 0.12], speed = 0.9, coinR = 0.2 } = {}) {
  const { THREE, scene } = S;
  const group = new THREE.Group();
  group.position.set(...center); group.rotation.set(...tilt);
  scene.add(group);
  const arcA = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 8, 160, Math.PI), new THREE.MeshBasicMaterial({ color: X.A.clone().multiplyScalar(1.8), toneMapped: false, transparent: true, opacity: 0.8 }));
  const arcB = arcA.clone(); arcB.rotation.z = Math.PI;
  group.add(arcA, arcB);
  const items = icons.map((icon, i) => { const c = X.coin({ icon, r: coinR, thick: coinR * 0.3 }); c.userData.ph = (i / icons.length) * Math.PI * 2; scene.add(c); return c; });
  const objects = [group, ...items];
  return {
    group, items, objects, list: [arcA, arcB, ...items],
    show: (on) => vis(objects, on),
    set(t, t0, { spin = 0.15 } = {}) {
      const open = clamp(springs.soft(t - t0), 0, 1.08);
      group.scale.setScalar(open);
      group.rotation.y = Math.max(0, t - t0) * spin;
      group.updateMatrixWorld();
      for (const o of items) {
        const a = o.userData.ph + (t - t0) * speed;
        const p = new THREE.Vector3(Math.cos(a) * radius * open, Math.sin(a) * radius * open, 0).applyMatrix4(group.matrixWorld);
        o.position.copy(p);
        o.rotation.set(0.2, t * 1.2 + o.userData.ph, 0);
        o.scale.setScalar(clamp(open, 0, 1));
        o.userData.front = p.z > group.position.z;
      }
      const top = new THREE.Vector3(0, radius, 0).applyMatrix4(group.matrixWorld);
      arcA.userData.front = top.z > group.position.z; arcB.userData.front = !arcA.userData.front;
    },
  };
}

/** A heavy object (a coin with an icon) dropping onto the floor with a bounce and a shockwave. set(t, t0) lands it at t0 + fall. */
export function slamDrop(S, X, { icon = 'cross', r = 0.62, floorY = -1.35, from = 1.6, fall = 0.55 } = {}) {
  const coin = X.coin({ icon, r, thick: r * 0.26 });
  const shock = X.shock({ r: r * 2.6 }); shock.rotation.x = -Math.PI / 2; shock.position.y = floorY + 0.02;
  S.scene.add(coin, shock);
  const objects = [coin, shock];
  const rest = floorY + r;
  return {
    coin, shock, objects, show: (on) => vis(objects, on),
    set(t, t0) {
      const drop = seg(t, t0, t0 + fall);
      const land = t - (t0 + fall);
      const bounce = land > 0 ? Math.abs(Math.sin(land * 9)) * Math.exp(-land * 6) * 0.35 : 0;
      coin.position.set(0, land > 0 ? rest + bounce : lerp(from, rest, drop * drop), 0.3);
      coin.rotation.set(-0.35 + (land > 0 ? 0 : (1 - drop) * 1.2), (land > 0 ? 0.25 * Math.exp(-land * 3) * Math.sin(land * 10) : (1 - drop) * 6) + t * 0.15, 0);
      shock.userData.set(seg(t, t0 + fall, t0 + fall + 0.65));
    },
  };
}

/** Blocks with icons falling one after another and stacking with weight. set(t, t0). */
export function dropStack(S, X, { items = [{ icon: 'code' }, { icon: 'bolt', color: '#3a2a22' }, { icon: 'check' }], w = 0.78, h = 0.62, d = 0.5, floorY = -1.35, gap = 0.4 } = {}) {
  const blocks = items.map((it) => { const b = X.block({ icon: it.icon, color: it.color, w, h, d }); S.scene.add(b); return b; });
  return {
    blocks, objects: blocks, show: (on) => vis(blocks, on),
    set(t, t0) {
      blocks.forEach((b, i) => {
        const s0 = t0 + i * gap;
        const drop = seg(t, s0, s0 + 0.3);
        const land = t - (s0 + 0.3);
        const restY = floorY + h / 2 + i * (h + 0.02);
        const bounce = land > 0 ? Math.abs(Math.sin(land * 10)) * Math.exp(-land * 7) * 0.18 : 0;
        b.position.set((i - 1) * 0.06, land > 0 ? restY + bounce : lerp(restY + 3.6, restY, drop * drop), 0);
        b.rotation.set(0.12, (i - 1) * 0.18 + (land > 0 ? 0 : (1 - drop) * 2.5), land > 0 ? 0.04 * Math.sin(land * 12) * Math.exp(-land * 5) : 0);
        b.visible = b.visible && t > s0 - 0.02;
      });
    },
  };
}

/** A hero coin launching up through glowing rings that flash as it passes. set(t, t0), the launch lasting `dur`. */
export function launch(S, X, { icon = 'arrowUp', r = 0.55, rings = 3, y0 = -1.3, y1 = 1.5, rest = 0.25, ringY = -1.05, ringGap = 0.55, dur = 0.65 } = {}) {
  const hero = X.coin({ icon, r, thick: r * 0.27 });
  const rs = Array.from({ length: rings }, (_, i) => { const m = X.ring({ r: 0.95 - i * 0.12, tube: 0.02 }); m.rotation.x = Math.PI / 2 - 0.25; return m; });
  const shock = X.shock({ r: 1.4 });
  S.scene.add(hero, ...rs, shock);
  const objects = [hero, ...rs, shock];
  return {
    hero, rings: rs, objects, show: (on) => vis(objects, on),
    set(t, t0) {
      const go = seg(t, t0, t0 + dur);
      const after = t - (t0 + dur);
      hero.position.set(0, lerp(y0, y1, ease.inOutCubic(go)) - (after > 0 ? (y1 - rest) * ease.outCubic(seg(after, 0, 0.45)) : 0) + (after > 0 ? Math.sin(after * 2) * 0.05 : 0), 0.2);
      hero.rotation.set(0.15, t * 1.4 + go * 9, 0);
      rs.forEach((m, i) => {
        m.scale.setScalar(clamp(springs.ui(t - (t0 - 1) - i * 0.12), 0, 1.2));
        m.position.set(0, ringY + i * ringGap, 0);
        const hit = seg(t, t0 + 0.1 + i * 0.12, t0 + 0.5 + i * 0.12);
        m.material.color.copy(X.A).multiplyScalar(1.6 + 1.4 * Math.sin(Math.PI * hit));
      });
      shock.position.set(0, rest + 0.25, 0);
      shock.userData.set(seg(t, t0 + dur, t0 + dur + 0.65));
    },
  };
}

export { spring };
