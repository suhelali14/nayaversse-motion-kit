// Devices drawn as HTML: a phone, a desktop monitor, a laptop, a tablet and a browser window. Each
// holds a real screen at its native size (390x844 for a phone, 1440x900 for a desktop), so the
// product's text is laid out like the real thing and stays sharp when the camera moves in.
// Generic shapes only: no maker's logo, notch shape or name.

export const FINISH = {
  silver: { frame: '#d4d6db', hi: '#f6f7f9', lo: '#a3a7ae' },
  graphite: { frame: '#3a3c41', hi: '#70737a', lo: '#1f2023' },
  black: { frame: '#1c1c1f', hi: '#4a4a50', lo: '#0c0c0e' },
  gold: { frame: '#e3d2b5', hi: '#f8efe0', lo: '#b9a27e' },
};

const h = (cls) => { const e = document.createElement('div'); if (cls) e.className = cls; return e; };
const px = (n) => `${n}px`;

/** Native sizes: the screen in CSS pixels, and the body around it. */
export const DEVICES = {
  phone: { screen: [390, 844], about: 'a smartphone, portrait' },
  desktop: { screen: [1440, 900], about: 'a desktop monitor on a stand' },
  laptop: { screen: [1440, 900], about: 'an open laptop' },
  tablet: { screen: [1180, 820], about: 'a tablet, landscape' },
  browser: { screen: [1440, 860], about: 'a browser window, no device around it' },
};

/**
 * makeDevice(kind, { finish, height, width }) -> { el, kind, screen, setScreen(el), size: [w, h], scale, shadow }
 * el is positioned by its centre at the world origin; move it with the timeline (x, y, z, rotateY ...).
 * height or width sets its size on the stage in pixels.
 */
export function makeDevice(kind = 'phone', { finish = 'silver', height = null, width = null, edges = 5 } = {}) {
  const F = FINISH[finish] || FINISH.silver;
  const el = h(`mk-device mk-${kind}`);
  el.style.setProperty('--frame', F.frame); el.style.setProperty('--frame-hi', F.hi); el.style.setProperty('--frame-lo', F.lo);
  const inner = h('mk-device-inner');
  inner.style.position = 'absolute';
  inner.style.transformStyle = 'preserve-3d';
  el.appendChild(inner);
  const [sw, sh] = (DEVICES[kind] || DEVICES.phone).screen;
  let W, H, screen;
  // the device's measurements, for anything that draws it another way (the 3D bodies in real.js)
  let geo = null;
  // the body's thickness: layers behind the front face, lit like a rounded metal band (brightest in the
  // middle of its depth), so a turned device shows a real side instead of a cut-out's edge
  const edgeStack = (radius, w, hh, top = 0, depth = edges * 1.7, layers = edges) => {
    for (let k = layers; k >= 1; k--) {
      const e = h('mk-edge');
      const f = k / (layers + 1);
      e.style.cssText += `left:0;top:${px(top)};width:${px(w)};height:${px(hh)};border-radius:${radius};transform:translateZ(${(-k * depth) / layers}px);filter:brightness(${(0.72 + 0.3 * Math.sin(Math.PI * f)).toFixed(3)})`;
      inner.appendChild(e);
    }
  };

  if (kind === 'phone') {
    const bez = 11, rim = 4.5;
    W = sw + 2 * (bez + rim); H = sh + 2 * (bez + rim);
    el.style.setProperty('--r', px(66));
    // about as thick as a phone is: a ninth of its width
    edgeStack('66px', W, H, 0, 36, 16);
    const body = h('mk-body');
    body.style.cssText += `width:${px(W)};height:${px(H)}`;
    const bezel = h('mk-bezel');
    bezel.style.cssText += `left:${px(rim)};top:${px(rim)};right:${px(rim)};bottom:${px(rim)}`;
    screen = h('mk-screen');
    screen.style.cssText += `left:${px(rim + bez)};top:${px(rim + bez)};width:${px(sw)};height:${px(sh)}`;
    const island = h('mk-island');
    screen.appendChild(island);
    for (const [side, top, len] of [['left', 170, 34], ['left', 228, 62], ['left', 302, 62], ['right', 250, 96]]) {
      const b = h('mk-btn');
      // on the side band, halfway through the body's depth
      b.style.cssText += `${side}:-3px;top:${px(top)};height:${px(len)};transform:translateZ(-18px)`;
      inner.appendChild(b);
    }
    body.append(bezel, screen);
    inner.appendChild(body);
    geo = { W, H, screen: [rim + bez, rim + bez], radius: 66, screenRadius: 51 };
  } else if (kind === 'desktop') {
    const bez = 18;
    const bodyW = sw + 2 * bez, bodyH = sh + 2 * bez;
    const neckW = 150, neckH = 190, footW = 330, footH = 16;
    W = bodyW; H = bodyH + neckH * 0.7 + footH;
    const stand = h('');
    stand.style.cssText = `position:absolute;left:0;top:0;width:${px(W)};height:${px(H)};transform:translateZ(-44px)`;
    const neck = h('mk-neck');
    neck.style.cssText += `left:${px((W - neckW) / 2)};top:${px(bodyH - 40)};width:${px(neckW)};height:${px(neckH * 0.7 + 40)}`;
    const foot = h('mk-foot');
    foot.style.cssText += `left:${px((W - footW) / 2)};top:${px(H - footH)};width:${px(footW)};height:${px(footH)}`;
    stand.append(neck, foot);
    inner.appendChild(stand);
    edgeStack('18px', bodyW, bodyH, 0, 30, 12);
    const body = h('mk-body');
    body.style.cssText += `left:0;top:0;width:${px(bodyW)};height:${px(bodyH)}`;
    screen = h('mk-screen');
    screen.style.cssText += `left:${px(bez)};top:${px(bez)};width:${px(sw)};height:${px(sh)}`;
    body.appendChild(screen);
    inner.appendChild(body);
    geo = { W: bodyW, H, panelH: bodyH, screen: [bez, bez], radius: 18, screenRadius: 6, neckW, footW };
  } else if (kind === 'laptop') {
    const bez = 16, top = 24;
    const lidW = sw + 2 * bez, lidH = sh + bez + top;
    const baseW = lidW * 1.13, baseH = 30;
    W = baseW; H = lidH + baseH;
    const off = (baseW - lidW) / 2;
    edgeStack('18px', lidW, lidH);
    inner.querySelectorAll('.mk-edge').forEach((e) => { /** @type {HTMLElement} */ (e).style.left = px(off); });
    const lid = h('mk-lid');
    lid.style.cssText += `left:${px(off)};top:0;width:${px(lidW)};height:${px(lidH)}`;
    screen = h('mk-screen');
    screen.style.cssText += `left:${px(bez)};top:${px(top)};width:${px(sw)};height:${px(sh)}`;
    lid.appendChild(screen);
    const base = h('mk-base');
    base.style.cssText += `left:0;top:${px(lidH)};width:${px(baseW)};height:${px(baseH)}`;
    base.appendChild(h('mk-notch'));
    inner.append(lid, base);
    geo = { W, H, screen: [off + bez, top], lidW, lidH, screenInLid: [bez, top], radius: 18, screenRadius: 6 };
  } else if (kind === 'tablet') {
    const bez = 22, rim = 3;
    W = sw + 2 * (bez + rim); H = sh + 2 * (bez + rim);
    el.style.setProperty('--r', px(42));
    edgeStack('42px', W, H);
    const body = h('mk-body');
    body.style.cssText += `width:${px(W)};height:${px(H)};border-radius:42px;background:var(--frame);box-shadow:inset 0 0 0 1.5px var(--frame-hi)`;
    const bezel = h('mk-bezel');
    bezel.style.cssText = `position:absolute;left:${px(rim)};top:${px(rim)};right:${px(rim)};bottom:${px(rim)};border-radius:39px;background:#050506`;
    screen = h('mk-screen');
    screen.style.cssText += `left:${px(rim + bez)};top:${px(rim + bez)};width:${px(sw)};height:${px(sh)};border-radius:16px`;
    body.append(bezel, screen);
    inner.appendChild(body);
    geo = { W, H, screen: [rim + bez, rim + bez], radius: 42, screenRadius: 16 };
  } else {
    // browser window
    const bar = 46;
    W = sw; H = sh + bar;
    const body = h('mk-body');
    body.style.cssText += `width:${px(W)};height:${px(H)}`;
    const top = h('mk-bar');
    top.innerHTML = '<b></b><b></b><b></b>';
    const url = h('mk-url');
    top.appendChild(url);
    screen = h('mk-screen');
    screen.style.cssText += `left:0;top:${px(bar)};width:${px(sw)};height:${px(sh)}`;
    body.append(top, screen);
    inner.appendChild(body);
    /** @type {any} */ (el).setUrl = (u) => { url.textContent = u; };
  }

  const glare = h('mk-glare');
  glare.style.cssText += 'inset:0;border-radius:inherit;z-index:25;overflow:hidden';
  // a band of light that can sweep across the glass when the device lands
  const sweep = h('mk-sweep');
  sweep.style.cssText = 'position:absolute;top:-10%;bottom:-10%;left:-60%;width:60%;background:linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 100%);transform:translateX(-120%)';
  glare.appendChild(sweep);
  screen.appendChild(glare);

  // size on the stage
  const scale = height ? height / H : width ? width / W : kind === 'phone' ? 760 / H : 1080 / W;
  inner.style.width = px(W); inner.style.height = px(H);
  inner.style.left = px(-W / 2); inner.style.top = px(-H / 2);
  inner.style.transform = `scale(${scale})`;
  el.style.width = '0px'; el.style.height = '0px';

  // contact shadow: a soft pool on the floor under the device, and a tighter one where it stands
  const shadow = h('mk-shadow');
  const sW = W * scale * (kind === 'phone' ? 1.25 : 1.05), sH = Math.max(26, W * scale * 0.09);
  const bottom = (H * scale) / 2;
  shadow.style.cssText = `position:absolute;left:${px(-sW / 2)};top:${px(bottom - sH * 0.45)};width:${px(sW)};height:${px(sH)};border-radius:50%;background:radial-gradient(closest-side, rgba(15,18,28,.30), rgba(15,18,28,.10) 55%, rgba(15,18,28,0));filter:blur(6px);transform:translateZ(-60px)`;
  el.prepend(shadow);

  let current = null;
  const device = {
    el, kind, screen, inner, shadow, scale, sweep, geo,
    size: [W * scale, H * scale],
    native: [sw, sh],
    /** Shows a screen element; the previous one is removed unless keep is true. */
    setScreen(s, { keep = false } = {}) {
      if (current && !keep && current !== s) current.remove();
      screen.insertBefore(s, glare);
      current = s;
      return s;
    },
    /** Where a point of the screen (in its own pixels) sits on the stage, relative to the device's centre. */
    screenPoint(x, y) {
      const left = parseFloat(screen.style.left) || 0, top = parseFloat(screen.style.top) || 0;
      const fx = kind === 'laptop' ? (W - (sw + 32)) / 2 : 0;
      return [(fx + left + x - W / 2) * scale, (top + y - H / 2) * scale];
    },
  };
  return device;
}
