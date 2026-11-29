// A camera described in words, compiled to mathematics.
//
//   const cam = compileCamera('slow-orbit', { duration: 5, base: { position: [0, 0, 7], target: [0, 0, 0], fov: 26 } });
//   cam(t) -> { position, target, roll, fov, focus, fstop }      // a pure function of t, in any order
//   applyCamera(threeCamera, cam(t));
//
// A description is a name ('dolly-in'), an object ({ move: 'orbit', angle: 40, ease: 'inOutSine', shake: 0.5,
// lens: 50, fstop: 2.8 }), or a list of those with `seconds` each, played one after another, each starting
// where the last ended. Distances are in world units, angles in degrees, lenses in millimetres (full frame).
import { v3, quat } from '../math/linear.js';
import { byLength, catmullRom } from '../math/curves.js';
import { makeNoise } from '../math/noise.js';

const DEG = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const EASE = {
  linear: (x) => x,
  inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
  inOutCubic: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  outCubic: (x) => 1 - Math.pow(1 - x, 3),
  inCubic: (x) => x * x * x,
  outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
};

/** The moves, by name. Each is shorthand for a description; anything in the description overrides it. */
export const MOVES = {
  static: { move: 'hold' },
  'slow-orbit': { move: 'orbit', angle: 16 },
  orbit: { move: 'orbit', angle: 60 },
  'orbit-left': { move: 'orbit', angle: -40 },
  'orbit-right': { move: 'orbit', angle: 40 },
  'dolly-in': { move: 'dolly', amount: 0.24 },
  'dolly-out': { move: 'dolly', amount: -0.3 },
  'push-in': { move: 'dolly', amount: 0.12 },
  'pull-back': { move: 'dolly', amount: -0.16 },
  'truck-left': { move: 'truck', amount: -0.8 },
  'truck-right': { move: 'truck', amount: 0.8 },
  parallax: { move: 'truck', amount: 0.7, lock: true },
  'crane-up': { move: 'crane', amount: 1.1 },
  'crane-down': { move: 'crane', amount: -1.1 },
  'pan-left': { move: 'pan', angle: -14 },
  'pan-right': { move: 'pan', angle: 14 },
  'tilt-up': { move: 'tilt', angle: 9 },
  'tilt-down': { move: 'tilt', angle: -9 },
  handheld: { move: 'hold', shake: 1 },
  reveal: { move: 'reveal', amount: 1 },
  macro: { move: 'dolly', amount: 0.1, lens: 85, fstop: 2 },
  'rack-focus': { move: 'hold', focusTo: 'far' },
};

/** Vertical field of view in degrees for a lens of `mm` on a sensor `sensor` mm tall (24 = full frame). */
export const fovOfLens = (mm, sensor = 24) => (2 * Math.atan(sensor / (2 * mm))) / DEG;
/** The lens, in mm, that gives a vertical field of view in degrees. */
export const lensOfFov = (fov, sensor = 24) => sensor / (2 * Math.tan((fov * DEG) / 2));

/**
 * The blur circle on the sensor, in mm, of a point at distance d when the lens is focused at s
 * (thin lens): c = (f^2 / N) * |d - s| / (d * (s - f)). f in mm, distances in mm, N the f-stop.
 * Zero at the focus distance, growing either side: that is depth of field.
 */
export const blurCircle = (f, N, s, d) => ((f * f) / N) * (Math.abs(d - s) / (d * (s - f)));

const KINDS = new Set(['hold', 'orbit', 'dolly', 'truck', 'crane', 'pan', 'tilt', 'reveal', 'path']);
function norm(desc) {
  const d = typeof desc === 'string' ? { move: desc } : desc;
  const named = d.move && MOVES[d.move];
  const out = { ...(named || {}), ...d, ...(named ? { move: named.move } : {}) };
  if (!KINDS.has(out.move || 'hold')) throw new Error(`No camera move "${d.move}". Choose: ${Object.keys(MOVES).join(', ')}.`);
  return out;
}

/** One move, from a start pose, as a function of its own progress k in 0..1. */
function moveOf(desc, start, targets) {
  const d = norm(desc);
  const target0 = Array.isArray(d.target) ? d.target : typeof d.target === 'string' && targets[d.target] ? (typeof targets[d.target] === 'function' ? null : targets[d.target]) : start.target;
  const follow = typeof d.target === 'string' && typeof targets[d.target] === 'function' ? targets[d.target] : null;
  const s = { ...start, target: target0 || start.target };
  const view = v3.sub(s.target, s.position), dist = v3.len(view) || 1, fwd = v3.norm(view);
  const right = v3.norm(v3.cross(fwd, [0, 1, 0])) , up = [0, 1, 0];
  const lens1 = d.lens ? fovOfLens(d.lens) : s.fov;
  const pose = (k) => {
    switch (d.move) {
      case 'orbit': {
        // around the vertical axis through the target, with an optional change of height
        const q = quat.fromAxisAngle(up, (d.angle ?? 16) * DEG * k);
        const off = quat.rotate(q, v3.scale(view, -1));
        return { position: v3.add(v3.add(s.target, off), [0, (d.rise || 0) * k, 0]), target: s.target };
      }
      case 'dolly': return { position: v3.add(s.position, v3.scale(fwd, dist * (d.amount ?? 0.24) * k)), target: s.target };
      case 'truck': { const o = v3.scale(right, (d.amount ?? 0.8) * k); return { position: v3.add(s.position, o), target: d.lock ? s.target : v3.add(s.target, o) }; }
      case 'crane': return { position: v3.add(s.position, [0, (d.amount ?? 1.1) * k, 0]), target: s.target };
      case 'pan': { const q = quat.fromAxisAngle(up, -(d.angle ?? 14) * DEG * k); return { position: s.position, target: v3.add(s.position, quat.rotate(q, view)) }; }
      case 'tilt': { const q = quat.fromAxisAngle(right, (d.angle ?? 9) * DEG * k); return { position: s.position, target: v3.add(s.position, quat.rotate(q, view)) }; }
      case 'reveal': {
        // from low and close, rising and pulling back: the subject is found, then shown whole
        const a = d.amount ?? 1, from = v3.add(v3.add(s.position, v3.scale(fwd, dist * 0.45 * a)), [0, -0.7 * a, 0]);
        return { position: v3.lerp(from, s.position, k), target: v3.lerp(v3.add(s.target, [0, -0.35 * a, 0]), s.target, k) };
      }
      case 'path': {
        const path = byLength(catmullRom([s.position, ...(d.through || []), ...(d.to ? [d.to] : [])]));
        return { position: path(k), target: s.target };
      }
      default: return { position: s.position, target: s.target };
    }
  };
  const ease = EASE[d.ease] || EASE.inOutSine;
  return {
    d,
    at(k, t) {
      const e = ease(clamp(k)), p = pose(e);
      // a moving target is followed through a short moving average, so the camera trails it a little
      if (follow) { let acc = [0, 0, 0]; for (let i = 0; i < 5; i++) acc = v3.add(acc, follow(Math.max(0, t - i * 0.06))); p.target = v3.scale(acc, 0.2); }
      const focusFar = d.focusTo === 'far' ? dist * 2.2 : typeof d.focusTo === 'number' ? d.focusTo : null;
      return {
        position: p.position, target: p.target,
        fov: s.fov + (lens1 - s.fov) * e,
        roll: (s.roll || 0) + (d.roll || 0) * DEG * e,
        focus: focusFar != null ? s.focus + (focusFar - s.focus) * e : (d.focus ?? v3.dist(p.position, p.target)),
        fstop: d.fstop ?? s.fstop,
      };
    },
  };
}

/**
 * Compiles a camera description. Options: duration (seconds, for a single move), base (the starting pose:
 * position, target, fov in degrees), targets ({ name: [x, y, z] or (t) => [x, y, z] }), seed (for shake).
 * Returns cam(t) with cam.duration.
 */
export function compileCamera(description, { duration = 5, base = {}, targets = {}, seed = 1 } = {}) {
  const start = { position: [0, 0, 7], target: [0, 0, 0], fov: 26, roll: 0, fstop: 8, ...base };
  start.focus ??= v3.dist(start.position, start.target);
  const list = (Array.isArray(description) ? description : [description]).map((d) => (typeof d === 'string' ? { move: d } : d));
  const total = list.reduce((a, d) => a + (d.seconds || 0), 0);
  const free = list.filter((d) => !d.seconds).length;
  const each = free ? Math.max(0.01, (duration - total) / free) : 0;
  // each move starts from where the one before it ended
  const parts = [];
  let pose = start, t0 = 0;
  for (const d of list) {
    const m = moveOf(d, pose, targets), len = d.seconds || each;
    parts.push({ m, t0, len });
    const end = m.at(1, t0 + len);
    pose = { ...pose, ...end };
    t0 += len;
  }
  const noise = makeNoise(seed);
  const cam = (t) => {
    const p = parts.find((x) => t < x.t0 + x.len) || parts[parts.length - 1];
    const s = p.m.at((t - p.t0) / p.len, t);
    const shake = p.m.d.shake || 0;
    if (shake) {
      // a held camera: slow sway plus a little faster tremor, different on every axis, the same on every run
      const f = (o, r) => noise.fbm(noise.perlin2, [t * r + o, o * 1.7], { octaves: 3 });
      const a = 0.035 * shake;
      s.position = v3.add(s.position, [f(3.1, 0.9) * a, f(17.4, 1.1) * a, f(31.9, 0.7) * a * 0.5]);
      s.target = v3.add(s.target, [f(47.2, 0.8) * a * 0.6, f(59.6, 1.0) * a * 0.6, 0]);
      s.roll += f(71.3, 0.6) * 0.012 * shake;
    }
    return s;
  };
  cam.duration = t0;
  cam.moves = parts.map((x) => x.m.d.move);
  return cam;
}

/** Sets a three.js camera from a compiled camera's state. */
export function applyCamera(camera, s) {
  camera.position.set(s.position[0], s.position[1], s.position[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(s.target[0], s.target[1], s.target[2]);
  if (s.roll) camera.rotateZ(s.roll);
  if (s.fov && Math.abs(camera.fov - s.fov) > 1e-6) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
}
