// The browser the renderer drives, and how it draws WebGL.
//
// gl: 'software' (default) draws with SwiftShader on the CPU: slower, but the same pixels on every
// machine, and it cannot run out of graphics memory or crash a weak GPU. 'gpu' uses the graphics
// card: much faster on a good one, output can differ slightly between GPUs and drivers.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';

const GPU_ANGLE = { win32: 'd3d11', darwin: 'metal', linux: 'gl' };

/**
 * The drawing mode for a page: what was asked, else MOTION_KIT_GL, else the graphics card for an HTML film
 * (described films since 0.7: about six times faster, light load) and software for 3D pages (same pixels everywhere).
 */
export function resolveGl(gl, pageFile = null) {
  if (gl === 'software' || gl === 'gpu') return gl;
  if (process.env.MOTION_KIT_GL === 'software' || process.env.MOTION_KIT_GL === 'gpu') return process.env.MOTION_KIT_GL;
  try {
    if (pageFile && /runWebFilm|\/mk\/web\//.test(fs.readFileSync(pageFile, 'utf8'))) return 'gpu';
  } catch { /* a URL or an unreadable file */ }
  return 'software';
}

export function launchArgs(gl = 'software') {
  if (gl === 'gpu') return ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', `--use-angle=${GPU_ANGLE[os.platform()] || 'default'}`];
  return ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'];
}

/**
 * Launches a Chromium: MOTION_KIT_CHROME (a path) if set, else Playwright's own pinned Chromium
 * (npx playwright install chromium: the same version everywhere, so the same pixels), else the
 * installed Chrome, else Edge (both update themselves, so output can drift between versions).
 */
export async function launch({ gl = 'software' } = {}) {
  if (gl !== 'gpu') gl = 'software';
  const b = await launchBrowser(gl);
  if (process.env.MOTION_KIT_OFFLINE !== '1') return b;
  // offline: pages may load only from this machine's own server
  const local = (u) => /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u.href);
  const newPage = b.newPage.bind(b);
  b.newPage = async (o) => { const p = await newPage(o); await p.route((u) => !local(u), (r) => r.abort()); return p; };
  return b;
}

async function launchBrowser(gl) {
  const args = launchArgs(gl);
  const sandbox = process.env.MOTION_KIT_OFFLINE === '1' ? { chromiumSandbox: true } : {};
  const exe = process.env.MOTION_KIT_CHROME;
  if (exe && fs.existsSync(exe)) return chromium.launch({ executablePath: exe, args, ...sandbox });
  const errors = [];
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({ ...(channel ? { channel } : {}), args, ...sandbox });
    } catch (e) {
      errors.push(`${channel ?? 'bundled chromium'}: ${String(e.message).split('\n')[0]}`);
    }
  }
  throw new Error(`No browser to render with. Install Chrome or Edge, or run "npx playwright install chromium".\n  ${errors.join('\n  ')}`);
}

/** Opens a page at the stage size and waits for window.SCENE and window.READY. */
export async function openScene(browser, url, { width, height, scale = 1, timeoutMs = 120_000 } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(url);
  try {
    await page.waitForFunction(() => window.SCENE && window.READY, null, { timeout: timeoutMs });
  } catch {
    throw new Error(`The page never became ready (window.SCENE and window.READY).${errors.length ? ' Errors: ' + errors.slice(0, 3).join(' | ') : ''}`);
  }
  page.mkErrors = errors;
  return page;
}

/** The stage size and timing the page declared. */
export async function sceneInfo(page) {
  return page.evaluate(() => ({ width: window.SCENE.width, height: window.SCENE.height, duration: window.SCENE.duration, fps: window.SCENE.fps, meta: window.SCENE.meta || {} }));
}

/** Sets time t and captures a JPEG. Throws if the page lost its WebGL context (black textures). */
export async function capture(page, t, { quality = 95, timeoutMs = 60_000 } = {}) {
  const lost = await page.evaluate(async (tt) => { await window.SCENE.frame(tt); return window.__mkGlLost === true; }, t);
  if (lost) throw Object.assign(new Error('WebGL context lost (out of graphics memory)'), { glLost: true });
  // straight from the browser's own capture call, with its fast JPEG path: no extra waits per frame
  try {
    if (!page.__mkCdp) page.__mkCdp = await page.context().newCDPSession(page);
    const r = await page.__mkCdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true, captureBeyondViewport: false });
    return Buffer.from(r.data, 'base64');
  } catch {
    page.__mkCdp = null;
    return page.screenshot({ type: 'jpeg', quality, timeout: timeoutMs, animations: 'disabled', caret: 'hide' });
  }
}

/** What draws WebGL in this browser: "SwiftShader", a GPU name, or null. */
export async function glRenderer(page) {
  return page.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return null;
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
}
