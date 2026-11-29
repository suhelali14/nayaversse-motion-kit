// The film contract between a page and the renderer.
//
// A page calls defineScene(...) once everything it needs has loaded. The renderer then calls
// window.SCENE.frame(t) for each time it captures, and nothing else: no timers, no CSS transitions,
// no state carried between frames. That is what makes renders exact, resumable and the same on
// every machine.

const cues = [];

/**
 * defineScene({ width, height, duration, fps, frame, samples?, onReady? })
 *   width, height: the CSS size of the stage (1920x1080 for 16:9, 1080x1920 for 9:16)
 *   frame(t): set every element for time t
 *   samples(t): shutter samples for motion blur at t (default 1)
 */
export function defineScene({ width, height, duration, fps = 30, frame, samples = () => 1, meta = {} }) {
  if (typeof frame !== 'function') throw new Error('defineScene needs frame(t)');
  const scene = {
    width, height, duration, fps, meta,
    // frame(t) may return a Promise (an image or video frame to load first): the renderer awaits it
    frame: (t) => frame(Math.max(0, Math.min(duration, t))),
    samples: (t) => Math.max(1, Math.round(samples(t))),
    cues: () => cues.slice().sort((a, b) => a.t - b.t),
  };
  window.SCENE = scene;
  // WebGL can lose its context when memory runs out: the renderer reads this flag after every frame
  // and renders the chunk again in a fresh page instead of keeping black textures.
  window.__mkGlLost = false;
  document.querySelectorAll('canvas').forEach((c) => c.addEventListener('webglcontextlost', () => { window.__mkGlLost = true; }));
  document.fonts?.ready.then(() => { window.READY = true; }) ?? (window.READY = true);
  return scene;
}

/**
 * A sound cue the sound pass can place: cue(t, kind, note). Kinds: whoosh, click, pop, impact,
 * tick, riser, chime, typing, swish. Declare cues where the motion is written, so sound follows picture.
 */
export function cue(t, kind, note = '', gain = 0) {
  cues.push({ t: +t.toFixed(3), kind, note, gain });
}

/** Clears cues (a page that builds its cue list from data can rebuild it). */
export function clearCues() {
  cues.length = 0;
}

/** ?key=value from the page URL, with a default: query('lang', 'en'). */
export function query(key, fallback = '') {
  const v = new URLSearchParams(location.search).get(key);
  return v == null || v === '' ? fallback : v;
}
