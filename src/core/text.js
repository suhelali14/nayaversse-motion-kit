// Text motion for HTML overlays. Split once at load; animate every frame from t alone.
// Each move sets styles directly (no CSS transitions), so frames are exact and repeatable.
import { clamp, ease, lerp, seg, spring } from './time.js';

/**
 * Splits an element's text into word spans (and, with chars: true, character spans inside them),
 * keeping child elements (a highlighted <b>, an icon) and their classes. Returns the spans in order.
 */
export function split(el, { chars = false } = {}) {
  const out = [];
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const part of child.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
          const w = document.createElement('span');
          w.className = 'mk-w';
          w.style.display = 'inline-block';
          if (chars) {
            for (const ch of part) {
              const c = document.createElement('span');
              c.className = 'mk-c';
              c.style.display = 'inline-block';
              c.textContent = ch;
              w.appendChild(c);
              out.push(c);
            }
          } else {
            w.textContent = part;
            out.push(w);
          }
          frag.appendChild(w);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === 1) {
        walk(child);
      }
    }
  };
  walk(el);
  return out;
}

const set = (e, s) => Object.assign(e.style, s);

/**
 * Rise out of a blur: each part rises `rise` em, fades in and un-blurs from `blur` px with ease-out-expo
 * over `dur` s, `gap` s apart. Exits reverse with blur after tOut.
 */
export function riseBlur(parts, t, t0, { gap = 0.06, dur = 0.9, rise = 0.5, blur = 14, tOut = Infinity, outDur = 0.35 } = {}) {
  parts.forEach((p, i) => {
    const k = ease.outExpo(seg(t, t0 + i * gap, t0 + i * gap + dur));
    const o = ease.inExpo(seg(t, tOut + i * 0.03, tOut + i * 0.03 + outDur));
    set(p, { opacity: String(k * (1 - o)), transform: `translateY(${((1 - k) * rise - o * rise * 0.8).toFixed(4)}em)`, filter: `blur(${((1 - k) * blur + o * blur).toFixed(2)}px)` });
  });
}

/** Letter slam: each part scales 1.7 -> 1 with blur and a tiny squash on impact. */
export function slam(parts, t, t0, { gap = 0.04, from = 1.7 } = {}) {
  parts.forEach((p, i) => {
    const u = t - (t0 + i * gap);
    const k = ease.outExpo(seg(u, 0, 0.45));
    const squash = u > 0.28 && u < 0.5 ? 1 - 0.06 * Math.sin(((u - 0.28) / 0.22) * Math.PI) : 1;
    set(p, { opacity: String(clamp(u / 0.12)), transform: `scale(${lerp(from, 1, k).toFixed(4)}, ${(lerp(from, 1, k) * squash).toFixed(4)})`, filter: `blur(${((1 - k) * 12).toFixed(2)}px)` });
  });
}

/** A UI pop: scale from 0.45 on a UI spring, opacity over 0.2 s, blur 10 px to 0. */
export function pop(el, t, t0, { from = 0.45, f = 2.3, z = 0.42, base = '' } = {}) {
  const k = spring(t - t0, f, z);
  set(el, { opacity: String(clamp((t - t0) / 0.2)), transform: `${base} scale(${lerp(from, 1, k).toFixed(4)})`, filter: `blur(${((1 - clamp((t - t0) / 0.35)) * 10).toFixed(2)}px)` });
}

/** A number that counts up, formatted: countUp(1240, t, t0, 1.2, (v) => v.toLocaleString('en-IN')). */
export function countUp(to, t, t0, dur = 1.2, fmt = (v) => String(Math.round(v)), from = 0) {
  return fmt(lerp(from, to, ease.outCubic(seg(t, t0, t0 + dur))));
}

/**
 * Odometer: digits roll into place with a little overshoot, the rightmost first. el holds one
 * <span class="mk-digit"> per digit; each gets a column of 0-9 inside it once (prepareOdometer).
 */
export function prepareOdometer(el, text) {
  el.innerHTML = '';
  for (const ch of text) {
    const d = document.createElement('span');
    d.className = 'mk-digit';
    // rows are 1.25em tall: a full glyph of any font fits, so no sliver of the next digit shows
    Object.assign(d.style, { display: 'inline-block', overflow: 'hidden', height: '1.25em', lineHeight: '1.25em', verticalAlign: 'top' });
    if (/\d/.test(ch)) {
      const col = document.createElement('span');
      col.style.display = 'block';
      col.innerHTML = Array.from({ length: 20 }, (_, i) => `<span style="display:block;height:1.25em">${i % 10}</span>`).join('');
      d.dataset.to = ch;
      d.appendChild(col);
    } else {
      d.textContent = ch;
    }
    el.appendChild(d);
  }
}
export function odometer(el, t, t0, { gap = 0.07, f = 1.6, z = 0.6 } = {}) {
  const digits = [...el.querySelectorAll('.mk-digit')].filter((d) => d.dataset.to);
  digits.reverse().forEach((d, i) => {
    const target = 10 + Number(d.dataset.to);
    const k = spring(t - (t0 + i * gap), f, z);
    const pos = lerp(0, target, k);
    const blur = Math.min(6, Math.abs(target * (1 - k)) * 0.8);
    set(d.firstChild, { transform: `translateY(${(-pos * 1.25).toFixed(4)}em)`, filter: `blur(${blur.toFixed(2)}px)` });
  });
}

/**
 * A light sheen sweeping across type after it lands. target: an element, or the parts from split()
 * (then pass { container } so the sweep runs across the whole line). Each part paints its own slice
 * of one gradient: a text gradient on a parent does not paint through letters with their own transforms.
 */
export function sheen(target, t, t0, { dur = 0.9, base = '#f4f5f7', hi = '#ffffff', container = null } = {}) {
  const parts = target instanceof Element ? [target] : [...target];
  if (!parts.length) return;
  const k = ease.inOutSine(seg(t, t0, t0 + dur));
  const x = lerp(-30, 130, k);
  const box = (container || (parts.length > 1 ? parts[0].parentElement : parts[0])).getBoundingClientRect();
  const image = `linear-gradient(100deg, ${base} ${(x - 18).toFixed(2)}%, ${hi} ${x.toFixed(2)}%, ${base} ${(x + 18).toFixed(2)}%)`;
  for (const p of parts) {
    const r = p.getBoundingClientRect();
    set(p, {
      // twice the line's height, centred on it, so descenders and tall glyphs are painted too
      backgroundImage: image, backgroundSize: `${box.width.toFixed(1)}px ${(box.height * 2).toFixed(1)}px`, backgroundRepeat: 'no-repeat',
      backgroundPosition: `${(box.left - r.left).toFixed(1)}px ${(box.top - r.top - box.height * 0.5).toFixed(1)}px`,
      webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
    });
  }
}
