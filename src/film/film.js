// A whole film from a description. The page is three lines:
//
//   import { runFilm } from '/mk/film/film.js';
//   await runFilm();            // reads film.json (and film.timeline.json when a voice was recorded)
//
// runFilm builds the stage, a dark studio with a colour-lit backdrop, dust and bloom, then every scene
// from its recipe (scenes.js), and hands the renderer one frame(t). Scenes hand off through a short
// zoom and blur with something already moving on the far side, so no frame at a cut is empty.
import * as THREE from 'three';
import { clamp, ease, seg } from '../core/time.js';
import { clearCues, cue, defineScene, query } from '../core/scene.js';
import { shots } from '../parts/index.js';
import { makeStudio } from '../studio/studio.js';
import { world } from '../studio/world.js';
import { theme } from './ui.js';
import { LOOKS, SIZES, plan, validate } from './plan.js';
import { RECIPES } from './scenes.js';
import { compileCamera } from '../camera/camera.js';

/** Scene time runs this far ahead of the cut, so entrances are under way on a scene's first frame. */
const PRE = 0.16;
/** How strongly the two accent lights colour the dark backdrop. */
const GLOW = 0.3;

const hex = (c) => `#${c.getHexString()}`;
const rgba = (c, a) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
const norm = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

async function readJson(url, fallback) {
  try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : fallback; } catch { return fallback; }
}

function css({ W, H, look }) {
  const base = new THREE.Color(look.base).convertLinearToSRGB();
  return `
  @font-face { font-family: Inter; src: url(/mk-fonts/inter.woff2) format('woff2'); font-weight: 100 900; font-display: block; }
  @font-face { font-family: Jakarta; src: url(/mk-fonts/jakarta.woff2) format('woff2'); font-weight: 200 800; font-display: block; }
  html, body { margin: 0; overflow: hidden; background: ${look.base}; }
  #stage { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; background: ${look.base}; }
  #wrap { position: absolute; inset: 0; transform-origin: 50% 50%; }
  #gl { position: absolute; inset: 0; width: ${W}px; height: ${H}px; }
  #ov { position: absolute; inset: 0; pointer-events: none; }
  #grain { position: absolute; inset: 0; opacity: 0.03; mix-blend-mode: overlay; pointer-events: none; }
  #flash { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: screen; background: radial-gradient(70% 70% at 50% 50%, ${look.accentLight} 0%, ${look.accent} 35%, transparent 75%); }
  #fade { position: absolute; inset: 0; pointer-events: none; background: ${look.base}; }
  .fl-layer { position: absolute; inset: 0; color: #f4f5ff; font-family: Inter, sans-serif; }
  .fl-h { position: absolute; white-space: nowrap; font-family: Jakarta, sans-serif; font-weight: 800; letter-spacing: -0.035em; color: #f4f5ff; }
  .fl-h .ln { display: block; white-space: nowrap; }
  .fl-h .w, .fl-tag .w { display: inline-block; overflow: hidden; vertical-align: bottom; padding: 0.16em 0.06em 0.22em; margin: -0.16em -0.06em -0.22em; }
  .fl-h .i, .fl-tag .i { display: inline-block; }
  .fl-h .acc { background: linear-gradient(100deg, ${look.accentLight} 0%, ${look.accent2Light} 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .fl-kick { position: absolute; display: flex; align-items: center; gap: 16px; white-space: nowrap; font: 600 25px Inter, sans-serif; letter-spacing: 0.24em; text-transform: uppercase; color: ${look.accentLight}; }
  .fl-kick i { display: block; width: 44px; height: 2px; background: linear-gradient(90deg, ${look.accent}, ${look.accent2}); transform-origin: 0 50%; }
  .fl-kick b { display: block; padding: 5px 11px 4px; border-radius: 9px; background: linear-gradient(120deg, ${look.accent}, ${look.accent2}); color: #fff; font: 800 20px Jakarta, sans-serif; letter-spacing: 0.02em; transform-origin: 0 50%; }
  .fl-sub { position: absolute; white-space: nowrap; font-family: Inter, sans-serif; font-weight: 500; line-height: 1.42; color: #b9bee0; }
  .fl-sub .ln { display: block; white-space: nowrap; }
  .fl-chip { position: absolute; display: flex; align-items: center; gap: 14px; padding: 13px 26px 13px 14px; border-radius: 999px; white-space: nowrap; transform-origin: 0 50%;
    background: rgba(22, 26, 58, 0.78); border: 1px solid ${look.accent}; box-shadow: 0 14px 44px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.14); font: 700 28px Inter, sans-serif; color: #ffffff; }
  .fl-chip .ck { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: linear-gradient(120deg, ${look.accent}, ${look.accent2}); }
  .fl-mark { position: absolute; left: 0; top: 0; transform-origin: 50% 50%; }
  .fl-scrim { position: absolute; background: radial-gradient(closest-side, ${rgba(base, 0.86)} 0%, ${rgba(base, 0.62)} 55%, ${rgba(base, 0)} 100%); }
  .fl-num { position: absolute; white-space: nowrap; font-family: Jakarta, sans-serif; font-weight: 800; letter-spacing: -0.04em; line-height: 1.24; font-variant-numeric: tabular-nums;
    background: linear-gradient(180deg, #ffffff 30%, ${look.accentLight} 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .fl-tag { position: absolute; transform: translateX(-50%); white-space: nowrap; font: 600 64px Inter, sans-serif; letter-spacing: -0.005em; color: #eceefc; }
  .fl-tag .acc { background: linear-gradient(100deg, ${look.accentLight} 0%, ${look.accent2Light} 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .fl-url { position: absolute; transform: translateX(-50%); white-space: nowrap; font: 600 30px Inter, sans-serif; color: ${look.accentLight}; }`;
}

/**
 * Builds and defines the film. spec: a description object, or the address of one (default film.json,
 * or ?film=other.json). Returns { spec, plan }.
 */
export async function runFilm(specOrUrl = query('film', 'film.json')) {
  const file = typeof specOrUrl === 'string' ? specOrUrl : null;
  const spec = file ? await readJson(file, null) : specOrUrl;
  if (!spec) throw new Error(`There is no film description at ${file}.`);
  const bad = validate(spec);
  if (bad.length) throw new Error(`film.json: ${bad.join(' ')}`);
  const tl = file ? await readJson(file.replace(/\.json$/i, '.timeline.json'), {}) : {};
  const P = plan(spec, Array.isArray(tl.voice) ? tl.voice : null);
  const [W, H] = SIZES[spec.size || '16:9'];
  const portrait = W / H < 1.2;

  const L0 = LOOKS[spec.look || 'midnight'];
  const accent = spec.brand.accent || L0.accent, accent2 = spec.brand.accent2 || L0.accent2;
  const lighter = (c, k) => hex(new THREE.Color(c).lerp(new THREE.Color('#ffffff'), k));
  const look = { base: L0.base, accent, accent2, accentLight: lighter(accent, 0.45), accent2Light: lighter(accent2, 0.35) };
  const brand = { name: String(spec.brand.name), tagline: spec.brand.tagline ? String(spec.brand.tagline) : '' };

  // the stage
  const st = document.createElement('style');
  st.textContent = css({ W, H, look });
  document.head.appendChild(st);
  document.body.insertAdjacentHTML('afterbegin', '<div id="stage"><div id="wrap"><canvas id="gl"></canvas><div id="ov"></div></div><div id="flash"></div><div id="grain"></div><div id="fade"></div></div>');
  const wrap = document.getElementById('wrap'), ov = document.getElementById('ov'), flash = document.getElementById('flash'), fade = document.getElementById('fade');
  await Promise.all(['800 90px Jakarta', '700 40px Jakarta', '600 24px Jakarta', '500 24px Inter', '600 24px Inter', '700 24px Inter'].map((f) => document.fonts.load(f)));

  const FOV = 26;
  const S = await makeStudio({ W, H, dpr: window.devicePixelRatio || 1, fov: FOV, look: 'dark', quality: query('quality', 'mid'), accent });
  const X = world(S, { accent });
  const { scene, camera } = S;
  const tan = Math.tan((FOV * Math.PI) / 360);
  // far enough back that 3.3 world units fit across a tall frame; 7 for wide ones
  const D = Math.max(7, (3.3 * (H / W)) / (2 * tan));
  const visH = 2 * D * tan, visW = (visH * W) / H, px = H / visH;
  const backdrop = X.backdrop({ base: look.base, colors: [accent, accent2], strength: GLOW });
  scene.add(backdrop);
  const dust = X.particles({ count: 120, color: accent, box: [visW * 1.6, visH * 1.5, 6], seed: 5 });
  scene.add(dust);
  // soft shafts of light from above, behind everything: each scene says how strong they are
  const shafts = X.shafts({ count: 5, color: accent, spread: visW * 0.95, y: visH * 1.3, seed: 4 });
  shafts.position.z = -2.2;
  scene.add(shafts);
  let shaftK = 0;
  X.bloom({ strength: 0.5, radius: 0.62, threshold: 1.0 });
  const U = backdrop.material.uniforms;
  const cA = new THREE.Color(accent), cB = new THREE.Color(accent2);

  const v = new THREE.Vector3();
  const T = theme(accent, accent2);
  const fastList = [];
  let featureIndex = 0;
  let nowU = 0; // the running scene's time, for its camera move
  const usedScreens = [...new Set(spec.scenes.flatMap((s, i) => {
    if (s.scene === 'reveal') return [s.screen || 'dashboard'];
    if (s.scene === 'feature') return [s.visual || ['flow', 'chart', 'radar', 'dashboard'][spec.scenes.slice(0, i).filter((x) => x.scene === 'feature').length % 4]];
    return [];
  }))];

  clearCues();
  const built = spec.scenes.map((s, i) => {
    const sc = P.scenes[i];
    const layer = document.createElement('div');
    layer.className = 'fl-layer';
    ov.appendChild(layer);
    const group = new THREE.Group();
    scene.add(group);
    const words = sc.voice.flatMap((ln) => ln.words.map((w) => ({ w: norm(w.w), u: ln.at + w.t + PRE })));
    // a camera move asked for in the description is added to the scene's own framing
    const move = s.camera ? compileCamera(s.camera, { duration: sc.dur + PRE, base: { position: [0, 0, D], target: [0, 0, 0], fov: FOV }, seed: 11 + i }) : null;
    let heard = 0;
    const ctx = {
      S, X, THREE, W, H, portrait, D, visW, visH, px, T, look, brand, layer, group,
      index: i, featureIndex, usedScreens, dur: sc.dur, pre: PRE, beats: sc.beats,
      el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); const e = d.firstElementChild; layer.appendChild(e); return e; },
      /** A point of the frame (fractions from its top-left) as a place in the world, at depth z. */
      place: (fx, fy, z = 0) => [(fx - 0.5) * visW, (0.5 - fy) * visH, z],
      cam(p, l) {
        if (!move) { camera.position.set(p[0], p[1], p[2]); camera.lookAt(l[0], l[1], l[2]); camera.updateMatrixWorld(); return; }
        const m = move(Math.max(0, nowU));
        camera.position.set(p[0] + m.position[0], p[1] + m.position[1], p[2] + m.position[2] - D);
        camera.lookAt(l[0] + m.target[0], l[1] + m.target[1], l[2] + m.target[2]);
        if (m.roll) camera.rotateZ(m.roll);
        if (Math.abs(camera.fov - m.fov) > 1e-6) { camera.fov = m.fov; camera.updateProjectionMatrix(); }
        camera.updateMatrixWorld();
      },
      /** Where a stage pixel lands on the z = 0 plane, for the camera as it is now. */
      unproj(x, y) {
        v.set((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        const k = -camera.position.z / v.z;
        return [camera.position.x + v.x * k, camera.position.y + v.y * k];
      },
      unprojY(y) { return this.unproj(W / 2, y)[1]; },
      /** When spoken line n starts (scene seconds), or the fallback when the scene has no voice. */
      when: (n, fallback) => (sc.voice[n] ? sc.voice[n].at + (sc.voice[n].words[0]?.t || 0) + PRE - 0.06 : fallback),
      /**
       * When a phrase is spoken in this scene, or the fallback. Each call looks after the last phrase
       * found, so lines that begin alike ("Too many tools.", "Too many decisions.") land in turn.
       */
      whenText(text, fallback) {
        const want = String(text).replace(/\*/g, '').split(/\s+/).map(norm).filter(Boolean).slice(0, 4);
        if (!want.length || !words.length) return fallback;
        for (let k = heard; k < words.length; k++) {
          if (want.every((w, j) => !words[k + j] || words[k + j].w === w)) { heard = k + want.length; return Math.max(0.05, words[k].u - 0.06); }
        }
        return fallback;
      },
      cue: (u, kind, note = '', gain = 0) => cue(clamp(sc.start + u - PRE, 0, P.duration), kind, note, gain),
      /** A fast stretch (scene seconds): n shutter samples there. */
      fast: (u0, u1, n) => fastList.push([sc.start + u0 - PRE, sc.start + u1 - PRE, n]),
      /** The backdrop's two lights for this frame. */
      tint(a, b, k, c1 = null, c2 = null) { U.uA.value.set(a); U.uB.value.set(b); U.uK.value = k; if (c1) U.uC1.value.set(c1[0], 1 - c1[1]); if (c2) U.uC2.value.set(c2[0], 1 - c2[1]); },
      /** Where the backdrop's two lights sit this frame (fractions of the frame from its top-left), and how strong. */
      light(c1, c2, k = GLOW, swap = false) { U.uA.value.copy(swap ? cB : cA); U.uB.value.copy(swap ? cA : cB); U.uK.value = k; U.uC1.value.set(c1[0], 1 - c1[1]); U.uC2.value.set(c2[0], 1 - c2[1]); },
      /** When each word of a line is spoken (scene seconds), or nothing when the voice does not say it word for word. */
      wordTimes(text) {
        const want = String(text).replace(/\*/g, '').split(/\s+/).map(norm).filter(Boolean);
        const out = []; let k = 0;
        for (const w of want) { while (k < words.length && words[k].w !== w) k++; if (k >= words.length) return null; out.push(words[k].u); k++; }
        return out.length ? out : null;
      },
      /** How strong the light shafts are in this frame (0 to 1). */
      shafts(k) { shaftK = k; },
    };
    if (s.scene === 'feature') featureIndex++;
    const r = RECIPES[s.scene](ctx, s);
    group.visible = false;
    layer.style.display = 'none';
    return { ...r, layer, group, sc };
  });

  // hand-offs: a whoosh on each cut, or what the outgoing scene asks for
  const sh = shots(P.cuts, { dur: 0.3, zoom: 0.13, blur: 18 });
  P.cuts.forEach((c, i) => cue(c, built[i].out || 'whoosh', `to scene ${i + 2}`));
  const hard = P.cuts.map((c, i) => (built[i].out === 'impact' ? 1 : 0.4));
  const at = (t) => Math.min(built.length - 1, sh.at(t));

  defineScene({
    width: W, height: H, duration: P.duration, fps: 30,
    meta: { film: true, scenes: P.scenes.map((s) => ({ scene: s.scene, start: s.start, dur: s.dur })) },
    samples(t) {
      let n = 1;
      for (const c of P.cuts) if (Math.abs(t - c) < 0.16) n = 4;
      for (const s of P.scenes) if (t >= s.start && t < s.start + 0.5) n = Math.max(n, 2);
      for (const [a, b, k] of fastList) if (t >= a && t < b) n = Math.max(n, k);
      return n;
    },
    frame(t) {
      const i = at(t);
      built.forEach((b, j) => { b.group.visible = j === i; b.layer.style.display = j === i ? 'block' : 'none'; });
      const b = built[i];
      U.uA.value.copy(cA); U.uB.value.copy(cB); U.uK.value = GLOW; U.uC1.value.set(0.28, 0.62); U.uC2.value.set(0.74, 0.36);
      backdrop.userData.set(t);
      dust.userData.set(t);
      shaftK = 0;
      nowU = t - b.sc.start + PRE;
      if (Math.abs(camera.fov - FOV) > 1e-6) { camera.fov = FOV; camera.updateProjectionMatrix(); }
      b.frame(nowU, t);
      shafts.visible = shaftK > 0.01;
      shafts.userData.set(t, shaftK * 0.5);
      const streak = sh.handoff(wrap, t);
      const ci = P.cuts.length ? P.cuts.indexOf(sh.nearest(t)) : -1;
      flash.style.opacity = (streak * 0.34 * (ci >= 0 ? hard[ci] : 0)).toFixed(3);
      fade.style.opacity = (1 - ease.outCubic(seg(t, 0, 0.28))).toFixed(3);
      S.grain(t);
      X.render({ bloom: true });
    },
  });
  window.FILM = { spec, plan: P };
  return { spec, plan: P };
}
