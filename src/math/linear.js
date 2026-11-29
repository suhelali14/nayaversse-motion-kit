// Linear algebra for films: 3-vectors, quaternions and 4x4 matrices as plain arrays, every function pure.
// Conventions (the same as three.js and OpenGL): right-handed, y up, the camera looks down -z, matrices are
// column-major (m[12], m[13], m[14] is the translation), quaternions are [x, y, z, w], angles are radians.
//
//   import { v3, quat, mat4 } from '/mk/math/index.js';

const EPS = 1e-10;

export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mul: (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  /** Unit length; a zero vector stays zero (never NaN). */
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l < EPS ? [0, 0, 0] : [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  /** The part of a along unit n removed (projection onto the plane with normal n). */
  reject: (a, n) => { const d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; return [a[0] - n[0] * d, a[1] - n[1] * d, a[2] - n[2] * d]; },
  /** Mirror reflection of a about unit normal n. */
  reflect: (a, n) => { const d = 2 * (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]); return [a[0] - n[0] * d, a[1] - n[1] * d, a[2] - n[2] * d]; },
};

export const quat = {
  identity: () => [0, 0, 0, 1],
  /** A rotation of `angle` about a unit axis. */
  fromAxisAngle: (axis, angle) => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; },
  /** Intrinsic rotations about x, then y, then z (three.js 'XYZ' order). */
  fromEuler: (x, y, z) => {
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
  },
  /** The product a*b applies b first, then a (like matrices). */
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  conj: (q) => [-q[0], -q[1], -q[2], q[3]],
  norm: (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]); return l < EPS ? [0, 0, 0, 1] : [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
  /** Rotates a vector: v' = q v q*. */
  rotate: (q, v) => {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
  },
  /**
   * Spherical interpolation along the shorter arc: constant angular speed, unlike a lerp of the parts.
   * Falls back to a normalised lerp when the two are nearly the same (sin of the angle is too small to divide by).
   */
  slerp: (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const s = d < 0 ? -1 : 1; d = Math.abs(d);
    if (d > 0.9995) return quat.norm([a[0] + (s * b[0] - a[0]) * t, a[1] + (s * b[1] - a[1]) * t, a[2] + (s * b[2] - a[2]) * t, a[3] + (s * b[3] - a[3]) * t]);
    const th = Math.acos(d), k0 = Math.sin((1 - t) * th) / Math.sin(th), k1 = (s * Math.sin(t * th)) / Math.sin(th);
    return [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1, a[3] * k0 + b[3] * k1];
  },
  /** The rotation that turns the -z axis toward `dir` with `up` as up (a camera's orientation). */
  lookRotation: (dir, up = [0, 1, 0]) => {
    const f = v3.norm(dir);
    let r = v3.cross(f, up);
    if (v3.len(r) < 1e-6) r = v3.cross(f, Math.abs(f[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]); // looking straight up or down
    r = v3.norm(r);
    const u = v3.cross(r, f);
    // rotation matrix columns: right, up, -forward
    return quat.fromBasis(r, u, v3.scale(f, -1));
  },
  /** From an orthonormal basis (the columns of a rotation matrix). */
  fromBasis: (x, y, z) => {
    const tr = x[0] + y[1] + z[2];
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
    if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
    if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
  },
};

export const mat4 = {
  identity: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  /** a * b: applies b first, then a. */
  mul: (a, b) => {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  translation: (t) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1],
  scaling: (s) => [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1],
  fromQuat: (q) => {
    const [x, y, z, w] = q;
    return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  },
  /** Position, rotation (a quaternion) and scale as one matrix: T * R * S. */
  compose: (t, q, s = [1, 1, 1]) => { const m = mat4.fromQuat(q); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= s[c]; m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; return m; },
  /** The view matrix of a camera at `eye` looking at `target`. */
  lookAt: (eye, target, up = [0, 1, 0]) => {
    const q = quat.lookRotation(v3.sub(target, eye), up);
    return mat4.invertRigid(mat4.compose(eye, q));
  },
  /** A perspective projection: fovY in radians, depth mapped to -1..1 (OpenGL). */
  perspective: (fovY, aspect, near, far) => { const f = 1 / Math.tan(fovY / 2), n = 1 / (near - far); return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * n, -1, 0, 0, 2 * far * near * n, 0]; },
  /** The inverse of a rotation-and-translation matrix (no scale): transpose the rotation, turn the translation back. */
  invertRigid: (m) => {
    const t = [m[12], m[13], m[14]];
    return [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0,
      -(m[0] * t[0] + m[1] * t[1] + m[2] * t[2]), -(m[4] * t[0] + m[5] * t[1] + m[6] * t[2]), -(m[8] * t[0] + m[9] * t[1] + m[10] * t[2]), 1];
  },
  /** A point (w = 1) through a matrix, with the perspective divide. */
  point: (m, p) => { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] || 1; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w]; },
  /** A direction (w = 0): rotation and scale only. */
  dir: (m, d) => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]],
};

/** Where a world point lands in a frame W x H px for a camera: [x, y, depth 0..1 (NDC z), in front?]. */
export function project(p, { eye, target, up = [0, 1, 0], fovY, aspect, near = 0.1, far = 100 }, W, H) {
  const view = mat4.lookAt(eye, target, up);
  const c = mat4.point(view, p);
  const n = mat4.point(mat4.perspective(fovY, aspect, near, far), c);
  return [(n[0] * 0.5 + 0.5) * W, (1 - (n[1] * 0.5 + 0.5)) * H, n[2], c[2] < 0];
}
