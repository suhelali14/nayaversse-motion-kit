// motion-kit transcribe: word times for captions, from the clip's own sound, on this machine.
//
// Optional: it needs Python with faster-whisper (pip install faster-whisper). The words land in a
// JSON file ([{ w, t, d }]) that the page's captions read; you can also write or correct that file
// by hand. Captions must be the words actually said: read the file once and fix what was misheard
// (names, numbers) before rendering.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { must } from '../render/ffmpeg.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** A Python that has faster-whisper: MOTION_KIT_PYTHON, then python, python3, py -3. */
export function whisperPython() {
  const tries = [process.env.MOTION_KIT_PYTHON && [process.env.MOTION_KIT_PYTHON], ['python'], ['python3'], ['py', '-3']].filter(Boolean);
  for (const [cmd, ...pre] of tries) {
    const r = spawnSync(cmd, [...pre, '-c', 'import faster_whisper, numpy'], { windowsHide: true, stdio: 'ignore', timeout: 30_000 });
    if (r.status === 0) return [cmd, ...pre];
  }
  return null;
}

/**
 * transcribe(input, { out, model, lang, prompt }) -> { file, words, device, lang }
 *   input: any audio or video file; model: tiny|base|small (default)|medium|large-v3-turbo
 *   lang: 'en', 'hi', ... (default: detect); prompt: a sentence in the style of the speech
 *   (names, Hinglish spelling) that steers spelling
 */
export async function transcribe(input, { out = null, model = 'small', lang = null, prompt = null } = {}) {
  const src = path.resolve(input);
  if (!fs.existsSync(src)) throw new Error(`There is no file at ${src}.`);
  const py = whisperPython();
  if (!py) {
    throw new Error('Captions need a speech-to-text model on this machine: install Python, then run "pip install faster-whisper". '
      + 'Or write the words yourself in a words.json file: [{ "w": "Hello", "t": 0.5, "d": 0.3 }, ...].');
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-stt-'));
  try {
    const wav = path.join(tmp, 'a.wav');
    await must(['-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
    const file = path.resolve(out || src.replace(/\.[^.\\/]+$/, '') + '.words.json');
    const job = path.join(tmp, 'job.json');
    fs.writeFileSync(job, JSON.stringify({ wav, out: file, model, lang, prompt }));
    const [cmd, ...pre] = py;
    const r = spawnSync(cmd, [...pre, path.join(HERE, 'whisper_words.py'), job], { windowsHide: true, encoding: 'utf8', timeout: 60 * 60_000, maxBuffer: 16 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`Transcription failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' ')}`);
    const res = JSON.parse(r.stdout.trim().split('\n').pop());
    return { file, words: JSON.parse(fs.readFileSync(file, 'utf8')), device: res.device, lang: res.lang };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
