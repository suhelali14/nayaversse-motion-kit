// Curves for paths, cameras and shapes. A curve here is a function of u in 0..1 that returns a point
// (an array of any length), made by one of the constructors below. Every curve is pure.
//
//   const path = catmullRom([[0,0,0],[1,2,0],[3,2,1],[4,0,0]]);
//   const even = byLength(path);          // the same path at constant speed
//   even(0.5)                              // the point half-way ALONG it, not half-way through its parameter

const lerpN = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/** A Bézier curve of any degree, evaluated by de Casteljau's repeated interpolation (stable at any degree). */
export function bezier(points) {
  const f = (u) => { let p = points; while (p.length > 1) { const q = []; for (let i = 0; i < p.length - 1; i++) q.push(lerpN(p[i], p[i + 1], u)); p = q; } return p[0]; };
  /** The derivative is itself a Bézier of one degree less, on the differences of the control points, times the degree. */
  f.derivative = (u) => { const n = points.length - 1; if (n < 1) return points[0].map(() => 0); const d = []; for (let i = 0; i < n; i++) d.push(points[i + 1].map((x, k) => (x - points[i][k]) * n)); return bezier(d)(u); };
  return f;
}

/**
 * A Catmull-Rom spline through every point. alpha 0.5 is the centripetal form, which never makes loops or
 * cusps between unevenly spaced points (alpha 0 is the uniform form, 1 the chordal). closed joins the ends.
 */
export function catmullRom(points, { alpha = 0.5, closed = false } = {}) {
  const n = points.length;
  if (n < 2) return () => points[0];
  const at = (i) => (closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const segs = closed ? n : n - 1;
  const knot = (a, b) => Math.max(1e-6, Math.hypot(...a.map((x, i) => x - b[i])) ** alpha);
  return (u) => {
    const x = Math.max(0, Math.min(1, u)) * segs, i = Math.min(segs - 1, Math.floor(x)), t = x - i;
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    // Barry-Goldman pyramid with knot spacing |p(i+1) - p(i)|^alpha
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3), tt = t1 + (t2 - t1) * t;
    const mix = (a, b, ta, tb) => a.map((v, k) => ((tb - tt) * v + (tt - ta) * b[k]) / (tb - ta));
    const a1 = mix(p0, p1, t0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
    const b1 = mix(a1, a2, t0, t2), b2 = mix(a2, a3, t1, t3);
    return mix(b1, b2, t1, t2);
  };
}

/**
 * A uniform cubic B-spline: smoother than Catmull-Rom (continuous curvature) but it only approaches its
 * control points. The end points are repeated so the curve starts and ends on them.
 */
export function bspline(points) {
  const p = [points[0], points[0], ...points, points[points.length - 1], points[points.length - 1]];
  const segs = p.length - 3;
  return (u) => {
    const x = Math.max(0, Math.min(1, u)) * segs, i = Math.min(segs - 1, Math.floor(x)), t = x - i, t2 = t * t, t3 = t2 * t;
    const b0 = (1 - 3 * t + 3 * t2 - t3) / 6, b1 = (4 - 6 * t2 + 3 * t3) / 6, b2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6, b3 = t3 / 6;
    return p[i].map((_, k) => b0 * p[i][k] + b1 * p[i + 1][k] + b2 * p[i + 2][k] + b3 * p[i + 3][k]);
  };
}

/** The length of a curve, by summing `samples` chords (the error falls with the square of the sample count). */
export function curveLength(curve, samples = 200) {
  let L = 0, prev = curve(0);
  for (let i = 1; i <= samples; i++) { const p = curve(i / samples); L += Math.hypot(...p.map((x, k) => x - prev[k])); prev = p; }
  return L;
}

/**
 * The same curve travelled at constant speed: byLength(curve)(s) is the point a fraction s of the way
 * ALONG it. Built from a table of cumulative chord lengths, inverted by binary search and interpolation.
 * Returns a curve with .total (its length) and .param(s) (the original parameter for s).
 */
export function byLength(curve, samples = 400) {
  const table = new Float64Array(samples + 1);
  let prev = curve(0);
  for (let i = 1; i <= samples; i++) { const p = curve(i / samples); table[i] = table[i - 1] + Math.hypot(...p.map((x, k) => x - prev[k])); prev = p; }
  const total = table[samples];
  const param = (s) => {
    const target = Math.max(0, Math.min(1, s)) * total;
    let lo = 0, hi = samples;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (table[mid] < target) lo = mid; else hi = mid; }
    const span = table[hi] - table[lo];
    return (lo + (span > 0 ? (target - table[lo]) / span : 0)) / samples;
  };
  const f = (s) => curve(param(s));
  f.total = total;
  f.param = param;
  return f;
}

/** The unit tangent of a curve at u, by a central difference. */
export function tangent(curve, u, h = 1e-4) {
  const a = curve(Math.max(0, u - h)), b = curve(Math.min(1, u + h));
  const d = b.map((x, k) => x - a[k]), l = Math.hypot(...d) || 1;
  return d.map((x) => x / l);
}
