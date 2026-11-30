// The sketch style: every outline drawn by hand with Rough.js (MIT, rough-stuff/rough), seeded so a
// film renders the same lines every time, and the lines that matter draw themselves on. The clean
// layout stays underneath (sizes, text, taps); this only replaces how edges, fills and lines look.

const NS = 'http://www.w3.org/2000/svg';

/** A rounded rectangle as an SVG path, for Rough.js to draw by hand. */
export function roundRect(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  return `M${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x + r} Q${x},${y + h} ${x},${y + h - r} V${y + r} Q${x},${y} ${x + r},${y} Z`;
}

/** An SVG laid over an element, a little larger than it so strokes may wander past its edge. */
function overlay(el, pad = 10) {
  if (getComputedStyle(el).position === 'static') /** @type {HTMLElement} */ (el).style.position = 'relative';
  const w = /** @type {HTMLElement} */ (el).offsetWidth, h = /** @type {HTMLElement} */ (el).offsetHeight;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'mk-rough');
  svg.setAttribute('width', String(w + 2 * pad));
  svg.setAttribute('height', String(h + 2 * pad));
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`);
  // sized inline, so no screen's own rule for its svgs (a hero's sparkline, a chart) can resize it
  svg.style.cssText = `position:absolute;left:${-pad}px;top:${-pad}px;width:${w + 2 * pad}px;height:${h + 2 * pad}px;margin:0;max-width:none;flex:none;overflow:visible;pointer-events:none;z-index:2`;
  el.appendChild(svg);
  return { svg, w, h };
}

/**
 * The hand-drawn paths of one Rough.js drawable, appended to an SVG. Strokes come back as one path
 * (all their passes in one, so drawing it on goes over the line twice, as a hand would); hachure and
 * solid fills come back separately, so a fill can arrive after its outline.
 */
function paint(svg, gen, drawable) {
  const strokes = [], fills = [];
  for (const p of gen.toPaths(drawable)) {
    const e = document.createElementNS(NS, 'path');
    e.setAttribute('d', p.d);
    e.setAttribute('stroke', p.stroke);
    e.setAttribute('stroke-width', String(p.strokeWidth));
    e.setAttribute('fill', p.fill || 'none');
    e.setAttribute('stroke-linecap', 'round');
    e.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(e);
    (p.fill && p.fill !== 'none') || p.stroke !== drawable.options.stroke ? fills.push(e) : strokes.push(e);
  }
  return { strokes, fills };
}

/**
 * Draws the film's things by hand. rough: the Rough.js module; T: the tokens (ink, accent);
 * returns { devices: [{ el, strokes }], charts } so scenes can draw them on when they enter.
 */
export function sketchify({ stage, rough, T, seed = 7 }) {
  const gen = rough.generator();
  let n = seed;
  const base = { roughness: 1.05, bowing: 0.9, stroke: T.ink, strokeWidth: 1.7, preserveVertices: false };
  const opts = (o) => ({ ...base, seed: ++n, ...o });
  const out = { devices: [], charts: [] };

  // devices: the body's outline and the screen's, the stand of a monitor
  for (const dev of stage.querySelectorAll('.mk-device')) {
    const body = dev.querySelector('.mk-body') || dev.querySelector('.mk-lid');
    if (!body) continue;
    const { svg, w, h } = overlay(body, 14);
    const r = parseFloat(getComputedStyle(body).borderRadius) || 18;
    const strokes = [];
    strokes.push(...paint(svg, gen, gen.path(roundRect(0, 0, w, h, r), opts({ strokeWidth: 3.2 }))).strokes);
    const scr = /** @type {HTMLElement | null} */ (body.querySelector('.mk-screen'));
    if (scr) {
      const sr = parseFloat(getComputedStyle(scr).borderRadius) || 6;
      strokes.push(...paint(svg, gen, gen.path(roundRect(scr.offsetLeft, scr.offsetTop, scr.offsetWidth, scr.offsetHeight, sr), opts({ strokeWidth: 2 }))).strokes);
    }
    for (const part of dev.querySelectorAll('.mk-neck, .mk-foot')) {
      const o = overlay(part, 8);
      strokes.push(...paint(o.svg, gen, gen.path(roundRect(0, 0, o.w, o.h, 6), opts({ strokeWidth: 2.4 }))).strokes);
    }
    out.devices.push({ el: dev, strokes });
  }

  // cards and buttons inside every screen
  for (const card of stage.querySelectorAll('.mk-ui .card')) {
    const { svg, w, h } = overlay(card, 8);
    paint(svg, gen, gen.path(roundRect(0, 0, w, h, 14), opts({ strokeWidth: 1.5, roughness: 0.9 })));
  }
  for (const btn of stage.querySelectorAll('.mk-ui .btn')) {
    const { svg, w, h } = overlay(btn, 8);
    paint(svg, gen, gen.path(roundRect(0, 0, w, h, Math.min(14, h / 2)), opts({ strokeWidth: 2, fill: T.accent, fillStyle: 'solid', roughness: 1.2 })));
  }
  // a button's marker fill sits under its label
  for (const b of stage.querySelectorAll('.mk-ui .btn > .mk-rough')) /** @type {SVGElement} */ (b).style.zIndex = '0';
  return out;
}

/** The brand's mark as a marker-filled square with an inked edge. */
export function sketchMark(m, rough, T, seed = 5) {
  if (m.querySelector('.mk-rough')) return;
  const gen = rough.generator();
  const { svg, w, h } = overlay(m, 10);
  paint(svg, gen, gen.path(roundRect(0, 0, w, h, w * 0.26), { seed, stroke: T.ink, strokeWidth: 2.6, fill: T.accent, fillStyle: 'solid', roughness: 1.3, bowing: 1 }));
  svg.style.zIndex = '0';
}

/**
 * A chart's line and area redrawn by hand: the line through the same points, the area as hatching.
 * ch: a chart's parts (pts, line, area, vb). The drawn line replaces ch.line, so the screen's intro
 * draws it on; the hatching replaces ch.area and fades in after it.
 */
export function sketchChart(ch, rough, T, seed = 3) {
  if (!ch?.pts || ch.pts.length < 2 || !ch.line) return;
  const gen = rough.generator();
  const svg = ch.line.ownerSVGElement;
  const base = ch.vb ? ch.vb[1] - (ch.padB ?? 6) : Math.max(...ch.pts.map((p) => p[1])) + 10;
  const g = document.createElementNS(NS, 'g');
  svg.insertBefore(g, ch.line);
  if (ch.area) {
    const poly = [...ch.pts, [ch.pts[ch.pts.length - 1][0], base], [ch.pts[0][0], base]];
    const hatch = paint(g, gen, gen.polygon(poly, { seed, stroke: 'none', fill: T.accent, fillStyle: 'hachure', hachureGap: 9, hachureAngle: -38, fillWeight: 1.3, roughness: 1.2 }));
    const ga = document.createElementNS(NS, 'g');
    for (const f of hatch.fills) ga.appendChild(f);
    ga.setAttribute('opacity', '0.55');
    g.appendChild(ga);
    ch.area.style.display = 'none';
    ch.area = ga;
    ch.areaReveal = null;
  }
  const line = paint(g, gen, gen.curve(ch.pts, { seed: seed + 1, stroke: T.accent, strokeWidth: ch.compact ? 2.4 : 3.2, roughness: 0.8, bowing: 0.6 }));
  // one path, so drawing it on runs along the whole line
  const d = line.strokes.map((p) => p.getAttribute('d')).join(' ');
  line.strokes.forEach((p, i) => { if (i) p.remove(); });
  const one = line.strokes[0];
  one.setAttribute('d', d);
  ch.line.style.display = 'none';
  ch.line = one;
}

/** A paper prop by hand: its outline inked, its lines left as pencil (by CSS). */
export function sketchPaper(p, rough, T, seed = 1) {
  const gen = rough.generator();
  const { svg, w, h } = overlay(p, 10);
  return paint(svg, gen, gen.path(roundRect(0, 0, w, h, 6), { seed, stroke: T.ink, strokeWidth: 1.6, roughness: 1.1, bowing: 1 })).strokes;
}
