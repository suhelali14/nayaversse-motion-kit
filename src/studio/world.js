// The high-budget layer for a studio: hero objects with embossed icons, glow rings and shockwaves, a
// glowing perspective grid floor, volumetric light shafts, drifting particles, bloom, and depth-split
// rendering so objects pass behind and in front of a person cut out of footage.
//
//   import { makeStudio } from '/mk/studio/studio.js';
//   import { world } from '/mk/studio/world.js';
//   const S = await makeStudio({ W, H, look: 'dark', accent });
//   const X = world(S, { accent });
//   const coin = X.coin({ icon: 'arrowUp' }); S.scene.add(coin);
//   frame(t) { X.grid.set(t); ...; X.render({ bloom: true }) }   // or X.renderSplit(backCanvas, frontCanvas, isFront)
//
// Everything is set from t (no clocks), so frames render in any order.
import * as THREE from 'three';
import { plate } from './studio.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function rngf(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Simple icons, drawn white on a transparent square (size 512, centre 256). */
export const ICONS = {
  arrowUp: (g) => { g.beginPath(); g.moveTo(256, 96); g.lineTo(392, 250); g.lineTo(304, 250); g.lineTo(304, 410); g.lineTo(208, 410); g.lineTo(208, 250); g.lineTo(120, 250); g.closePath(); g.fill(); },
  check: (g) => { g.lineWidth = 64; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(130, 270); g.lineTo(220, 360); g.lineTo(390, 160); g.stroke(); },
  cross: (g) => { g.lineWidth = 64; g.lineCap = 'round'; g.beginPath(); g.moveTo(150, 150); g.lineTo(362, 362); g.moveTo(362, 150); g.lineTo(150, 362); g.stroke(); },
  code: (g) => { g.lineWidth = 46; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(190, 150); g.lineTo(90, 256); g.lineTo(190, 362); g.moveTo(322, 150); g.lineTo(422, 256); g.lineTo(322, 362); g.moveTo(286, 120); g.lineTo(226, 392); g.stroke(); },
  play: (g) => { g.beginPath(); g.moveTo(190, 130); g.lineTo(400, 256); g.lineTo(190, 382); g.closePath(); g.fill(); },
  star: (g) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 72 : 170; g.lineTo(256 + Math.cos(a) * r, 262 + Math.sin(a) * r); } g.closePath(); g.fill(); },
  rocket: (g) => { g.beginPath(); g.moveTo(256, 70); g.bezierCurveTo(340, 140, 340, 300, 310, 360); g.lineTo(202, 360); g.bezierCurveTo(172, 300, 172, 140, 256, 70); g.fill(); g.beginPath(); g.moveTo(202, 300); g.lineTo(140, 400); g.lineTo(210, 370); g.moveTo(310, 300); g.lineTo(372, 400); g.lineTo(302, 370); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(256, 200, 34, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = 'source-over'; },
  bolt: (g) => { g.beginPath(); g.moveTo(290, 70); g.lineTo(140, 290); g.lineTo(250, 290); g.lineTo(220, 442); g.lineTo(372, 220); g.lineTo(262, 220); g.closePath(); g.fill(); },
  zero: (g) => { g.font = '700 330px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('0', 256, 270); },
  one: (g) => { g.font = '700 330px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', 256, 270); },
};

export function world(S, { accent = '#ff8a2a' } = {}) {
  const A = new THREE.Color(accent);
  const { scene, camera, renderer } = S;
  const W = renderer.domElement.width / renderer.getPixelRatio(), H = renderer.domElement.height / renderer.getPixelRatio();

  /** An icon as a texture (white on transparent), or a bump map (grey). Text icons accept a string. */
  function iconTex(icon, { bump = false } = {}) {
    const c = canvas(512); const g = c.getContext('2d');
    if (bump) { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); }
    g.fillStyle = g.strokeStyle = '#fff';
    if (typeof icon === 'function') icon(g); else if (ICONS[icon]) ICONS[icon](g); else { g.font = '700 300px Anton, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(icon), 256, 270); }
    if (bump) { const b = canvas(512); const bg = b.getContext('2d'); bg.filter = 'blur(6px)'; bg.drawImage(c, 0, 0); return new THREE.CanvasTexture(b); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const glossy = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.15, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, emissive: new THREE.Color(color).multiplyScalar(0.08), ...extra });

  /** A coin with a reeded edge and an embossed icon on both faces; it faces the camera (+z). */
  function coin({ icon = 'arrowUp', color = accent, r = 0.5, thick = 0.13 } = {}) {
    const g = new THREE.Group();
    const reeds = canvas(1024, 32); const rg = reeds.getContext('2d');
    for (let x = 0; x < 1024; x += 8) { rg.fillStyle = '#fff'; rg.fillRect(x, 0, 4, 32); }
    const rt = new THREE.CanvasTexture(reeds); rt.wrapS = THREE.RepeatWrapping;
    const side = glossy(color, { bumpMap: rt, bumpScale: 1.2, roughness: 0.3 });
    const face = glossy(color);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, thick, 128, 1), [side, face, face]);
    mesh.rotation.x = Math.PI / 2;
    g.add(mesh);
    // the icon itself, a touch brighter so it reads at phone size
    const decal = new THREE.Mesh(new THREE.CircleGeometry(r * 0.78, 64), new THREE.MeshBasicMaterial({ map: iconTex(icon), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.65) }));
    decal.position.z = thick / 2 + 0.003; g.add(decal);
    // the emboss: a dark, slightly offset copy under the icon (reads as a pressed edge, in any rotation)
    const edge = new THREE.Mesh(decal.geometry, new THREE.MeshBasicMaterial({ map: decal.material.map, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false, color: 0x000000 }));
    edge.position.set(r * 0.018, -r * 0.022, thick / 2 + 0.002); g.add(edge);
    const back = decal.clone(); back.rotation.y = Math.PI; back.position.z = -thick / 2 - 0.003; g.add(back);
    return g;
  }

  /** A rounded block with an embossed icon on its front. */
  function block({ icon = 'code', color = accent, w = 0.8, h = 0.8, d = 0.26 } = {}) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(w, h) * 0.18), glossy(color)));
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.62, h * 0.62), new THREE.MeshBasicMaterial({ map: iconTex(icon), transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color('#ffffff') }));
    decal.position.z = d / 2 + 0.003; g.add(decal);
    return g;
  }

  /** A glowing ring (a torus, lit from inside). */
  function ring({ r = 0.7, tube = 0.025, color = accent } = {}) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 24, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), toneMapped: false }));
    return m;
  }

  /** A shockwave on a floor or around an object: set(k) from 0 (born) to 1 (gone). */
  function shock({ color = accent, r = 1 } = {}) {
    const c = canvas(256); const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 60, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.82, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(color).multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.userData.set = (k) => { m.visible = k > 0 && k < 1; m.scale.setScalar(0.2 + 1.8 * k); m.material.opacity = (1 - k) ** 1.5; };
    m.visible = false;
    return m;
  }

  /** A glowing perspective grid floor that scrolls toward the camera and fades into a horizon glow. */
  function gridFloor({ y = -1.3, color = accent, density = 1.6, size = 80 } = {}) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, toneMapped: false,
      uniforms: { uColor: { value: new THREE.Color(color) }, uScroll: { value: 0 }, uDensity: { value: density }, uOpacity: { value: 1 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform vec3 uColor; uniform float uScroll; uniform float uDensity; uniform float uOpacity; varying vec3 vW;
        void main(){
          vec2 p = vec2(vW.x, vW.z + uScroll) * uDensity;
          vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float d = length(vW.xz - cameraPosition.xz);
          float fade = exp(-d * 0.11);
          float horizon = smoothstep(18.0, 4.0, d) * 0.0;
          float a = clamp(line * 0.9 * fade + horizon, 0.0, 1.0) * uOpacity;
          gl_FragColor = vec4(uColor * a, a);
        }`,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = y;
    m.userData.set = (t, speed = 0.8) => { mat.uniforms.uScroll.value = t * speed; };
    return m;
  }

  /** Soft volumetric light shafts from above: set(t) sways them a little. */
  function shafts({ count = 4, color = accent, seed = 7, spread = 3.2, y = 2.6 } = {}) {
    const c = canvas(128, 512); const g = c.getContext('2d');
    const gx = g.createLinearGradient(0, 0, 128, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gx; g.fillRect(0, 0, 128, 512);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, 512);
    gy.addColorStop(0, 'rgba(0,0,0,0.9)'); gy.addColorStop(0.7, 'rgba(0,0,0,0.35)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gy; g.fillRect(0, 0, 128, 512);
    const tex = new THREE.CanvasTexture(c);
    const grp = new THREE.Group();
    const r = rngf(seed);
    const items = [];
    for (let i = 0; i < count; i++) {
      const w = 0.6 + r() * 0.9;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 6.5), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35), transparent: true, opacity: 0.18 + r() * 0.12, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      const x = (i / Math.max(1, count - 1) - 0.5) * spread + (r() - 0.5) * 0.6;
      m.position.set(x, y - 3.2, -1.5 - r() * 2);
      m.rotation.z = (r() - 0.5) * 0.35 - x * 0.06;
      m.userData.base = { rz: m.rotation.z, o: m.material.opacity, ph: r() * 6.28 };
      grp.add(m); items.push(m);
    }
    grp.userData.set = (t, k = 1) => items.forEach((m) => { const b = m.userData.base; m.rotation.z = b.rz + Math.sin(t * 0.4 + b.ph) * 0.03; m.material.opacity = b.o * k * (0.85 + 0.15 * Math.sin(t * 1.3 + b.ph)); });
    return grp;
  }

  /** Slow drifting particles (dust in the light): set(t). */
  function particles({ count = 140, color = accent, seed = 3, box = [7, 7, 5] } = {}) {
    const r = rngf(seed);
    const base = new Float32Array(count * 3), ph = new Float32Array(count);
    for (let i = 0; i < count; i++) { base[i * 3] = (r() - 0.5) * box[0]; base[i * 3 + 1] = (r() - 0.5) * box[1]; base[i * 3 + 2] = -r() * box[2]; ph[i] = r() * 6.28; }
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(base);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = canvas(64); const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.05, map: new THREE.CanvasTexture(c), color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.5), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pts.userData.set = (t) => {
      for (let i = 0; i < count; i++) {
        pos[i * 3] = base[i * 3] + Math.sin(t * 0.3 + ph[i]) * 0.15;
        pos[i * 3 + 1] = ((base[i * 3 + 1] + t * 0.12 + box[1] / 2) % box[1]) - box[1] / 2;
        pos[i * 3 + 2] = base[i * 3 + 2];
      }
      geo.attributes.position.needsUpdate = true;
    };
    return pts;
  }

  // bloom, for opaque (full 3D) shots
  let composer = null, bloomPass = null;
  function bloom({ strength = 0.85, radius = 0.55, threshold = 0.72 } = {}) {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W, H);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), strength, radius, threshold);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
    return bloomPass;
  }

  /** Renders the scene: with bloom (opaque) or plain (transparent, over footage). */
  function render({ bloom: useBloom = false } = {}) {
    if (useBloom && composer) composer.render(); else renderer.render(scene, camera);
  }

  /**
   * Depth split: objects for which isFront(obj) is true are drawn into `front`, the rest into
   * `back` (both 2D canvases the size of the stage). Put the person cut-out between the two.
   */
  function renderSplit(back, front, isFront, list) {
    const items = list || scene.children.filter((o) => !o.isLight);
    const was = items.map((o) => o.visible);
    const draw = (target, wantFront) => {
      items.forEach((o, i) => { o.visible = was[i] && Boolean(isFront(o)) === wantFront; });
      renderer.render(scene, camera);
      const g = target.getContext('2d');
      g.clearRect(0, 0, target.width, target.height);
      g.drawImage(renderer.domElement, 0, 0, target.width, target.height);
    };
    draw(back, false);
    draw(front, true);
    items.forEach((o, i) => { o.visible = was[i]; });
  }

  /**
   * A dark backdrop lit by two slow pools of colour, with a vignette: atmosphere for full 3D shots.
   * Add it to the scene once; set(t) moves the light. It draws behind everything.
   */
  function backdrop({ base = '#05060c', colors = [accent, '#7a4dff'], strength = 0.55 } = {}) {
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uT: { value: 0 }, uBase: { value: new THREE.Color(base) }, uA: { value: new THREE.Color(colors[0]) }, uB: { value: new THREE.Color(colors[1] || colors[0]) }, uK: { value: strength }, uAspect: { value: W / H }, uC1: { value: new THREE.Vector2(0.28, 0.62) }, uC2: { value: new THREE.Vector2(0.74, 0.36) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
      fragmentShader: `uniform float uT; uniform vec3 uBase; uniform vec3 uA; uniform vec3 uB; uniform float uK; uniform float uAspect; uniform vec2 uC1; uniform vec2 uC2; varying vec2 vUv;
        float blob(vec2 p, vec2 c, float r){ vec2 s = uAspect >= 1.0 ? vec2(uAspect, 1.0) : vec2(1.0, 1.0 / uAspect); float d = length((p - c) * s); return exp(-d * d / (r * r)); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 p = vUv;
          vec2 c1 = uC1 + vec2(0.06 * sin(uT * 0.21), 0.05 * cos(uT * 0.17));
          vec2 c2 = uC2 + vec2(0.05 * cos(uT * 0.19), 0.06 * sin(uT * 0.23));
          vec3 col = uBase + uA * blob(p, c1, 0.34) * uK * 0.5 + uB * blob(p, c2, 0.37) * uK * 0.45;
          col += uA * blob(p, vec2(0.5, -0.12), 0.4) * uK * 0.12;
          float v = smoothstep(1.15, 0.35, length((p - 0.5) * vec2(1.25, 1.0)));
          col *= mix(0.1, 1.0, v);
          col += (hash(p * 913.0) - 0.5) * 0.012;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    m.frustumCulled = false; m.renderOrder = -1000;
    m.userData.set = (t) => { mat.uniforms.uT.value = t; };
    return m;
  }

  /**
   * A glass crystal: clear facets that each catch the studio differently, a smaller gem of the colour
   * inside, a bright core, and lit edges. A hero object for a hook or a logo mark.
   */
  function crystal({ r = 1, color = accent, detail = 0 } = {}) {
    const g = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(r, detail);
    const c = new THREE.Color(color), white = new THREE.Color('#ffffff');
    // the heart, seen through the glass
    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.56, detail), new THREE.MeshPhysicalMaterial({ color: c.clone().multiplyScalar(0.7), metalness: 0.5, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 2.8, flatShading: true, emissive: c.clone().multiplyScalar(0.32) }));
    inner.rotation.set(0.4, 0.6, 0.2);
    // the glass: far faces first, then near ones (reflection over see-through, the same on every GPU)
    const glass = (side, opacity) => new THREE.MeshPhysicalMaterial({ color: c.clone().lerp(white, 0.6), metalness: 0.15, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 3.8, flatShading: true, transparent: true, opacity, side, depthWrite: false });
    const far = new THREE.Mesh(geo, glass(THREE.BackSide, 0.2)); far.renderOrder = 1;
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.17, 1), new THREE.MeshBasicMaterial({ color: c.clone().lerp(white, 0.5).multiplyScalar(2.6), toneMapped: false })); core.renderOrder = 2;
    const near = new THREE.Mesh(geo, glass(THREE.FrontSide, 0.32)); near.renderOrder = 3;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: c.clone().lerp(white, 0.4).multiplyScalar(1.9), toneMapped: false, transparent: true, opacity: 0.9 })); edges.renderOrder = 4;
    g.add(inner, far, core, near, edges);
    g.userData.core = core;
    g.userData.inner = inner;
    return g;
  }

  /**
   * A glass panel that shows a screen (a 2D canvas you draw every frame): a browser window, an app
   * panel, a dashboard. w and h in world units; the screen keeps its true colours.
   */
  function panel(screen, { w = 3.2, h = 2.0, radius = 0.08, reflect = false } = {}) {
    const g = new THREE.Group();
    const tex = new THREE.CanvasTexture(screen);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const body = new THREE.Mesh(new RoundedBoxGeometry(w + 0.05, h + 0.05, 0.05, 4, radius), new THREE.MeshPhysicalMaterial({ color: 0x0b0d16, metalness: 0.6, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
    body.position.z = -0.03;
    const face = new THREE.Mesh(plate(w, h, radius * 0.8), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true, opacity: 0.965 }));
    const gloss = new THREE.Mesh(plate(w, h, radius * 0.8), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.03, clearcoat: 1, envMapIntensity: 1.9, depthWrite: false }));
    gloss.position.z = 0.002;
    const rim = new THREE.Mesh(plate(w + 0.028, h + 0.028, radius), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.15), toneMapped: false, transparent: true, opacity: 0.55 }));
    rim.position.z = -0.002;
    g.add(body, rim, face, gloss);
    if (reflect) {
      const a = canvas(4, 64), ag = a.getContext('2d'), gr = ag.createLinearGradient(0, 0, 0, 64);
      gr.addColorStop(0, '#000'); gr.addColorStop(0.66, '#000'); gr.addColorStop(1, '#fff');
      ag.fillStyle = gr; ag.fillRect(0, 0, 4, 64);
      const mirror = new THREE.Mesh(plate(w, h, radius * 0.8), new THREE.MeshBasicMaterial({ map: tex, alphaMap: new THREE.CanvasTexture(a), transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      mirror.scale.y = -1; mirror.position.y = -(h + 0.07);
      g.add(mirror);
    }
    g.userData.tex = tex;
    g.userData.redraw = () => { tex.needsUpdate = true; };
    return g;
  }

  return { coin, block, ring, shock, gridFloor, shafts, particles, backdrop, crystal, panel, bloom, render, renderSplit, iconTex, A };
}
