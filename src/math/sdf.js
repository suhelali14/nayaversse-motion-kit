// Signed distance functions: a shape as a function that returns how far a point is from its surface
// (negative inside). Shapes combine with min and max, blend smoothly, and can be drawn by marching rays
// (see SDF_GLSL), which is how liquid, glass blobs, clouds and energy fields are made without a mesh.
// The JavaScript versions are for layout, collision and tests; the GLSL versions are for shaders.
// After Hart 1996 (sphere tracing) and Quilez's distance-function library.

const len = (x, y, z = 0) => Math.hypot(x, y, z);

export const sdf = {
  sphere: (p, r) => len(p[0], p[1], p[2]) - r,
  /** A box of half-size b centred on the origin. Exact outside and inside. */
  box: (p, b) => {
    const qx = Math.abs(p[0]) - b[0], qy = Math.abs(p[1]) - b[1], qz = Math.abs(p[2]) - b[2];
    return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
  },
  roundBox: (p, b, r) => sdf.box(p, [b[0] - r, b[1] - r, b[2] - r]) - r,
  /** A ring in the xz plane: R is the ring's radius, r its thickness. */
  torus: (p, R, r) => len(len(p[0], p[2]) - R, p[1]) - r,
  /** A line from a to b with radius r. */
  capsule: (p, a, b, r) => {
    const pa = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2])));
    return len(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - r;
  },
  plane: (p, n, h = 0) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] + h,
  union: (a, b) => Math.min(a, b),
  subtract: (a, b) => Math.max(a, -b),
  intersect: (a, b) => Math.max(a, b),
  /**
   * A union with a rounded seam of width k: the two shapes melt into each other. Polynomial smooth
   * minimum; it is never above min(a, b), and equals it when the shapes are further apart than k.
   */
  smoothUnion: (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); },
  /** The surface normal of a distance field at p: its gradient, by central differences. */
  normal: (f, p, e = 1e-4) => {
    const n = [f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])];
    const l = len(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  },
  /**
   * Sphere tracing: steps along a ray by the distance to the nearest surface, which can never overshoot.
   * Returns the distance travelled to the hit, or -1 when nothing is hit within maxDist.
   */
  march: (f, origin, dir, { maxSteps = 96, maxDist = 50, eps = 1e-4 } = {}) => {
    let t = 0;
    for (let i = 0; i < maxSteps; i++) {
      const d = f([origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t]);
      if (d < eps) return t;
      t += d;
      if (t > maxDist) break;
    }
    return -1;
  },
};

/** The same shapes and operations as GLSL (prepend to a fragment shader). */
export const SDF_GLSL = `
float sdSphere(vec3 p, float r){ return length(p) - r; }
float sdBox(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float sdRoundBox(vec3 p, vec3 b, float r){ return sdBox(p, b - r) - r; }
float sdTorus(vec3 p, float R, float r){ return length(vec2(length(p.xz) - R, p.y)) - r; }
float sdCapsule(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float opSmoothUnion(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float opSubtract(float a, float b){ return max(a, -b); }
`;
