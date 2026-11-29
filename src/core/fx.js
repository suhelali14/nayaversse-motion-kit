// Text motion and shot transitions for high-budget reels. Every function sets styles from t alone.
import { clamp, ease, lerp, seg } from './time.js';

const set = (el, s) => Object.assign(el.style, s);
const inCubic = (x) => clamp(x) ** 3;

/**
 * Splits text into letters, each inside its own mask, so a letter can rise out of its baseline.
 * Returns the letter spans. Give the element a gradient class to colour each letter (see the guide).
 */
export function splitMasked(el, { className = 'mk-ch' } = {}) {
  const text = el.textContent;
  el.textContent = '';
  const out = [];
  for (const ch of text) {
    if (ch === ' ') { el.appendChild(document.createTextNode(' ')); continue; }
    const m = document.createElement('span');
    m.style.cssText = 'display:inline-block;overflow:hidden;vertical-align:bottom;padding:0.1em 0.03em 0.02em;margin:-0.1em -0.03em -0.02em';
    const c = document.createElement('span');
    c.style.display = 'inline-block';
    c.className = className;
    c.textContent = ch;
    m.appendChild(c);
    el.appendChild(m);
    out.push(c);
  }
  return out;
}

/** Per-letter masked rise: each letter comes up out of its baseline, skewed, stretched and blurred. */
export function maskRise(chars, t, t0, { gap = 0.035, dur = 0.6, skew = -14, tOut = Infinity } = {}) {
  chars.forEach((c, i) => {
    const k = ease.outExpo(seg(t, t0 + i * gap, t0 + i * gap + dur));
    const o = inCubic(seg(t, tOut + i * 0.02, tOut + i * 0.02 + 0.3));
    // invisible until it starts to move, so no sliver of a waiting letter shows at the mask edge
    set(c, {
      opacity: k > 0.001 && o < 0.999 ? '1' : '0',
      transform: `translateY(${((1 - k) * 110 - o * 110).toFixed(2)}%) skewX(${((1 - k) * skew).toFixed(2)}deg) scaleY(${(1 + (1 - k) * 0.5).toFixed(3)})`,
      filter: k < 1 || o > 0 ? `blur(${((1 - k) * 8 + o * 8).toFixed(2)}px)` : 'none',
    });
  });
}

/** An odometer-style roll between two strings of digits (same length) with motion blur. */
export function rollDigits(cols, t, t0, { gap = 0.06, dur = 0.7, height = 1 } = {}) {
  cols.forEach((col, i) => {
    const k = ease.outExpo(seg(t, t0 + i * gap, t0 + i * gap + dur));
    const n = col.childElementCount - 1;
    const speed = Math.abs(Math.sin(Math.PI * k));
    set(col, { transform: `translateY(${(-k * n * height).toFixed(4)}em)`, filter: speed > 0.05 && k < 1 ? `blur(${(speed * 6).toFixed(2)}px)` : 'none' });
  });
}

/** Outline draw-on, then fill, for an SVG <text> or <path> with a stroke. */
export function strokeDraw(el, t, t0, { dur = 0.8, fillDur = 0.35, len = 2600 } = {}) {
  const k = ease.inOutCubic(seg(t, t0, t0 + dur));
  el.setAttribute('stroke-dasharray', String(len));
  el.setAttribute('stroke-dashoffset', ((1 - k) * len).toFixed(1));
  el.style.fillOpacity = String(ease.outCubic(seg(t, t0 + dur * 0.7, t0 + dur * 0.7 + fillDur)));
  el.style.opacity = t >= t0 ? '1' : '0';
}

/** A wipe with a glowing leading edge; edge is an element inside el's parent, as tall as el. */
export function wipeGlow(el, edge, t, t0, { dur = 0.55 } = {}) {
  const k = ease.inOutCubic(seg(t, t0, t0 + dur));
  el.style.clipPath = `inset(-25% ${((1 - k) * 100).toFixed(2)}% -25% 0)`;
  if (edge) {
    edge.style.left = `${(el.offsetLeft + el.offsetWidth * k).toFixed(1)}px`;
    edge.style.opacity = String(k > 0.01 && k < 0.99 ? 1 : 0);
  }
}

/** A sheen across big words after they land: a moving highlight in a background gradient. */
export function sheenStyle(t, t0, { dur = 0.9, base = 'rgba(255,255,255,0)', hi = 'rgba(255,255,255,0.85)' } = {}) {
  const k = seg(t, t0, t0 + dur);
  const p = lerp(-30, 130, ease.inOutCubic(k));
  return `linear-gradient(105deg, ${base} ${p - 18}%, ${hi} ${p}%, ${base} ${p + 18}%)`;
}

/**
 * The hand-off between two shots around tCut: out (0 -> 1) as the old shot zooms and blurs away,
 * in (1 -> 0) as the new one settles from a zoomed, blurred start, and streak for a light streak.
 */
export function cutFx(t, tCut, { dur = 0.24 } = {}) {
  const a = seg(t, tCut - dur / 2, tCut);
  const b = 1 - seg(t, tCut, tCut + dur / 2);
  return { out: t < tCut ? inCubic(a) : 1, in: t >= tCut ? ease.outCubic(b) : 0, streak: t < tCut ? inCubic(a) : ease.outCubic(b) };
}

/** Style for a layer in a zoom-blur hand-off: k from 0 (still) to 1 (fully zoomed and blurred). */
export function zoomBlur(el, k, { zoom = 0.18, blur = 20, base = 1 } = {}) {
  set(el, { transform: `scale(${(base * (1 + zoom * k)).toFixed(4)})`, filter: k > 0.002 ? `blur(${(blur * k).toFixed(2)}px)` : 'none' });
}
