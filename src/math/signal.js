// Signals: the Fourier transform and what films use it for (finding the beat of a track, the pitch of a
// sound, the energy in a band). Pure JavaScript on typed arrays, in the browser or in Node.

/**
 * The fast Fourier transform (radix-2, in place, Cooley-Tukey). re and im are Float64Arrays whose length
 * is a power of two. inverse = true undoes it (and divides by n). O(n log n).
 */
export function fft(re, im, inverse = false) {
  const n = re.length;
  if (n & (n - 1)) throw new Error('fft needs a length that is a power of two');
  // bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** The magnitude spectrum of a real signal (first n/2 bins; bin k is the frequency k * rate / n), Hann-windowed. */
export function spectrum(samples) {
  const n = samples.length, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im);
  const out = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) out[k] = Math.hypot(re[k], im[k]) / (n / 4);
  return out;
}

/**
 * Where sounds begin: the spectral flux (how much the spectrum grows from one window to the next),
 * peak-picked above a moving average. Returns times in seconds. samples: mono, any rate.
 */
export function onsets(samples, rate, { size = 1024, hop = 512, sensitivity = 1.5 } = {}) {
  const flux = [];
  let prev = null;
  for (let s = 0; s + size <= samples.length; s += hop) {
    const sp = spectrum(samples.subarray ? samples.subarray(s, s + size) : samples.slice(s, s + size));
    let f = 0;
    if (prev) for (let k = 0; k < sp.length; k++) { const d = sp[k] - prev[k]; if (d > 0) f += d; }
    flux.push(f); prev = sp;
  }
  const out = [], W = 8;
  for (let i = 1; i < flux.length - 1; i++) {
    let mean = 0, c = 0;
    for (let j = Math.max(0, i - W); j <= Math.min(flux.length - 1, i + W); j++) { mean += flux[j]; c++; }
    mean /= c;
    if (flux[i] > mean * sensitivity && flux[i] > flux[i - 1] && flux[i] >= flux[i + 1] && flux[i] > 1e-6) out.push((i * hop + size / 2) / rate);
  }
  return out;
}

/**
 * The tempo of a track in beats per minute: the lag at which the onset strength best matches itself
 * (autocorrelation), searched between min and max. Returns { bpm, confidence 0..1 }.
 */
export function tempo(samples, rate, { size = 1024, hop = 512, min = 70, max = 180 } = {}) {
  const env = [];
  let prev = null;
  for (let s = 0; s + size <= samples.length; s += hop) {
    const sp = spectrum(samples.subarray ? samples.subarray(s, s + size) : samples.slice(s, s + size));
    let f = 0;
    if (prev) for (let k = 0; k < sp.length; k++) { const d = sp[k] - prev[k]; if (d > 0) f += d; }
    env.push(f); prev = sp;
  }
  const mean = env.reduce((a, b) => a + b, 0) / (env.length || 1);
  const e = env.map((v) => v - mean), fr = rate / hop;
  let best = 0, bestLag = 0, zero = 0;
  for (let i = 0; i < e.length; i++) zero += e[i] * e[i];
  for (let lag = Math.round((60 / max) * fr); lag <= Math.round((60 / min) * fr) && lag < e.length; lag++) {
    let a = 0;
    for (let i = 0; i + lag < e.length; i++) a += e[i] * e[i + lag];
    if (a > best) { best = a; bestLag = lag; }
  }
  return bestLag ? { bpm: +((60 * fr) / bestLag).toFixed(1), confidence: zero ? Math.max(0, Math.min(1, best / zero)) : 0 } : { bpm: 0, confidence: 0 };
}
