// A score made in code that follows the film: the tempo is chosen so the cuts land on beats, a riser
// ends on each hit and an impact lands on it, drums enter after the open and drop out for the end.
// Drums, a sidechained bass, detuned pad chords through a reverb, and a plucked arpeggio. No samples,
// no model, deterministic: the same film always gets the same score.
import fs from 'node:fs';

const SR = 48000;
const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const PROG = {
  warm: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],      // I V vi IV
  bright: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]],    // I IV vi V
  dark: [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]],      // vi IV I V
  tense: [[9, 12, 16], [8, 12, 15], [5, 9, 12], [7, 11, 14]],
};
const hz = (semi, oct = 3) => 440 * 2 ** ((semi + 12 * (oct - 4) + 3) / 12); // semitones from C

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; }; }

/** The tempo (90-128 BPM) that puts the most cut times closest to a beat. */
export function fitTempo(cuts, { min = 92, max = 126 } = {}) {
  if (!cuts.length) return 104;
  let best = 104, err = Infinity;
  for (let bpm = min; bpm <= max; bpm += 0.5) {
    const beat = 60 / bpm;
    const e = cuts.reduce((a, c) => { const r = (c / beat) % 1; return a + Math.min(r, 1 - r) ** 2; }, 0);
    if (e < err - 1e-9) { err = e; best = bpm; }
  }
  return best;
}

/**
 * score({ duration, out, mood, key, bpm, cuts, hits, start }) -> out (a 48 kHz stereo WAV)
 *   cuts: shot changes (the tempo fits them); hits: moments for a riser and an impact
 *   start: when the drums come in (default: the first cut, or bar 2)
 */
export function score({ duration, out, mood = 'warm', key = 'C', bpm = null, cuts = [], hits = [], start = null }) {
  const n = Math.ceil((duration + 0.5) * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const tempo = bpm || fitTempo(cuts);
  const beat = 60 / tempo, bar = beat * 4;
  const root = NOTE[key] ?? 0;
  const prog = PROG[mood] || PROG.warm;
  const noise = rng(7);
  const drumsIn = start ?? (cuts[0] ?? bar);
  const end = duration;
  const outro = Math.max(drumsIn + bar, end - 1.6);
  const add = (buf, i, v) => { if (i >= 0 && i < n) buf[i] += v; };
  const both = (i, v, pan = 0) => { add(L, i, v * (1 - pan) ); add(R, i, v * (1 + pan)); };
  const duck = new Float32Array(n).fill(1);

  // drums
  for (let b = 0; b * beat < end; b++) {
    const t = b * beat;
    if (t < drumsIn - 1e-6 || t > outro) continue;
    const i0 = Math.round(t * SR);
    // kick on 1 and 3 (and an extra push before bar ends)
    if (b % 2 === 0 || b % 8 === 7) {
      for (let j = 0; j < SR * 0.4; j++) {
        const x = j / SR;
        const f = 45 + 75 * Math.exp(-x * 30);
        both(i0 + j, Math.sin(2 * Math.PI * f * x + 0.1) * Math.exp(-x * 11) * 0.62);
        const d = 1 - 0.55 * Math.exp(-x * 7); if (i0 + j < n) duck[i0 + j] = Math.min(duck[i0 + j], d);
      }
    }
    // clap on 2 and 4
    if (b % 2 === 1) {
      let lp = 0;
      for (let j = 0; j < SR * 0.22; j++) {
        const x = j / SR, w = noise();
        lp += (w - lp) * 0.35;
        const env = (x < 0.012 ? 1 : 0.6) * Math.exp(-x * 18);
        both(i0 + j, ((w - lp) * 0.5 + Math.sin(2 * Math.PI * 190 * x) * 0.25 * Math.exp(-x * 30)) * env * 0.5, 0.1);
      }
    }
    // hats on the eighths
    for (const off of [0, 0.5]) {
      const ih = Math.round((t + off * beat) * SR);
      let prev = 0;
      for (let j = 0; j < SR * 0.05; j++) {
        const w = noise(), hp = w - prev; prev = w;
        both(ih + j, hp * Math.exp(-(j / SR) * 90) * (off ? 0.12 : 0.08), off ? -0.25 : 0.25);
      }
    }
  }

  // harmony: one chord per bar, pads (detuned saws, filtered), bass, and a plucked arpeggio
  for (let k = 0; k * bar < end; k++) {
    const ch = prog[k % prog.length].map((s) => s + root);
    const t0 = k * bar, t1 = Math.min(end + 0.4, t0 + bar);
    const i0 = Math.round(t0 * SR), i1 = Math.round(t1 * SR);
    const voices = ch.map((s) => hz(s, 4));
    const lpState = [0, 0];
    for (let i = i0; i < i1 && i < n; i++) {
      const x = (i - i0) / SR, tt = i / SR;
      const att = Math.min(1, x / 0.35) * Math.min(1, (t1 - tt) / 0.25 + 0.2);
      let sL = 0, sR = 0;
      voices.forEach((f, v) => {
        for (const det of [-0.0035, 0.0035]) {
          const ff = f * (1 + det);
          let saw = 0;
          for (let h = 1; h <= 6; h++) saw += Math.sin(2 * Math.PI * ff * h * tt + v) / h;
          if (det < 0) sL += saw; else sR += saw;
        }
      });
      lpState[0] += (sL - lpState[0]) * 0.08; lpState[1] += (sR - lpState[1]) * 0.08;
      const fade = tt > outro ? Math.max(0, 1 - (tt - outro) / (end + 0.4 - outro)) : 1;
      L[i] += lpState[0] * 0.05 * att * fade; R[i] += lpState[1] * 0.05 * att * fade;
      // bass: the root, an octave down, on every beat with a soft attack, ducked by the kick
      if (tt >= drumsIn && tt <= outro + 0.3) {
        const fb = hz(ch[0], 2);
        const xb = (tt - drumsIn) % beat;
        const env = Math.min(1, xb / 0.01) * Math.exp(-xb * 2.5);
        const bass = (Math.sin(2 * Math.PI * fb * tt) + 0.45 * Math.sin(4 * Math.PI * fb * tt)) * env * 0.17;
        L[i] += bass * duck[i]; R[i] += bass * duck[i];
      }
    }
    // pluck arpeggio on the sixteenths, after the drums are in
    for (let q = 0; q < 16; q++) {
      const tq = t0 + q * beat / 4;
      if (tq < drumsIn || tq > outro || q % 2 === 1 && q % 4 !== 3) continue;
      const f = hz(ch[[0, 1, 2, 1][q % 4]] + (q >= 8 ? 12 : 0), 5);
      const iq = Math.round(tq * SR);
      for (let j = 0; j < SR * 0.25; j++) {
        const x = j / SR;
        const v = (Math.sin(2 * Math.PI * f * x) + 0.3 * Math.sin(4 * Math.PI * f * x)) * Math.exp(-x * 14) * 0.06;
        both(iq + j, v, q % 2 ? 0.35 : -0.35);
      }
    }
  }

  // risers into each hit, and an impact on it
  for (const h of hits) {
    const len = Math.min(1.2, h);
    const i0 = Math.round((h - len) * SR);
    let bp = 0, lp = 0;
    for (let j = 0; j < len * SR; j++) {
      const x = j / (len * SR);
      const w = noise();
      const c = 0.02 + 0.5 * x * x;
      lp += (w - lp) * c; bp += (lp - bp) * c * 0.5;
      both(i0 + j, (lp - bp) * x * x * 0.5 + Math.sin(2 * Math.PI * (200 + 900 * x * x) * j / SR) * x ** 3 * 0.05, 0);
    }
    const ih = Math.round(h * SR);
    for (let j = 0; j < SR * 1.1; j++) {
      const x = j / SR;
      both(ih + j, Math.sin(2 * Math.PI * (38 + 30 * Math.exp(-x * 12)) * x) * Math.exp(-x * 3.2) * 0.8 + noise() * Math.exp(-x * 10) * 0.18);
    }
  }

  // a small room: two feedback delays on the whole mix, then normalise
  const rev = (buf, d1, d2) => { const a = Math.round(d1 * SR), b = Math.round(d2 * SR); for (let i = Math.max(a, b); i < n; i++) buf[i] += 0.28 * buf[i - a] + 0.2 * buf[i - b]; };
  rev(L, 0.047, 0.083); rev(R, 0.053, 0.091);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = peak > 0 ? 0.89 / peak : 1;
  const dataLen = n * 4;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + dataLen, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < n; i++) {
    const fade = i > n - SR * 0.3 ? (n - i) / (SR * 0.3) : 1;
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g * fade)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g * fade)) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(out, buf);
  return { out, bpm: tempo, bars: Math.ceil(duration / bar) };
}
