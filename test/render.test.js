import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { autoWorkers, planChunks, workerBytes } from '../src/render/render.js';
import { COLOR_FILTER, shutterFilter, videoArgs } from '../src/render/ffmpeg.js';
import { estimate, tierFor } from '../src/doctor/doctor.js';
import { parseVtt, plainText, wordsFromChars, wordsFromCues } from '../src/audio/tts.js';

const GB = 1024 ** 3;

test('chunks group frames by shutter samples and stay short', () => {
  const samples = [1, 1, 1, 4, 4, 1, ...Array(130).fill(1)];
  const c = planChunks(samples, 0, 6, 60);
  assert.deepEqual(c.slice(0, 3), [{ a: 0, b: 3, n: 1 }, { a: 3, b: 5, n: 4 }, { a: 5, b: 65, n: 1 }]);
  assert.equal(c.at(-1).b, samples.length);
  assert.ok(c.every((x) => x.b - x.a <= 60));
  // the preset's limit caps the samples
  assert.ok(planChunks([6, 6], 10, 1).every((x) => x.n === 1 && x.a >= 10));
});

test('workers fit in free memory and never exceed the cores', () => {
  assert.equal(autoWorkers({ width: 1080, height: 1920, scale: 2, free: 2 * GB, cpus: 8 }), 1);
  assert.equal(autoWorkers({ width: 1920, height: 1080, scale: 1, free: 64 * GB, cpus: 4 }), 3);
  assert.equal(autoWorkers({ width: 1920, height: 1080, scale: 1, free: 64 * GB, cpus: 32 }), 4);
  assert.ok(workerBytes(1920, 1080, 2) > workerBytes(1920, 1080, 1));
  // a machine under 7.5 GB in all gets one worker, however much is free
  assert.equal(autoWorkers({ width: 1920, height: 1080, scale: 0.5, free: 5 * GB, total: 6 * GB, cpus: 8 }), 1);
});

test('video is tagged BT.709 and motion blur averages the samples', () => {
  assert.match(COLOR_FILTER, /out_color_matrix=bt709/);
  assert.match(COLOR_FILTER, /^scale=w=trunc\(iw\/2\)\*2:h=trunc\(ih\/2\)\*2:/, 'odd sizes are made even');
  assert.equal(shutterFilter(1, 30), COLOR_FILTER);
  assert.match(shutterFilter(4, 30), /^tmix=frames=4,select='eq\(mod\(n\\,4\)\\,3\)',setpts=N\/\(30\*TB\)/);
  assert.ok(videoArgs({}).includes('bt709'));
  assert.ok(videoArgs({ hw: 'h264_nvenc' }).includes('h264_nvenc'));
});

test('tiers follow the machine', () => {
  const gpu = (vramGB) => [{ name: 'GPU', vramGB, vendor: 'nvidia' }];
  assert.equal(tierFor({ ramGB: 4, cores: 4, gpus: [] }).tier, 'lite');
  assert.equal(tierFor({ ramGB: 8, cores: 8, gpus: [] }).tier, 'standard');
  assert.equal(tierFor({ ramGB: 16, cores: 12, gpus: gpu(8) }).tier, 'creator'); // an RTX 4060 laptop
  assert.equal(tierFor({ ramGB: 16, cores: 12, gpus: gpu(6) }).tier, 'creator'); // an RTX 3050 6 GB
  assert.equal(tierFor({ ramGB: 16, cores: 12, gpus: gpu(4) }).tier, 'standard'); // a 4 GB card
  assert.equal(tierFor({ ramGB: 64, cores: 24, gpus: gpu(24) }).tier, 'studio');
  assert.equal(tierFor({ ramGB: 16, cores: 8, gpus: [{ name: 'Intel UHD', vramGB: null, vendor: 'intel' }] }).tier, 'standard');
});

test('estimates grow with pixels and shrink with workers', () => {
  const one = estimate({ secPerFrame1080: 0.5, seconds: 30, workers: 1 });
  const two = estimate({ secPerFrame1080: 0.5, seconds: 30, workers: 2 });
  assert.ok(one.draft < one.standard && one.standard < one.master);
  assert.ok(Math.abs(two.standard - one.standard / 2) < 0.2);
});

test('word times from subtitles and from character alignment', () => {
  const cues = parseVtt('WEBVTT\n\n00:00:00.100 --> 00:00:01.100\nhello there\n\n00:00:01.500 --> 00:00:02.000\nfriend\n');
  assert.equal(cues.length, 2);
  const w = wordsFromCues(cues);
  assert.deepEqual(w.map((x) => x.w), ['hello', 'there', 'friend']);
  assert.equal(w[0].t, 0.1);
  assert.equal(w[2].t, 1.5);
  const c = wordsFromChars({ characters: [...'hi you'], character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4, 0.5], character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6] });
  assert.deepEqual(c.map((x) => [x.w, x.t]), [['hi', 0], ['you', 0.3]]);
  assert.equal(plainText('[softly] Hello *there*  [sighs]'), 'Hello there');
});
