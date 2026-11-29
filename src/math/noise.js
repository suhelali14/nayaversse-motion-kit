// Noise: smooth randomness that is the same on every machine. Each generator is made from a seed and
// is a pure function of position, so a frame drawn at any time in any order sees the same field.
//
//   const n = makeNoise(7);
//   n.perlin3(x, y, z)        // -1..1, gradient noise (Perlin's improved version)
//   n.simplex2(x, y)          // -1..1, fewer directional artefacts and cheaper in high dimensions
//   n.worley2(x, y)           // 0..~1, distance to the nearest feature point (cells, cracks, scales)
//   n.fbm(n.perlin3, [x, y, z], { octaves: 5 })   // fractal sum: detail at every scale
//   n.curl2(x, y)             // a divergence-free flow field: particles swirl and never bunch up
//   n.warp2(x, y)             // noise of noise-displaced positions: marble, smoke, liquid

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10); // 6t^5 - 15t^4 + 10t^3: zero first and second derivative at 0 and 1
const lerp = (a, b, t) => a + (b - a) * t;

export function makeNoise(seed = 1) {
  // a seeded permutation of 0..255, doubled so lookups never wrap
  const p = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  let s = (seed >>> 0) || 1;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];

  // gradient from a hash: one of 12 edge directions of a cube (Perlin 2002)
  const grad3 = (h, x, y, z) => { const g = h & 15, u = g < 8 ? x : y, v = g < 4 ? y : g === 12 || g === 14 ? x : z; return ((g & 1) === 0 ? u : -u) + ((g & 2) === 0 ? v : -v); };

  function perlin3(x, y, z = 0) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    return lerp(
      lerp(lerp(grad3(p[AA], x, y, z), grad3(p[BA], x - 1, y, z), u), lerp(grad3(p[AB], x, y - 1, z), grad3(p[BB], x - 1, y - 1, z), u), v),
      lerp(lerp(grad3(p[AA + 1], x, y, z - 1), grad3(p[BA + 1], x - 1, y, z - 1), u), lerp(grad3(p[AB + 1], x, y - 1, z - 1), grad3(p[BB + 1], x - 1, y - 1, z - 1), u), v),
      w,
    );
  }
  const perlin2 = (x, y) => perlin3(x, y, 0);

  // simplex noise in 2D (Perlin 2001, after Gustavson): the plane is tiled with triangles, three corners contribute
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  function simplex2(x, y) {
    const sk = (x + y) * F2, i = Math.floor(x + sk), j = Math.floor(y + sk), t = (i + j) * G2;
    const x0 = x - (i - t), y0 = y - (j - t), i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    const corner = (gx, gy, cx, cy) => { let a = 0.5 - cx * cx - cy * cy; if (a < 0) return 0; a *= a; const g = G[p[gx + p[gy]] & 7]; return a * a * (g[0] * cx + g[1] * cy); };
    return 70 * (corner(ii, jj, x0, y0) + corner(ii + i1, jj + j1, x1, y1) + corner(ii + 1, jj + 1, x2, y2));
  }

  /** Cellular noise: [distance to the nearest feature point, distance to the second nearest], one point per cell. */
  function worley2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 9, d2 = 9;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox, cy = yi + oy, h = p[(cx & 255) + p[cy & 255]];
      const fx = cx + p[h] / 255, fy = cy + p[h + 1] / 255;
      const d = Math.hypot(fx - x, fy - y);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return [d1, d2];
  }

  /**
   * Fractal Brownian motion: octaves of one noise, each at `lacunarity` times the frequency and `gain`
   * times the amplitude of the last. Normalised to stay within the base noise's range.
   */
  function fbm(fn, pos, { octaves = 5, lacunarity = 2, gain = 0.5 } = {}) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let o = 0; o < octaves; o++) { sum += amp * fn(...pos.map((c) => c * freq)); norm += amp; amp *= gain; freq *= lacunarity; }
    return sum / norm;
  }

  /**
   * A 2D velocity field with zero divergence: the curl of a scalar noise potential, (dψ/dy, -dψ/dx).
   * Nothing flows in or out of any point, so particles following it keep their density (Bridson 2007).
   */
  function curl2(x, y, e = 1e-3) {
    const dy = (perlin2(x, y + e) - perlin2(x, y - e)) / (2 * e), dx = (perlin2(x + e, y) - perlin2(x - e, y)) / (2 * e);
    return [dy, -dx];
  }

  /** Domain warping: the field sampled at positions displaced by the field itself (Quilez). */
  function warp2(x, y, { strength = 1.2, octaves = 4 } = {}) {
    const f = (a, b) => fbm(perlin2, [a, b], { octaves });
    const qx = f(x, y), qy = f(x + 5.2, y + 1.3);
    return f(x + strength * qx, y + strength * qy);
  }

  return { perlin2, perlin3, simplex2, worley2, fbm, curl2, warp2 };
}

/**
 * The same generators as GLSL, for shaders (a hash-based value noise and fbm that need no texture and
 * give the same picture in software and GPU drawing). Prepend to a fragment shader.
 */
export const NOISE_GLSL = `
float mkHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float mkNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(mix(mkHash(i), mkHash(i+vec3(1,0,0)), f.x), mix(mkHash(i+vec3(0,1,0)), mkHash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(mkHash(i+vec3(0,0,1)), mkHash(i+vec3(1,0,1)), f.x), mix(mkHash(i+vec3(0,1,1)), mkHash(i+vec3(1,1,1)), f.x), f.y), f.z); }
float mkFbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * mkNoise(p); p = p * 2.02 + 11.3; a *= 0.5; } return s; }
`;
