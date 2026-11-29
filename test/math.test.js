import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { v3, quat, mat4, project, bezier, catmullRom, bspline, byLength, curveLength, tangent, makeNoise, euler, rk4, bake, makeVerlet, clothGrid, sdf, fft, spectrum, onsets, tempo } from '../src/math/index.js';
import { blurCircle, compileCamera, fovOfLens, lensOfFov, MOVES } from '../src/camera/camera.js';

const near = (a, b, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b} (±${eps})`);
const nearV = (a, b, eps = 1e-9, msg = '') => a.forEach((x, i) => near(x, b[i], eps, `${msg}[${i}]`));

test('vectors, quaternions and matrices agree with each other', () => {
  nearV(v3.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  nearV(v3.norm([0, 0, 0]), [0, 0, 0]); // never NaN
  // a quarter turn about y takes +x to -z (right-handed)
  const q = quat.fromAxisAngle([0, 1, 0], Math.PI / 2);
  nearV(quat.rotate(q, [1, 0, 0]), [0, 0, -1], 1e-12);
  // the matrix of a quaternion rotates the same way, for an arbitrary rotation
  const r = quat.norm(quat.mul(quat.fromEuler(0.3, -1.1, 2.0), quat.fromAxisAngle(v3.norm([1, 2, 3]), 0.77)));
  const p = [0.4, -1.3, 2.2];
  nearV(mat4.dir(mat4.fromQuat(r), p), quat.rotate(r, p), 1e-12, 'matrix vs quaternion');
  near(v3.len(quat.rotate(r, p)), v3.len(p), 1e-12, 'a rotation keeps length');
  // composing: a*b applies b first
  const a = quat.fromAxisAngle([1, 0, 0], 0.5), b = quat.fromAxisAngle([0, 0, 1], 1.2);
  nearV(quat.rotate(quat.mul(a, b), p), quat.rotate(a, quat.rotate(b, p)), 1e-12);
  nearV(quat.rotate(quat.mul(r, quat.conj(r)), p), p, 1e-12, 'q q* is the identity');
  // slerp: ends, constant angular speed, and the short way round
  const s0 = quat.identity(), s1 = quat.fromAxisAngle([0, 1, 0], 2.0);
  nearV(quat.slerp(s0, s1, 0), s0, 1e-12); nearV(quat.slerp(s0, s1, 1), s1, 1e-12);
  nearV(quat.slerp(s0, s1, 0.25), quat.fromAxisAngle([0, 1, 0], 0.5), 1e-12, 'a quarter of the angle at a quarter of the way');
  nearV(quat.rotate(quat.slerp(s0, [-s1[0], -s1[1], -s1[2], -s1[3]], 0.5), [1, 0, 0]), quat.rotate(quat.fromAxisAngle([0, 1, 0], 1.0), [1, 0, 0]), 1e-12, 'q and -q are the same rotation');
  // fromBasis is the inverse of fromQuat, in every branch
  for (const e of [[0.1, 0.2, 0.3], [3.0, 0.1, 0.1], [0.1, 3.0, 0.1], [0.1, 0.1, 3.0]]) {
    const qq = quat.fromEuler(...e), m = mat4.fromQuat(qq), back = quat.fromBasis([m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]);
    nearV(quat.rotate(back, p), quat.rotate(qq, p), 1e-12, 'fromBasis');
  }
  // a camera looks down its own -z, and lookAt puts the target on the axis
  const eye = [3, 2, 5], target = [0, 1, 0];
  const c = mat4.point(mat4.lookAt(eye, target), target);
  near(c[0], 0, 1e-12); near(c[1], 0, 1e-12); near(c[2], -v3.dist(eye, target), 1e-12);
  nearV(mat4.point(mat4.mul(mat4.invertRigid(mat4.lookAt(eye, target)), mat4.lookAt(eye, target)), p), p, 1e-12, 'a rigid inverse undoes it');
  // projection: the target lands in the middle of the frame; a point to the right lands right of it
  const cam = { eye, target, fovY: 0.5, aspect: 16 / 9 };
  const mid = project(target, cam, 1920, 1080);
  near(mid[0], 960, 1e-9); near(mid[1], 540, 1e-9); assert.equal(mid[3], true);
  const rightward = v3.add(target, v3.norm(v3.cross(v3.sub(target, eye), [0, 1, 0])));
  assert.ok(project(rightward, cam, 1920, 1080)[0] > 960);
});

test('curves: ends, tangents, and constant speed along their length', () => {
  const pts = [[0, 0, 0], [1, 2, 0], [3, 2, 1], [4, 0, 0]];
  const bz = bezier(pts);
  nearV(bz(0), pts[0]); nearV(bz(1), pts[3]);
  nearV(bz.derivative(0), v3.scale(v3.sub(pts[1], pts[0]), 3), 1e-12, 'a cubic leaves along its first control leg');
  // the derivative matches a finite difference
  const h = 1e-6;
  nearV(bz.derivative(0.37), v3.scale(v3.sub(bz(0.37 + h), bz(0.37 - h)), 1 / (2 * h)), 1e-5);
  // Catmull-Rom passes through every point; a B-spline starts and ends on the end points
  const cr = catmullRom(pts);
  pts.forEach((p, i) => nearV(cr(i / (pts.length - 1)), p, 1e-9, 'through point'));
  const bs = bspline(pts);
  nearV(bs(0), pts[0], 1e-12); nearV(bs(1), pts[3], 1e-12);
  // a closed spline returns to its start
  const loop = catmullRom(pts, { closed: true });
  nearV(loop(0), loop(1), 1e-9);
  // by length: equal steps of the parameter are equal distances (the raw curve is far from that)
  const even = byLength(cr);
  near(even.total, curveLength(cr, 4000), 2e-3);
  const steps = Array.from({ length: 20 }, (_, i) => v3.dist(even(i / 20), even((i + 1) / 20)));
  const raw = Array.from({ length: 20 }, (_, i) => v3.dist(cr(i / 20), cr((i + 1) / 20)));
  const spread = (a) => (Math.max(...a) - Math.min(...a)) / (a.reduce((x, y) => x + y, 0) / a.length);
  assert.ok(spread(steps) < 0.02, `constant speed within 2% (got ${spread(steps).toFixed(4)})`);
  assert.ok(spread(raw) > 0.2, 'the raw parameter is uneven, so the test means something');
  near(v3.len(tangent(cr, 0.5)), 1, 1e-9);
  // a straight line has length equal to the distance
  near(curveLength(bezier([[0, 0, 0], [3, 4, 0]])), 5, 1e-9);
});

test('noise: bounded, repeatable, smooth, and seeded', () => {
  const n = makeNoise(7), m = makeNoise(7), o = makeNoise(8);
  let lo = 9, hi = -9, sum = 0, c = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (i * 0.137) % 31, y = (i * 0.291) % 17, z = (i * 0.071) % 11;
    for (const v of [n.perlin3(x, y, z), n.simplex2(x, y)]) { lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; c++; }
    assert.equal(n.perlin3(x, y, z), m.perlin3(x, y, z)); // the same seed, the same field
  }
  assert.ok(lo >= -1.0001 && hi <= 1.0001, `range ${lo}..${hi}`);
  assert.ok(lo < -0.5 && hi > 0.5, 'it uses its range');
  assert.ok(Math.abs(sum / c) < 0.05, 'centred on zero');
  assert.notEqual(n.perlin3(1.3, 2.7, 0.4), o.perlin3(1.3, 2.7, 0.4));
  near(n.perlin3(3, 5, 7), 0, 1e-12, 'gradient noise is zero on the lattice');
  // continuity: a small step makes a small change
  assert.ok(Math.abs(n.perlin3(1.3, 2.7, 0.4) - n.perlin3(1.3001, 2.7, 0.4)) < 1e-3);
  assert.ok(Math.abs(n.simplex2(1.3, 2.7) - n.simplex2(1.3001, 2.7)) < 1e-2);
  // Worley: nearest is never further than second nearest, and at most a cell diagonal away
  const [d1, d2] = n.worley2(4.2, 9.9);
  assert.ok(d1 >= 0 && d1 <= d2 && d1 < 1.5);
  // fbm stays in range; curl noise has no divergence
  const f = n.fbm(n.perlin3, [0.7, 1.9, 3.3], { octaves: 6 });
  assert.ok(Math.abs(f) <= 1);
  const e = 1e-3, div = (n.curl2(2 + e, 3)[0] - n.curl2(2 - e, 3)[0]) / (2 * e) + (n.curl2(2, 3 + e)[1] - n.curl2(2, 3 - e)[1]) / (2 * e);
  assert.ok(Math.abs(div) < 1e-3, `divergence ${div}`);
  assert.ok(Number.isFinite(n.warp2(0.3, 0.8)));
});

test('integrators: RK4 is fourth order, Euler gains energy, a baked simulation reads back exactly', () => {
  // a harmonic oscillator x'' = -x: state [x, v], exact solution cos(t), -sin(t)
  const f = (t, y) => [y[1], -y[0]];
  const run = (step, dt) => { let y = [1, 0]; const N = Math.round(1 / dt); for (let i = 0; i < N; i++) y = step(f, i * dt, y, dt); return y; };
  const err = (y) => Math.hypot(y[0] - Math.cos(1), y[1] + Math.sin(1));
  const e1 = err(run(rk4, 0.1)), e2 = err(run(rk4, 0.05));
  assert.ok(e1 < 1e-6, `RK4 at dt 0.1 is accurate to 1e-6 (got ${e1.toExponential(2)})`);
  const order = Math.log2(e1 / e2);
  assert.ok(order > 3.7 && order < 4.3, `halving the step cuts the error 16 times (order ${order.toFixed(2)})`);
  const eu = run(euler, 0.1);
  assert.ok(Math.hypot(eu[0], eu[1]) > 1.04, 'Euler spirals outward: energy grows');
  assert.ok(err(eu) > 1e4 * e1, 'and is far less accurate at the same step');
  // bake, then read at any time in any order
  const sim = bake((y, t, dt) => rk4(f, t, y, dt), [1, 0], { duration: 3, dt: 1 / 240, keep: 4 });
  for (const t of [2.5, 0.0, 1.234, 3.0, 0.7]) near(sim(t)[0], Math.cos(t), 1e-4, `baked x(${t})`);
  assert.deepEqual(Array.from(sim(1.5)), Array.from(sim(1.5)));
  near(sim(99)[0], Math.cos(3), 1e-4, 'clamped past the end');
});

test('cloth: a pinned sheet hangs, keeps its links, stays above the floor, and is repeatable', () => {
  const g = clothGrid(8, 8, { size: 1.4, origin: [-0.7, 1, 0] });
  const pinned = [g.id(0, 0), g.id(7, 0)];
  const make = () => makeVerlet({ ...g, pinned, floor: -1.2, force: (i, p, t) => [Math.sin(t * 2 + p[1] * 3) * 2, 0, Math.cos(t * 1.3) * 3] });
  const w = make(), cloth = w.bake({ duration: 3 });
  const s = cloth(3);
  // pins did not move
  for (const i of pinned) nearV([s[i * 3], s[i * 3 + 1], s[i * 3 + 2]], g.points[i], 1e-12, 'pin');
  // every link is within 12% of its rest length (cloth barely stretches)
  let worst = 0;
  g.links.forEach(([a, b], l) => { const d = Math.hypot(s[a * 3] - s[b * 3], s[a * 3 + 1] - s[b * 3 + 1], s[a * 3 + 2] - s[b * 3 + 2]); worst = Math.max(worst, Math.abs(d - w.rest[l]) / w.rest[l]); });
  assert.ok(worst < 0.12, `worst stretch ${(worst * 100).toFixed(1)}%`);
  // it fell and moved out of its plane, but not through the floor
  const low = Math.min(...Array.from({ length: w.n }, (_, i) => s[i * 3 + 1]));
  assert.ok(low >= -1.2 - 1e-9 && low < 0.2, `lowest point ${low}`);
  assert.ok(Array.from({ length: w.n }, (_, i) => Math.abs(s[i * 3 + 2])).some((z) => z > 0.02), 'the wind moved it');
  assert.ok(s.every(Number.isFinite));
  // the same film every time
  assert.deepEqual(Array.from(make().bake({ duration: 3 })(1.7)), Array.from(cloth(1.7)));
});

test('signed distance fields: exact shapes, smooth unions, normals and ray marching', () => {
  near(sdf.sphere([3, 4, 0], 1), 4, 1e-12);
  near(sdf.sphere([0, 0, 0], 1), -1, 1e-12);
  near(sdf.box([2, 0, 0], [1, 1, 1]), 1, 1e-12);
  near(sdf.box([2, 2, 0], [1, 1, 1]), Math.SQRT2, 1e-12, 'distance to an edge');
  near(sdf.box([0, 0, 0], [1, 2, 3]), -1, 1e-12, 'inside: minus the distance to the nearest face');
  near(sdf.torus([2, 0, 0], 2, 0.5), -0.5, 1e-12);
  near(sdf.capsule([0, 3, 0], [-1, 0, 0], [1, 0, 0], 0.5), 2.5, 1e-12);
  // the smooth union never exceeds the union, blends in between, and is the union when far apart
  const a = 0.3, b = 0.4;
  assert.ok(sdf.smoothUnion(a, b, 0.5) < Math.min(a, b));
  near(sdf.smoothUnion(a, 5, 0.5), a, 1e-12);
  // normal of a sphere points away from its centre
  const f = (p) => sdf.sphere(p, 1);
  nearV(sdf.normal(f, [0, 0, 1]), [0, 0, 1], 1e-6);
  // a ray from z = 5 toward the origin hits the unit sphere at distance 4; a ray that misses returns -1
  near(sdf.march(f, [0, 0, 5], [0, 0, -1]), 4, 1e-3);
  assert.equal(sdf.march(f, [0, 3, 5], [0, 0, -1]), -1);
  // two blobs melted together: the ray hits the bridge between them, which neither sphere alone reaches
  const blob = (p) => sdf.smoothUnion(sdf.sphere([p[0] - 0.9, p[1], p[2]], 0.6), sdf.sphere([p[0] + 0.9, p[1], p[2]], 0.6), 1.6);
  assert.ok(sdf.march(blob, [0, 0, 5], [0, 0, -1]) > 0, 'the smooth union bridges the gap');
  assert.equal(sdf.march((p) => Math.min(sdf.sphere([p[0] - 0.9, p[1], p[2]], 0.6), sdf.sphere([p[0] + 0.9, p[1], p[2]], 0.6)), [0, 0, 5], [0, 0, -1]), -1);
});

test('signals: the transform inverts, finds a tone, onsets and tempo', () => {
  const n = 1024, rate = 8000;
  const re = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / rate) + 0.5 * Math.sin((2 * Math.PI * 1250 * i) / rate));
  const orig = Float64Array.from(re), im = new Float64Array(n);
  fft(re, im); fft(re, im, true);
  for (let i = 0; i < n; i += 37) near(re[i], orig[i], 1e-10, 'inverse transform');
  const sp = spectrum(orig);
  const peak = sp.indexOf(Math.max(...sp));
  near((peak * rate) / n, 440, rate / n, 'the loudest bin is the 440 Hz tone');
  assert.throws(() => fft(new Float64Array(1000), new Float64Array(1000)), /power of two/);
  // clicks every half second: onsets land on them, and the tempo is 120
  const sr = 11025, sig = new Float64Array(sr * 8);
  for (let b = 0; b < 16; b++) for (let i = 0; i < 400; i++) sig[Math.round(b * 0.5 * sr) + i] += Math.sin(i * 0.9) * Math.exp(-i / 60);
  const on = onsets(sig, sr);
  assert.ok(on.length >= 13 && on.length <= 18, `${on.length} onsets for 16 clicks`);
  assert.ok(on.slice(0, 5).every((t, i) => Math.abs(t - (i + 1) * 0.5) < 0.06), `onsets near the clicks: ${on.slice(0, 6).map((t) => t.toFixed(2))}`);
  const tp = tempo(sig, sr);
  assert.ok(Math.abs(tp.bpm - 120) < 3, `tempo ${tp.bpm}`);
});

test('camera: words become exact paths', () => {
  const base = { position: [0, 0, 7], target: [0, 0, 0], fov: 26 };
  // an orbit keeps its distance and sweeps the angle it was asked for
  const orbit = compileCamera({ move: 'orbit', angle: 90, ease: 'linear' }, { duration: 4, base });
  for (const t of [0, 1, 2.5, 4]) near(v3.len(orbit(t).position), 7, 1e-9, `orbit radius at ${t}`);
  nearV(orbit(4).position, [7, 0, 0], 1e-9, 'a quarter turn');
  nearV(orbit(2).position, [7 * Math.SQRT1_2, 0, 7 * Math.SQRT1_2], 1e-9);
  // a dolly moves along the view line; out is further away
  const din = compileCamera('dolly-in', { duration: 3, base });
  near(din(3).position[2], 7 * (1 - 0.24), 1e-9);
  assert.ok(compileCamera('dolly-out', { duration: 3, base })(3).position[2] > 7);
  near(din(0).position[2], 7, 1e-9);
  // eased: slow at both ends
  assert.ok(Math.abs(din(0.1).position[2] - 7) < Math.abs(din(1.6).position[2] - din(1.5).position[2]) * 2);
  // a truck moves camera and target together; a parallax move keeps the target
  const truck = compileCamera('truck-right', { duration: 2, base })(2);
  near(truck.position[0], 0.8, 1e-9); near(truck.target[0], 0.8, 1e-9);
  const par = compileCamera('parallax', { duration: 2, base })(2);
  near(par.target[0], 0, 1e-9); assert.ok(par.position[0] > 0.5);
  // crane, pan and tilt
  near(compileCamera('crane-up', { duration: 2, base })(2).position[1], 1.1, 1e-9);
  const pan = compileCamera({ move: 'pan', angle: 90, ease: 'linear' }, { duration: 2, base })(2);
  nearV(pan.position, base.position, 1e-9); nearV(pan.target, [7, 0, 7], 1e-9, 'panning right turns the view to +x');
  assert.ok(compileCamera('tilt-up', { duration: 2, base })(2).target[1] > 0.5);
  // moves in sequence: each starts where the last ended, with no jump
  const seq = compileCamera([{ move: 'dolly-in', seconds: 2 }, { move: 'orbit', angle: 30, seconds: 3 }], { base });
  assert.equal(seq.duration, 5);
  nearV(seq(2 - 1e-7).position, seq(2 + 1e-7).position, 1e-5, 'continuous at the join');
  near(v3.len(seq(5).position), 7 * 0.76, 1e-9, 'the orbit keeps the dollied distance');
  // handheld: it moves, a little, and identically on every run
  const hh = compileCamera('handheld', { duration: 5, base, seed: 3 });
  const drift = v3.dist(hh(1.3).position, base.position);
  assert.ok(drift > 1e-4 && drift < 0.15, `handheld drift ${drift}`);
  assert.deepEqual(hh(2.2), compileCamera('handheld', { duration: 5, base, seed: 3 })(2.2));
  assert.notDeepEqual(hh(2.2).position, compileCamera('handheld', { duration: 5, base, seed: 4 })(2.2).position);
  // lenses: 50 mm on full frame is about 27 degrees tall; the two conversions invert
  near(fovOfLens(50), 26.99, 0.01);
  near(lensOfFov(fovOfLens(35)), 35, 1e-9);
  const macro = compileCamera('macro', { duration: 2, base })(2);
  near(macro.fov, fovOfLens(85), 1e-9); assert.equal(macro.fstop, 2);
  // depth of field: sharp at the focus distance, blurrier further from it, and less so stopped down
  near(blurCircle(50, 2, 2000, 2000), 0, 1e-12);
  assert.ok(blurCircle(50, 2, 2000, 4000) > blurCircle(50, 2, 2000, 2500));
  assert.ok(blurCircle(50, 8, 2000, 4000) < blurCircle(50, 2, 2000, 4000));
  // a moving target is followed; an unknown move is refused in plain words
  const follow = compileCamera({ move: 'hold', target: 'ball' }, { duration: 4, base, targets: { ball: (t) => [t, 0, 0] } });
  assert.ok(follow(3).target[0] > 2.5 && follow(3).target[0] < 3, 'trails a little behind');
  assert.throws(() => compileCamera('wobble-zoom', { base }), /No camera move/);
  assert.ok(Object.keys(MOVES).length >= 20);
});
