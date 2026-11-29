// Integrators and baked simulation. A film must draw any frame in any order, but a simulation has a
// history. The answer is to run it once when the page loads, at a fixed small step, keep the states, and
// read them back by time: bake(...). Then cloth, smoke particles and bouncing bodies are as exact and
// repeatable as a keyframe.
//
// State is a flat array of numbers (or a Float64Array); f(t, y) returns its derivative, the same length.

/** One explicit Euler step: first order, error per step ~ dt^2. Gains energy on oscillators; here for comparison. */
export function euler(f, t, y, dt) {
  const k = f(t, y), out = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) out[i] = y[i] + dt * k[i];
  return out;
}

/** One classical Runge-Kutta step: fourth order, error per step ~ dt^5. Four evaluations of f. */
export function rk4(f, t, y, dt) {
  const n = y.length, tmp = new Float64Array(n), out = new Float64Array(n);
  const k1 = f(t, y);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + (dt / 2) * k1[i];
  const k2 = f(t + dt / 2, tmp);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + (dt / 2) * k2[i];
  const k3 = f(t + dt / 2, tmp);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + dt * k3[i];
  const k4 = f(t + dt, tmp);
  for (let i = 0; i < n; i++) out[i] = y[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}

/**
 * Runs a simulation from 0 to `duration` at step dt and keeps every `keep`-th state.
 *   step(state, t, dt) -> next state (any integrator, or your own update)
 * Returns sample(t): the state at time t, linearly interpolated between kept states (clamped at the ends).
 */
export function bake(step, initial, { duration, dt = 1 / 240, keep = 4 }) {
  const states = [Float64Array.from(initial)];
  let y = Float64Array.from(initial);
  const steps = Math.ceil(duration / dt);
  for (let i = 1; i <= steps; i++) { y = step(y, (i - 1) * dt, dt); if (i % keep === 0 || i === steps) states.push(Float64Array.from(y)); }
  const gap = dt * keep, last = states.length - 1;
  const sample = (t) => {
    const x = Math.max(0, Math.min(last, t / gap)), i = Math.min(last - 1, Math.floor(x)), k = x - i;
    if (last === 0) return states[0];
    const a = states[i], b = states[i + 1], out = new Float64Array(a.length);
    for (let j = 0; j < a.length; j++) out[j] = a[j] + (b[j] - a[j]) * k;
    return out;
  };
  sample.states = states;
  sample.gap = gap;
  return sample;
}

/**
 * Particles joined by distance constraints, advanced by position Verlet: x' = x + (x - x_prev)(1 - drag) + a dt^2.
 * Velocity is implicit in the two positions, which makes constraints easy: after each step, pairs are
 * moved back toward their rest length a few times (Jakobsen 2001). That is cloth, rope and soft bodies.
 *
 *   const w = makeVerlet({ points: [[x,y,z], ...], pinned: [0, 9], links: [[0,1], ...], gravity: [0,-9.8,0] });
 *   const cloth = w.bake({ duration: 6 });   // then cloth(t) -> Float64Array of x,y,z per point
 */
export function makeVerlet({ points, links = [], pinned = [], gravity = [0, -9.8, 0], drag = 0.01, iterations = 8, floor = null, force = null }) {
  const n = points.length;
  const pin = new Uint8Array(n); for (const i of pinned) pin[i] = 1;
  const rest = links.map(([a, b]) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1], points[a][2] - points[b][2]));
  const initial = new Float64Array(n * 6); // positions, then previous positions
  points.forEach((p, i) => { initial.set(p, i * 3); initial.set(p, n * 3 + i * 3); });
  function step(s, t, dt) {
    const out = new Float64Array(s.length), dt2 = dt * dt;
    for (let i = 0; i < n; i++) {
      const o = i * 3, q = n * 3 + o;
      if (pin[i]) { out[o] = s[o]; out[o + 1] = s[o + 1]; out[o + 2] = s[o + 2]; out[q] = s[o]; out[q + 1] = s[o + 1]; out[q + 2] = s[o + 2]; continue; }
      const a = force ? force(i, [s[o], s[o + 1], s[o + 2]], t) : [0, 0, 0];
      for (let k = 0; k < 3; k++) { out[o + k] = s[o + k] + (s[o + k] - s[q + k]) * (1 - drag) + (gravity[k] + a[k]) * dt2; out[q + k] = s[o + k]; }
    }
    for (let it = 0; it < iterations; it++) {
      for (let l = 0; l < links.length; l++) {
        const a = links[l][0] * 3, b = links[l][1] * 3;
        const dx = out[b] - out[a], dy = out[b + 1] - out[a + 1], dz = out[b + 2] - out[a + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-9, diff = (d - rest[l]) / d;
        const wa = pin[links[l][0]] ? 0 : 1, wb = pin[links[l][1]] ? 0 : 1, w = wa + wb;
        if (!w) continue;
        const ka = (wa / w) * diff, kb = (wb / w) * diff;
        out[a] += dx * ka; out[a + 1] += dy * ka; out[a + 2] += dz * ka;
        out[b] -= dx * kb; out[b + 1] -= dy * kb; out[b + 2] -= dz * kb;
      }
      if (floor != null) for (let i = 0; i < n; i++) if (out[i * 3 + 1] < floor) out[i * 3 + 1] = floor;
    }
    return out;
  }
  return {
    n, initial, step, rest,
    /** The whole motion, baked: sample(t) returns the positions (first n*3 numbers) at time t. */
    bake: (o) => bake(step, initial, { dt: 1 / 120, keep: 2, ...o }),
  };
}

/** A grid of points joined to their neighbours (and diagonals, against shear): a sheet of cloth, w x h points. */
export function clothGrid(w, h, { size = 2, origin = [-1, 1, 0], shear = true } = {}) {
  const points = [], links = [], id = (x, y) => y * w + x;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) points.push([origin[0] + (x / (w - 1)) * size, origin[1] - (y / (h - 1)) * size, origin[2]]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < w - 1) links.push([id(x, y), id(x + 1, y)]);
    if (y < h - 1) links.push([id(x, y), id(x, y + 1)]);
    if (shear && x < w - 1 && y < h - 1) { links.push([id(x, y), id(x + 1, y + 1)]); links.push([id(x + 1, y), id(x, y + 1)]); }
  }
  return { points, links, w, h, id };
}
