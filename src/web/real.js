// Real hardware around the kit's live screens. PlayCanvas draws each device's body (metal, glass,
// keys, stand) in physically based light; the screen stays the HTML the scenes animate. Every frame
// the body is posed from the same 3D transform the page gives the screen, so the two cannot drift.
//
// Layering: each device moves into a 3D context of its own (a copy of the world's camera move) with
// its WebGL canvas right above it. A device in front covers the one behind, body and screen alike,
// and a device the camera blurs blurs body and screen together.
//
// The light is numbers, not a photograph: a ground-to-sky gradient and soft boxes (LIGHTS), drawn
// into an environment map for the metal and evaluated by formula for the screen glass, so both see
// the same studio.
import * as S from './shapes.js';
import { FINISH } from './devices.js';

const ENGINE = '/mk-vendor/playcanvas.mjs';

/**
 * Studio light as numbers. Azimuth 0 looks back at the camera, 90 is camera right; elevation up;
 * sizes in degrees; intensities linear (1 = white paper). Boxes are soft boxes and strip lights.
 */
export const LIGHTS = {
  // a white studio: dark walls toward the camera (black glass stays black), big soft boxes above
  // and strip lights at the sides, so silver reads silver and every edge catches a line of light
  // the white sweep the frame shows sits behind the product (az 180), so metal seen edge-on reads
  // silver; toward the lens the studio is dark but for a low fill card, so black glass stays black
  // while metal facing the camera still reads as metal
  studio: {
    sky: [0.42, 0.42, 0.44], horizon: [0.46, 0.46, 0.47], ground: [0.4, 0.4, 0.41], back: [1.05, 1.05, 1.07], front: [0.025, 0.025, 0.03],
    boxes: [
      { az: -38, el: 48, w: 62, h: 30, i: 5 },
      { az: 10, el: 78, w: 100, h: 18, i: 3 },
      { az: -100, el: 6, w: 22, h: 70, i: 3.5 },
      { az: 100, el: 6, w: 22, h: 70, i: 2.6 },
      { az: 0, el: -8, w: 80, h: 24, i: 0.42 },
      // a soft box above and behind the camera: the one reflection a product shot keeps in its glass
      { az: 18, el: 34, w: 46, h: 20, i: 2.2 },
    ],
  },
  // a dark stage: one hard top light, a cool rim from behind, a warm kick at the side
  dark: {
    sky: [0.05, 0.055, 0.065], horizon: [0.012, 0.013, 0.016], ground: [0.02, 0.02, 0.022], back: [0.02, 0.022, 0.026], front: [0.004, 0.004, 0.005],
    boxes: [
      { az: -20, el: 70, w: 50, h: 22, i: 7 },
      { az: -140, el: 18, w: 26, h: 60, i: 6, color: [0.78, 0.88, 1.08] },
      { az: 120, el: 4, w: 16, h: 50, i: 2.4, color: [1.08, 0.98, 0.86] },
      { az: 180, el: 40, w: 70, h: 26, i: 1.6 },
    ],
  },
};

const rad = (d) => (d * Math.PI) / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const norm = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Each box's frame: centre direction, right and up, half sizes and softness in radians. */
export function boxFrames(L) {
  return L.boxes.map((b) => {
    const c = [Math.cos(rad(b.el)) * Math.sin(rad(b.az)), Math.sin(rad(b.el)), Math.cos(rad(b.el)) * Math.cos(rad(b.az))];
    const r = norm(Math.abs(c[1]) > 0.999 ? [1, 0, 0] : [c[2], 0, -c[0]]);
    const u = cross(c, r);
    return { c, r, u, hw: rad(b.w) / 2, hh: rad(b.h) / 2, soft: rad(b.soft ?? 5), i: b.i, col: b.color || [1, 1, 1] };
  });
}

/** The light arriving from direction d (unit, y up, +z toward the camera). */
export function envAt(L, d, frames = boxFrames(L)) {
  const y = d[1];
  let base;
  if (y >= 0) { const k = smooth(0, 1, Math.pow(y, 0.7)); base = L.horizon.map((h, j) => h + (L.sky[j] - h) * k); }
  else { const k = smooth(0, 0.3, -y); base = L.horizon.map((h, j) => h + (L.ground[j] - h) * k); }
  // behind the product: the sweep (below the ceiling); toward the camera: the dark studio
  const behind = smooth(0.1, 0.6, -d[2]) * (1 - smooth(0.45, 0.85, y));
  base = base.map((v, j) => v + (L.back[j] - v) * behind);
  const toward = smooth(0.55, 0.95, d[2]) * (1 - smooth(0.2, 0.6, Math.abs(y)));
  base = base.map((v, j) => v + (L.front[j] - v) * toward);
  const out = base.slice();
  for (const b of frames) {
    const cz = dot(d, b.c);
    if (cz <= 0) continue;
    const x = Math.atan2(dot(d, b.r), cz), yy = Math.atan2(dot(d, b.u), cz);
    const m = (1 - smooth(b.hw - b.soft, b.hw + b.soft, Math.abs(x))) * (1 - smooth(b.hh - b.soft, b.hh + b.soft, Math.abs(yy)));
    if (m > 0) for (let j = 0; j < 3; j++) out[j] += b.i * b.col[j] * m;
  }
  return out;
}

// The same studio in GLSL, for the screen glass
const ENV_GLSL = `
uniform vec3 uSky; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uFront; uniform vec3 uBack;
uniform vec3 uBoxC[6]; uniform vec3 uBoxR[6]; uniform vec3 uBoxU[6]; uniform vec4 uBoxS[6]; uniform vec3 uBoxCol[6];
uniform float uBoxN;
vec3 envAt(vec3 d) {
  vec3 base;
  if (d.y >= 0.0) base = mix(uHorizon, uSky, smoothstep(0.0, 1.0, pow(d.y, 0.7)));
  else base = mix(uHorizon, uGround, smoothstep(0.0, 0.3, -d.y));
  float behind = smoothstep(0.1, 0.6, -d.z) * (1.0 - smoothstep(0.45, 0.85, d.y));
  base = mix(base, uBack, behind);
  float toward = smoothstep(0.55, 0.95, d.z) * (1.0 - smoothstep(0.2, 0.6, abs(d.y)));
  vec3 col = mix(base, uFront, toward);
  for (int k = 0; k < 6; k++) {
    if (float(k) >= uBoxN) break;
    float cz = dot(d, uBoxC[k]);
    if (cz <= 0.0) continue;
    float x = atan(dot(d, uBoxR[k]), cz), y = atan(dot(d, uBoxU[k]), cz);
    vec4 s = uBoxS[k];
    float m = (1.0 - smoothstep(s.x - s.z, s.x + s.z, abs(x))) * (1.0 - smoothstep(s.y - s.z, s.y + s.z, abs(y)));
    col += s.w * uBoxCol[k] * m;
  }
  return col;
}`;

const VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aUv0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
void main(void) {
  vec4 wp = matrix_model * vec4(aPosition, 1.0);
  vPos = wp.xyz;
  // the inverse transpose of the model matrix keeps normals right under uneven scale
  mat3 m = mat3(matrix_model);
  vNormal = normalize(transpose(inverse(m)) * aNormal);
  vUv = aUv0;
  gl_Position = matrix_viewProjection * wp;
}`;

// the screen's glass: the studio reflected by Fresnel's law over the live screen, premultiplied
const GLASS_FRAG = `
varying vec3 vPos;
varying vec3 vNormal;
uniform vec3 view_position;
uniform float uF0;
uniform float uGain;
${ENV_GLSL}
void main(void) {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(view_position - vPos);
  float c = clamp(dot(N, V), 0.0, 1.0);
  float F = uF0 + (1.0 - uF0) * pow(1.0 - c, 5.0);
  vec3 col = envAt(reflect(-V, N)) * F * uGain;
  // a coated screen: reflections lean cool
  col *= vec3(0.94, 0.97, 1.04);
  // the page blends in sRGB: light added to a lit screen raises it by the slope of the sRGB curve
  // there (about 0.7 for a light interface), never by the curve of the small value itself, which
  // would lay a white veil over the whole screen
  col = min(col * 0.7, vec3(1.0));
  float a = clamp(F * 0.45 * uGain, 0.0, 0.3);
  gl_FragColor = vec4(col, a);
}`;

// the screen's opening: nothing drawn, but it hides whatever of the device lies behind it
const HOLE_FRAG = `void main(void) { gl_FragColor = vec4(0.0); }`;

// a soft shadow on the floor from the device's footprint: a tight contact shadow and a wide soft one,
// by the distance to a rounded rectangle (a signed distance function, exact)
const SHADOW_FRAG = `
varying vec2 vUv;
uniform vec4 uRect;
uniform vec4 uShape;
uniform vec4 uAmt;
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(void) {
  float d = max(sdRound(vUv - uRect.xy, uRect.zw, uShape.x), 0.0);
  float a = uAmt.x * exp(-d * d / (2.0 * uShape.y * uShape.y)) + uAmt.y * exp(-d / uShape.z);
  a = clamp(a * uAmt.z, 0.0, 0.92);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

// ---------------------------------------------------------------------------------------------
// The pose: from the page's own 3D transform to the engine's, exactly

/** A computed CSS transform as a matrix (identity when none). */
function cssMatrix(el) {
  const t = getComputedStyle(el).transform;
  return t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix();
}

/**
 * Where the device's screen is: a matrix from the screen's own pixels (origin its top-left, y down)
 * to the host's 3D space (x right, y down, z toward the viewer), composed the way CSS composes it.
 */
export function screenMatrix(dev, world, W, H) {
  const M = new DOMMatrix();
  M.translateSelf(W / 2, H / 2);
  M.multiplySelf(cssMatrix(world));
  M.translateSelf(parseFloat(dev.el.style.left) || 0, parseFloat(dev.el.style.top) || 0);
  M.multiplySelf(cssMatrix(dev.el));
  M.scaleSelf(dev.scale, dev.scale, 1);
  M.translateSelf(-dev.geo.W / 2, -dev.geo.H / 2);
  M.translateSelf(dev.geo.screen[0], dev.geo.screen[1]);
  return M;
}

/**
 * The engine's model matrix (columns) for a device built in screen pixels with y up: the screen's x
 * and y axes as CSS has them, its normal at the mean of their lengths (CSS never scales depth, a
 * real device does), the y axis flipped into the engine's y-up space around the eye (cx, cy).
 */
export function modelColumns(M, cx, cy) {
  const A = M.transformPoint(new DOMPoint(1, 0, 0, 0)), B = M.transformPoint(new DOMPoint(0, 1, 0, 0)), O = M.transformPoint(new DOMPoint(0, 0, 0, 1));
  const a = [A.x, A.y, A.z], b = [B.x, B.y, B.z];
  const n = norm(cross(a, b));
  const sig = Math.sqrt(Math.hypot(...a) * Math.hypot(...b));
  const flip = (v) => [v[0], -v[1], v[2]];
  return { c0: flip(a), c1: flip(b).map((x) => -x), c2: flip(n).map((x) => x * sig), c3: [O.x - cx, cy - O.y, O.z], depth: O.z };
}

/** Eigen decomposition of a symmetric 3x3 (row-major) by Jacobi rotations: values and column vectors. */
export function eigenSym3(A) {
  const a = A.slice();
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 24; sweep++) {
    const off = Math.abs(a[1]) + Math.abs(a[2]) + Math.abs(a[5]);
    if (off < 1e-14 * (Math.abs(a[0]) + Math.abs(a[4]) + Math.abs(a[8]) + 1e-30)) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const apq = a[p * 3 + q];
      if (Math.abs(apq) < 1e-30) continue;
      const app = a[p * 3 + p], aqq = a[q * 3 + q];
      const th = (aqq - app) / (2 * apq);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k * 3 + p], akq = a[k * 3 + q];
        a[k * 3 + p] = c * akp - s * akq; a[k * 3 + q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p * 3 + k], aqk = a[q * 3 + k];
        a[p * 3 + k] = c * apk - s * aqk; a[q * 3 + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k * 3 + p], vkq = v[k * 3 + q];
        v[k * 3 + p] = c * vkp - s * vkq; v[k * 3 + q] = s * vkp + c * vkq;
      }
    }
  }
  return { values: [a[0], a[4], a[8]], vectors: v };
}

/**
 * A 3x3 (given as three columns) as rotation U, scales s and rotation V with L = U diag(s) V^T,
 * both rotations proper. An engine draws that exactly as a parent node (U, s) over a child (V^T).
 */
export function svd3(c0, c1, c2) {
  const L = [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]]; // row-major
  const LtL = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) LtL[i * 3 + j] += L[k * 3 + i] * L[k * 3 + j];
  const { values, vectors: V } = eigenSym3(LtL);
  const s = values.map((x) => Math.sqrt(Math.max(x, 0)));
  // V's columns are the eigenvectors; make it a rotation
  const col = (M, j) => [M[j], M[3 + j], M[6 + j]];
  let v0 = col(V, 0), v1 = col(V, 1), v2 = col(V, 2);
  if (dot(cross(v0, v1), v2) < 0) v2 = v2.map((x) => -x);
  const Lv = (v) => [L[0] * v[0] + L[1] * v[1] + L[2] * v[2], L[3] * v[0] + L[4] * v[1] + L[5] * v[2], L[6] * v[0] + L[7] * v[1] + L[8] * v[2]];
  const u0 = Lv(v0).map((x) => x / (s[0] || 1)), u1 = Lv(v1).map((x) => x / (s[1] || 1));
  const u2 = cross(u0, u1);
  return { U: [u0, u1, u2], s, V: [v0, v1, v2] };
}

// ---------------------------------------------------------------------------------------------
// The devices as geometry (screen pixels, origin the screen's top-left, y up, z toward the viewer)

const INSET = 1.2;   // the glass overlaps the HTML screen's soft edge by this much

/** Parts of a device: [geometry, material name], plus its floor (a plane and a footprint). */
export function deviceParts(dev) {
  const g = dev.geo;
  const [sw, sh] = dev.native;
  const scx = sw / 2, scy = -sh / 2;
  const parts = [];
  const add = (geom, mat) => parts.push([geom, mat]);
  const screenRing = (r) => S.outline(sw - 2 * INSET, sh - 2 * INSET, Math.max(0.5, r - INSET), 10, scx, scy);
  const opening = (r) => {
    add(S.panel({ w: sw - 2 * INSET, h: sh - 2 * INSET, r: Math.max(0.5, r - INSET), cx: scx, cy: scy }), 'hole');
    add(S.panel({ w: sw - 2 * INSET, h: sh - 2 * INSET, r: Math.max(0.5, r - INSET), cx: scx, cy: scy, z: 0.4 }), 'glass');
  };
  let floor = null;

  if (dev.kind === 'phone' || dev.kind === 'tablet') {
    const phone = dev.kind === 'phone';
    const W = g.W, H = g.H, r = g.radius, d = phone ? 42 : 30, f = phone ? 9 : 7;
    // the metal band, and a back of frosted glass (seen when the device turns round)
    add(S.slab({ w: W, h: H, r, d, f, cx: scx, cy: scy, front: false, back: false, seg: 14, fseg: 8 }), 'metal');
    add(S.slab({ w: W, h: H, r, d, f, cx: scx, cy: scy, front: false, band: false, back: true, seg: 14, fseg: 8 }), 'backglass');
    if (phone) {
      // the camera island: top left seen from behind (so top right in the screen's own x), raised 3 px,
      // two lenses turned on a lathe and a flash
      const iw = W * 0.34, ix = scx + W / 2 - f - 20 - iw / 2, iy = scy + H / 2 - f - 20 - iw / 2;
      const onBack = (g0, x, y, z) => S.place(g0, S.mul(S.translate(x, y, z), S.rotateY(Math.PI)));
      add(onBack(S.slab({ w: iw, h: iw, r: iw * 0.25, d: 3, f: 1.2, seg: 8, fseg: 3, back: false }), ix, iy, -d - 3), 'backglass');
      const lr = iw * 0.19;
      const lensAt = (x, y, rad) => {
        const ring = S.lathe([[0.01, 0], [rad, 0], [rad, 1.8], [rad * 0.93, 2.6], [rad * 0.8, 2.6]], { seg: 32, cap: false });
        const glassTop = S.lathe([[rad * 0.8, 2.62], [0.01, 2.62]], { seg: 32, cap: false });
        const m = S.mul(S.translate(x, y, -d - 3), S.rotateX(-Math.PI / 2));
        add(S.place(ring, m), 'metal');
        add(S.place(glassTop, m), 'lens');
      };
      lensAt(ix + iw * 0.2, iy + iw * 0.21, lr);
      lensAt(ix + iw * 0.2, iy - iw * 0.21, lr);
      lensAt(ix - iw * 0.22, iy + iw * 0.24, lr * 0.32);
    }
    add(S.ring(S.outline(W - 2 * f, H - 2 * f, r - f, 10, scx, scy), screenRing(g.screenRadius)), 'black');
    opening(g.screenRadius);
    if (phone) {
      // side buttons, from the HTML phone's own positions (top, length, side)
      /** @type {[string, number, number][]} */
      const buttons = [['left', 170, 34], ['left', 228, 62], ['left', 302, 62], ['right', 250, 96]];
      for (const [side, top, len] of buttons) {
        const y = scy + H / 2 - (top + len / 2);
        const x = side === 'right' ? scx + W / 2 - 0.6 : scx - W / 2 + 0.6;
        const btn = S.slab({ w: 15, h: len, r: 7, d: 3.2, f: 1.4, seg: 6, fseg: 3, back: false });
        add(S.place(btn, S.mul(S.translate(x, y, -d / 2), S.rotateY(side === 'right' ? Math.PI / 2 : -Math.PI / 2))), 'metal');
      }
    }
    // standing on its bottom edge
    floor = { m: S.mul(S.translate(scx, scy - H / 2 - 0.6, -d / 2), S.rotateX(-Math.PI / 2)), w: W, h: d, r: Math.min(d / 2, 12), height: H };
  } else if (dev.kind === 'desktop') {
    const W = g.W, Hp = g.panelH, r = 16, d = 30, f = 5;
    add(S.slab({ w: W, h: Hp, r, d, f, cx: scx, cy: scy, front: false, seg: 8, fseg: 5 }), 'metal');
    add(S.ring(S.outline(W - 2 * f, Hp - 2 * f, r - f, 10, scx, scy), screenRing(g.screenRadius)), 'black');
    opening(g.screenRadius);
    // the stand: a neck behind the panel down to a foot on the floor
    const floorY = scy + Hp / 2 - g.H;
    const footD = 250, footH = 14, footZ = -d - 60;
    const neckTop = scy - Hp * 0.05, neckBot = floorY + footH;
    add(S.place(S.slab({ w: g.neckW, h: neckTop - neckBot, r: 12, d: 22, f: 6, seg: 6, fseg: 4 }), S.translate(scx, (neckTop + neckBot) / 2, -d - 8)), 'metal');
    add(S.place(S.slab({ w: g.footW, h: footD, r: 36, d: footH, f: 5, seg: 8, fseg: 4 }), S.mul(S.translate(scx, floorY + footH, footZ), S.rotateX(-Math.PI / 2))), 'metal');
    floor = { m: S.mul(S.translate(scx, floorY - 0.6, footZ), S.rotateX(-Math.PI / 2)), w: g.footW, h: footD, r: 36, height: g.H, wide: { w: W * 0.8, h: footD * 1.6 } };
  } else if (dev.kind === 'laptop') {
    const lw = g.lidW, lh = g.lidH, r = 18, d = 15, f = 3.5;
    const [ox, oy] = g.screenInLid;
    const lcx = lw / 2 - ox, lcy = -(lh / 2 - oy);
    add(S.slab({ w: lw, h: lh, r, d, f, cx: lcx, cy: lcy, front: false, seg: 8, fseg: 4 }), 'metal');
    add(S.ring(S.outline(lw - 2 * f, lh - 2 * f, r - f, 10, lcx, lcy), screenRing(g.screenRadius)), 'black');
    opening(g.screenRadius);
    // the camera above the screen
    add(S.panel({ w: 11, h: 11, r: 5.5, cx: scx, cy: oy / 2, z: 0.3, seg: 6 }), 'lens');
    // the base, open at 110 degrees: x across, y toward the hinge, z up its top face
    const open = rad(100);
    const bd = Math.round(lh * 0.98), bt = 38;
    // from the hinge the base runs toward the viewer at the opening angle: its y axis points back
    // to the hinge, its z axis up out of the keyboard
    const yAxis = [0, -Math.cos(open), -Math.sin(open)];
    const zAxis = cross([1, 0, 0], yAxis);
    const hinge = [lcx, lcy - lh / 2, 0];
    const o = hinge.map((v, i) => v - yAxis[i] * (bd / 2 + 6));
    const B = S.basis([1, 0, 0], yAxis, zAxis, o);
    const base = [];
    base.push([S.slab({ w: lw, h: bd, r: 22, d: bt, f: 7, seg: 8, fseg: 5 }), 'metal']);
    const kb = S.keyboard({ u: 76, gap: 11, rise: 5, x0: 0, y0: 0, r: 8 });
    const kx = -kb.size[0] / 2, ky = bd / 2 - 64;
    base.push([S.panel({ w: kb.size[0] + 22, h: kb.size[1] + 22, r: 12, cx: 0, cy: ky - kb.size[1] / 2, z: 0.35 }), 'well']);
    base.push([S.place(kb.g, S.translate(kx, ky, 0.4)), 'keys']);
    const padW = 640, padH = 400, padY = ky - kb.size[1] - 52 - padH / 2;
    base.push([S.panel({ w: padW + 6, h: padH + 6, r: 18, cx: 0, cy: padY, z: 0.25 }), 'well']);
    base.push([S.panel({ w: padW, h: padH, r: 16, cx: 0, cy: padY, z: 0.3 }), 'pad']);
    for (const [geom, mat] of base) add(S.place(geom, B), mat);
    add(S.cylinderX({ x0: lcx - lw / 2 + 140, x1: lcx + lw / 2 - 140, y: hinge[1] - 4, z: -d / 2 - 2, rad: 11 }), 'hinge');
    floor = { m: S.mul(B, S.translate(0, 0, -bt - 0.6)), w: lw, h: bd, r: 22, height: lh * 0.6, flat: true };
  }
  return { parts, floor };
}

// ---------------------------------------------------------------------------------------------
// The engine

let enginePromise = null;
function engine() {
  enginePromise ??= import(/* @vite-ignore */ ENGINE);
  return enginePromise;
}

function srgbColor(pc, hex, k = 1) {
  const m = String(hex).replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
  return new pc.Color(Math.min(1, (v[0] / 255) * k), Math.min(1, (v[1] / 255) * k), Math.min(1, (v[2] / 255) * k));
}

function materials(pc, finish, look) {
  const F = FINISH[finish] || FINISH.silver;
  const std = (o) => { const m = new pc.StandardMaterial(); m.useMetalness = true; Object.assign(m, o); m.update(); return m; };
  const metalHex = finish === 'silver' ? '#e3e5e8' : F.frame;
  return {
    metal: std({ diffuse: srgbColor(pc, metalHex), metalness: 1, gloss: 0.74 }),
    black: std({ diffuse: new pc.Color(0.012, 0.012, 0.014), metalness: 0, gloss: 0.94 }),
    keys: std({ diffuse: new pc.Color(0.035, 0.035, 0.04), metalness: 0, gloss: 0.52 }),
    well: std({ diffuse: new pc.Color(0.06, 0.06, 0.065), metalness: 0.3, gloss: 0.4 }),
    pad: std({ diffuse: srgbColor(pc, metalHex, 0.96), metalness: 0.2, gloss: 0.62 }),
    hinge: std({ diffuse: new pc.Color(0.12, 0.12, 0.13), metalness: 0.9, gloss: 0.6 }),
    lens: std({ diffuse: new pc.Color(0.01, 0.012, 0.02), metalness: 0, gloss: 0.97, clearCoat: 1, clearCoatGloss: 0.98 }),
    // frosted back glass in the finish's own colour
    backglass: std({ diffuse: srgbColor(pc, finish === 'silver' ? '#e2e3e6' : F.frame), metalness: 0, gloss: 0.46 }),
    look,
  };
}

function shaderMat(pc, name, frag, { blend = 'premul', depthWrite = false } = {}) {
  const m = new pc.ShaderMaterial({
    uniqueName: `mk-${name}`,
    vertexGLSL: VERT,
    fragmentGLSL: frag,
    attributes: { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL, aUv0: pc.SEMANTIC_TEXCOORD0 },
  });
  m.blendType = blend === 'none' ? pc.BLEND_NONE : pc.BLEND_PREMULTIPLIED;
  m.depthWrite = depthWrite;
  m.update();
  return m;
}

function envTexture(pc, device, L) {
  const w = 512, h = 256;
  const tex = new pc.Texture(device, {
    name: 'mk-studio', width: w, height: h, format: pc.PIXELFORMAT_RGBA32F, mipmaps: false,
    projection: pc.TEXTUREPROJECTION_EQUIRECT, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    minFilter: pc.FILTER_LINEAR, magFilter: pc.FILTER_LINEAR,
  });
  const data = tex.lock();
  const frames = boxFrames(L);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const th = ((c + 0.5) / w - 0.5) * 2 * Math.PI, ph = (0.5 - (r + 0.5) / h) * Math.PI;
      const col = envAt(L, [Math.cos(ph) * Math.sin(th), Math.sin(ph), Math.cos(ph) * Math.cos(th)], frames);
      const k = (r * w + c) * 4;
      data[k] = col[0]; data[k + 1] = col[1]; data[k + 2] = col[2]; data[k + 3] = 1;
    }
  }
  tex.unlock();
  return tex;
}

function envUniforms(mat, L) {
  const fr = boxFrames(L).slice(0, 6);
  const v3 = (get) => { const a = new Float32Array(18); fr.forEach((b, k) => a.set(get(b), k * 3)); return a; };
  const s4 = new Float32Array(24);
  fr.forEach((b, k) => s4.set([b.hw, b.hh, b.soft, b.i], k * 4));
  mat.setParameter('uSky', L.sky); mat.setParameter('uHorizon', L.horizon); mat.setParameter('uGround', L.ground); mat.setParameter('uFront', L.front); mat.setParameter('uBack', L.back);
  mat.setParameter('uBoxC[0]', v3((b) => b.c)); mat.setParameter('uBoxR[0]', v3((b) => b.r)); mat.setParameter('uBoxU[0]', v3((b) => b.u));
  mat.setParameter('uBoxS[0]', s4); mat.setParameter('uBoxCol[0]', v3((b) => b.col)); mat.setParameter('uBoxN', fr.length);
}

function meshOf(pc, device, g) {
  const m = new pc.Mesh(device);
  m.setPositions(new Float32Array(g.p));
  m.setNormals(new Float32Array(g.n));
  m.setUvs(0, new Float32Array(g.uv));
  m.setIndices(g.p.length / 3 > 65535 ? new Uint32Array(g.i) : new Uint16Array(g.i));
  m.update(pc.PRIMITIVE_TRIANGLES);
  return m;
}

/** One device's renderer: its own canvas, engine, studio and body. */
async function deviceRenderer(pc, dev, { W, H, eye, look, finish, ss = 2 }) {
  // drawn at ss times the frame and shown at frame size: every edge and highlight supersampled
  const canvas = document.createElement('canvas');
  canvas.className = 'mk-real';
  canvas.width = Math.round(W * ss); canvas.height = Math.round(H * ss);
  canvas.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none`;
  const app = new pc.Application(canvas, { graphicsDeviceOptions: { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' } });
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_FIXED, canvas.width, canvas.height);
  const gd = app.graphicsDevice;
  const L = LIGHTS[look] || LIGHTS.studio;
  const src = pc.EnvLighting.generateLightingSource(envTexture(pc, gd, L), { size: 256 });
  app.scene.envAtlas = pc.EnvLighting.generateAtlas(src, { size: 512 });
  app.scene.skyboxIntensity = 1;

  const cam = new pc.Entity('eye');
  cam.addComponent('camera', {
    clearColor: new pc.Color(0, 0, 0, 0), nearClip: 40, farClip: 30000, frustumCulling: false,
    layers: [pc.LAYERID_WORLD], toneMapping: pc.TONEMAP_NEUTRAL, gammaCorrection: pc.GAMMA_SRGB,
  });
  cam.setLocalPosition(0, 0, eye.P);
  // the page's own lens: focal length P, centre (cx, cy), off-centre like CSS perspective-origin
  const proj = projection(W, H, eye.P, eye.cx, eye.cy, 40, 30000);
  cam.camera.calculateProjection = (mat) => { mat.data.set(proj); };
  app.root.addChild(cam);

  const mats = materials(pc, finish, look);
  const glass = shaderMat(pc, 'glass', GLASS_FRAG);
  envUniforms(glass, L);
  glass.setParameter('uF0', 0.03); glass.setParameter('uGain', 1);
  const hole = shaderMat(pc, 'hole', HOLE_FRAG, { blend: 'none', depthWrite: true });
  const shadow = shaderMat(pc, 'shadow', SHADOW_FRAG);
  const all = { ...mats, glass, hole };

  const outer = new pc.Entity('pose');
  const inner = new pc.Entity('turn');
  outer.addChild(inner);
  app.root.addChild(outer);
  const { parts, floor } = deviceParts(dev);
  const byMat = new Map();
  for (const [g, name] of parts) { if (!byMat.has(name)) byMat.set(name, []); byMat.get(name).push(g); }
  const mis = [];
  for (const [name, gs] of byMat) mis.push(new pc.MeshInstance(meshOf(pc, gd, S.merge(...gs)), all[name]));
  if (floor) {
    const spread = floor.height * 0.16;
    const pad = 3 * spread;
    const q = S.place(S.panel({ w: floor.w + 2 * pad, h: floor.h + 2 * pad, r: 0.5 }), floor.m);
    const mi = new pc.MeshInstance(meshOf(pc, gd, q), shadow);
    mis.push(mi);
    shadow.setParameter('uRect', [0, 0, floor.w / 2, floor.h / 2]);
    shadow.setParameter('uShape', [floor.r, 5, spread, 0]);
    shadow.setParameter('uAmt', [look === 'dark' ? 0.6 : 0.5, look === 'dark' ? 0.28 : 0.2, 1, 0]);
  }
  inner.addComponent('render', { meshInstances: mis, castShadows: false, receiveShadows: false });
  app.autoRender = false;
  app.start();

  return {
    canvas, app, outer, inner, shadow,
    /** Poses the body from the screen's matrix and draws one frame. */
    draw(M, shadowAmt = 1) {
      const { c0, c1, c2, c3 } = modelColumns(M, eye.cx, eye.cy);
      const { U, s, V } = svd3(c0, c1, c2);
      outer.setLocalPosition(c3[0], c3[1], c3[2]);
      outer.setLocalRotation(quatOf(pc, U));
      outer.setLocalScale(s[0], s[1], s[2]);
      // the child turns by V^T: the transpose of V's columns
      inner.setLocalRotation(quatOf(pc, [[V[0][0], V[1][0], V[2][0]], [V[0][1], V[1][1], V[2][1]], [V[0][2], V[1][2], V[2][2]]]));
      shadow.setParameter('uAmt', [look === 'dark' ? 0.6 : 0.5, look === 'dark' ? 0.28 : 0.2, shadowAmt, 0]);
      app.update(0);
      app.render();
    },
  };
}

/** A rotation (three columns) as an engine quaternion. */
function quatOf(pc, cols) {
  const m = new pc.Mat4();
  const [x, y, z] = cols;
  m.data.set([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1]);
  return new pc.Quat().setFromMat4(m);
}

/** A pinhole like CSS perspective: focal length f in pixels, principal point (cx, cy), y down on the page. */
export function projection(W, H, f, cx, cy, near, far) {
  const r0 = [2 * f / W, 0, -(2 * cx / W - 1), 0];
  const r1 = [0, 2 * f / H, -(1 - 2 * cy / H), 0];
  const r2 = [0, 0, -(far + near) / (far - near), -2 * far * near / (far - near)];
  const r3 = [0, 0, -1, 0];
  // column-major
  return new Float32Array([r0[0], r1[0], r2[0], r3[0], r0[1], r1[1], r2[1], r3[1], r0[2], r1[2], r2[2], r3[2], r0[3], r1[3], r2[3], r3[3]]);
}

// ---------------------------------------------------------------------------------------------
// The layer: every group's devices moved into their own 3D contexts, drawn every frame

/**
 * realDevices({ groups, W, H, tl, look, finish }) gives every device (but a bare browser window) a
 * real body. Returns the number of devices it took, or throws when WebGL is not available.
 */
export async function realDevices({ groups, W, H, tl, look = 'studio', finish = 'silver', ss = null }) {
  const pc = await engine();
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw new Error('WebGL2 is not available');
  // supersampling: 2 x 2 on a graphics card, less when drawn in software
  const info = probe.getExtension('WEBGL_debug_renderer_info');
  const soft = /swiftshader|software|llvmpipe/i.test(String(probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER)));
  // every device is its own WebGL context (a page may hold 16) and a supersampled 1080p canvas is about
  // 100 MB of graphics memory: past four devices they draw at 1.5x, past twelve the rest stay HTML
  const wanted = groups.reduce((n, G) => n + (G.world ? Object.values(G.devices).filter((d) => d.geo && d.kind !== 'browser').length : 0), 0);
  const factor = ss ?? (soft || wanted > 4 ? 1.5 : 2);
  const MAX = 12;
  // every renderer first: if one cannot start, nothing on the page has moved yet
  const rigs = [];
  for (const G of groups) {
    if (!G.world) continue;
    const hs = getComputedStyle(G.host);
    const P = parseFloat(hs.perspective) || 2600;
    const [ox, oy] = hs.perspectiveOrigin.split(' ').map(parseFloat);
    const eye = { P, cx: Number.isFinite(ox) ? ox : W / 2, cy: Number.isFinite(oy) ? oy : H * 0.46 };
    for (const dev of Object.values(G.devices)) {
      if (!dev.geo || dev.kind === 'browser' || rigs.length >= MAX) continue;
      const r = await deviceRenderer(pc, dev, { W, H, eye, look, finish: dev.finish || finish, ss: factor });
      rigs.push({ G, dev, eye, r, host: null, world: null });
    }
  }
  for (const x of rigs) {
    const firstHud = x.G.layer.querySelector('.mk-hud');
    const host = document.createElement('div');
    host.className = 'mk-world-host mk-real-host';
    host.dataset.allowOverflow = '';
    const world = document.createElement('div');
    world.className = 'mk-world';
    host.appendChild(world);
    x.G.layer.insertBefore(host, firstHud);
    world.appendChild(x.dev.el);
    x.dev.el.classList.add('mk-real-on');
    x.G.layer.insertBefore(x.r.canvas, firstHud);
    x.host = host; x.world = world;
  }
  const draw = () => {
    const live = rigs.filter((x) => x.G.layer.style.opacity !== '0');
    for (const x of live) {
      x.world.style.transform = x.G.world.style.transform;
      x.world.style.filter = x.G.world.style.filter;
      x.world.style.opacity = x.G.world.style.opacity;
      x.M = screenMatrix(x.dev, x.G.world, W, H);
      x.depth = x.M.transformPoint(new DOMPoint(x.dev.native[0] / 2, x.dev.native[1] / 2, 0, 1)).z;
    }
    // the nearest device last: it covers the ones behind it
    const byGroup = new Map();
    for (const x of live) { if (!byGroup.has(x.G)) byGroup.set(x.G, []); byGroup.get(x.G).push(x); }
    for (const list of byGroup.values()) {
      list.sort((a, b) => a.depth - b.depth);
      list.forEach((x, i) => { x.host.style.zIndex = String(1 + 2 * i); x.r.canvas.style.zIndex = String(2 + 2 * i); });
    }
    for (const x of live) {
      const el = x.dev.el;
      x.r.canvas.style.opacity = el.style.opacity || '';
      // the device's blur is in its own pixels; on the page it is that times its size on screen
      const blur = /blur\(([\d.]+)px\)/.exec(el.style.filter || '');
      if (blur) {
        const A = x.M.transformPoint(new DOMPoint(1, 0, 0, 0));
        const onScreen = (Math.hypot(A.x, A.y, A.z) / x.dev.scale) * (x.eye.P / Math.max(1, x.eye.P - x.depth));
        x.r.canvas.style.filter = `blur(${(parseFloat(blur[1]) * onScreen).toFixed(2)}px)`;
      } else x.r.canvas.style.filter = '';
      const sh = x.dev.shadow?.style.opacity;
      x.r.draw(x.M, sh === '' || sh == null ? 1 : +sh);
    }
  };
  tl.onSeek(draw);
  return rigs.length;
}

// ---------------------------------------------------------------------------------------------
// Objects: a statement's named objects drawn as real 3D props where the kit has one (props.js)

/**
 * realObjects({ stage, tl, look, accent }) turns every object picture that has a prop into that prop in
 * 3D: a canvas in the picture's place, moving exactly as the picture would (it copies its animation each
 * frame), the prop turning slowly in the same studio light as the devices. One engine draws every prop
 * in turn, so a film never runs out of WebGL contexts. Returns how many objects it took.
 */
export async function realObjects({ stage, tl, look = 'studio', accent = '#3978f6', ss = 2 }) {
  const { propFor, MATERIALS, paint } = await import('./props.js');
  const found = [...stage.querySelectorAll('img.mk-object, .mk-paper')].map((el) => {
    // a desk's paper: the printed page, or the receipt for a till receipt
    if (el.classList.contains('mk-paper')) {
      const name = el.classList.contains('receipt') ? 'receipt' : 'page-facing-up';
      return { img: /** @type {HTMLElement} */ (el), name, prop: propFor(name), paper: true };
    }
    const m = /\/([a-z0-9-]+)\.(?:webp|svg)$/.exec(el.getAttribute('src') || '');
    return { img: /** @type {HTMLElement} */ (el), name: m ? m[1] : '', prop: m ? propFor(m[1]) : null, paper: false };
  }).filter((x) => x.prop);
  if (!found.length) return 0;
  const pc = await engine();
  const side = Math.ceil(Math.max(...found.map((x) => Math.max(parseFloat(x.img.style.width) || 200, parseFloat(x.img.style.height) || 200))) * ss);
  const glc = document.createElement('canvas');
  glc.width = glc.height = side;
  const app = new pc.Application(glc, { graphicsDeviceOptions: { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true } });
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_FIXED, side, side);
  const gd = app.graphicsDevice;
  const L = LIGHTS[look] || LIGHTS.studio;
  app.scene.envAtlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(envTexture(pc, gd, L), { size: 128 }), { size: 256 });
  const cam = new pc.Entity('eye');
  const fov = 22;
  cam.addComponent('camera', { clearColor: new pc.Color(0, 0, 0, 0), fov, nearClip: 0.05, farClip: 50, layers: [pc.LAYERID_WORLD], toneMapping: pc.TONEMAP_NEUTRAL, gammaCorrection: pc.GAMMA_SRGB, frustumCulling: false });
  app.root.addChild(cam);
  // seen a little from above, as a product on a table is
  const dist = 1.08 / Math.sin(((fov / 2) * Math.PI) / 180);
  const pitch = (16 * Math.PI) / 180;
  cam.setLocalPosition(0, Math.sin(pitch) * dist, Math.cos(pitch) * dist);
  cam.lookAt(0, 0, 0);

  const mats = new Map();
  const material = (name) => {
    if (mats.has(name)) return mats.get(name);
    const spec = MATERIALS[name] || MATERIALS.ceramic;
    const m = new pc.StandardMaterial();
    m.useMetalness = true;
    m.diffuse = srgbColor(pc, spec.color === 'accent' ? accent : spec.color);
    m.metalness = spec.metalness ?? 0;
    m.gloss = spec.gloss ?? 0.5;
    if (spec.clearCoat) { m.clearCoat = spec.clearCoat; m.clearCoatGloss = 0.92; }
    if (spec.opacity != null) { m.opacity = spec.opacity; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.opacityFadesSpecular = false; }
    if (spec.paint) {
      const c2 = document.createElement('canvas');
      c2.width = c2.height = 512;
      paint(spec.paint, c2.getContext('2d'), 512, 512, { accent });
      const tex = new pc.Texture(gd, { width: 512, height: 512, mipmaps: true, anisotropy: 8 });
      tex.setSource(c2);
      m.diffuseMap = tex;
      m.diffuse = new pc.Color(1, 1, 1);
    }
    m.update();
    mats.set(name, m);
    return m;
  };
  /** Texture coordinates by planar projection of x and y over the piece's own bounds. */
  const planarUv = (g) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < g.p.length; k += 3) { x0 = Math.min(x0, g.p[k]); x1 = Math.max(x1, g.p[k]); y0 = Math.min(y0, g.p[k + 1]); y1 = Math.max(y1, g.p[k + 1]); }
    const uv = [];
    // (a canvas uploads with its first row at v = 0: v runs from the top down)
    for (let k = 0; k < g.p.length; k += 3) uv.push((g.p[k] - x0) / (x1 - x0 || 1), (y1 - g.p[k + 1]) / (y1 - y0 || 1));
    return { ...g, uv };
  };
  const rigs = [];
  found.forEach((x, i) => {
    const parts = x.prop.parts(i);
    // centre the prop and scale it into a unit sphere
    const all = S.merge(...parts.map(([g]) => g));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < all.p.length; k += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], all.p[k + a]); hi[a] = Math.max(hi[a], all.p[k + a]); }
    const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2;
    const radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1;
    const root = new pc.Entity(x.name);
    const holder = new pc.Entity('centred');
    holder.setLocalScale(1 / radius, 1 / radius, 1 / radius);
    holder.setLocalPosition(-cx / radius, -cy / radius, -cz / radius);
    root.addChild(holder);
    const mis = parts.map(([g, name]) => new pc.MeshInstance(meshOf(pc, gd, MATERIALS[name]?.paint ? planarUv(g) : g), material(name)));
    holder.addComponent('render', { meshInstances: mis, castShadows: false, receiveShadows: false });
    root.enabled = false;
    app.root.addChild(root);
    // a page is framed to its own shape: its height (or width) just fills the paper's box
    const half = [(hi[0] - lo[0]) / 2 / radius, (hi[1] - lo[1]) / 2 / radius];
    // the canvas that stands in for the picture
    const w = parseFloat(x.img.style.width) || 200, h = parseFloat(x.img.style.height) || w;
    const c2 = document.createElement('canvas');
    c2.className = 'mk-object mk-object-3d';
    c2.width = Math.round(w * ss); c2.height = Math.round(h * ss);
    c2.style.cssText = x.img.style.cssText;
    // placed exactly where the picture or paper is (a paper's position comes from its class, not its style)
    c2.style.position = 'absolute';
    c2.style.transformOrigin = getComputedStyle(x.img).transformOrigin;
    c2.dataset.allowOverflow = '';
    x.img.after(c2);
    x.img.style.visibility = 'hidden';
    const r = (i * 0.618034) % 1;
    const pose = x.prop.pose || [0, 0];
    // a soft shadow under it, its size from the picture's: a white page on a white ground still reads
    const shadow = look === 'dark' ? '' : `drop-shadow(0 ${(h * 0.05).toFixed(1)}px ${(h * 0.07).toFixed(1)}px rgba(22, 26, 36, 0.2))`;
    const aspect = c2.width / c2.height;
    const tanH = Math.tan(((fov / 2) * Math.PI) / 180);
    const fitDist = x.paper ? Math.max(half[1] / (tanH * 0.94), half[0] / (tanH * aspect * 0.94)) : dist;
    rigs.push({ ...x, root, canvas: c2, ctx: c2.getContext('2d'), pose, flat: !!x.prop.flat, shadow: x.paper ? '' : shadow, yaw0: (r - 0.5) * 30, spin: (i % 2 ? -1 : 1) * (14 + r * 10), tilt: (r - 0.5) * 10, phase: r * 6.28, aspect, fitDist });
  });
  app.autoRender = false;
  app.start();
  const draw = (t) => {
    for (const x of rigs) {
      const layer = /** @type {HTMLElement | null} */ (x.img.closest('.mk-scene'));
      if (layer && layer.style.opacity === '0') continue;
      x.canvas.style.transform = x.img.style.transform;
      x.canvas.style.opacity = x.img.style.opacity;
      x.canvas.style.filter = [x.shadow, x.img.style.filter && x.img.style.filter !== 'none' ? x.img.style.filter : ''].filter(Boolean).join(' ') || 'none';
      if (x.img.style.opacity === '0') continue;
      for (const y of rigs) y.root.enabled = y === x;
      // a slow turn by time alone, so any frame draws the same on its own; flat things sway, so they
      // are never seen edge-on (paper only breathes: a sheet on a desk does not swing)
      const amp = x.paper ? 7 : 22;
      const yaw = x.flat ? x.yaw0 * (x.paper ? 0.3 : 1) + amp * Math.sin(0.9 * t + x.phase) : x.yaw0 + x.spin * t;
      x.root.setLocalEulerAngles(x.pose[0] * (x.paper ? 0.5 : 1) + x.tilt, x.pose[1] + yaw, 0);
      // the camera's own window matches the canvas's shape, at the distance that fits the prop to it
      const vw = x.aspect >= 1 ? 1 : x.aspect, vh = x.aspect >= 1 ? 1 / x.aspect : 1;
      cam.camera.rect = new pc.Vec4(0, 0, vw, vh);
      cam.camera.aspectRatioMode = pc.ASPECT_MANUAL;
      cam.camera.aspectRatio = x.aspect;
      cam.setLocalPosition(0, Math.sin(pitch) * x.fitDist, Math.cos(pitch) * x.fitDist);
      cam.lookAt(0, 0, 0);
      app.update(0);
      app.render();
      x.ctx.clearRect(0, 0, x.canvas.width, x.canvas.height);
      const sw = side * vw, sh = side * vh;
      x.ctx.drawImage(glc, 0, side - sh, sw, sh, 0, 0, x.canvas.width, x.canvas.height);
    }
  };
  tl.onSeek(draw);
  return rigs.length;
}

// ---------------------------------------------------------------------------------------------
// Sets: a place built from code behind the devices (a shop counter, a café table, a desk)

/**
 * realSet({ groups, W, H, tl, look, kind, card, cardCanvas, accent }) builds the set (sets.js) under every
 * group's devices, in the same camera and light: its floor at the devices' feet, its scale from the first
 * device's real size, the counter card (printed by code) on it when the film has one. Returns how many
 * groups got a set.
 */
export async function realSet({ groups, W, H, tl, look = 'studio', kind = 'counter', card = null, cardCanvas = null, accent = '#3978f6', ss = null }) {
  const { setParts, DEVICE_MM } = await import('./sets.js');
  const { MATERIALS, paint } = await import('./props.js');
  const pc = await engine();
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL2 is not available');
  const factor = ss ?? 1.5;
  let made = 0;
  for (const G of groups) {
    if (!G.world) continue;
    const devs = Object.values(G.devices).filter((d) => d.geo);
    if (!devs.length) continue;
    // the floor at the devices' feet (world pixels, y down); the scale from a real device's width
    const floorCss = Math.max(...devs.map((d) => (parseFloat(d.el.style.top) || 0) + d.size[1] / 2));
    const d0 = devs.find((d) => d.kind === 'phone') || devs[0];
    const mm = d0.size[0] / (DEVICE_MM[d0.kind] || 71.5);
    const spots = devs.map((d) => ({ kind: d.kind, x: parseFloat(d.el.style.left) || 0, z: d.spot?.z || 0 }));
    const { parts } = setParts(kind, { floor: -floorCss, W, H, mm, spots, card, at: G.set?.stand || null });
    const hs = getComputedStyle(G.host);
    const P = parseFloat(hs.perspective) || 2600;
    const [ox, oy] = hs.perspectiveOrigin.split(' ').map(parseFloat);
    const eye = { P, cx: Number.isFinite(ox) ? ox : W / 2, cy: Number.isFinite(oy) ? oy : H * 0.46 };
    const canvas = document.createElement('canvas');
    canvas.className = 'mk-real mk-set';
    canvas.width = Math.round(W * factor); canvas.height = Math.round(H * factor);
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;pointer-events:none;z-index:0`;
    const app = new pc.Application(canvas, { graphicsDeviceOptions: { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true } });
    app.setCanvasFillMode(pc.FILLMODE_NONE);
    app.setCanvasResolution(pc.RESOLUTION_FIXED, canvas.width, canvas.height);
    const gd = app.graphicsDevice;
    const L = LIGHTS[look] || LIGHTS.studio;
    app.scene.envAtlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(envTexture(pc, gd, L), { size: 256 }), { size: 512 });
    const cam = new pc.Entity('eye');
    cam.addComponent('camera', { clearColor: new pc.Color(0, 0, 0, 0), nearClip: 40, farClip: 30000, frustumCulling: false, layers: [pc.LAYERID_WORLD], toneMapping: pc.TONEMAP_NEUTRAL, gammaCorrection: pc.GAMMA_SRGB });
    cam.setLocalPosition(0, 0, eye.P);
    const proj = projection(W, H, eye.P, eye.cx, eye.cy, 40, 30000);
    cam.camera.calculateProjection = (mat) => { mat.data.set(proj); };
    app.root.addChild(cam);
    const mats = new Map();
    const material = (name) => {
      if (mats.has(name)) return mats.get(name);
      const spec = MATERIALS[name] || MATERIALS.ceramic;
      const m = new pc.StandardMaterial();
      m.useMetalness = true;
      m.diffuse = srgbColor(pc, spec.color === 'accent' ? accent : spec.color);
      m.metalness = spec.metalness ?? 0;
      m.gloss = spec.gloss ?? 0.5;
      if (spec.clearCoat) { m.clearCoat = spec.clearCoat; m.clearCoatGloss = 0.92; }
      if (spec.opacity != null) { m.opacity = spec.opacity; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.opacityFadesSpecular = false; }
      let src = null;
      if (spec.card) src = cardCanvas;
      else if (spec.paint) { src = document.createElement('canvas'); src.width = src.height = 1024; paint(spec.paint, src.getContext('2d'), 1024, 1024, { accent }); }
      if (src) {
        const tex = new pc.Texture(gd, { width: src.width, height: src.height, mipmaps: true, anisotropy: 8, addressU: spec.tile ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE, addressV: spec.tile ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE });
        tex.setSource(src);
        m.diffuseMap = tex;
        m.diffuse = new pc.Color(1, 1, 1);
      }
      m.update();
      mats.set(name, m);
      return m;
    };
    const outer = new pc.Entity('pose');
    const inner = new pc.Entity('turn');
    outer.addChild(inner);
    app.root.addChild(outer);
    const byMat = new Map();
    for (const [g, name] of parts) { if (!byMat.has(name)) byMat.set(name, []); byMat.get(name).push(g); }
    const mis = [];
    for (const [name, gs] of byMat) {
      let geom = S.merge(...gs);
      const spec = MATERIALS[name] || {};
      // a wood grain repeats at its own scale in world pixels
      if (spec.tile) geom = { ...geom, uv: geom.uv.map((v) => v / spec.tile) };
      if (name === 'card' && !cardCanvas) continue;
      mis.push(new pc.MeshInstance(meshOf(pc, gd, geom), material(name)));
    }
    inner.addComponent('render', { meshInstances: mis, castShadows: false, receiveShadows: false });
    app.autoRender = false;
    app.start();
    G.layer.insertBefore(canvas, G.layer.firstChild);
    tl.onSeek(() => {
      if (G.layer.style.opacity === '0') return;
      const M = new DOMMatrix();
      M.translateSelf(W / 2, H / 2);
      M.multiplySelf(cssMatrix(G.world));
      const { c0, c1, c2, c3 } = modelColumns(M, eye.cx, eye.cy);
      const { U, s, V } = svd3(c0, c1, c2);
      outer.setLocalPosition(c3[0], c3[1], c3[2]);
      outer.setLocalRotation(quatOf(pc, U));
      outer.setLocalScale(s[0], s[1], s[2]);
      inner.setLocalRotation(quatOf(pc, [[V[0][0], V[1][0], V[2][0]], [V[0][1], V[1][1], V[2][1]], [V[0][2], V[1][2], V[2][2]]]));
      app.update(0);
      app.render();
    });
    made++;
  }
  return made;
}
