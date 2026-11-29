import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { countFrames, filmLength, must } from '../src/render/ffmpeg.js';
import { muxSound } from '../src/audio/mix.js';

test('a soundtrack never cuts the last frames of a joined film', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-sound-'));
  try {
    const part = (i) => path.join(dir, `p${i}.mp4`);
    for (const i of [0, 1, 2]) {
      await must(['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=1', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', part(i)]);
    }
    const list = path.join(dir, 'list.txt');
    fs.writeFileSync(list, [0, 1, 2].map((i) => `file '${part(i).replace(/\\/g, '/')}'`).join('\n'));
    const film = path.join(dir, 'film.mp4');
    await must(['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'copy', '-t', '3.000', film]);
    assert.deepEqual(await filmLength(film), { frames: 90, fps: 30, seconds: 3 });
    // a sound shorter than the picture: the picture keeps every frame
    const tone = path.join(dir, 'tone.wav');
    await must(['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2.9', '-ar', '48000', tone]);
    const out = path.join(dir, 'out.mp4');
    await muxSound(film, tone, out);
    assert.equal(await countFrames(out), 90);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
