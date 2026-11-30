// The described-film engine's pure parts: the timeline, figures, descriptions and timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { timeline, parseEase } from '../src/web/runtime.js';
import { parseFigure, figureAt, contrast, inkOn, formatLike, tokens, toHsl, fontFaces, STYLES } from '../src/web/look.js';
import { validate, plan, recipeOf, direct, advise } from '../src/web/plan.js';
import { monotoneTangents, curveAt } from '../src/web/ui.js';

const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test('a timeline is a pure function of time, in any seek order', () => {
  const o = { x: 0, k: 0 };
  const tl = timeline();
  tl.to(o, { x: 100, duration: 1, ease: 'linear' }, 1);
  tl.to(o, { x: 50, duration: 1, ease: 'linear' }, 3);
  const at = (t) => { tl.seek(t); return o.x; };
  close(at(0.5), 0);
  close(at(1.5), 50);
  close(at(2.5), 100);
  close(at(3.5), 75); // the second tween starts from where the first left it
  close(at(9), 50);
  close(at(1.5), 50); // back in time gives the same answer
  close(tl.duration(), 4);
});

test('a from tween shows its start value until it begins', () => {
  const o = { y: 0 };
  const tl = timeline();
  tl.from(o, { y: 40, duration: 1, ease: 'linear' }, 2);
  tl.seek(0); close(o.y, 40);
  tl.seek(2.5); close(o.y, 20);
  tl.seek(5); close(o.y, 0);
});

test('stagger, positions and labels', () => {
  const a = { v: 0 }, b = { v: 0 }, c = { v: 0 };
  const tl = timeline();
  tl.to([a, b, c], { v: 1, duration: 1, ease: 'linear', stagger: 0.5 }, 0);
  tl.seek(1); close(a.v, 1); close(b.v, 0.5); close(c.v, 0);
  tl.addLabel('end', '>');
  const d = { v: 0 };
  tl.to(d, { v: 1, duration: 1, ease: 'linear' }, 'end+=1');
  tl.seek(2.5); close(d.v, 0); // the group ends at 2 s, so end+=1 starts at 3 s
  tl.seek(3.5); close(d.v, 0.5);
});

test('eases start at 0 and end at 1', () => {
  for (const n of ['power3.out', 'expo.inOut', 'back.out(1.6)', 'elastic.out(1, 0.4)', 'bounce.out', 'sine.in', 'spring(0.2)', 'cubic-bezier(0.2,0,0,1)', 'smooth', 'steps(4)']) {
    const e = parseEase(n);
    close(e(0), 0, 1e-3); close(e(1), 1, 1e-3);
  }
  assert.throws(() => parseEase('wobbly'), /Unknown ease/);
});

test('the timeline knows when nothing changes and how fast things move', () => {
  const o = { x: 0 };
  const tl = timeline();
  tl.to(o, { x: 300, duration: 1, ease: 'linear' }, 1);
  assert.equal(tl.changes(0.2, 0.5), false);
  assert.equal(tl.changes(0.9, 1.1), true);
  assert.equal(tl.changes(2.5, 3), false);
  tl.live(2.6, 2.8);
  assert.equal(tl.changes(2.5, 3), true);
});

test('figures count up and land on exactly the text given', () => {
  const f = parseFigure('₹2,48,500');
  assert.equal(f.grouping, 'indian');
  assert.equal(figureAt(f, 1), '₹2,48,500');
  assert.equal(figureAt(f, 0.5), '₹1,24,250');
  assert.equal(figureAt(parseFigure('$1,200,000'), 0.5), '$600,000');
  assert.equal(figureAt(parseFigure('38%'), 0.5), '19%');
  assert.equal(figureAt(parseFigure('4.2x'), 1), '4.2x');
  for (const s of ['Thu, 11:15 am', '10:30', 'INV-1043', '2 taps', '10 Dec']) assert.equal(parseFigure(s), null, s);
});

test('text on a brand colour is white unless it cannot be read', () => {
  assert.equal(inkOn('#3978F6'), '#ffffff');
  assert.equal(inkOn('#FFD60A'), '#111111');
  assert.ok(contrast('#ffffff', '#000000') > 20);
});

test('a description is checked in plain words, with the fix', () => {
  assert.deepEqual(validate({ brand: { name: 'Clario' }, scenes: [{ scene: 'statement', text: 'Hi' }] }), []);
  const bad = validate({ brand: { name: 'Clario' }, look: 'studoi', scenes: [{ scene: 'flw', steps: [] }] });
  assert.ok(bad.some((x) => /did you mean "studio"/.test(x)));
  assert.ok(bad.some((x) => /did you mean "flow"/.test(x)));
  const missing = validate({ brand: { name: 'X' }, app: { screens: {} }, scenes: [{ scene: 'flow', steps: [{ tap: 'Go', then: 'nowhere' }] }] });
  assert.ok(missing.some((x) => /"nowhere" is not in app.screens/.test(x)));
  assert.equal(recipeOf({ scene: 'finale' }), 'endcard');
});

test('fixed lengths keep a storyboard to the second', () => {
  const P = plan({ brand: { name: 'C' }, scenes: [{ scene: 'statement', text: 'a', seconds: 2 }, { scene: 'reveal', seconds: 2 }, { scene: 'endcard', seconds: 2 }] });
  assert.deepEqual(P.scenes.map((s) => [s.start, s.dur]), [[0, 2], [2, 2], [4, 2]]);
  assert.equal(P.duration, 6);
});

test('a fromTo property given only at the start is set when the tween starts', () => {
  const o = { a: 0, x: 0 };
  const tl = timeline();
  tl.set(o, { a: 0 }, 0);
  tl.fromTo(o, { a: 1, x: 10 }, { x: 0, duration: 1, ease: 'linear' }, 2);
  tl.seek(1); close(o.a, 0);
  tl.seek(2.5); close(o.a, 1); close(o.x, 5);
});

test('film.json has a schema, and the sample and an agent-written film pass it', async () => {
  const fs = await import('node:fs');
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const schema = JSON.parse(fs.readFileSync(new URL('../src/web/film.schema.json', import.meta.url), 'utf8'));
  const check = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  const sample = JSON.parse(fs.readFileSync(new URL('../examples/film/film.json', import.meta.url), 'utf8'));
  assert.ok(check(sample), JSON.stringify(check.errors?.slice(0, 3)));
  assert.equal(check({ ...sample, scnes: [] }), false);
  assert.deepEqual(validate(sample), []);
  assert.ok(validate({ ...sample, scnes: [] }).some((x) => /"scnes" is not a film.json field.*"scenes"/.test(x)));
});

test('a value is written like the figures beside it: lakh groups after the rupee sign', () => {
  const like = parseFigure('₹2,48,500');
  assert.equal(formatLike(53500, like), '₹53,500');
  assert.equal(formatLike(248500, like), '₹2,48,500');
  assert.equal(formatLike(1250000, parseFigure('$1,200')), '$1,250,000');
  assert.equal(formatLike(42, null), '42');
});

test('a dot placed with curveAt sits on the drawn curve at every point', () => {
  const pts = [[0, 80], [50, 60], [100, 65], [150, 20], [200, 25]];
  const t = monotoneTangents(pts);
  for (const [x, y] of pts) close(curveAt(pts, t, x), y, 1e-9);
  // between points it stays inside the two neighbours (no overshoot)
  const mid = curveAt(pts, t, 125);
  assert.ok(mid <= 65 && mid >= 20);
});

test('styles: the toon palette is the complement of the brand colour; a style brings its own face', () => {
  const T = tokens('studio', { accent: '#3978F6' }, null, 'toon');
  const [h] = toHsl('#3978F6'), [h2, , l2] = toHsl(T.accent2), [, , lb] = toHsl(T.bg);
  close((((h2 - h) % 360) + 360) % 360, 180, 2);
  assert.ok(lb > 0.9 && l2 > 0.45 && l2 < 0.7, 'a pale ground, a strong body colour');
  assert.equal(tokens('paper', { font: 'inter' }, null, 'sketch').font, 'MK Kalam');
  assert.equal(tokens('studio', { font: 'jakarta' }).font, 'MK Jakarta');
  assert.deepEqual(Object.keys(STYLES), ['clean', 'toon', 'sketch', 'cinematic']);
  assert.deepEqual(validate({ brand: { name: 'X' }, style: 'toon', scenes: [{ scene: 'endcard' }] }), []);
  assert.match(validate({ brand: { name: 'X' }, style: 'cartoon', scenes: [{ scene: 'endcard' }] }).join(), /"style": "cartoon" is not a style/);
  const css = fontFaces('/f/');
  assert.match(css, /MK Kalam'[^}]*kalam-bold\.woff2[^}]*font-weight:700/);
  assert.match(css, /kalam-deva\.woff2/);
});

test('make stops on screens that read as wireframes and on a flow that skips its own moment', () => {
  const film = (screens, steps) => ({ brand: { name: 'X' }, app: { screens }, scenes: [{ scene: 'flow', steps }] });
  const dash = { on: 'desktop', stats: [['Revenue', '₹10']], chart: { values: [1, 2] } };
  assert.equal(direct(film({ dash }, ['dash'])).length, 1);
  const withList = { ...dash, list: { rows: [['A', 'a', '₹1', 'Paid'], ['B', 'b', '₹2', 'Paid'], ['C', 'c', '₹3', 'Pending']] } };
  assert.equal(direct(film({ dash: withList }, ['dash'])).length, 0);
  const home = { on: 'phone', hero: ['Total', '₹10'], button: 'Pay', list: { rows: [['A']] } };
  const done = { on: 'phone', success: { title: 'Paid' } };
  assert.match(direct(film({ home, done }, ['home', { tap: 'Pay', then: 'done' }])).join(), /one tap goes straight to the result/);
  assert.equal(direct(film({ home, form: { on: 'phone', form: [['A', 'b']], button: 'Send' }, done }, ['home', { tap: 'Pay', then: 'form' }, { tap: 'Send', then: 'done' }])).length, 0);
  assert.ok(advise(film({ dash: withList }, ['dash'])).some((a) => /subtitle/.test(a)));
});
