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
    const face = glossy(color, { bumpMap: iconTex(icon, { bump: true }), bumpScale: 6 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, thick, 128, 1), [side, face, face]);
    mesh.rotation.x = Math.PI / 2;
    g.add(mesh);
    // the icon itself, a touch brighter so it reads at phone size
    const decal = new THREE.Mesh(new THREE.CircleGeometry(r * 0.78, 64), new THREE.MeshBasicMaterial({ map: iconTex(icon), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.65) }));
    decal.position.z = thick / 2 + 0.002; g.add(decal);
    const back = decal.clone(); back.rotation.y = Math.PI; back.position.z = -thick / 2 - 0.002; g.add(back);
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
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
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
          gl_FragColor = vec4(uColor * (line * 0.9 * fade + horizon), 1.0) * uOpacity;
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

  return { coin, block, ring, shock, gridFloor, shafts, particles, bloom, render, renderSplit, iconTex, A };
}
