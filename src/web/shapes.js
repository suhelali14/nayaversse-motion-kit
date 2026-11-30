// Geometry for the 3D devices, by formula: rounded slabs with filleted edges, the ring of glass
// between a body and its screen, key caps, flat panels. Units are the screen's own pixels, y up, z
// toward the viewer. Plain arrays, no engine, so the shapes are tested in Node.

/** @typedef {{ p: number[], n: number[], uv: number[], i: number[] }} Geo */

/** An empty piece of geometry. */
export const geo = () => /** @type {Geo} */ ({ p: [], n: [], uv: [], i: [] });

/**
 * The outline of a rounded rectangle centred on (cx, cy), counter-clockwise seen from +z, starting at
 * the top-right corner. Every corner has seg + 1 points, so two outlines with the same seg pair up
 * point by point (the corner at the same angle), which is how rings between them are triangulated.
 * Returns [x, y, nx, ny] per point, n the outward normal.
 */
export function outline(w, h, r, seg = 10, cx = 0, cy = 0) {
  const rr = Math.max(1e-3, Math.min(r, w / 2, h / 2));
  const hx = w / 2 - rr, hy = h / 2 - rr;
  const out = [];
  const corners = [[hx, hy, 0], [-hx, hy, Math.PI / 2], [-hx, -hy, Math.PI], [hx, -hy, 1.5 * Math.PI]];
  for (const [x0, y0, a0] of corners) {
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (k / seg) * (Math.PI / 2);
      const c = Math.cos(a), s = Math.sin(a);
      out.push([cx + x0 + rr * c, cy + y0 + rr * s, c, s]);
    }
  }
  return out;
}

function push(g, x, y, z, nx, ny, nz, u = 0, v = 0) {
  g.p.push(x, y, z); g.n.push(nx, ny, nz); g.uv.push(u, v);
  return g.p.length / 3 - 1;
}

/**
 * A rounded slab: a rounded rectangle w x h (corner radius r) from z = -d (back) to z = 0 (front),
 * its front and back edges rounded with radius f. parts: which surfaces to build:
 * band (the side, with both fillets), front (a flat cap), back (a flat cap).
 */
export function slab({ w, h, r, d, f = 0, seg = 10, fseg = 6, cx = 0, cy = 0, band = true, front = true, back = true }) {
  const g = geo();
  const ff = Math.max(0, Math.min(f, d / 2 - 1e-3, r - 1e-3));
  const ring = outline(w - 2 * ff, h - 2 * ff, r - ff, seg, cx, cy);
  const n = ring.length;
  if (band) {
    // the profile around the edge: front fillet, straight side, back fillet (offset out, z, normal)
    const prof = [];
    const fs = ff > 0 ? fseg : 0;
    for (let k = 0; k <= fs; k++) { const a = fs ? (k / fs) * (Math.PI / 2) : Math.PI / 2; prof.push([ff * Math.sin(a), -ff + ff * Math.cos(a), Math.sin(a), Math.cos(a)]); }
    for (let k = 0; k <= fs; k++) { const a = Math.PI / 2 + (fs ? (k / fs) * (Math.PI / 2) : 0); prof.push([ff * Math.sin(a), -(d - ff) + ff * Math.cos(a), Math.sin(a), Math.cos(a)]); }
    const base = g.p.length / 3;
    for (const [off, z, sn, cn] of prof) {
      for (const [x, y, nx, ny] of ring) push(g, x + nx * off, y + ny * off, z, nx * sn, ny * sn, cn, 0, z);
    }
    for (let k = 0; k < prof.length - 1; k++) {
      for (let j = 0; j < n; j++) {
        const a = base + k * n + j, b = base + k * n + ((j + 1) % n), c = base + (k + 1) * n + j, e = base + (k + 1) * n + ((j + 1) % n);
        g.i.push(a, c, e, a, e, b);
      }
    }
  }
  if (front) fan(g, ring, 0, 1);
  if (back) fan(g, ring, -d, -1);
  return g;
}

/** A flat rounded rectangle (fan from its centre) at height z, facing +z (dir 1) or -z (dir -1). */
export function fan(g, ring, z, dir = 1) {
  let cx = 0, cy = 0;
  for (const [x, y] of ring) { cx += x; cy += y; }
  cx /= ring.length; cy /= ring.length;
  const c = push(g, cx, cy, z, 0, 0, dir, cx, cy);
  const s = g.p.length / 3;
  for (const [x, y] of ring) push(g, x, y, z, 0, 0, dir, x, y);
  const n = ring.length;
  for (let j = 0; j < n; j++) {
    const a = s + j, b = s + ((j + 1) % n);
    if (dir > 0) g.i.push(c, a, b); else g.i.push(c, b, a);
  }
  return g;
}

/** A flat rounded rectangle on its own: w x h, radius r, centred on (cx, cy), at z, facing +z. */
export function panel({ w, h, r, z = 0, cx = 0, cy = 0, seg = 10, dir = 1 }) {
  return fan(geo(), outline(w, h, r, seg, cx, cy), z, dir);
}

/**
 * The flat ring between two rounded rectangles at height z, facing +z: the glass around a screen.
 * outer and inner are outline() results with the same seg.
 */
export function ring(outer, inner, z = 0) {
  const g = geo();
  const n = outer.length;
  if (inner.length !== n) throw new Error('ring: outlines must have the same number of points');
  const so = g.p.length / 3;
  for (const [x, y] of outer) push(g, x, y, z, 0, 0, 1, x, y);
  const si = g.p.length / 3;
  for (const [x, y] of inner) push(g, x, y, z, 0, 0, 1, x, y);
  for (let j = 0; j < n; j++) {
    const o0 = so + j, o1 = so + ((j + 1) % n), i0 = si + j, i1 = si + ((j + 1) % n);
    g.i.push(o0, o1, i1, o0, i1, i0);
  }
  return g;
}

/** A cylinder along x from x0 to x1, radius rad, centred on (y, z), with flat ends. */
export function cylinderX({ x0, x1, y = 0, z = 0, rad, seg = 24 }) {
  const g = geo();
  const s = g.p.length / 3;
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    push(g, x0, y + rad * c, z + rad * sn, 0, c, sn);
    push(g, x1, y + rad * c, z + rad * sn, 0, c, sn);
  }
  for (let k = 0; k < seg; k++) {
    const a = s + 2 * k, b = a + 1, c2 = a + 2, d = a + 3;
    g.i.push(a, c2, d, a, d, b);
  }
  for (const [x, dir] of [[x0, -1], [x1, 1]]) {
    const c = push(g, x, y, z, dir, 0, 0);
    const s2 = g.p.length / 3;
    for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; push(g, x, y + rad * Math.cos(a), z + rad * Math.sin(a), dir, 0, 0); }
    for (let k = 0; k < seg; k++) { const a = s2 + k, b = s2 + ((k + 1) % seg); if (dir > 0) g.i.push(c, a, b); else g.i.push(c, b, a); }
  }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Placing pieces: a 4x4 affine matrix (column-major, like WebGL) applied to points and normals

/** The identity. */
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** a * b (apply b first). */
export function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
export const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const scale = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export function rotateX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; }
export function rotateY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; }
export function rotateZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
/** A matrix from its three axes and origin (columns). */
export const basis = (x, y, z, o) => [...x, 0, ...y, 0, ...z, 0, ...o, 1];

/** Geometry g placed by matrix m (normals by its inverse transpose, renormalised). */
export function place(g, m) {
  const out = geo();
  const inv = invert3(m);
  for (let k = 0; k < g.p.length; k += 3) {
    const [x, y, z] = [g.p[k], g.p[k + 1], g.p[k + 2]];
    out.p.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
    const [a, b, c] = [g.n[k], g.n[k + 1], g.n[k + 2]];
    // inverse transpose: rows of the inverse
    let nx = inv[0] * a + inv[1] * b + inv[2] * c, ny = inv[3] * a + inv[4] * b + inv[5] * c, nz = inv[6] * a + inv[7] * b + inv[8] * c;
    const L = Math.hypot(nx, ny, nz) || 1;
    out.n.push(nx / L, ny / L, nz / L);
  }
  out.uv = g.uv.slice();
  out.i = g.i.slice();
  // a mirroring matrix turns faces inside out: flip the winding back
  if (det3(m) < 0) for (let k = 0; k < out.i.length; k += 3) { const t = out.i[k + 1]; out.i[k + 1] = out.i[k + 2]; out.i[k + 2] = t; }
  return out;
}

function det3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}
/** The inverse of the upper 3x3 of a column-major 4x4, row-major. */
function invert3(m) {
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1e-12;
  return [A / det, (-(b * i - c * h)) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, (-(a * f - c * d)) / det,
    C / det, (-(a * h - b * g)) / det, (a * e - b * d) / det];
}

/** Several pieces as one. */
export function merge(...gs) {
  const out = geo();
  for (const g of gs) {
    if (!g) continue;
    const base = out.p.length / 3;
    out.p.push(...g.p); out.n.push(...g.n); out.uv.push(...g.uv);
    for (const k of g.i) out.i.push(k + base);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// A keyboard: rows of key caps by width in key units, laid out by arithmetic

/** Rows of a generic laptop keyboard, widths in key units (1 = a letter key). */
export const KEY_ROWS = [
  { h: 0.55, keys: [1.5, ...Array(12).fill(1), 1] },
  { h: 1, keys: [...Array(13).fill(1), 1.5] },
  { h: 1, keys: [1.5, ...Array(12).fill(1), 1] },
  { h: 1, keys: [1.75, ...Array(11).fill(1), 1.75] },
  { h: 1, keys: [2.25, ...Array(10).fill(1), 2.25] },
  { h: 1, keys: [1, 1, 1, 1.25, 5, 1.25, 1, 'arrows'] },
];

/**
 * Key caps on a plane (x across, y back to front, z up), the keyboard's top-left at (x0, y0), one
 * key unit = u pixels, gap between caps, caps raised `rise` above z = 0. Returns geometry and the
 * keyboard's size [w, h].
 */
export function keyboard({ u = 76, gap = 10, rise = 5, x0 = 0, y0 = 0, r = 7 }) {
  const parts = [];
  let y = y0;
  let width = 0;
  const cap = (x, y1, w, h) => {
    parts.push(place(slab({ w: w - gap, h: h - gap, r: Math.min(r, (h - gap) / 2 - 0.5), d: rise, f: Math.min(2.2, rise / 2 - 0.1), seg: 3, fseg: 2, back: false }), translate(x + w / 2, y1 - h / 2, rise)));
  };
  for (const row of KEY_ROWS) {
    const h = row.h * u;
    let x = x0;
    for (const k of row.keys) {
      if (k === 'arrows') {
        // left and right are half keys at the bottom; up sits over down in the middle
        cap(x, y - h / 2, u, h / 2);
        cap(x + u, y, u, h / 2);
        cap(x + u, y - h / 2, u, h / 2);
        cap(x + 2 * u, y - h / 2, u, h / 2);
        x += 3 * u;
        continue;
      }
      cap(x, y, k * u, h);
      x += k * u;
    }
    width = Math.max(width, x - x0);
    y -= h;
  }
  return { g: merge(...parts), size: [width, y0 - y] };
}

// ---------------------------------------------------------------------------------------------
// General shapes: anything turned, swept, bent or written as a distance formula

/**
 * A surface of revolution: profile [[r, y], ...] (bottom to top) turned around the y axis. Normals come
 * from the profile's own slope, so a cup's lip or a coin's rim shade smoothly. cap: close the ends.
 */
export function lathe(profile, { seg = 48, cap = true } = {}) {
  const g = geo();
  const n = profile.length;
  // the profile's normal at each point: perpendicular to its tangent, pointing away from the axis
  const pn = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(n - 1, i + 1)];
    const dr = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dr, dy) || 1;
    return [dy / L, -dr / L];
  });
  for (let k = 0; k <= seg; k++) {
    const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    for (let i = 0; i < n; i++) {
      const [r, y] = profile[i], [nr, ny] = pn[i];
      push(g, r * c, y, -r * s, nr * c, ny, -nr * s, k / seg, i / (n - 1));
    }
  }
  for (let k = 0; k < seg; k++) {
    for (let i = 0; i < n - 1; i++) {
      const a = k * n + i, b = a + 1, c2 = a + n, d = c2 + 1;
      g.i.push(a, c2, d, a, d, b);
    }
  }
  if (cap) {
    /** @type {[number, boolean][]} */
    const ends = [[0, false], [n - 1, true]];
    for (const [i, up] of ends) {
      const [r, y] = profile[i];
      if (r < 1e-6) continue;
      const c = push(g, 0, y, 0, 0, up ? 1 : -1, 0, 0.5, 0.5);
      const s0 = g.p.length / 3;
      for (let k = 0; k < seg; k++) {
        const t = (k / seg) * Math.PI * 2;
        push(g, r * Math.cos(t), y, -r * Math.sin(t), 0, up ? 1 : -1, 0, 0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t));
      }
      for (let k = 0; k < seg; k++) {
        const a = s0 + k, b = s0 + ((k + 1) % seg);
        if (up) g.i.push(c, a, b); else g.i.push(c, b, a);
      }
    }
  }
  return g;
}

/** A sphere of radius r (a lathe of a half circle). */
export function sphere(r, { seg = 32, rings = 16 } = {}) {
  return lathe(Array.from({ length: rings + 1 }, (_, i) => { const a = -Math.PI / 2 + (i / rings) * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; }), { seg, cap: false });
}

/**
 * A sheet: w x h in the xy plane, nx x ny cells, raised by height(u, v) (u, v in 0..1) along z. Normals by
 * the height's own slope. Paper that curls, cloth that drapes, a table's soft edge.
 */
export function grid({ w, h, nx = 32, ny = 32, height = null, cx = 0, cy = 0 }) {
  const g = geo();
  const f = height || (() => 0);
  const e = 1e-3;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny;
      const z = f(u, v);
      const u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
      const dzdu = (f(u1, v) - f(u0, v)) / ((u1 - u0) * w);
      const dzdv = (f(u, v1) - f(u, v0)) / ((v1 - v0) * h);
      const L = Math.hypot(dzdu, dzdv, 1);
      push(g, cx - w / 2 + u * w, cy - h / 2 + v * h, z, -dzdu / L, -dzdv / L, 1 / L, u, v);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      g.i.push(a, b, d, a, d, c);
    }
  }
  return g;
}

/**
 * A tube of radius rad swept along a path of points, its frames carried along the path by parallel
 * transport (Bishop 1975), so it never twists by itself: a mug's handle, a cable, a pen.
 */
export function tube(path, { rad = 5, seg = 16, closed = false } = {}) {
  const g = geo();
  const n = path.length;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const nrm = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const T = path.map((p, i) => nrm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  let N = nrm(crs(T[0], Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const frames = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      // turn the previous normal by the turn between the tangents (Rodrigues' rotation)
      const ax = crs(T[i - 1], T[i]);
      const sa = Math.hypot(ax[0], ax[1], ax[2]);
      if (sa > 1e-9) {
        const a = nrm(ax);
        const ca = Math.max(-1, Math.min(1, T[i - 1][0] * T[i][0] + T[i - 1][1] * T[i][1] + T[i - 1][2] * T[i][2]));
        const th = Math.acos(ca), c = Math.cos(th), s = Math.sin(th);
        const d = a[0] * N[0] + a[1] * N[1] + a[2] * N[2];
        const x = crs(a, N);
        N = nrm([N[0] * c + x[0] * s + a[0] * d * (1 - c), N[1] * c + x[1] * s + a[1] * d * (1 - c), N[2] * c + x[2] * s + a[2] * d * (1 - c)]);
      }
    }
    frames.push([N, crs(T[i], N)]);
  }
  for (let i = 0; i < n; i++) {
    const [Nn, B] = frames[i];
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const d = [Nn[0] * c + B[0] * s, Nn[1] * c + B[1] * s, Nn[2] * c + B[2] * s];
      push(g, path[i][0] + d[0] * rad, path[i][1] + d[1] * rad, path[i][2] + d[2] * rad, d[0], d[1], d[2], k / seg, i / Math.max(1, n - 1));
    }
  }
  const rows = closed ? n : n - 1;
  for (let i = 0; i < rows; i++) {
    const i2 = (i + 1) % n;
    for (let k = 0; k < seg; k++) {
      const a = i * (seg + 1) + k, b = a + 1, c = i2 * (seg + 1) + k, d = c + 1;
      g.i.push(a, d, c, a, b, d);
    }
  }
  return g;
}

/**
 * Any shape written as a signed distance function f([x, y, z]) (negative inside), as a smooth mesh by
 * surface nets (Gibson 1998): one vertex per grid cell the surface crosses, at the mean of the crossings
 * on the cell's edges, and a quad across every grid edge where the sign changes. Normals are the
 * field's gradient. bounds: [[x0, y0, z0], [x1, y1, z1]]; res: cells along the longest side.
 */
export function surfaceNets(f, bounds, res = 64) {
  const [lo, hi] = bounds;
  const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const step = Math.max(size[0], size[1], size[2]) / res;
  const [nx, ny, nz] = size.map((s) => Math.max(2, Math.ceil(s / step) + 1));
  const field = new Float32Array(nx * ny * nz);
  const idx = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[idx(i, j, k)] = f([lo[0] + i * step, lo[1] + j * step, lo[2] + k * step]);
  const g = geo();
  const vert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const grad = (p) => {
    const e = step * 0.5;
    const d = [f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])];
    const L = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / L, d[1] / L, d[2] / L];
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = corners.map(([a, b, c]) => field[idx(i + a, j + b, k + c)]);
    let inside = 0;
    for (const x of v) if (x < 0) inside++;
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      const pa = corners[a], pb = corners[b];
      sx += pa[0] + (pb[0] - pa[0]) * t; sy += pa[1] + (pb[1] - pa[1]) * t; sz += pa[2] + (pb[2] - pa[2]) * t;
      cnt++;
    }
    const p = [lo[0] + (i + sx / cnt) * step, lo[1] + (j + sy / cnt) * step, lo[2] + (k + sz / cnt) * step];
    const nn = grad(p);
    vert[cidx(i, j, k)] = push(g, p[0], p[1], p[2], nn[0], nn[1], nn[2]);
  }
  // a quad across every grid edge that changes sign, joining the four cells around it; its winding
  // follows the direction of the sign change so the faces point out of the shape
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) g.i.push(a, c, b, a, d, c); else g.i.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const s0 = field[idx(i, j, k)] < 0;
    if (s0 === (field[idx(i + 1, j, k)] < 0)) continue;
    quad(vert[cidx(i, j - 1, k - 1)], vert[cidx(i, j, k - 1)], vert[cidx(i, j, k)], vert[cidx(i, j - 1, k)], !s0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s0 = field[idx(i, j, k)] < 0;
    if (s0 === (field[idx(i, j + 1, k)] < 0)) continue;
    quad(vert[cidx(i - 1, j, k - 1)], vert[cidx(i - 1, j, k)], vert[cidx(i, j, k)], vert[cidx(i, j, k - 1)], !s0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s0 = field[idx(i, j, k)] < 0;
    if (s0 === (field[idx(i, j, k + 1)] < 0)) continue;
    quad(vert[cidx(i - 1, j - 1, k)], vert[cidx(i, j - 1, k)], vert[cidx(i, j, k)], vert[cidx(i - 1, j, k)], !s0);
  }
  return g;
}
