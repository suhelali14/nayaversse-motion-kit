// Voice-over through a chain of speech engines, free first.
//
//   system      the computer's own voice (Windows SAPI, macOS say, Linux espeak-ng): offline, free, everywhere
//   edge        Microsoft's online neural voices through the free edge-tts tool (pip install edge-tts):
//               natural, and covers en-IN, hi-IN, mr-IN and many more; needs the internet
//   elevenlabs  only when the user says they have a key (ELEVENLABS_API_KEY) and opts in
//
// Every engine returns a WAV and word times. Engines that give no word times get them estimated from
// where the speech actually is (silences found by ffmpeg), spread by word length.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { durationOf, must, run } from '../render/ffmpeg.js';

/** Runs a command with a time limit; never hangs. Resolves { status, stdout, stderr, timedOut }. */
function proc(cmd, args, { timeoutMs = 30000, env } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true, env: env || process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', done = false;
    const finish = (status, timedOut = false) => { if (done) return; done = true; clearTimeout(timer); resolve({ status, stdout, stderr, timedOut }); };
    const timer = setTimeout(() => { try { p.kill(); } catch { /* gone */ } finish(1, true); }, timeoutMs);
    p.stdout.on('data', (d) => { stdout += d; });
    p.stderr.on('data', (d) => { stderr += d; });
    p.on('error', () => finish(1));
    p.on('close', (c) => finish(c ?? 1));
  });
}
/** Seconds an online voice may take per line before the next try (MOTION_KIT_TTS_TIMEOUT to change). */
const ttsLimit = () => Math.max(5, +(process.env.MOTION_KIT_TTS_TIMEOUT || 20)) * 1000;
/** Removes a file if it can; a file another process still holds is left for the next run. */
const rmQuiet = (f) => { try { fs.rmSync(f, { force: true }); } catch { /* still held */ } };

const EDGE_WORDS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'edge_words.py');

/** The Python that has the edge_tts library (it gives word times; the edge-tts command gives sentences). */
let edgePython;
function edgePy() {
  if (edgePython !== undefined) return edgePython;
  for (const py of ['python', 'python3', 'py']) {
    if (spawnSync(py, ['-c', 'import edge_tts'], { windowsHide: true, timeout: 15000 }).status === 0) return (edgePython = py);
  }
  return (edgePython = null);
}

/** Cues in [brackets] are directions for ElevenLabs v3; other engines would read them out. */
export const plainText = (s) => s.replace(/\[[^\]]*\]/g, ' ').replace(/\*/g, '').replace(/\s+/g, ' ').trim();

const has = (cmd, args = ['--version']) => spawnSync(cmd, args, { windowsHide: true, encoding: 'utf8', timeout: 15000 }).status === 0;

export const engines = {
  system: {
    label: "this computer's own voice",
    available: () => (process.platform === 'win32' ? true : process.platform === 'darwin' ? has('say', ['-v', '?']) : has('espeak-ng')),
    async synth(text, { voice, lang, rate = 0 }, wav) {
      const plain = plainText(text);
      if (lang && !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(lang)) throw new Error(`"${lang}" is not a language code (en, hi, mr-IN)`);
      // the text goes through a file and every value through the environment, never into the command
      const txt = path.join(os.tmpdir(), `mk-tts-${process.pid}-${Date.now()}.txt`);
      fs.writeFileSync(txt, plain, 'utf8');
      const raw = wav.replace(/\.wav$/, '.raw.wav');
      try {
        if (process.platform === 'win32') {
          const ps = [
            'Add-Type -AssemblyName System.Speech',
            '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
            'if ($env:MK_VOICE) { $s.SelectVoice($env:MK_VOICE) } elseif ($env:MK_LANG) { $v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like ($env:MK_LANG + "*") } | Select-Object -First 1; if ($v) { $s.SelectVoice($v.VoiceInfo.Name) } }',
            '$s.Rate = [int]$env:MK_RATE',
            '$s.SetOutputToWaveFile($env:MK_OUT)',
            '$s.Speak([IO.File]::ReadAllText($env:MK_TEXT))',
            '$s.Dispose()',
          ].join('; ');
          const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
            windowsHide: true, encoding: 'utf8', timeout: 300000, env: { ...process.env, MK_VOICE: voice || '', MK_LANG: lang || '', MK_RATE: String(Math.max(-10, Math.min(10, Math.round(rate)))), MK_OUT: raw, MK_TEXT: txt },
          });
          if (r.status !== 0) throw new Error(`Windows speech failed: ${(r.stderr || '').trim().split('\n')[0]}`);
        } else if (process.platform === 'darwin') {
          const aiff = wav.replace(/\.wav$/, '.aiff');
          const r = spawnSync('say', [...(voice ? ['-v', voice] : []), '-o', aiff, '-f', txt], { windowsHide: true, timeout: 300000 });
          if (r.status !== 0) throw new Error('say failed');
          await must(['-v', 'error', '-y', '-i', aiff, raw]);
          fs.rmSync(aiff, { force: true });
        } else {
          const r = spawnSync('espeak-ng', [...(voice || lang ? ['-v', voice || lang] : []), '-w', raw, '-f', txt], { windowsHide: true, timeout: 300000 });
          if (r.status !== 0) throw new Error('espeak-ng failed');
        }
        // every engine's output becomes 48 kHz mono
        await must(['-v', 'error', '-y', '-i', raw, '-ar', '48000', '-ac', '1', wav]);
      } finally {
        fs.rmSync(txt, { force: true });
        fs.rmSync(raw, { force: true });
      }
      return null;
    },
  },
  edge: {
    label: 'Microsoft neural voices (free, online, edge-tts)',
    available: () => Boolean(edgePy()) || has('edge-tts'),
    async synth(text, { voice, lang, rate = 0 }, wav) {
      const v = voice || EDGE_VOICES[(lang || 'en').slice(0, 2)] || EDGE_VOICES.en;
      const mp3 = wav.replace(/\.wav$/, '.mp3');
      // the library gives every word's time; the text goes through a file, never the command line
      const py = edgePy();
      if (py) {
        const jobFile = wav.replace(/\.wav$/, '.edge-job.json');
        const wordsFile = wav.replace(/\.wav$/, '.edge-words.json');
        // the online service sometimes never answers: a time limit and three tries, each to its own file
        // (a stopped try can keep its file locked for a moment), then the next engine
        let r = { status: 1 }, got = mp3;
        const good = () => r.status === 0 && fs.existsSync(got) && fs.statSync(got).size > 0;
        const tries = [0, 1, 2].map((k) => wav.replace(/\.wav$/, `.t${k}.mp3`));
        for (let k = 0; k < tries.length && !good(); k++) {
          got = tries[k];
          rmQuiet(got);
          fs.writeFileSync(jobFile, JSON.stringify({ text: plainText(text), voice: v, rate: `${rate >= 0 ? '+' : ''}${Math.round(rate)}%`, mp3: got, words: wordsFile }), 'utf8');
          r = await proc(py, [EDGE_WORDS, jobFile], { timeoutMs: ttsLimit(), env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
        }
        rmQuiet(jobFile);
        if (!good()) { tries.forEach(rmQuiet); throw new Error(r.timedOut ? `the online voice did not answer within ${ttsLimit() / 1000} s (tried three times)` : `edge-tts failed: ${(r.stderr || '').trim().split('\n').pop()}`); }
        await must(['-v', 'error', '-y', '-i', got, '-ar', '48000', '-ac', '1', wav]);
        const words = fs.existsSync(wordsFile) ? JSON.parse(fs.readFileSync(wordsFile, 'utf8')) : [];
        tries.forEach(rmQuiet); rmQuiet(wordsFile);
        return words.length ? words : null;
      }
      const vtt = wav.replace(/\.wav$/, '.vtt');
      const r = await proc('edge-tts', ['--voice', v, '--text', plainText(text), '--write-media', mp3, '--write-subtitles', vtt], { timeoutMs: ttsLimit() });
      if (r.status !== 0) throw new Error(r.timedOut ? `the online voice did not answer within ${ttsLimit() / 1000} s` : `edge-tts failed: ${(r.stderr || '').trim().split('\n').pop()}`);
      await must(['-v', 'error', '-y', '-i', mp3, '-ar', '48000', '-ac', '1', wav]);
      const cues = fs.existsSync(vtt) ? parseVtt(fs.readFileSync(vtt, 'utf8')) : [];
      fs.rmSync(mp3, { force: true }); fs.rmSync(vtt, { force: true });
      // the command line gives sentences: words within one are spread by length, so marked estimated
      return cues.length ? wordsFromCues(cues).map((w) => ({ ...w, estimated: true })) : null;
    },
  },
  elevenlabs: {
    label: 'ElevenLabs (your key)',
    available: () => Boolean(process.env.ELEVENLABS_API_KEY),
    async synth(text, { voice, model = 'eleven_v3', stability = 0.5 }, wav) {
      if (!voice) throw new Error('ElevenLabs needs a voice id (--voice)');
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, model_id: model, voice_settings: { stability } }),
      });
      if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}`);
      const j = await res.json();
      const mp3 = wav.replace(/\.wav$/, '.mp3');
      fs.writeFileSync(mp3, Buffer.from(j.audio_base64, 'base64'));
      await must(['-v', 'error', '-y', '-i', mp3, '-ar', '48000', '-ac', '1', wav]);
      fs.rmSync(mp3, { force: true });
      return j.alignment ? wordsFromChars(j.alignment) : null;
    },
  },
};

/** A natural default voice per language for edge-tts (any edge voice name can be passed instead). */
export const EDGE_VOICES = { en: 'en-IN-NeerjaNeural', hi: 'hi-IN-SwaraNeural', mr: 'mr-IN-AarohiNeural', ta: 'ta-IN-PallaviNeural', te: 'te-IN-ShrutiNeural', bn: 'bn-IN-TanishaaNeural', gu: 'gu-IN-DhwaniNeural', kn: 'kn-IN-SapnaNeural' };

/** WebVTT cues: [{ start, end, text }]. */
export function parseVtt(vtt) {
  const out = [];
  const toSec = (s) => { const p = s.trim().replace(',', '.').split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
  const blocks = vtt.replace(/\r/g, '').split(/\n\n+/);
  for (const b of blocks) {
    const lines = b.split('\n').filter(Boolean);
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, z] = lines[i].split('-->');
    out.push({ start: toSec(a), end: toSec(z.split(' ').filter(Boolean)[0]), text: lines.slice(i + 1).join(' ').trim() });
  }
  return out;
}

/** Words from cues: a cue's time spread over its words by their length. */
export function wordsFromCues(cues) {
  const words = [];
  for (const c of cues) {
    const ws = c.text.split(/\s+/).filter(Boolean);
    const total = ws.reduce((a, w) => a + w.length + 1, 0) || 1;
    let t = c.start;
    for (const w of ws) {
      const d = ((c.end - c.start) * (w.length + 1)) / total;
      words.push({ w, t: +t.toFixed(3), d: +d.toFixed(3) });
      t += d;
    }
  }
  return words;
}

/** Words from ElevenLabs' character alignment. */
export function wordsFromChars({ characters, character_start_times_seconds: s, character_end_times_seconds: e }) {
  const words = [];
  let cur = null;
  characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { if (cur) { words.push(cur); cur = null; } return; }
    if (!cur) cur = { w: '', t: s[i], d: 0 };
    cur.w += ch;
    cur.d = +(e[i] - cur.t).toFixed(3);
  });
  if (cur) words.push(cur);
  return words.filter((w) => !/^\[.*\]$/.test(w.w));
}

/** Where speech is in a WAV: [start, end] of the sound between the first and last silence. */
export async function speechSpan(wav) {
  const r = await run(['-i', wav, '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-']);
  const dur = +(r.stderr.match(/Duration: (\d+):(\d+):([\d.]+)/) || []).slice(1).reduce((a, v, i) => a + v * [3600, 60, 1][i], 0) || 0;
  const starts = [...r.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const begin = starts[0] === 0 || (starts.length && starts[0] < 0.05) ? ends[0] || 0 : 0;
  const lastStart = starts.length > ends.length ? starts[starts.length - 1] : dur;
  return [begin, Math.max(begin + 0.1, lastStart || dur)];
}

/** Estimated word times for engines that give none: spread over the speech by word length. */
export async function estimateWords(text, wav) {
  const [a, b] = await speechSpan(wav);
  const ws = plainText(text).split(/\s+/).filter(Boolean);
  const total = ws.reduce((s, w) => s + w.length + 1, 0) || 1;
  let t = a;
  return ws.map((w) => { const d = ((b - a) * (w.length + 1)) / total; const o = { w, t: +t.toFixed(3), d: +d.toFixed(3), estimated: true }; t += d; return o; });
}

/** Which engines work here, in the order they are tried. */
export function availableEngines(order = ['edge', 'system']) {
  return order.filter((n) => engines[n] && engines[n].available());
}

/**
 * Speaks text to a 48 kHz mono WAV with word times. order: engines to try in turn; ElevenLabs is in it
 * only when the user asked for it. Returns { wav, words, engine }.
 */
export async function speak(text, { out, order = ['edge', 'system'], ...opts }) {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const errors = [];
  for (const name of order) {
    const e = engines[name];
    if (!e || !e.available()) { errors.push(`${name}: not available`); continue; }
    try {
      const words = (await e.synth(text, opts, path.resolve(out))) || (await estimateWords(text, path.resolve(out)));
      return { wav: path.resolve(out), words, engine: name };
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }
  throw new Error(`No speech engine worked:\n  ${errors.join('\n  ')}`);
}

/**
 * Records many lines at once: speakLines([{ id, text, rate? }], { dir, lang, voice, order, concurrency });
 * rate is percent faster (+) or slower (-) for that line.
 * One voice for all of them: every line is recorded with the first engine that works; if that engine
 * cannot finish some lines even on a second try, every line is recorded with the next engine instead,
 * so a film never mixes two voices. A finished line is kept and reused until its words or voice change.
 * Returns [{ id, file, words, seconds, engine, cached }] and writes <dir>/<id>.wav and <id>.words.json.
 */
export async function speakLines(lines, { dir, lang, voice, order = ['edge', 'system'], concurrency = 3, log = () => {} } = {}) {
  fs.mkdirSync(path.resolve(dir), { recursive: true });
  const usable = order.filter((n) => engines[n]?.available());
  if (!usable.length) throw new Error(`No speech engine is available (tried ${order.join(', ')}). Run: motion-kit voices`);
  const at = (id) => ({ wav: path.resolve(dir, `${id}.wav`), meta: path.resolve(dir, `${id}.words.json`), tag: path.resolve(dir, `${id}.key`) });
  const keyOf = (l) => crypto.createHash('sha1').update(JSON.stringify([l.text, lang || '', voice || '', Math.round(l.rate || 0)])).digest('hex');
  const kept = (l, engine) => { const f = at(l.id); return fs.existsSync(f.wav) && fs.existsSync(f.meta) && fs.existsSync(f.tag) && fs.readFileSync(f.tag, 'utf8') === `${keyOf(l)} ${engine}`; };
  let why = '';
  for (const [n, engine] of usable.entries()) {
    const cached = lines.map((l) => kept(l, engine));
    // a voice name belongs to the engine it was chosen for
    const one = async (l) => {
      const f = at(l.id);
      const r = await speak(l.text, { out: f.wav, lang, voice: n === 0 ? voice : undefined, order: [engine], ...(l.rate ? { rate: l.rate } : {}) });
      fs.writeFileSync(f.meta, JSON.stringify(r.words, null, 1));
      fs.writeFileSync(f.tag, `${keyOf(l)} ${engine}`);
    };
    const todo = lines.filter((_, i) => !cached[i]);
    const failed = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, async () => {
      for (;;) { const l = todo[next++]; if (!l) return; try { await one(l); } catch (e) { failed.push(l); why = e.message; } }
    }));
    const still = [];
    for (const l of failed) { try { await one(l); } catch (e) { still.push(l); why = e.message; } }
    if (still.length) { log(`${engine} could not record ${still.length} of ${lines.length} lines (${why.split('\n').pop().trim()})${usable[n + 1] ? `; recording every line with ${usable[n + 1]} so the film has one voice` : ''}`); continue; }
    const out = [];
    for (const [i, l] of lines.entries()) {
      const f = at(l.id);
      out.push({ id: l.id, file: f.wav, words: JSON.parse(fs.readFileSync(f.meta, 'utf8')), seconds: +(await durationOf(f.wav)).toFixed(3), engine, cached: cached[i] });
    }
    return out;
  }
  throw new Error(`The voice could not be recorded: ${why}`);
}
