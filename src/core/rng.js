// Seeded randomness: the same seed gives the same numbers on every machine and in every frame.
// Never use Math.random in a film; it makes frames differ between renders.

/** mulberry32: a fast 32-bit seeded generator. rng(seed)() -> [0, 1). */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A hash of an integer to [0, 1): the same input always gives the same value. */
export function hash1(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 1D value noise, -1..1, continuous in t: for organic wobble that is still deterministic. */
export function noise1(t, seed = 0) {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1(i + seed * 7919) * 2 - 1;
  const b = hash1(i + 1 + seed * 7919) * 2 - 1;
  return a + (b - a) * u;
}

/** Fractal noise: a few octaves of noise1. */
export function fbm1(t, seed = 0, octaves = 3) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    v += amp * noise1(t * freq, seed + o * 13);
    amp *= 0.5;
    freq *= 2;
  }
  return v;
}

/** n stable random points in a box, e.g. dust or particles: the same every frame. */
export function scatter(n, seed, [w, h, d = 0]) {
  const r = rng(seed);
  return Array.from({ length: n }, () => [(r() - 0.5) * w, (r() - 0.5) * h, (r() - 0.5) * d, r()]);
}
