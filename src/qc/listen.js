// motion-kit listen: what a person would hear, measured, for an assistant that cannot listen.
//   - loudness and true peak against the platforms' targets
//   - how far the music sits under the voice while someone speaks
//   - effects louder than the voice
//   - every word still understandable: the voice-to-interference ratio in the speech band, in any language
//   - clicks where two pieces of the voice were joined
//   - stretches of near silence
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ffmpegPath } from '../render/ffmpeg.js';
import { measure } from '../audio/mix.js';

/** Mono samples at `rate` Hz as a Float32Array. */
function decode(file, rate = 16000) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('close', (c) => (c === 0 ? resolve(new Float32Array(Buffer.concat(chunks).buffer.slice(0))) : reject(new Error(`could not read ${file}`))));
  });
}

/** Level in dB per 50 ms window. */
function envelope(x, rate = 16000, win = 0.05) {
  const n = Math.round(rate * win), out = [];
  for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let j = 0; j < n; j++) s += x[i + j] ** 2; out.push(10 * Math.log10(s / n + 1e-12)); }
  return out;
}
/** Real FFT of a windowed frame: returns [re[], im[]] (radix-2, n a power of two). */
function fft(x, at, n, win) {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[at + i] || 0) * win[i];
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j], k = i + j + len / 2;
        const vr = re[k] * cr - im[k] * ci, vi = re[k] * ci + im[k] * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi; re[k] = ur - vr; im[k] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  return [re, im];
}
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const norm = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * listen(film, { words, voice, music, effects, pieces, lang, musicGain }) -> { findings: [{ level, what }], ok }
 * Next to a `film-sound.mp4` made by `motion-kit sound`, it finds film.music.wav and film.effects-only.wav itself.
 */
export async function listen(film, { words = null, voice = null, music = null, effects = null, pieces = null, lang = null, musicGain = -14 } = {}) {
  const file = path.resolve(film);
  if (!fs.existsSync(file)) throw new Error(`There is no file at ${file}.`);
  const base = file.replace(/-sound\.mp4$|\.mp4$/i, '');
  // the music as heard (after gain and ducking), written by `motion-kit sound`; otherwise the raw bed and an estimate
  const heardMusic = fs.existsSync(`${base}.music-heard.wav`) ? `${base}.music-heard.wav` : null;
  if (heardMusic && !music) { music = heardMusic; musicGain = 0; }
  music ||= fs.existsSync(`${base}.music.wav`) ? `${base}.music.wav` : null;
  effects ||= fs.existsSync(`${base}.effects-only.wav`) ? `${base}.effects-only.wav` : null;
  const findings = [];
  const add = (level, what) => findings.push({ level, what });

  // loudness
  const m = await measure(file);
  if (m.lufs < -18 || m.lufs > -13) add('warn', `Loudness is ${m.lufs} LUFS; Reels and Shorts sound right at about -16 (-14 for YouTube).`);
  else add('ok', `Loudness ${m.lufs} LUFS, true peak ${m.truePeak} dBTP.`);
  if (m.truePeak > -1) add('warn', `True peak ${m.truePeak} dBTP: it can distort on phones. Keep it at -1.5 or lower.`);

  const mix = await decode(file);
  const envMix = envelope(mix);
  // near silence inside the film (not at the very ends)
  let run = 0, longest = 0, at = 0;
  envMix.forEach((d, i) => { if (d < -50 && i > 10 && i < envMix.length - 10) { run++; if (run > longest) { longest = run; at = i; } } else run = 0; });
  if (longest * 0.05 > 1.0) add('warn', `Near silence for ${(longest * 0.05).toFixed(1)} s around ${(at * 0.05).toFixed(1)} s.`);

  if (voice) {
    const v = await decode(path.resolve(voice));
    const envV = envelope(v);
    const vmax = Math.max(...envV);
    const speaking = envV.map((d) => d > vmax - 28);
    if (music) {
      const envM = envelope(await decode(path.resolve(music)));
      const gaps = envV.map((d, i) => (speaking[i] && envM[i] != null ? d - (envM[i] + musicGain) : null)).filter((x) => x != null);
      const gap = median(gaps);
      if (Number.isFinite(gap)) {
        if (gap < 8) add('warn', `The music sits only ${gap.toFixed(1)} dB under the voice while they speak; 10 dB or more keeps every word clear. Lower the music.`);
        else add('ok', `The music sits about ${gap.toFixed(1)} dB under the voice while speaking (10 dB or more is clear).`);
      }
    }
    if (effects) {
      const envE = envelope(await decode(path.resolve(effects)));
      const loud = [];
      const far = [];
      envE.forEach((d, i) => { if (speaking[i] && d > envV[i] + 3) loud.push(+(i * 0.05).toFixed(2)); if (speaking[i] && d > envV[i] + 9) far.push(+(i * 0.05).toFixed(2)); });
      const at = (xs) => [...new Set(xs.map((x) => x.toFixed(1)))].slice(0, 5).join(', ');
      if (far.length) add('warn', `An effect is far louder than the voice at ${at(far)} s and will cover words. Lower that cue's gain.`);
      else if (loud.length) add('tip', `An effect is louder than the voice for a moment at ${at(loud)} s: fine for a hit between words; lower it if it covers one.`);
      else add('ok', 'No effect is louder than the voice while it speaks.');
    }
    // clicks where pieces were joined: a jump between samples far above what is around it
    if (pieces && pieces.length > 1) {
      const raw = await decode(path.resolve(voice), 48000);
      const clicks = [];
      for (const p of pieces.slice(1)) {
        const c = Math.round(p.at * 48000);
        let jump = 0, around = [];
        for (let i = c - 480; i < c + 480; i++) { if (i < 1 || i >= raw.length) continue; const d = Math.abs(raw[i] - raw[i - 1]); if (Math.abs(i - c) < 48) jump = Math.max(jump, d); else around.push(d); }
        const typical = median(around) || 1e-6;
        if (jump > 12 * typical && jump > 0.02) clicks.push(p.at);
      }
      if (clicks.length) add('warn', `A click is likely where pieces join at ${clicks.map((x) => x.toFixed(2)).join(', ')} s. Move the join into the pause, or lengthen its fade.`);
      else add('ok', `All ${pieces.length - 1} joins in the voice are clean (no sample jumps).`);
    }
  }

  // intelligibility, measured without a model and in any language: the clean voice is matched against the
  // final mix in the speech band (300-3400 Hz); what is left is everything that competes with the words.
  // The voice-to-interference ratio is measured in every 64 ms window where someone speaks.
  if (voice) {
    const c = await clarity(voice, file);
    if (c) {
      if (c.median < 8 || c.share > 0.15) add('warn', `Words may be hard to follow: while speaking, the voice is ${c.median.toFixed(1)} dB above the music and effects (aim for 10 or more), and ${Math.round(c.share * 100)}% of it is masked${c.bad.length ? `, around ${c.bad.slice(0, 5).join(', ')} s` : ''}. Lower the music or the effects there.`);
      else add('ok', `Every word should be clear: while speaking, the voice is ${c.median.toFixed(1)} dB above the music and effects${c.bad.length ? ` (briefly masked around ${c.bad.slice(0, 3).join(', ')} s)` : ''}.`);
    }
  }

  return { findings, ok: !findings.some((f) => f.level === 'warn') };
}

export async function clarity(voice, mixFile) {
  const mix = await decode(path.resolve(mixFile));
  {
    const v0 = await decode(path.resolve(voice));
    // line the voice up with the mix first (encoders add a few ms of delay): cross-correlation over +-60 ms
    let bestLag = 0, best = -Infinity;
    const seg0 = Math.min(v0.length, mix.length, 16000 * 6);
    const corr = (lag, step) => { let c = 0; for (let i = 1000; i < seg0 - 1000; i += step) c += v0[i] * (mix[i + lag] || 0); return c; };
    for (let lag = -960; lag <= 960; lag += 2) { const c = corr(lag, 3); if (c > best) { best = c; bestLag = lag; } }
    best = -Infinity;
    for (let lag = bestLag - 3; lag <= bestLag + 3; lag++) { const c = corr(lag, 1); if (c > best) { best = c; bestLag = lag; } }
    const v = new Float32Array(mix.length);
    for (let i = 0; i < v.length; i++) v[i] = v0[i - bestLag] || 0;
    const N = 1024, hop = 512, lo = Math.round(300 / 16000 * N), hi = Math.round(3400 / 16000 * N);
    const frames = Math.floor((Math.min(v.length, mix.length) - N) / hop);
    const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    const specs = [];
    let num = 0, den = 0;
    for (let f = 0; f < frames; f++) {
      const V = fft(v, f * hop, N, win), M = fft(mix, f * hop, N, win);
      specs.push([V, M]);
      for (let k = lo; k < hi; k++) { num += M[0][k] * V[0][k] + M[1][k] * V[1][k]; den += V[0][k] ** 2 + V[1][k] ** 2; }
    }
    const g = den > 0 ? num / den : 1;
    const vEnergy = specs.map(([V]) => { let e = 0; for (let k = lo; k < hi; k++) e += V[0][k] ** 2 + V[1][k] ** 2; return e; });
    const vmax = Math.max(...vEnergy);
    const snrs = [];
    const bad = [];
    specs.forEach(([V, M], f) => {
      if (vEnergy[f] < vmax * 10 ** (-2.5)) return; // only where someone is speaking
      let sv = 0, si = 0;
      for (let k = lo; k < hi; k++) { const re = M[0][k] - g * V[0][k], im = M[1][k] - g * V[1][k]; sv += (g * V[0][k]) ** 2 + (g * V[1][k]) ** 2; si += re * re + im * im; }
      const snr = 10 * Math.log10(sv / (si + 1e-12));
      snrs.push(snr);
      if (snr < 3) bad.push(+((f * hop) / 16000).toFixed(1));
    });
    if (!snrs.length) return null;
    return { median: median(snrs), share: bad.length / snrs.length, bad: [...new Set(bad)], speaking: specs.map((_, f) => vEnergy[f] >= vmax * 10 ** (-2.5)), hop: hop / 16000 };
  }
}

export function formatListen(r) {
  const tag = { ok: 'OK   ', warn: 'WARN ', tip: 'TIP  ' };
  return [...r.findings.map((f) => `${tag[f.level]} ${f.what}`), r.ok ? 'Sounds right by every measure. Still give it one listen at low volume.' : 'Fix the warnings, then run listen again.'].join('\n');
}
