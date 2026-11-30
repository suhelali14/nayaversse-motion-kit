// The 3D devices' maths and the figure checks: geometry by formula, the pose solve, the lens, the
// studio light, and the arithmetic that keeps a film's numbers true.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/web/shapes.js';
import { svd3, eigenSym3, projection, envAt, boxFrames, LIGHTS } from '../src/web/real.js';
import { parseFigure, indianGroups, checkFigures, weekdayOf, datesIn } from '../src/web/figures.js';
import { direct } from '../src/web/plan.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('a rounded outline has four corners of seg + 1 points, outward normals', () => {
  const o = S.outline(200, 100, 20, 6);
  assert.equal(o.length, 4 * 7);
  for (const [x, y, nx, ny] of o) {
    close(Math.hypot(nx, ny), 1);
    // the normal points away from the centre
    assert.ok(x * nx + y * ny > 0);
  }
});

test('a slab is closed: its band normals face out, its caps face front and back', () => {
  const g = S.slab({ w: 100, h: 200, r: 30, d: 20, f: 5, seg: 4, fseg: 3 });
  assert.equal(g.p.length % 3, 0);
  assert.equal(g.i.length % 3, 0);
  assert.ok(Math.max(...g.i) < g.p.length / 3);
  // every triangle's winding agrees with its vertices' normals (faces point out)
  let agree = 0, total = 0;
  for (let k = 0; k < g.i.length; k += 3) {
    const [a, b, c] = [g.i[k], g.i[k + 1], g.i[k + 2]].map((j) => [g.p[3 * j], g.p[3 * j + 1], g.p[3 * j + 2]]);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(...n) < 1e-9) continue;
    const j = g.i[k];
    const vn = [g.n[3 * j], g.n[3 * j + 1], g.n[3 * j + 2]];
    total++;
    if (n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2] > 0) agree++;
  }
  assert.ok(agree / total > 0.98, `${agree}/${total} triangles face out`);
});

test('placing with a mirror flips the winding back', () => {
  const g = S.panel({ w: 10, h: 10, r: 2, seg: 2 });
  const m = S.place(g, S.scale(-1, 1, 1));
  assert.notDeepEqual(m.i.slice(0, 3), g.i.slice(0, 3));
});

test('a keyboard is 14.5 keys wide and 5.55 rows tall', () => {
  const kb = S.keyboard({ u: 10, gap: 1, rise: 1 });
  close(kb.size[0], 145);
  close(kb.size[1], 55.5);
});

test('eigen decomposition and SVD rebuild the matrix with proper rotations', () => {
  const { values, vectors: V } = eigenSym3([4, 1, 0.5, 1, 3, 0.2, 0.5, 0.2, 2]);
  // A v = lambda v for each column
  const A = [4, 1, 0.5, 1, 3, 0.2, 0.5, 0.2, 2];
  for (let j = 0; j < 3; j++) {
    const v = [V[j], V[3 + j], V[6 + j]];
    for (let r = 0; r < 3; r++) close(A[3 * r] * v[0] + A[3 * r + 1] * v[1] + A[3 * r + 2] * v[2], values[j] * v[r], 1e-9);
  }
  const c0 = [0.9, 0.1, -0.3], c1 = [0.05, 1.1, 0.2], c2 = [0.28, -0.15, 0.95];
  const { U, s, V: W } = svd3(c0, c1, c2);
  const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  close(det(...U), 1, 1e-9);
  close(det(...W), 1, 1e-9);
  // L = U diag(s) V^T, column by column
  const L = [c0, c1, c2];
  for (let j = 0; j < 3; j++) for (let r = 0; r < 3; r++) {
    let v = 0;
    for (let k = 0; k < 3; k++) v += U[k][r] * s[k] * W[k][j];
    close(v, L[j][r], 1e-9);
  }
});

test('the lens projects like CSS perspective, off-centre included', () => {
  const W = 1920, H = 1080, f = 2600, cx = 960, cy = 0.46 * 1080;
  const P = projection(W, H, f, cx, cy, 40, 30000);
  // a point 300 px right and 120 px up of the eye's axis, 2600 + 400 in front of the camera
  const X = 300, Y = 120, Z = -(f + 400);
  const clip = [0, 1, 2, 3].map((r) => P[r] * X + P[4 + r] * Y + P[8 + r] * Z + P[12 + r]);
  const u = ((clip[0] / clip[3]) + 1) / 2 * W, v = (1 - (clip[1] / clip[3])) / 2 * H;
  // CSS: u = cx + X f / depth, v = cy - Y f / depth
  // the matrix is single precision (as the GPU reads it): a thousandth of a pixel
  close(u, cx + (X * f) / (f + 400), 1e-3);
  close(v, cy - (Y * f) / (f + 400), 1e-3);
});

test('the studio is bright behind the product, dark toward the lens, lit where a box is', () => {
  const L = LIGHTS.studio;
  const behind = envAt(L, [0, 0.1, -1]), toward = envAt(L, [0, 0, 1]);
  assert.ok(behind[0] > 0.8, `behind ${behind[0]}`);
  assert.ok(toward[0] < 0.6, `toward ${toward[0]}`);
  const [key] = boxFrames(L);
  assert.ok(envAt(L, key.c)[0] > L.boxes[0].i, 'the key box adds its light');
  for (const b of boxFrames(L)) { close(Math.hypot(...b.r), 1, 1e-9); close(b.r[0] * b.c[0] + b.r[1] * b.c[1] + b.r[2] * b.c[2], 0, 1e-9); }
});

test('figures: rupees, Indian grouping, weekdays', () => {
  assert.equal(parseFigure('₹2,48,500').value, 248500);
  assert.equal(parseFigure('₹2,48,500').indian, true);
  assert.equal(parseFigure('₹248,500').indian, false);
  assert.equal(parseFigure('₹1.2 L').value, 120000);
  assert.equal(parseFigure('Invoices'), null);
  assert.equal(indianGroups(248500), '2,48,500');
  assert.equal(indianGroups(12345678), '1,23,45,678');
  assert.equal(weekdayOf(2026, 10, 30), 1); // Monday, 30 November 2026
  assert.equal(datesIn('Monday, 30 November · due 7 Dec 2026').length, 2);
});

const film = () => ({
  app: {
    user: 'Mehta Textiles',
    screens: {
      dash: { on: 'desktop', subtitle: 'Monday, 30 November', nav: ['Overview', 'Invoices'],
        stats: [['Total Revenue', '₹2,48,500', 'Last 6 months'], ['Pending Payments', '₹32,000', '4 invoices']],
        chart: { title: 'Revenue', values: [31200, 38400, 36100, 44800, 47300, 50700] },
        list: { rows: [['Rao Traders', 'INV-0134 · 28 Nov', '₹12,000', 'Pending'], ['Shah & Sons', 'INV-0133 · 27 Nov', '₹8,500', 'Pending'], ['Kulkarni Stores', 'INV-0132 · 25 Nov', '₹21,000', 'Paid'], ['Patel Interiors', 'INV-0131 · 24 Nov', '₹7,500', 'Pending'], ['Iyer Foods', 'INV-0130 · 22 Nov', '₹4,000', 'Pending']] } },
      home: { on: 'phone', hero: ['Pending Payments', '₹32,000'] },
      new: { on: 'phone', form: [['Customer', 'Nair Hardware'], ['Amount', '₹18,500'], ['Due', '7 Dec 2026']], total: ['Total', '₹18,500'] },
      done: { on: 'phone', success: { title: 'Payment received', value: '₹18,500' } },
    },
  },
  scenes: [{ scene: 'flow', text: ['Create an invoice in *one tap.*', 'Paid, and on the books.'], steps: ['home', { tap: 'Create', then: 'new' }, { tap: 'Send', then: 'done' }] }],
});

test('figure checks pass a consistent film and name the fix for each broken figure', () => {
  assert.deepEqual(checkFigures(film()), []);
  const bad = film();
  bad.app.screens.dash.stats[1][1] = '₹35,000';
  bad.app.screens.dash.subtitle = 'Tuesday, 30 November';
  bad.app.screens.dash.stats[0][1] = '₹2,50,000';
  bad.app.screens.done.success.value = '₹19,000';
  const out = checkFigures(bad).join('\n');
  assert.match(out, /₹32,000/);            // the pending rows' true sum
  assert.match(out, /Monday/);             // the true weekday
  assert.match(out, /₹2,48,500/);          // the chart's sum
  assert.match(out, /₹19,000/);            // the result that disagrees with the form
  assert.match(out, /reads ₹35,000/);      // one label, two figures
});

test('a line that repeats its own screen is a stop', () => {
  const f = film();
  f.scenes[0].text = ['Create an invoice in *one tap.*', 'Payment *received.*'];
  assert.match(direct(f).join('\n'), /repeats the words screen "done"/);
});

test('every prop is valid geometry with outward faces and known materials', async () => {
  const { PROPS, MATERIALS, propFor } = await import('../src/web/props.js');
  for (const [name, prop] of Object.entries(PROPS)) {
    const parts = prop.parts(0);
    assert.ok(parts.length > 0, name);
    for (const [g, mat] of parts) {
      assert.ok(MATERIALS[mat], `${name}: material ${mat}`);
      assert.equal(g.p.length, g.n.length, `${name}: a normal per point`);
      assert.ok(g.i.length > 0 && g.i.length % 3 === 0, `${name}: triangles`);
      assert.ok(Math.max(...g.i) < g.p.length / 3, `${name}: indices in range`);
      for (let k = 0; k < g.n.length; k += 3) close(Math.hypot(g.n[k], g.n[k + 1], g.n[k + 2]), 1, 1e-3);
    }
  }
  assert.equal(propFor('chart-increasing'), PROPS['bar-chart']);
  assert.equal(propFor('rocket'), null);
});

test('a close-up kept inside a screen never shows past its edge and tightens only as much as it must', async () => {
  const { keepInside } = await import('../src/web/scenes.js');
  const W = 1920, H = 1080, screen = { cx: 0, cy: 0, w: 1000, h: 640 };
  for (const f of [{ scale: 1, x: 0, y: 0 }, { scale: 2.5, x: 900, y: -700 }, { scale: 3, x: 0, y: 0 }]) {
    const k = keepInside(f, screen, W, H);
    const half = [W / (2 * k.scale), H / (2 * k.scale)], c = [-k.x / k.scale, -k.y / k.scale];
    assert.ok(c[0] - half[0] >= -screen.w / 2 - 1e-6 && c[0] + half[0] <= screen.w / 2 + 1e-6, 'inside across');
    assert.ok(c[1] - half[1] >= -screen.h / 2 - 1e-6 && c[1] + half[1] <= screen.h / 2 + 1e-6, 'inside down');
    assert.ok(k.scale >= f.scale - 1e-9, 'never wider than asked');
  }
  // a frame already inside stays exactly as it was
  const inside = keepInside({ scale: 3, x: 0, y: 0 }, screen, W, H);
  assert.deepEqual(inside, { scale: 3, x: 0, y: 0 });
});

test('sets are valid geometry, and the counter card stands clear of the phone', async () => {
  const { setParts, layoutSet, cardStand } = await import('../src/web/sets.js');
  const { MATERIALS } = await import('../src/web/props.js');
  for (const kind of ['counter', 'table', 'desk']) {
    const { parts } = setParts(kind, { floor: -400, W: 1920, H: 1080, mm: 5.8, spots: [{ kind: 'phone', x: 0, z: 0 }], card: { title: 'Glow Salon' } });
    assert.ok(parts.length > 1, kind);
    for (const [g, mat] of parts) {
      assert.ok(MATERIALS[mat], `${kind}: material ${mat}`);
      assert.ok(g.i.length % 3 === 0 && Math.max(...g.i) < g.p.length / 3, `${kind}: triangles`);
    }
  }
  // the card's printed face is mapped edge to edge, v from its top edge down
  const face = cardStand().find(([, m]) => m === 'qrface')[0];
  const us = face.uv.filter((_, i) => i % 2 === 0), vs = face.uv.filter((_, i) => i % 2 === 1);
  close(Math.min(...us), 0, 1e-6); close(Math.max(...us), 1, 1e-6); close(Math.min(...vs), 0, 1e-6); close(Math.max(...vs), 1, 1e-6);
  // a phone 416 px wide on a 0.43 H floor: the card is beside it, not touching it
  const phone = { kind: 'phone', size: [416, 864], el: { style: { left: '0', top: '-0.5' } }, spot: { z: 0 } };
  const L = layoutSet([phone]);
  assert.ok(L.stand.x - L.stand.w / 2 > phone.size[0] / 2, 'clear of the phone');
  close(L.floorCss, 432 - 0.5, 1e-6);
});
