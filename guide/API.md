# motion-kit on one page

Everything a hand-written film page can import. Read this instead of the kit's source. For a film that scenes can describe, you do not need this page: write `film.json` and run `make` (see AGENTS.md).

## The page

```html
<div id="stage"><canvas id="gl"></canvas><div id="ov"></div><div id="grain"></div></div>
<script type="importmap">{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }</script>
<script type="module">
import { defineScene, cue, kf, ease, seg, springs } from '/mk/core/index.js';
defineScene({ width: 1920, height: 1080, duration: 12, fps: 30,
  samples: (t) => 1,          // shutter samples at t: 2-4 where things move fast
  frame(t) { /* set every element from t; may return a Promise */ } });
</script>
```

Rules: everything from `t` (no timers, clocks, CSS transitions, `Math.random`). Set a style in every branch, never only inside `if (t > x)`. Build elements once, before `defineScene`. Fonts: `/mk-fonts/inter.woff2`, `jakarta.woff2`, `anton.woff2`, `playfair-italic.woff2` (others: put the file beside the page). Absolutely placed text gets `white-space: nowrap`.

## `/mk/core/index.js`

| | |
| --- | --- |
| `clamp(x,a=0,b=1)` `lerp(a,b,k)` `seg(t,a,b)` `remap(x,a,b,c,d)` | `seg` is 0..1 progress of t through [a,b] |
| `ease.{linear,inOutCubic,outCubic,outExpo,inExpo,inOutExpo,outBack,inOutSine}(x)` | easing on 0..1 |
| `spring(t, f=1.4, z=0.7)` | 0 → 1 with overshoot when z < 1; `springs.heavy/soft/ui/snappy(t)` |
| `kf([[t0,v0],[t1,v1,easeFn?],...])(t)` | eased keyframes (cameras) |
| `track(v0, [[t,value,f?,z?],...])(t)` | a value that springs to new targets |
| `drift(t, amount=1, seed=0)` → `[x,y,rot]` | idle motion, so nothing is dead |
| `stagger(t0,i,gap=0.06)` `samplesFor(pxPerFrame,max=6)` | |
| `rng(seed)` `hash1(n)` `noise1(t,seed)` `fbm1(t,seed,octaves)` `scatter(n,seed,[w,h,d])` | seeded randomness |
| `cue(t, kind, note='', gain=0)` | a sound: whoosh, swish, click, tick, pop, impact, riser, chime, typing |
| `query(key, fallback)` | `?key=` from the page address |
| `content(defaults)` → values; `esc(s)` | editable words and colours (content.json, `?content=`, `batch`) |
| `split(el, { chars })` → spans | split text once, at load |
| `riseBlur(parts,t,t0,{gap,dur,rise,blur,tOut})` | words rise out of a blur |
| `slam(parts,t,t0,{gap,from})` `pop(el,t,t0,{from,f,z,base})` | letter slam; UI pop (`base`: its resting transform) |
| `countUp(to,t,t0,dur=1.2,fmt,from=0)` → text | a number counting up |
| `prepareOdometer(el,text)` then `odometer(el,t,t0,{gap,f,z})` | digits roll in |
| `sheen(target,t,t0,{dur,base,hi,container})` | a light sweep across type |
| `splitMasked(el)` → letters; `maskRise(chars,t,t0,{gap,dur,skew,tOut})` | letters rise out of their baseline |
| `strokeDraw(svgEl,t,t0,{dur,fillDur,len})` | outline draws on, then fills |
| `wipeGlow(el,edge,t,t0,{dur})` `sheenStyle(t,t0,opts)` | |
| `cutFx(t,tCut,{dur})` → `{out,in,streak}`; `zoomBlur(el,k,{zoom,blur})` | a zoom-blur hand-off between shots |
| `loadFootage(dir)` → `{ show(img,t), cut(canvas,t), hasMatte, frames, fps, duration }` | prepared footage, exact at t |
| `loadWords(file)` `captionLines(words,{maxChars,maxWords,gap})` `caption(el,lines,t,{highlight,emphasis})` | captions from word times |

## `/mk/studio/studio.js`

`const S = await makeStudio({ W, H, look: 'light'|'dark', accent, fov: 30, quality: query('quality','mid') })` → `{ THREE, scene, camera, renderer, M, render(), grain(t), el(html), proj(obj,[x,y,z]) → [px,py], tex(url), canvasTex(canvas), shadow(w,d) }`

- Objects: `S.phone(screenTex)` (`.userData.at(u,v)`, `.show(a,b,k)`), `S.card(faceTex, backTex)`, `S.tile(markTex,color)`, `S.star(size)` (`.userData.tint(k)`), `S.orb(radius,glow)` (`.userData.glow(k)`), `S.ring(radius,tube,arc,material)`.
- Materials `S.M`: `titanium, chrome, blackGlass, frosted, glass, pearl, pvc, ceramic(color)`.
- `shadow.userData.under(obj, floorY, lift)` keeps a soft contact shadow under an object.
- Also exported: `roundedRectShape(w,h,r)`, `plate(w,h,r)`, `slab(w,h,d,r,bevel)`, `STAGE_CSS`.

## `/mk/studio/world.js`

`const X = world(S, { accent })` →

| | |
| --- | --- |
| `X.coin({icon,color,r,thick})` `X.block({icon,color,w,h,d})` | hero objects; icons: arrowUp, check, cross, code, play, star, rocket, bolt, or any short text |
| `X.crystal({r,color,detail})` | a faceted dark crystal with lit edges |
| `X.panel(canvas, {w,h,radius,reflect})` | a glass panel showing a 2D canvas; `.userData.redraw()` after drawing |
| `X.ring({r,tube,color})` `X.shock({color,r})` (`.userData.set(k)`) | glow ring; shockwave, k 0..1 |
| `X.backdrop({base,colors:[a,b],strength})` (`.userData.set(t)`) | a dark backdrop lit by two colours |
| `X.gridFloor({y,color,density})` `X.shafts({count,color})` `X.particles({count,color,box})` | each has `.userData.set(t)` |
| `X.bloom({strength,radius,threshold})` then `X.render({ bloom: true })` | glow, for full 3D shots |
| `X.renderSplit(backCanvas, frontCanvas, isFront, list)` | objects behind and in front of a cut-out person |

## `/mk/math/index.js` (pure, also runs in Node)

| | |
| --- | --- |
| `v3.{add,sub,scale,dot,cross,len,dist,norm,lerp,reflect}` `quat.{fromAxisAngle,fromEuler,mul,conj,rotate,slerp,lookRotation}` `mat4.{mul,compose,lookAt,perspective,invertRigid,point,dir}` `project(p, cam, W, H)` | arrays in, arrays out; right-handed, y up, radians |
| `bezier(points)` `catmullRom(points,{closed})` `bspline(points)` → `curve(u)`; `byLength(curve)` → the same path at constant speed (`.total`); `tangent(curve,u)` | paths for cameras and objects |
| `makeNoise(seed)` → `{ perlin2, perlin3, simplex2, worley2, fbm, curl2, warp2 }`; `NOISE_GLSL` | seeded, the same on every machine |
| `rk4(f,t,y,dt)` `euler`; `bake(step, initial, {duration, dt})` → `sample(t)` | run a simulation once at load, read it back at any time |
| `makeVerlet({points, links, pinned, gravity, floor, force})` `.bake({duration})`; `clothGrid(w,h)` | cloth, rope, soft bodies |
| `sdf.{sphere,box,roundBox,torus,capsule,smoothUnion,subtract,normal,march}`; `SDF_GLSL` | signed-distance shapes, in JS and for shaders |
| `fft(re,im)` `spectrum(samples)` `onsets(samples,rate)` `tempo(samples,rate)` | cut to the beat of a supplied track |

## `/mk/camera/camera.js`

`compileCamera(description, { duration, base: { position, target, fov }, targets, seed })` → `cam(t)` → `{ position, target, roll, fov, focus, fstop }`; `applyCamera(threeCamera, cam(t))`. A description is a name (`slow-orbit`, `orbit`, `dolly-in`, `dolly-out`, `push-in`, `pull-back`, `truck-left`, `truck-right`, `parallax`, `crane-up`, `crane-down`, `pan-left`, `pan-right`, `tilt-up`, `tilt-down`, `handheld`, `reveal`, `macro`, `static`), an object (`{ move, angle, amount, ease, shake, lens, fstop, target }`), or a list with `seconds` each. `fovOfLens(mm)`, `lensOfFov(deg)`, `blurCircle(f, N, focus, distance)`. In a described film: `"camera": "slow-orbit"` on any scene.

## `/mk/parts/index.js`

`injectStyles({accent,tint})` once, then: `bigWords(parent,text,{size,top,left})` → `{rise(t,t0),show(o)}` · `kicker(parent,html,{top,size})` → `{show(t,t0,tEnd)}` · `glassChip(parent,text,{left,top})` → `{set(t,t0,tEnd,text)}` · `cursorPress(cursor,target,t,tPress)` with `pressedAt(t,tPress)` · `shots(cuts,{dur,zoom,blur})` → `{at(t),local(t),handoff(el,t)}` · 3D set pieces `orbit(S,X,opts)`, `slamDrop`, `dropStack`, `launch`, each `→ { set(t,t0) }`.

`npx @nayaverse/motion-kit parts --show <name>` prints working code for one part.

## `/mk/web/` (described films drawn as HTML, the default since 0.7)

- `runWebFilm('film.json')` builds a whole film from a description: stage, devices, screens, scenes, one timeline. `npx @nayaverse/motion-kit catalog` lists what a description can say.
- `/mk/web/runtime.js`: `timeline({ id, root })` returns a seekable timeline: `to(target, vars, at)`, `from`, `fromTo`, `set`, `call(fn, at)`, `add(child, at)`, `onSeek(fn)`, `seek(t)`, `duration()`. Targets are elements, selectors or plain objects. Vars: `x y z xPercent yPercent scale scaleX scaleY rotate rotateX rotateY skewX skewY` (one transform), `opacity`, `blur brightness saturate grayscale contrast` (one filter), colours, `--css-variables`, any CSS length, `draw` (0..1 along an SVG path), plus `duration`, `ease`, `stagger` (`0.08` or `{ each, from: 'center' | 'end' | 'random' }`). Positions: seconds, `">"`, `"<"`, `"+=0.2"`, `"<+=0.1"`, labels. Eases: `power1-4`, `sine`, `expo`, `circ`, `back(1.7)`, `elastic(1, 0.4)`, `bounce` with `.in` `.out` `.inOut`, `steps(n)`, `spring(bounce)`, `cubic-bezier(a,b,c,d)`, `smooth`, `emphasized`, `gentle`, `snappy`. A `from` tween shows its start value until it begins; any time can be sought in any order. `register(id, tl)` puts it on `window.__timelines` for tools that read the open HTML video format.
- `/mk/web/ui.js`: `buildScreen(spec, { on: 'phone' | 'desktop' | ..., brand })` returns `{ el, layout(), find(label), intro(tl, at) }`: a product screen from the same fields as `app.screens` in film.json.
- `/mk/web/devices.js`: `makeDevice('phone' | 'desktop' | 'laptop' | 'tablet' | 'browser', { finish, height | width })` returns `{ el, screen, setScreen(el), shadow, size }`.
- `/mk/web/look.js`: `tokens(look, brand, ui, style)`, `applyTokens(el, T)`, `STYLES` (clean, toon, sketch), `parseFigure('₹2,48,500')` and `figureAt(fig, k)` (a count-up that lands on the exact text), `formatLike(value, fig)` (a value written like a figure: ₹ and lakh groups), `icon(name)`, `iconFor(label)`.
- `/mk/web/scenes.js`: `textBlock`, `enterWords`, `exitWords`, `lockup`, `brandMark`, and `RECIPES` (the scenes themselves).

## `/mk/film/` (the 3D described-film runtime of 0.6: `"engine": "3d"` in film.json)

- `runFilm(spec | 'film.json')` builds a whole film from a description.
- `/mk/film/ui.js`: `makeScreen(w,h)`, `theme(accent,accent2)`, and `drawDashboard / drawFlow / drawChart / drawRadar(g, W, H, theme, data, u)` draw an animated product screen into a 2D canvas (u: seconds since it appeared). Put it on `X.panel(canvas)` or a phone with `S.canvasTex(canvas)`.

## Commands

`make` (film.json → finished film) · `scenes` · `build` · `review <page>` (check + one sheet) · `check <page> [--json]` · `stills <page> --at 1,2.5` · `sheet <page>` · `preview <page>` · `render <page> --preset draft|standard|master` · `voice lines.json` · `say "text" --out v.wav` · `sound <film.mp4> --voice-lines lines.json --music score` · `listen <film-sound.mp4>` · `verify <film.mp4>` · `footage`, `transcribe`, `matte` (your own video) · `brand <url>` · `batch <page> --data rows.csv` · `parts` · `doctor`.

Always `npx @nayaverse/motion-kit <command>`.
