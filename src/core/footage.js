// Footage in a film page: the frames `motion-kit footage` prepared, shown exactly at time t, and
// captions from word times. Browser only.

/**
 * const clip = await loadFootage('footage/');
 * frame(t) { return clip.show(img, t - start); }   // show() returns a Promise: return or await it
 * Before 0 it shows the first frame, after the end the last one.
 */
export async function loadFootage(base = 'footage/') {
  const b = base.endsWith('/') ? base : `${base}/`;
  const res = await fetch(`${b}footage.json`);
  if (!res.ok) throw new Error(`No footage at ${b}: prepare it with "npx @nayaverse/motion-kit footage your-clip.mov --out ${b}"`);
  const meta = await res.json();
  const index = (t) => Math.max(0, Math.min(meta.frames - 1, Math.floor(t * meta.fps + 1e-6)));
  const url = (i) => `${b}${String(i).padStart(5, '0')}.jpg`;
  const shown = new WeakMap();
  const fimg = new Image(), mimg = new Image();
  let cutAt = -1;
  return {
    ...meta,
    /** True when `motion-kit matte` has cut the person out of this footage. */
    hasMatte: Boolean(meta.matte),
    /**
     * Draws the person, cut out of the frame for time t, into a 2D canvas the size of the stage.
     * Layer it above whatever should pass behind them (big words, 3D) and below what passes in front.
     */
    async cut(cv, t) {
      const i = index(t);
      if (cutAt !== i) {
        cutAt = i;
        fimg.src = url(i);
        mimg.src = `${b}${meta.matte || 'matte/'}${String(i).padStart(5, '0')}.png`;
        try { await Promise.all([fimg.decode(), mimg.decode()]); } catch { /* a missing matte shows nothing */ }
      }
      const g = cv.getContext('2d');
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, cv.width, cv.height);
      g.drawImage(fimg, 0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(mimg, 0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
    },
    base: b,
    index,
    url,
    /** Puts the frame for time t into an <img> and resolves once it is decoded. */
    async show(img, t) {
      const i = index(t);
      if (shown.get(img) === i && img.complete) return;
      shown.set(img, i);
      img.src = url(i);
      try { await img.decode(); } catch { /* a missing frame shows as nothing; check reports it */ }
    },
  };
}

/** Loads words ([{ w, t, d }], from `motion-kit transcribe` or written by hand). */
export async function loadWords(file = 'footage/words.json') {
  const res = await fetch(file);
  if (!res.ok) throw new Error(`No words at ${file}: run "npx @nayaverse/motion-kit transcribe" or write them yourself.`);
  return res.json();
}

/**
 * Groups words into caption lines: a new line after a pause, a sentence end, or when the line is full.
 * Returns [{ t0, t1, words }].
 */
export function captionLines(words, { maxChars = 20, maxWords = 4, gap = 0.45 } = {}) {
  const lines = [];
  let cur = null;
  for (const w of words) {
    const text = String(w.w).trim();
    if (!text) continue;
    const end = w.t + (w.d || 0.2);
    const len = cur ? cur.words.reduce((n, x) => n + x.w.length + 1, 0) + text.length : 0;
    if (!cur || w.t - cur.t1 > gap || cur.words.length >= maxWords || len > maxChars || /[.!?,;:]$/.test(cur.words[cur.words.length - 1].w)) {
      cur = { t0: w.t, t1: end, words: [] };
      lines.push(cur);
    }
    cur.words.push({ w: text, t: w.t, d: w.d || 0.2 });
    cur.t1 = end;
  }
  return lines;
}

/**
 * Draws the caption for time t into el: the line being spoken, each word popping in as it is said,
 * the word being said in the highlight colour. Call it every frame.
 */
export function caption(el, lines, t, { hold = 0.25, lead = 0.04, highlight = '#ff8a3d', color = '#ffffff', emphasis = null } = {}) {
  // the last line that has started, while it is still being said (plus a short hold)
  let i = -1;
  for (let k = 0; k < lines.length; k++) if (t >= lines[k].t0 - lead) i = k;
  if (i < 0 || t >= lines[i].t1 + hold) { el.style.opacity = '0'; return; }
  const line = lines[i];
  if (el.dataset.line !== String(i)) {
    el.dataset.line = String(i);
    el.innerHTML = line.words.map((w) => `<span class="mk-cw" style="display:inline-block">${w.w.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</span>`).join(' ');
  }
  const out = Math.min(1, Math.max(0, (t - line.t1 - hold + 0.12) / 0.12));
  el.style.opacity = String(1 - out);
  el.querySelectorAll('.mk-cw').forEach((s, k) => {
    const w = line.words[k];
    const u = t - (w.t - lead);
    const k1 = Math.min(1, Math.max(0, u / 0.12));
    const said = t >= w.t - lead;
    const now = said && (t < w.t + w.d + 0.05 || k === line.words.length - 1);
    s.style.opacity = String(said ? 1 : 0);
    s.style.transform = `translateY(${((1 - k1) * 14).toFixed(1)}px) scale(${(0.86 + 0.14 * k1).toFixed(3)})`;
    // with an emphasis list, those words carry the colour and the word being said pops a little
    const key = w.w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    s.style.color = emphasis ? (emphasis.has(key) ? highlight : color) : (now ? highlight : color);
    if (emphasis) s.style.transform += now ? ' scale(1.06)' : '';
  });
}
