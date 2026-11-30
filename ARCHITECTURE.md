# Architecture

How motion-kit turns a description into a film, and where new engines plug in. For contributors; people making films read `guide/AGENTS.md`.

## One description, refined in stages

```
film.json ──► validate ──► plan ──► compile ──► stage
(the film      (schema +     (when every   (scenes into     sketch   key frames of every scene, seconds
 as data)       plain-words   scene starts:  a page and one   draft    the whole film, small and silent
                fixes)        fixed lengths  timeline)        final    1080p or 4K, motion blur, sound, checks
                              and voice)                      real     (next) 3D devices and studio, physically lit
                                                              photo    (later, optional) path-traced hero shots
```

The description never changes between stages; only the renderer does. A person or an assistant iterates on the cheap stages and pays for the expensive one once. That is also why described films cost an assistant a fraction of the tokens of writing a film by hand: it writes 2 to 4 KB of data, not 30 to 50 KB of code, and each check is a short summary and one picture.

## The pieces

| Layer | Where | Rule |
| --- | --- | --- |
| Description | `film.json`, `src/web/film.schema.json`, `src/web/plan.js` | Data only: what is shown and said. Every field is checked; a misspelt one is an error with its fix. Figures are text and land exactly as written. |
| Recipes | `src/web/scenes.js` | Each scene type lays out its stage and writes its moves on the shared timeline. Motion rules are built in (eases by role, holds by reading time, staggers, entrances that vary), so descriptions never carry them. |
| Product screens | `src/web/ui.js`, `src/web/devices.js` | Screens are real HTML at their native size inside devices; parts are found by their visible label (a tap on "Create Invoice"). |
| Styles | `src/web/look.js` (`STYLES`, `styleTokens`), `src/web/sketch.js`, the `.mk-style-*` rules in `web.css` | How a film is drawn, apart from what it shows: palette rules (toon colours are the brand colour's complement, computed), line, shadow, type and motion (entrances, device turn, springiness) as parameters. The sketch style draws edges and chart lines with Rough.js after layout, seeded. The same description renders in every style. |
| Timeline | `src/web/runtime.js` | Every property is a pure function of time; any frame renders alone and identically. Registered as `window.__timelines`, the interface HyperFrames' runtime drives, so films are portable to that format. The timeline also answers the renderer: how far things move in a frame (motion-blur samples) and whether a frame changes at all (reused frames). |
| Renderer | `src/render/` | A browser drives `SCENE.frame(t)` and captures; chunks render in parallel, resume after a crash, check themselves against fresh frames and are verified as a file. The graphics card for HTML films, software drawing for identical pixels anywhere. |
| Checks | `src/qc/` | The page (text off frame, contrast, overlaps, empty frames after cuts, missing glyphs) and the file (frames, colour tags, black or long still stretches, loudness). Text meant to be soft (a device out of focus, an entrance in flight) is not judged. |

## Render engines

A scene draws into layers that one page composites, so engines can be mixed in one film. Each engine is an adapter with the same small surface: build from the scene's data, `frame(t)` from the shared timeline, and say when it changes.

| Engine | Status | Use |
| --- | --- | --- |
| HTML and CSS 3D | default since 0.7 | Product screens, type, devices, camera moves. Sharp text, exact layout, fast. |
| three.js | in the kit since 0.3 | The 3D studio of 0.6 (`"engine": "3d"`), `world.js` sets, custom pages. |
| PlayCanvas | in the kit since 0.7 (`"devices": "3d"`, the default in clean and cinematic) | Real hardware around the live HTML screens and objects made from code, in physically based light (`src/web/real.js`, `shapes.js`, `props.js`). About 0.2 s a 1080p frame with motion blur on a laptop graphics card. MIT. |
| Babylon.js | possible adapter | If a scene needs what PlayCanvas lacks (its rendering pipeline has screen-space reflections and motion blur built in). Apache 2.0. |
| Blender (Cycles) | optional, later | Path-traced hero shots and simulations, driven headless, for films that ask for photoreal 3D. Needs Blender installed and sustained graphics-card time, so never by default on a laptop. GPL: run as a separate program, never linked. |

## 3D from code

Everything 3D is made by formula: no model files, no photographs, nothing copied from a product. Each
piece is a published method, so it can be checked and extended.

| Piece | Where | Method and source |
| --- | --- | --- |
| Devices around live screens | `real.js` | The screen stays HTML; its exact 3D placement is read from the page's own transforms each frame and solved into the engine's: CSS scales x and y but never depth, so the 3x3 is split by a singular value decomposition (Jacobi eigenvalues, after Golub and Van Loan) into two rotations and a scale, drawn as a parent and a child node. The lens is a pinhole matching CSS perspective, off-centre. Each device has its own 3D context and canvas, ordered by depth each frame, so a nearer device covers a farther one, body and screen alike. |
| Studio light | `real.js` (`LIGHTS`, `envAt`) | A light environment written as a function: a sky-to-ground gradient, a bright sweep behind the product, a dark side toward the lens, and soft boxes as rectangles on the sphere. Drawn into an environment map and prefiltered by the engine (GGX importance sampling: Karis 2013, Real Shading in Unreal Engine 4); materials are physically based (Burley 2012, Physically Based Shading at Disney); tone mapping is Khronos PBR Neutral. |
| Screen glass | `real.js` (`GLASS_FRAG`) | The same studio function evaluated in the shader and reflected by Fresnel's law (Schlick 1994), added in sRGB by the slope of the curve so a light screen is never veiled. |
| Contact shadows | `real.js` (`SHADOW_FRAG`) | The exact signed distance to the device's rounded footprint, with a tight Gaussian and a wide exponential falloff: an approximation of the ambient occlusion of a box over a floor. |
| Shapes | `shapes.js` | Rounded slabs with filleted edges (offset curves), rings between outlines, surfaces of revolution (lathe), sheets bent by a height function, tubes swept along a path with parallel-transport frames (Bishop 1975, There is more than one way to frame a curve), and any signed distance function meshed by surface nets (Gibson 1998, Constrained elastic surface nets). Distance functions compose by min, max and the smooth minimum (Hart 1996; Quilez). Every shape is tested for closed, outward-facing triangles. |
| Objects | `props.js` | Coins, cards, receipts, pages, mugs, boxes, hourglasses, money bags and bar charts from those shapes, with printing painted by code. They take the place of the pictures of the same names in clean and cinematic films and turn in the devices' light. |
| Figures | `figures.js` | Arithmetic, not learning: totals equal their rows, a label reads one figure on every screen, a total over a period is the chart's sum, a percentage matches the chart, a weekday matches its date (proleptic Gregorian), rupees group in lakhs. A learned model would guess where arithmetic is exact. |

Next, by the same rule: a physical daylight sky (Preetham, Shirley and Smits 1999; Hosek and Wilkie 2012)
for outdoor scenes; shops and streets by shape grammars (Mueller et al. 2006, Procedural Modeling of
Buildings); plants by L-systems (Prusinkiewicz and Lindenmayer 1990); objects scattered without overlap
by Poisson-disk sampling (Bridson 2007); textures from Perlin and Worley noise (Perlin 1985 and 2002;
Worley 1996), already in `src/math/noise.js`.

## Strictness

- `npm run typecheck`: TypeScript checks the engine's JavaScript (`tsconfig.json`; JSDoc types where inference is not enough). The engine stays plain JavaScript modules so a browser runs them with no build step.
- `npm test`: the timeline's semantics (seek order, chaining, staggers, eases, change detection), figures, descriptions, the schema against the sample film, and the rest of the kit.
- Every change to the engine is judged twice: by measurement (tokens, requests, time, render seconds) and by a blind review of contact sheets against films made without the kit and with other engines.
