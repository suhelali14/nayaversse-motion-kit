// Time: every value in a film is a pure function of t (seconds). Nothing here keeps state, so any
// frame renders exactly on its own, on any machine, in any order.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
/** 0..1 progress of t through [a, b]. */
export const seg = (t, a, b) => (b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
/** Maps x from [a, b] to [c, d], clamped. */
export const remap = (x, a, b, c, d) => lerp(c, d, seg(x, a, b));

/** Easing curves on 0..1. */
export const ease = {
  linear: (x) => clamp(x),
  inOutCubic: (x) => ((x = clamp(x)), x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  outCubic: (x) => 1 - Math.pow(1 - clamp(x), 3),
  outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x))),
  inExpo: (x) => (x <= 0 ? 0 : Math.pow(2, 10 * clamp(x) - 10)),
  inOutExpo: (x) => ((x = clamp(x)), x === 0 || x === 1 ? x : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2),
  outBack: (x, s = 1.70158) => ((x = clamp(x) - 1), 1 + (s + 1) * x * x * x + s * x * x),
  inOutSine: (x) => -(Math.cos(Math.PI * clamp(x)) - 1) / 2,
};

/**
 * The closed-form damped spring step response, 0 -> 1 (it overshoots when z < 1).
 *   x(t) = 1 - e^(-z w t) (cos(wd t) + (z w / wd) sin(wd t)),  w = 2 pi f
 * f: frequency in Hz. z: damping ratio. Heavy objects f 0.9-1.2, z 0.55-0.8; UI pops f 2-2.6, z 0.38-0.5.
 */
export function spring(t, f = 1.4, z = 0.7) {
  if (t <= 0) return 0;
  const w = 2 * Math.PI * f;
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
}

/** Named springs, so films share one feel. */
export const springs = {
  heavy: (t) => spring(t, 1.0, 0.68),
  soft: (t) => spring(t, 1.4, 0.8),
  ui: (t) => spring(t, 2.3, 0.42),
  snappy: (t) => spring(t, 3.2, 0.55),
};

/**
 * A value that springs to new targets over time: track(v0, [[t, value, f?, z?], ...])(t).
 * Each key starts a new spring from where the last one was heading.
 */
export const track = (v0, keys) => (t) => {
  let v = v0;
  let prev = v0;
  for (const [tk, val, f = 1.4, z = 0.7] of keys) {
    v += (val - prev) * spring(t - tk, f, z);
    prev = val;
  }
  return v;
};

/** Eased keyframes, best for camera moves: kf([[t0, v0], [t1, v1, easeFn?], ...])(t). */
export const kf = (keys) => (t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [a, va] = keys[i - 1];
    const [b, vb, e = ease.inOutCubic] = keys[i];
    if (t <= b) return lerp(va, vb, e(seg(t, a, b)));
  }
  return keys[keys.length - 1][1];
};

/** The start time of item i in a stagger. */
export const stagger = (t0, i, gap = 0.06) => t0 + i * gap;

/** Idle drift: a sum of slow sines, so nothing is ever dead. Returns [x, y, rot] small offsets. */
export const drift = (t, amount = 1, seed = 0) => [
  (Math.sin(t * 0.7 + seed) * 0.012 + Math.sin(t * 1.3 + 1 + seed) * 0.006) * amount,
  (Math.sin(t * 0.9 + 2 + seed) * 0.014) * amount,
  (Math.sin(t * 0.5 + 3 + seed) * 0.02) * amount,
];

/**
 * How many shutter samples a frame needs for motion blur (180-degree shutter), from how fast things
 * move on screen (px per frame at output size): 1 when slow, up to max when fast.
 */
export const samplesFor = (pxPerFrame, max = 6) => Math.max(1, Math.min(max, Math.ceil(pxPerFrame / 6)));

/** Frame times for one output frame with n shutter samples over half the frame (180-degree shutter). */
export const shutterTimes = (frame, fps, n) => Array.from({ length: n }, (_, s) => (frame + (n > 1 ? (s / n) * 0.5 : 0)) / fps);
