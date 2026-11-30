import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describeScenes, LOOKS, plan, sayLines, SCENES, SIZES, validate, VOICE_LEAD } from '../src/film/plan.js';
import { findSpec, formatMake, prepare, readSpec, engineOf } from '../src/film/make.js';
import { createFilm, guideText } from '../src/cli/create.js';

const SPEC = () => ({
  brand: { name: 'Orbit', tagline: 'Every review, answered.' },
  scenes: [
    { scene: 'hook', text: 'Reviews pile up *faster than you can answer.*', say: 'Reviews pile up.' },
    { scene: 'problem', lines: ['Five apps.', 'Forty tabs.'], seconds: 5 },
    { scene: 'feature', text: 'Reply in one tap.', visual: 'flow' },
    { scene: 'finale', text: 'One inbox.', say: ['One inbox.', 'Orbit.'] },
  ],
});

test('a film description is checked in plain words', () => {
  assert.deepEqual(validate(SPEC()), []);
  assert.match(validate({ scenes: [] }).join(' '), /brand\.name/);
  assert.match(validate({ brand: { name: 'A' }, scenes: [{ scene: 'nope' }] }).join(' '), /use one of hook/);
  assert.match(validate({ brand: { name: 'A' }, scenes: [{ scene: 'hook' }] }).join(' '), /needs "text"/);
  assert.match(validate({ brand: { name: 'A' }, scenes: [{ scene: 'problem', lines: ['a', 'b', 'c', 'd'] }] }).join(' '), /up to 3/);
  assert.match(validate({ brand: { name: 'A', accent: 'blue' }, size: '3:2', look: 'neon', scenes: [{ scene: 'feature', text: 'x', visual: 'pie', seconds: 0.5 }] }).join(' '), /size.*look.*accent.*visual.*seconds/s);
  assert.ok(Object.keys(SCENES).every((s) => describeScenes().includes(s)));
  // a camera move by name, checked like everything else
  const withCam = SPEC(); withCam.scenes[0].camera = 'slow-orbit'; withCam.scenes[2].camera = [{ move: 'dolly-in', seconds: 2 }, { move: 'orbit', angle: 20 }];
  assert.deepEqual(validate(withCam), []);
  withCam.scenes[0].camera = 'wobble-zoom';
  assert.match(validate(withCam).join(' '), /No camera move/);
  assert.match(describeScenes(), /dolly-in/);
  assert.ok(SIZES['9:16'][1] === 1920 && LOOKS.midnight.accent);
});

test('the plan follows the voice: scenes fit their lines, a finale waits for the logo', () => {
  const spec = SPEC();
  const silent = plan(spec);
  assert.equal(silent.scenes.length, 4);
  assert.equal(silent.scenes[1].dur, 5);
  assert.equal(silent.scenes[0].dur, SCENES.hook.seconds);
  assert.equal(silent.duration, +silent.scenes.reduce((a, s) => a + s.dur, 0).toFixed(3));
  assert.deepEqual(silent.cuts, silent.scenes.slice(1).map((s) => s.start));
  assert.deepEqual(sayLines(spec), [['Reviews pile up.'], [], [], ['One inbox.', 'Orbit.']]);

  const w = (text) => text.split(' ').map((x, i) => ({ w: x, t: i * 0.4, d: 0.3 }));
  const voice = [[{ seconds: 7.2, words: w('Reviews pile up.') }], [], [], [{ seconds: 1.4, words: w('One inbox.') }, { seconds: 1.1, words: w('Orbit.') }]];
  const p = plan(spec, voice);
  assert.ok(p.scenes[0].dur >= 7.2 + VOICE_LEAD, 'a scene grows to fit its voice');
  assert.equal(p.scenes[0].voice[0].at, VOICE_LEAD);
  const fin = p.scenes[3];
  assert.ok(fin.beats.logo > fin.beats.fold && fin.beats.fold >= fin.voice[0].at + fin.voice[0].seconds, 'the screens fold after the first line');
  assert.ok(fin.voice[1].at >= fin.beats.logo, 'the brand line lands on the logo');
  assert.ok(fin.dur >= fin.voice[1].at + fin.voice[1].seconds);
  // a fixed length shorter than its voice is reported, not silently broken
  spec.scenes[0].seconds = 3;
  assert.match(plan(spec, voice).notes.join(' '), /Scene 1 .* voice needs/);
});

test('a described film folder: found, read, prepared without a voice', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-film-'));
  try {
    assert.throws(() => findSpec(dir), /no film\.json/);
    const r = createFilm(path.join(dir, 'shop'), { install: false });
    assert.equal(r.template, 'film');
    const specFile = findSpec(r.dir);
    assert.equal(path.basename(specFile), 'film.json');
    const spec = readSpec(specFile);
    assert.deepEqual(engineOf(spec).validate(spec), []);
    fs.writeFileSync(specFile, JSON.stringify({ ...spec, voice: false }));
    const pre = await prepare(specFile);
    assert.equal(pre.lines.length, 0);
    assert.ok(pre.plan.duration > 10);
    assert.match(fs.readFileSync(pre.page, 'utf8'), /runWebFilm\(\)/);
    fs.writeFileSync(specFile, '{ not json');
    assert.throws(() => readSpec(specFile), /not valid JSON/);
    fs.writeFileSync(specFile, JSON.stringify({ scenes: [{ scene: 'hook' }] }));
    assert.throws(() => readSpec(specFile), /needs fixing/);
    const pkg = JSON.parse(fs.readFileSync(path.join(r.dir, 'package.json'), 'utf8'));
    assert.equal(pkg.scripts.make, 'motion-kit make film');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the guides: a short default, the long one and the API card on request', () => {
  const short = guideText();
  assert.ok(short.length < 12500, `the default guide stays short (${short.length} characters)`);
  assert.match(short, /film\.json/);
  assert.match(guideText('custom'), /Hand-written films/);
  assert.match(guideText('api'), /defineScene/);
  assert.ok(guideText('api').length < 13000);
  assert.throws(() => guideText('nope'), /No guide/);
  assert.match(formatMake({ ok: true, film: 'a.mp4', seconds: 12, size: '16:9', took: '40 s', scenes: ['hook 0.0-4.5'], voice: 'none', check: 'passed' }), /Done: a\.mp4/);
});
