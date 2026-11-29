# Making films with motion-kit

Instructions for an AI assistant (Codex, Cursor, Gemini CLI, GitHub Copilot, Claude, Windsurf, Cline or any other) helping someone make a video with [@nayaverse/motion-kit](https://github.com/suhelali14/nayaversse-motion-kit). Read all of it before you start.

A motion-kit film is one HTML page that can draw any moment of the film from a time value. motion-kit renders it to an MP4: motion blur, sound, and a check of the finished file. Everything on screen is made in code, including lit 3D objects, phone screens, glass UI, kinetic type and light. No image or video models and no stock footage, which is why type, UI and numbers are always exact and a film can be changed a word at a time.

## Who you are working for

Assume the person does not write code. They describe the film; you do everything else.
- Run every command yourself. Never ask them to edit a file or run a terminal command you could run.
- Speak plainly. Show them frames (images) and the preview link, not code, unless they ask for code.
- Ask once, in one message, then work. Stop for their approval at the two points marked **STOP** below.
- Tell them how long a render will take before you start one.

## 0. Check the machine (once)

```bash
npx motion-kit doctor --bench
```

This prints the machine's tier and how long a film takes there. Tell the person in one line, for example: "Your laptop renders a 30-second film in about 4 minutes at 1080p." If it says there is no browser, run `npx playwright install chromium`.

| Tier | Machine | Use |
| --- | --- | --- |
| Lite | under 8 GB RAM | `--preset standard`, one worker (picked automatically) |
| Standard | 8 GB+, no strong GPU | `--preset standard` |
| Creator | 16 GB+ and a 6 GB+ GPU | `--preset master --gl gpu --hw` for the final |
| Studio | 32 GB+ and a 12 GB+ GPU | the same, faster |

## 1. The brief (one message)

Ask everything at once; only "what is it about" is required. For anything they leave blank, decide yourself and say what you chose.

1. **What the film is about**: a product, an app, a shop, a person, an event. A website to read is best.
2. **The one thing** the viewer must remember.
3. **Look**: brand colours, fonts, a logo file, or "use the website". Otherwise you choose: one accent colour on a light or near-black studio.
4. **Format**: 16:9 (YouTube, a website; a 1920x1080 page) or 9:16 (Reels, Shorts, Stories; a 1080x1920 page). **Length**: 15-30 s unless they say.
5. **Voice**: none, or a free voice (the default) in their language. ElevenLabs only if they say they have a key.
6. **Music**: a placeholder made in code (the default), none, or their own licensed track.
7. **The call to action** and the address it sends people to.

**Never invent facts.** No made-up customer counts, ratings, prices, reviews or quotes. A number goes on screen only when they gave it, and you confirm it with them before building it in. Example content inside a UI (a name in a list) is fine when it is clearly an example. A logo only when they supply the file; otherwise their name, set in their font. Never use another company's brand or look.

## 2. Plan (short, no code yet)

- **Palette** (hex values), **studio** (light or dark), **materials** (titanium, chrome, black glass, frosted glass, pearl, ceramic, PVC).
- **Scenes**: about 5 s each. For each: what is said, the one line on screen, the hero object and what it does, one touch or change that proves the point, and how it hands over to the next scene (a designed match cut, a different one each time, never a plain crossfade).
- **Copy**: every line names something concrete. Never "Introducing", "Meet", "seamless", "game-changer", "revolutionary", "unlock". The picture must show exactly what the line says.

Write the beat sheet as a comment at the top of the page, one line per moment, and animate only to it:

```
 4.40  card drops onto the counter · springs.heavy · cue impact
 4.90  price lands · slam · cue pop
```

## 3. Key frames, then STOP

Start from a template close to the request, then make it the person's own: new layout, copy, colours and poses. Templates show the API, not a design.

```bash
npx motion-kit create my-film --template app-explainer   # or product-film, kinetic-reel, personal-intro, blank
```

Build each scene's busiest moment, then:

```bash
npx motion-kit check film/index.html                     # mistakes, in plain words, with the fix for each
npx motion-kit stills film/index.html --at 2.5,7.5,12.5 --out frames
```

Look at every frame yourself at full size (`check` catches a lot, but only your eyes judge the look). Fix anything clipped, overlapping, too small, too big, washed out or empty. Then show the person the frames with one line per scene, and give them the live preview:

```bash
npx motion-kit preview film/index.html                   # prints a link; the page reloads when you save
```

**STOP** and wait for their approval or changes.

## 4. Animate

Most of the quality comes from here.
- Nothing simply slides in. Use springs (`springs.heavy` for heavy objects, `springs.ui` for UI pops), never linear moves.
- At least one touch or state change per scene, with the UI visibly answering it.
- Live UI: counters that roll, bars that fill, a shine that moves.
- Idle drift on everything (`drift`), and a camera that never fully stops (slow push or orbit with `kf`).
- Motion blur where things move fast: `samples: (t) => (fast(t) ? 4 : 1)`.
- A `cue(t, kind)` where each sound must land: whoosh, swish, click, tick, pop, impact, riser, chime, typing.
- With a voice: record it first (step 6) and land each moment on its spoken word.

## 5. Check and render

```bash
npx motion-kit check film/index.html                     # must say "No problems"
npx motion-kit sheet film/index.html --step 0.4 --out sheet.jpg       # timing and framing at a glance
npx motion-kit render film/index.html --preset standard --from 4 --to 5.5 --out blur.mp4   # each fast move
npx motion-kit render film/index.html --preset draft --out draft.mp4  # the review copy
```

Stills and sheets take one sample per frame, so motion blur only shows in a rendered clip: look at its frames (`npx motion-kit ffmpeg -i blur.mp4 -vf fps=10 blur-%02d.jpg`). Look at stills just before and after every cut (−0.2, −0.1, 0, +0.1 and +0.2 s).

Send the draft. **STOP** for changes. Then the final:

```bash
npx motion-kit render film/index.html --preset standard --out film.mp4   # 1080p; --preset master is 4K
```

Write renders outside cloud-synced folders (OneDrive, Dropbox, iCloud): syncing locks growing files and kills the encoder. Run one render at a time.

## 6. Voice and sound (no re-render)

```bash
npx motion-kit say "Pick a time that suits you." --out vo/a1.wav           # free voice; --lang hi for Hindi
npx motion-kit sound film.mp4 --voice-lines vo/lines.json --music synth --out film-sound.mp4
npx motion-kit verify film-sound.mp4
```

`vo/lines.json` places each line: `[{ "file": "a1.wav", "t": 0.9 }, { "file": "a2.wav", "t": 4.6 }]` (paths relative to the JSON file). Each `say` also writes `a1.words.json` with the time of every word. `sound` places the page's cues, ducks the music under the voice, mixes to -16 LUFS and puts it on the film. You cannot listen: ask the person to listen once at low volume and say whether any effect is too loud.

## 7. Deliver

The final MP4 (with sound), the page (they can scrub it in the preview), and a short note: what happens when, what is a placeholder (the music bed made in code is), and what to change for a second version.

## The page

```html
<!doctype html>
<html><head><meta charset="utf-8">
<style>
  @font-face { font-family: Inter; src: url(/mk-fonts/inter.woff2) format('woff2'); font-weight: 100 900; font-display: block; }
  @font-face { font-family: Jakarta; src: url(/mk-fonts/jakarta.woff2) format('woff2'); font-weight: 200 800; font-display: block; }
  html, body { margin: 0; overflow: hidden; }
  #stage { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #f4f2ee; }
  #gl { position: absolute; inset: 0; width: 1920px; height: 1080px; }
  #ov { position: absolute; inset: 0; pointer-events: none; font-family: Inter, sans-serif; }
  #grain { position: absolute; inset: 0; opacity: 0.045; mix-blend-mode: overlay; pointer-events: none; }
</style>
<script type="importmap">{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }</script>
</head><body>
<div id="stage"><canvas id="gl"></canvas><div id="ov"></div><div id="grain"></div></div>
<script type="module">
import { defineScene, cue, springs, kf, ease, drift, split, riseBlur } from '/mk/core/index.js';
import { makeStudio } from '/mk/studio/studio.js';
await document.fonts.load('800 80px Jakarta');
const S = await makeStudio({ W: 1920, H: 1080, look: 'light', accent: '#2f6bff' });
// ... build objects and overlays once here ...
defineScene({
  width: 1920, height: 1080, duration: 12, fps: 30,
  samples: (t) => (t < 1 ? 4 : 1),
  frame(t) {
    // ... set every object and element from t alone ...
    S.grain(t);
    S.render();
  },
});
</script></body></html>
```

**The one rule: `frame(t)` sets everything from `t` alone.** No timers, no `requestAnimationFrame`, no CSS transitions or animations, no state carried between frames, no `Math.random` or `Date.now` (use `rng(seed)`). Any frame must render correctly on its own, in any order. `npx motion-kit check` tests this and names the element that breaks it.

The renderer serves the page's folder at `/`, the kit at `/mk/`, three.js at `/three/`, and two fonts at `/mk-fonts/inter.woff2` and `/mk-fonts/jakarta.woff2`. Put any other font (a brand face, Devanagari, other scripts) next to the page as a woff2 and declare it with `@font-face`; never rely on system fonts. Draw icons (stars, ticks) as SVG or canvas shapes, not font glyphs.

### Time and text (`/mk/core/index.js`)

| Helper | What it does |
| --- | --- |
| `clamp(x, a=0, b=1)`, `lerp(a, b, k)`, `seg(t, a, b)` (0..1 progress through [a, b]), `remap` | basics |
| `ease.linear / inOutCubic / outCubic / outExpo / inOutSine / ...` | eases for 0..1 |
| `spring(t - t0, f, z)`; `springs.heavy / soft / ui / snappy(t - t0)` | closed-form damped springs, 0 to 1 (ui overshoots) |
| `kf([[t, v], [t, v, ease], ...])(t)` | eased keyframes (camera moves) |
| `track(v0, [[t, value, f?, z?], ...])(t)` | a value that springs to new targets |
| `drift(t, amount, seed)` | `[dx, dy, rot]` idle float |
| `rng(seed)`, `noise1(t, seed)`, `fbm1`, `scatter(n, seed, [w, h, d])` | seeded randomness |
| `split(el, { chars })` | split text into word or letter spans, once |
| `riseBlur(parts, t, t0, { gap, dur, rise, blur, tOut })` | words rise and un-blur in (and out at `tOut`) |
| `slam(parts, t, t0)`, `pop(el, t, t0)` | a heavy landing; a UI pop with overshoot |
| `countUp(to, t, t0, dur, fmt)`, `prepareOdometer(el, '1,240')` then `odometer(el, t, t0)` | rolling numbers |
| `sheen(parts, t, t0, { container })` | a light sweep across text that has landed |
| `cue(t, kind, note)`, `query(key, fallback)` | a sound cue; a `?key=value` from the URL |

### The studio (`/mk/studio/studio.js`)

`const S = await makeStudio({ W, H, look: 'light' | 'dark', accent, fov })` gives a lit three.js studio: `S.scene`, `S.camera`, materials `S.M.titanium / chrome / blackGlass / frosted / glass / pearl / pvc / ceramic(colour)`, and objects to `S.scene.add(...)`:

| Object | Notes |
| --- | --- |
| `S.phone(screenTex)` | a phone; `phone.userData.at(u, v)` is a point on its screen (0..1), for touches |
| `S.card(faceTex, backTex)` | a printed card in true colour |
| `S.tile(markTex, colour)` | a glossy ceramic app tile |
| `S.star(size)`, `S.orb(radius, glow)`, `S.ring(radius, tube, arc, material)` | hero objects |
| `S.shadow(w, d)` | a soft contact shadow on the floor |
| `S.canvasTex(canvas)` | a texture from a 2D canvas: draw a phone's UI on the canvas every frame, then `tex.needsUpdate = true` |
| `S.el('<div class="x">...</div>')` | an HTML overlay in `#ov` |
| `S.proj(object, [x, y, z])` | where a 3D point lands on screen, to pin overlays and touch circles |
| `S.grain(t)`, `S.render()` | the last two calls in `frame(t)` |

The four templates in `examples/` (in the package) are complete films that use all of this. Read one before writing your first page.

## Pitfalls

| What goes wrong | Do instead |
| --- | --- |
| A line and its picture disagree ("the shop with more reviews" while the tap lands on the one with fewer) | Read every line against its picture before rendering |
| Text near the edges of a 9:16 film is covered by the app's buttons | Keep type out of the top 14% and bottom 20% |
| `Math.random`, timers, CSS transitions | Frames differ between renders; use `rng(seed)` and set every style from `t` |
| System fonts | Different type on every machine; embed font files |
| Hindi or Marathi type with a Latin font | Missing glyphs; embed a Devanagari font (Noto Sans Devanagari) |
| A brand name read wrongly by the voice | Spell it for the voice as it is said; on screen as it is written |
| Big renders in a synced folder, or two renders at once | Write outside the synced folder; one render at a time |
| A fast UI element with only 1-2 blur samples | Stacked copies; give it 4 samples, a softer spring, or blur it in proportion to its speed |

## Commands

```
npx motion-kit create <folder> [--template name]   a new film folder, ready for you to edit
npx motion-kit preview <page.html>                 a live preview with a timeline; reloads on save
npx motion-kit check <page.html> [--json]          problems, in plain words, with the fix for each
npx motion-kit stills <page.html> --at 1,2.5 --out dir
npx motion-kit sheet <page.html> --step 0.5 --out sheet.jpg
npx motion-kit render <page.html> --preset draft|standard|master --out film.mp4 [--from s --to s] [--gl gpu --hw]
npx motion-kit say "text" --out a.wav [--lang hi] [--voice name]
npx motion-kit sound <film.mp4> [--voice-lines lines.json] [--music synth|file.wav] --out film-sound.mp4
npx motion-kit verify <film.mp4>
npx motion-kit doctor [--bench]
npx motion-kit ffmpeg <args>                       the bundled ffmpeg (crops, frame grabs)
```
