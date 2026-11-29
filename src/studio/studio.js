// The studio: three.js with an analytic studio environment (sky-to-floor gradient plus key, strip
// and rim softboxes, baked to an environment map), physical materials (titanium, black glass, glossy
// ceramic, chrome, frosted glass, pearl, PVC), objects (phone, card, tile, star, orb, ring), soft
// contact shadows, HTML overlays and moving film grain. Every object is generated in code.
//
//   import { makeStudio } from '/mk/studio/studio.js';
//   const S = await makeStudio({ W: 1920, H: 1080, look: 'light', quality: 'mid' });
//
// quality ('low' | 'mid' | 'high', from the renderer's ?quality=) scales the work, not the design:
// environment map resolution, geometry smoothness and grain. A low-quality render is the same film.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const Q = {
  low: { env: 0.06, curve: 16, bevel: 4, sphere: 32 },
  mid: { env: 0.03, curve: 32, bevel: 8, sphere: 64 },
  high: { env: 0.015, curve: 48, bevel: 12, sphere: 96 },
};

export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

/** A flat rounded rectangle with UVs over its full size (for screens and prints). */
export function plate(w, h, r, curve = 24) {
  const g = new THREE.ShapeGeometry(roundedRectShape(w, h, r), curve);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  return g;
}

/** A rounded slab whose corner radius seen from the front does not depend on its thickness. */
export function slab(w, h, d, r, b, q = Q.mid) {
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w - 2 * b, h - 2 * b, Math.max(0.001, r - b)), {
    depth: Math.max(0.0005, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: q.bevel, curveSegments: q.curve,
  });
  g.translate(0, 0, -(d - 2 * b) / 2);
  g.computeVertexNormals();
  return g;
}

function starShape(R, r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r : R;
    const x = Math.cos(a) * q, y = Math.sin(a) * q;
    if (i) s.lineTo(x, y); else s.moveTo(x, y);
  }
  s.closePath();
  return s;
}

const LOOKS = {
  light: { floor: [0.42, 0.40, 0.38], sky: [0.95, 0.95, 0.96], boxes: [5.5, 3.2, 2.6, 0.55], exposure: 1.0, shadow: 'rgba(22,24,29,0.55)' },
  dark: { floor: [0.015, 0.016, 0.02], sky: [0.07, 0.075, 0.09], boxes: [4.2, 2.4, 3.4, 0.2], exposure: 1.05, shadow: 'rgba(0,0,0,0.75)' },
};

export async function makeStudio({ W, H, dpr = window.devicePixelRatio || 1, fov = 30, canvas = document.getElementById('gl'), look = 'light', quality = 'mid', accent = '#c93a17' }) {
  const q = Q[quality] || Q.mid;
  const L = LOOKS[look] || LOOKS.light;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  canvas.addEventListener('webglcontextlost', () => { window.__mkGlLost = true; });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 60);

  // the studio environment, baked once: gradient sky and floor, then key, strip fill, rim and bounce boxes
  {
    const env = new THREE.Scene();
    const [fr, fg, fb] = L.floor, [sr, sg, sb] = L.sky;
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 p; void main(){ float k = normalize(p).y*.5+.5; gl_FragColor = vec4(mix(vec3(${fr},${fg},${fb}), vec3(${sr},${sg},${sb}), smoothstep(0.,1.,k)), 1.); }`,
    })));
    const box = (w, h, x, y, z, I, tint = [1, 1, 0.97]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(I * tint[0], I * tint[1], I * tint[2]), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    const [k, s, r, b] = L.boxes;
    box(9, 6, -6, 7, 6, k); box(2.2, 12, 9, 1, 3, s); box(12, 2.5, 0, 4, -9, r); box(14, 4, 0, -7, 4, b);
    if (look === 'dark') { const c = new THREE.Color(accent); box(3, 10, -9, 0, -2, 1.6, [c.r, c.g, c.b]); }
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, q.env).texture;
  }
  const key = new THREE.DirectionalLight(0xffffff, look === 'dark' ? 0.8 : 1.1);
  key.position.set(-3, 5, 4);
  scene.add(key);
  scene.add(new THREE.AmbientLight(0xffffff, look === 'dark' ? 0.05 : 0.15));

  const loader = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = (url) => new Promise((res, rej) => loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; res(t); }, undefined, rej));
  const canvasTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };

  // ---- materials ----
  const M = {
    titanium: new THREE.MeshPhysicalMaterial({ color: 0xb8b9bd, metalness: 1, roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.25 }),
    chrome: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 }),
    blackGlass: new THREE.MeshPhysicalMaterial({ color: 0x050608, metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }),
    // Glass as reflection over see-through, not refraction: refraction reads the canvas behind it, which
    // is transparent here, and turns milky; reflections and a clear coat look the same on every GPU.
    frosted: new THREE.MeshPhysicalMaterial({ color: 0xf3f5f8, metalness: 0, roughness: 0.35, transparent: true, opacity: 0.55, envMapIntensity: 1.4, clearcoat: 0.6 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.6, depthWrite: false }),
    pearl: new THREE.MeshPhysicalMaterial({ color: 0xf4f1ee, roughness: 0.18, iridescence: 1, iridescenceIOR: 1.3, iridescenceThicknessRange: [120, 480], clearcoat: 1 }),
    pvc: new THREE.MeshPhysicalMaterial({ color: 0xf2f0ec, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.18 }),
    ceramic: (color = accent) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.3 }),
  };

  // ---- objects ----
  /** A phone: titanium frame, black glass, a screen texture (cross-fadable to a second one), gloss, buttons. */
  function phone(screenTex) {
    const g = new THREE.Group();
    const Wp = 0.76, Hp = 1.58, D = 0.082, R = 0.142;
    g.add(new THREE.Mesh(slab(Wp, Hp, D, R, 0.024, q), M.titanium));
    const front = new THREE.Mesh(plate(Wp - 0.018, Hp - 0.018, R - 0.009, q.curve), M.blackGlass);
    front.position.z = D / 2 + 0.0004; g.add(front);
    const sg = plate(Wp - 0.052, Hp - 0.052, R - 0.026, q.curve);
    const scr = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
    scr.position.z = D / 2 + 0.0012; g.add(scr);
    const scr2 = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false, transparent: true, opacity: 0 }));
    scr2.position.z = D / 2 + 0.0016; g.add(scr2);
    const gloss = new THREE.Mesh(plate(Wp - 0.018, Hp - 0.018, R - 0.009, q.curve), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.05, roughness: 0.02, clearcoat: 1, envMapIntensity: 1.6 }));
    gloss.position.z = D / 2 + 0.002; g.add(gloss);
    [0.36, 0.2].forEach((y) => { const b = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.11, 0.03, 3, 0.005), M.titanium); b.position.set(-0.385, y, 0); g.add(b); });
    const pw = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.16, 0.03, 3, 0.005), M.titanium);
    pw.position.set(0.385, 0.25, 0); g.add(pw);
    g.userData = {
      sw: Wp - 0.052, sh: Hp - 0.052, D,
      /** the screen in phone space: u, v in 0..1 from its top-left */
      at: (u, v) => [(u - 0.5) * (Wp - 0.052), (0.5 - v) * (Hp - 0.052), D / 2 + 0.002],
      show(a, b = null, k = 0) { scr.material.map = a; scr.material.needsUpdate = true; if (b) { scr2.material.map = b; scr2.material.needsUpdate = true; } scr2.material.opacity = b ? k : 0; },
    };
    return g;
  }

  /** A card (85.6 x 54 mm): the face printed in true colour under a clear gloss, a plain or printed back. */
  function card(faceTex, backTex = null) {
    const g = new THREE.Group();
    const w = 1.0, h = (w * 54) / 85.6, d = 0.012;
    g.add(new THREE.Mesh(slab(w, h, d, 0.04, 0.003, q), M.pvc));
    const f = new THREE.Mesh(plate(w - 0.004, h - 0.004, 0.038, q.curve), new THREE.MeshBasicMaterial({ map: faceTex, color: new THREE.Color(0.94, 0.94, 0.94), toneMapped: false }));
    f.position.z = d / 2 + 0.0004; g.add(f);
    const gl = new THREE.Mesh(plate(w - 0.004, h - 0.004, 0.038, q.curve), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.8 }));
    gl.position.z = d / 2 + 0.0012; g.add(gl);
    if (backTex) {
      const b = new THREE.Mesh(plate(w - 0.004, h - 0.004, 0.038, q.curve), new THREE.MeshBasicMaterial({ map: backTex, color: new THREE.Color(0.85, 0.85, 0.85), toneMapped: false }));
      b.position.z = -d / 2 - 0.0004; b.rotation.y = Math.PI; g.add(b);
    }
    g.userData = { w, h, at: (u, v) => [(u - 0.5) * w, (0.5 - v) * h, d / 2 + 0.001] };
    return g;
  }

  /** A glossy ceramic tile with a mark on it (a logo drawn in code, or an image). */
  function tile(markTex, color = accent) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.62, 0.16, q.bevel + 2, 0.13), M.ceramic(color)));
    if (markTex) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), new THREE.MeshPhysicalMaterial({ map: markTex, transparent: true, roughness: 0.18, clearcoat: 1, emissive: 0xffffff, emissiveMap: markTex, emissiveIntensity: 0.35 }));
      m.position.z = 0.081; g.add(m);
    }
    return g;
  }

  /** A glossy ceramic star; star.userData.tint(k) goes from grey (0) to gold (1). */
  const GREY = new THREE.Color(0xc9cacd), GOLD = new THREE.Color(0xf09a00), GOLD_E = new THREE.Color(0xff6a00);
  function star(size = 0.13) {
    const geo = new THREE.ExtrudeGeometry(starShape(size, size * 0.47), { depth: size * 0.22, bevelEnabled: true, bevelThickness: size * 0.12, bevelSize: size * 0.1, bevelSegments: q.bevel - 2, curveSegments: 4 });
    geo.center(); geo.computeVertexNormals();
    const mat = new THREE.MeshPhysicalMaterial({ color: GREY.clone(), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(0), emissiveIntensity: 1 });
    const m = new THREE.Mesh(geo, mat);
    m.userData.tint = (k) => { mat.color.copy(GREY).lerp(GOLD, k); mat.emissive.copy(GOLD_E).multiplyScalar(0.3 * k); };
    return m;
  }

  /** A glass orb with a lit, glowing core and a soft halo (glow 0..1 by userData.glow(k)). */
  const haloTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })();
  function orb(radius = 0.4, glow = accent) {
    const g = new THREE.Group();
    const color = new THREE.Color(glow);
    const coreMat = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.42, q.sphere, q.sphere / 2), coreMat);
    g.add(core);
    const haloMat = new THREE.SpriteMaterial({ map: haloTex, color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(radius * 2.6);
    g.add(halo);
    g.add(new THREE.Mesh(new THREE.SphereGeometry(radius, q.sphere, q.sphere / 2), M.glass));
    g.userData.glow = (k) => { coreMat.emissiveIntensity = 0.35 + 1.2 * k; haloMat.opacity = 0.25 + 0.6 * k; halo.scale.setScalar(radius * (2.3 + 0.8 * k)); core.scale.setScalar(0.92 + 0.12 * k); };
    return g;
  }

  /** A thin ring (a torus, or an arc of one): chrome by default. */
  function ring(radius = 0.6, tube = 0.012, arc = Math.PI * 2, material = M.chrome) {
    return new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 12, q.sphere * 2, arc), material);
  }

  // soft contact shadows: a blurred radial gradient under an object, scaled and faded with its height
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, L.shadow); gr.addColorStop(0.5, L.shadow.replace(/[\d.]+\)$/, (a) => `${(parseFloat(a) * 0.33).toFixed(2)})`)); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
  })();
  function shadow(w, d) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; scene.add(m);
    m.userData.under = (obj, floorY, lift) => { m.position.set(obj.position.x, floorY, obj.position.z); const k = Math.max(0.3, 1 - lift * 0.8); m.scale.set(k, k, k); m.material.opacity = k; };
    return m;
  }

  // ---- overlays ----
  const ov = document.getElementById('ov');
  const el = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const e = d.firstElementChild; ov.appendChild(e); return e; };
  /** Where a point on an object lands on screen, in CSS px (matrices brought up to date first). */
  const proj = (obj, local = [0, 0, 0]) => { obj.updateWorldMatrix(true, false); camera.updateMatrixWorld(); const v = new THREE.Vector3(...local); obj.localToWorld(v); v.project(camera); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; };

  // film grain: a seeded noise tile at the output's own pixel size, moved every frame
  const gc = document.getElementById('grain');
  if (gc) {
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const gx = c.getContext('2d'); const id = gx.createImageData(N, N); let s = 9;
    for (let i = 0; i < id.data.length; i += 4) { s = (s * 16807) % 2147483647; const v = 128 + (s / 2147483647 - 0.5) * 200; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
    gx.putImageData(id, 0, 0);
    gc.style.backgroundImage = `url(${c.toDataURL()})`;
    gc.style.backgroundSize = `${N / dpr}px ${N / dpr}px`;
  }
  const grain = (t) => { if (!gc) return; const f = Math.floor(t * 30); gc.style.backgroundPosition = `${(f * 37) % 128}px ${(f * 23) % 128}px`; };

  return { THREE, renderer, scene, camera, M, tex, canvasTex, phone, card, tile, star, orb, ring, shadow, el, proj, grain, render: () => renderer.render(scene, camera) };
}

/** The page skeleton a studio film needs: a stage, the GL canvas, the overlay layer and grain. */
export const STAGE_CSS = `
  html, body { margin: 0; overflow: hidden; }
  #stage { position: relative; overflow: hidden; }
  #gl { position: absolute; inset: 0; width: 100%; height: 100%; }
  #ov { position: absolute; inset: 0; pointer-events: none; }
  #grain { position: absolute; inset: 0; opacity: 0.05; mix-blend-mode: overlay; pointer-events: none; }
`;
