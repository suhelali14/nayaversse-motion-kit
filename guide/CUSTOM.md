# Hand-written films with motion-kit

The full method for a film written as its own page: the person's own footage, high-budget reels, custom 3D, or a look the described scenes do not have. For a product, app or brand film that scenes can describe, use the short way instead (`AGENTS.md`: write `film.json`, run `make`); it is far less work. `guide/API.md` lists every function on one page.

Instructions for an AI assistant (Codex, Cursor, Gemini CLI, GitHub Copilot, Claude, Windsurf, Cline or any other) helping someone make a video with [@nayaverse/motion-kit](https://github.com/suhelali14/nayaversse-motion-kit).

A motion-kit film is one HTML page that can draw any moment of the film from a time value. motion-kit renders it to an MP4: motion blur, sound, and a check of the finished file. Everything on screen is made in code, including lit 3D objects, phone screens, glass UI, kinetic type and light. No image or video models and no stock footage: the type, UI and numbers on screen are exactly what you write.

**Where you are.** If this file sits in a film folder (it holds `film/index.html` and `package.json`), the film is `film/index.html`: edit that page. Never run `create` inside it. Run commands from this folder with `npx @nayaverse/motion-kit <command>` (always the full name: a bare `npx motion-kit` could fetch an unrelated package) or the npm scripts in `package.json` (`npm run preview`, `npm run check`, `npm run draft`, `npm run render`). If `node_modules` is missing, run `npm install` first.

**If you reach motion-kit through MCP tools** (a chat app), the commands below map to tools: `create` is `new_film`, `check` is `check`, `stills` and `sheet` are `stills`, `preview` is `preview`, `render` is `render` then `job_status`, `say` is `voice`, `sound` is `sound`, `doctor` is `doctor`. Skip what has no tool (installing a browser, ffmpeg frame grabs); `stills` covers looking at frames.

## Who you are working for

Assume the person does not write code. They describe the film; you do everything else.
- Run every command yourself. Never ask them to edit a file or run a terminal command you could run.
- Speak plainly. Show them frames (images) and the preview link, not code, unless they ask for code.
- Ask once, in one message, then work. Stop for their approval at the two points marked **STOP** below.
- Tell them how long a render will take before you start one, using the numbers `doctor --bench` printed on their machine.
- If you cannot view images, run `check --json` and ask the person to look at the frames and the preview.

## 0. Check the machine (once)

```bash
npx @nayaverse/motion-kit doctor --bench
```

This prints the machine's tier and how long a film takes there. Tell the person in one line, with the numbers it printed. If it says there is no browser, run `npx playwright-core install chromium`.

The free neural voice (step 6) needs Python with `pip install edge-tts`. If Python is there and edge-tts is not, install it. Without Python, the computer's own voice is used: flatter, often without Hindi or Marathi, and with estimated word times. Tell the person which one they will get.

| Tier | Machine | Use |
| --- | --- | --- |
| Lite | under 8 GB RAM | `--preset standard`, one worker (picked automatically); check timing with `draft` first |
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

`film/index.html` started from a template. Use it for its structure (the `frame(t)` pattern, the studio, the overlays), then give the film its own layout, copy, colours and poses. Templates show the API, not a design, and their numbers are examples: replace every figure with one the person gave, or remove it. Other templates are in `node_modules/@nayaverse/motion-kit/examples/<name>/index.html` (`npx @nayaverse/motion-kit templates` lists them): read one there if it is closer to the request; never run `create` in this folder.

Build each scene's busiest moment, then:

```bash
npx @nayaverse/motion-kit check film/index.html          # mistakes, in plain words, with the fix for each
npx @nayaverse/motion-kit stills film/index.html --at 1.5,3,4.5 --preset standard --out frames   # times inside the film
```

Look at every frame yourself at full size (`check` catches a lot, but only your eyes judge the look). Fix anything clipped, overlapping, too small, too big, washed out or empty. Then show the person the frames with one line per scene, and give them the live preview (it keeps running; start it in the background):

```bash
npx @nayaverse/motion-kit preview film/index.html        # prints a link; the page reloads when you save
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
npx @nayaverse/motion-kit check film/index.html          # must say "No problems"
npx @nayaverse/motion-kit sheet film/index.html --step 0.4 --out frames/sheet.jpg      # timing and framing at a glance
npx @nayaverse/motion-kit render film/index.html --preset standard --from 4 --to 5.5 --out out/blur.mp4   # each fast move
npx @nayaverse/motion-kit render film/index.html --preset draft --out out/draft.mp4    # the review copy
```

Stills and sheets take one sample per frame, so motion blur only shows in a rendered clip: look at its frames (`npx @nayaverse/motion-kit ffmpeg -i out/blur.mp4 -vf fps=10 frames/blur-%02d.jpg`). Look at stills just before and after every cut (at -0.2, -0.1, 0, +0.1 and +0.2 s from it).

Send the draft. **STOP** for changes. Then the final:

```bash
npx @nayaverse/motion-kit render film/index.html --preset standard --out out/film.mp4  # 1080p; --preset master is 4K
```

Cloud sync (OneDrive, Dropbox, iCloud Drive) locks a growing video file and kills the encoder. If this folder's path contains one of them, render the final outside it: `--out "$HOME/Videos/<name>.mp4"` (in PowerShell, `--out "$env:USERPROFILE\Videos\<name>.mp4"`; on a Mac, `~/Movies/<name>.mp4`), and tell the person where it is. Run one render at a time.

## 6. Voice and sound (no re-render)

```bash
npx @nayaverse/motion-kit say "Pick a time that suits you." --out vo/a1.wav     # free voice; --lang hi for Hindi
npx @nayaverse/motion-kit sound out/film.mp4 --voice-lines vo/lines.json --music synth --out out/film-sound.mp4
npx @nayaverse/motion-kit verify out/film-sound.mp4
```

`vo/lines.json` places each line: `[{ "file": "a1.wav", "t": 0.9 }, { "file": "a2.wav", "t": 4.6 }]` (paths relative to the JSON file). Each `say` also writes `a1.words.json` with the time of every word. `sound` places the page's cues, ducks the music under the voice, mixes to -16 LUFS and puts it on the film. You cannot listen: ask the person to listen once at low volume and say whether any effect is too loud.

## The person's own footage (talking-head reels, vlogs, screen recordings)

When they give you a raw clip, start from the `talking-reel` template (`node_modules/@nayaverse/motion-kit/examples/talking-reel/index.html`; it explains itself at the top).

1. Transcribe the whole raw clip first and read it with its pauses: `npx @nayaverse/motion-kit transcribe my-clip.mov --out frames/raw-words.json`. Decide what to keep: drop repeated phrases and false starts, tighten long pauses. Cut only inside pauses, never inside a word.
2. Prepare it: `npx @nayaverse/motion-kit footage my-clip.mov --out film/footage --keep 0.45-5.6,5.9-7.5 --zoom 1.2 --focus 0.5,0.4`. iPhone HDR is made normal colour, the rotation is applied, the clip's location data is dropped.
3. Captions: `npx @nayaverse/motion-kit transcribe film/footage/audio.wav --out film/footage/words.json`, then read it and fix misheard names and numbers. **Captions are the words actually said**, never a tidied script. Ask the person about every name and number.
4. Design over it: title, name card, punch-ins on key words, graphics that show what is being said, the person's own B-roll (prepare it the same way into another folder). Keep text off the face and out of the top 14% and bottom 20%.
5. Sound: the clip's own sound is the voice: `npx @nayaverse/motion-kit sound out/film.mp4 --voice film/footage/audio.wav --music synth`.

## High-budget reels (when they ask for "premium", "studio", "high-budget", or text behind them)

The bar is a studio motion team, not a template. The kit's example `node_modules/@nayaverse/motion-kit/examples/studio-reel/index.html` (Day 1 of a founder's series) shows every piece below working together; read it first.

**Structure.** About six shots of 2.4-4 s, alternating the speaker and full 3D, one hero idea per shot:
1. Hook (speaker): a giant number or word BEHIND their head (the head overlaps the bottom of the letters), rolled in like an odometer or slammed, with a small serif-italic kicker above it.
2. Full 3D: the topic's hero object on a glowing grid floor under light shafts, the big title above, a physical moment (a drop with a bounce and a shockwave).
3. Speaker: objects orbiting them on a tilted ring, passing in front and behind (depth split), and a glass chip that pops in and ticks.
4. Punch-in: the speaker cropped hard (prepare a second footage folder with `--zoom 1.9`), two lines of text on the free side, one drawn on as an outline, one wiped in with a glowing edge, both tucked behind the shoulder.
5. Full 3D: things falling and stacking with weight, a big word with an object weaving through it (behind, then in front).
6. Full 3D close: the hero object launching up through rings, a title slam, a glass button a cursor clicks.
Choose objects that mean the topic (failure: a seal with a cross; code: blocks with brackets; growth: a coin with an arrow). Vary the camera, the objects and which shots go 3D from film to film.

**Layers, back to front:** graded footage, a soft backlight glow, words behind the person, 3D behind (`glBack`), the person (`clip.cut(canvas, t)`), words in front, 3D in front (`glFront`), UI and captions. `world(S).renderSplit(glBack, glFront, (o) => o.userData.front, objects)` draws each object into the right layer; set `userData.front` from its depth every frame.

**Pieces:**
- Footage: `footage` (a second folder for the punch-in), then `matte` on each (about 0.4 s a frame on six cores; check the edges at full size over a busy frame).
- 3D (`/mk/studio/world.js`): `coin({ icon })`, `block({ icon, color })`, `ring()`, `shock()`, `gridFloor()`, `shafts()`, `particles()`, `bloom()` (opaque shots only), `render({ bloom })`, `renderSplit()`. Icons: arrowUp, check, cross, code, play, star, rocket, bolt, or a short string.
- Type: Anton (`/mk-fonts/anton.woff2`) for big words with a white-to-tint gradient on every letter (`.big .mk-ch { background: linear-gradient(...); background-clip: text; color: transparent }`), Playfair italic (`/mk-fonts/playfair-italic.woff2`) for kickers with the key word in the accent colour, a bold sans for one-line captions with the topic words in the accent (`caption(el, lines, t, { emphasis })`).
- Motion (`/mk/core/index.js`): `splitMasked` + `maskRise` (letters out of the baseline), `slam`, `rollDigits`, `strokeDraw`, `wipeGlow`, `sheenStyle`, and between shots `cutFx` + `zoomBlur` with a light streak.
- Palette: near-black tinted toward ONE accent; grade the footage toward it (a soft-light tint layer, a darker floor, a backlight glow).

**Checks:** run `check` (it catches collisions and stale states), then look at every shot at its start, mid-motion and settled: no text clipped, no caption over the face, no object over the key word, no empty first frame, no rectangular halos, no dark fringe where hair crosses text.

## Real brands, editable words, many versions

- Start from the real brand: `npx @nayaverse/motion-kit brand <their website> --out film/brand.json` (MCP: `brand`) gives the name, description, colours, fonts and logo. Use them, and confirm them with the person.
- Put every word, number and colour the person may want to change in `content({...})` (from `/mk/core/index.js`), and use `esc()` when a value goes into HTML. The preview's Edit panel then lets them change it without code.
- When they want versions (other prices, products, offers, languages), write one row per version in a CSV or JSON and run `npx @nayaverse/motion-kit batch film/index.html --data versions.csv` (MCP: `batch`). The `offer-ad` example shows the pattern.
- `check` also looks at design: hard-to-read text, crowded frames, empty frames. Fix its warnings like any other.

## Their own idea: build from parts

Most requests match no template. Do not force one. Run `npx @nayaverse/motion-kit parts` (MCP: the `parts` tool) to see every reusable piece, and `parts --show <name>` for its import line and the working code where an example uses it. Compose the film from parts (`/mk/parts/index.js`: `bigWords`, `kicker`, `glassChip`, `cursorPress`, `shots`, `orbit`, `slamDrop`, `dropStack`, `launch`; plus the core motion and the studio and world objects), with your own layout, timing and colours. Copy a few lines from an example when a part needs adapting; never copy a whole template's look.

## Sound: measure it, since you cannot hear it

`sound --music synth` scores the film in code, fitted to its cuts and `riser` cues, and keeps the words clear on its own (it measures the voice against everything else and re-mixes if needed). Then run `npx @nayaverse/motion-kit listen out/film-sound.mp4 --footage film/footage` (MCP: `listen`) and fix every WARN: loudness, music under the voice, masked speech, effects louder than the voice, clicks at joins. Still ask the person for one listen at low volume.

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
import { defineScene, cue, springs, kf, ease, drift, split, riseBlur, query } from '/mk/core/index.js';
import { makeStudio } from '/mk/studio/studio.js';
await document.fonts.load('800 80px Jakarta');
// quality comes from the render preset (?quality=low|mid|high): pass it on, or presets cannot scale the studio
const S = await makeStudio({ W: 1920, H: 1080, look: 'light', accent: '#2f6bff', quality: query('quality', 'mid') });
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

**The one rule: `frame(t)` sets everything from `t` alone.** No timers, no `requestAnimationFrame`, no CSS transitions or animations, no state carried between frames, no `Math.random` or `Date.now` (use `rng(seed)`). Any frame must render correctly on its own, in any order. `check` tests this and names the element that breaks it.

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

All as `npx @nayaverse/motion-kit <command>`:

```
create <folder> [--template name]   a new film folder (not inside an existing one)
footage <clip> --out film/footage [--keep a-b,c-d] [--zoom 1.2 --focus 0.5,0.4]   the person's own clip, ready for the page
transcribe <audio|video> --out words.json [--lang en|hi]   word times for captions (Python + faster-whisper)
matte <footage dir>                 the person cut out of every frame, for words and 3D behind them (Python + opencv-python)
templates                           the templates, with what each shows
preview <page.html>                 a live preview with a timeline; reloads on save
check <page.html> [--json]          problems, in plain words, with the fix for each
stills <page.html> --at 1,2.5 --preset standard --out frames
sheet <page.html> --step 0.5 --out frames/sheet.jpg
render <page.html> --preset draft|standard|master --out out/film.mp4 [--from s --to s] [--gl gpu --hw]
say "text" --out vo/a1.wav [--lang hi] [--voice name]
voices                              which speech engines work on this machine
sound <film.mp4> [--voice-lines vo/lines.json] [--music synth|file.wav] --out out/film-sound.mp4
verify <film.mp4>
doctor [--bench]
ffmpeg <args>                       the bundled ffmpeg (crops, frame grabs)
```
