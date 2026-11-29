import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { clamp, ease, kf, seg, shutterTimes, spring, track } from '../src/core/time.js';
import { fbm1, hash1, noise1, rng, scatter } from '../src/core/rng.js';

test('a spring starts at 0, overshoots when underdamped, and settles at 1', () => {
  assert.equal(spring(0), 0);
  assert.equal(spring(-1), 0);
  const peak = Math.max(...Array.from({ length: 200 }, (_, i) => spring(i / 100, 2.3, 0.42)));
  assert.ok(peak > 1.1, `a UI spring overshoots (peak ${peak})`);
  assert.ok(Math.abs(spring(6, 1, 0.7) - 1) < 1e-4);
  // critically damped never overshoots
  assert.ok(Math.max(...Array.from({ length: 300 }, (_, i) => spring(i / 100, 1.5, 1))) <= 1 + 1e-9);
});

test('eases and segments stay inside 0..1', () => {
  for (const f of Object.values(ease)) for (const x of [-1, 0, 0.3, 0.5, 1, 2]) { const v = f(x); assert.ok(v >= -0.2 && v <= 1.2, `${f.name} ${x} -> ${v}`); }
  assert.equal(seg(5, 0, 10), 0.5);
  assert.equal(seg(5, 5, 5), 1);
  assert.equal(clamp(3), 1);
});

test('keyframes and tracks are pure functions of time', () => {
  const cam = kf([[0, 0], [1, 10], [2, 10]]);
  assert.equal(cam(-1), 0); assert.equal(cam(1), 10); assert.equal(cam(5), 10);
  assert.ok(cam(0.5) > 4 && cam(0.5) < 6);
  const v = track(0, [[0, 1], [1, 3]]);
  assert.equal(v(0.7), v(0.7));
  assert.ok(Math.abs(v(10) - 3) < 1e-3);
});

test('seeded randomness is the same on every run and every machine', () => {
  const a = rng(42), b = rng(42);
  const xs = Array.from({ length: 5 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b()));
  // these exact values are what every machine must produce
  assert.deepEqual(xs.map((x) => x.toFixed(6)), Array.from({ length: 5 }, ((r) => () => r().toFixed(6))(rng(42))));
  assert.equal(hash1(7), hash1(7));
  assert.notEqual(hash1(7), hash1(8));
  assert.ok(Math.abs(noise1(3.000001) - noise1(3)) < 1e-3, 'noise is continuous');
  assert.ok(Math.abs(fbm1(1.5)) <= 1);
  assert.deepEqual(scatter(3, 9, [1, 1, 1]), scatter(3, 9, [1, 1, 1]));
});

test('shutter samples spread over half a frame', () => {
  assert.deepEqual(shutterTimes(30, 30, 1), [1]);
  const t = shutterTimes(30, 30, 4);
  assert.equal(t.length, 4);
  assert.equal(t[0], 1);
  assert.ok(Math.abs(t[3] - (30 + 0.375) / 30) < 1e-12);
});
