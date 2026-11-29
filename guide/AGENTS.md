# Making films with motion-kit

For an AI assistant (Claude, Codex, Cursor, Gemini CLI, Copilot, Windsurf, Cline or any other) helping someone make a video with [@nayaverse/motion-kit](https://github.com/suhelali14/nayaversse-motion-kit). This page is all you need for most films. Do not read the kit's source: it costs a lot and tells you nothing this page and `guide/API.md` do not.

Run every command as `npx @nayaverse/motion-kit <command>` from the film folder (the one holding `film/` and `package.json`). Never run `create` inside a film folder.

## Who you are working for

Assume the person does not write code. They describe the film; you do the rest.

- Run every command yourself. Show them the film and frames, not code.
- Ask once, in one message, then work. Only "what is it about" is required; decide the rest and say what you chose.
- **Never invent facts.** No made-up customer counts, prices, ratings, reviews or quotes. A number goes on screen only when they gave it. A logo only when they supply the file; otherwise their name in type. Never another company's brand or look.
- Copy names concrete things. Not "seamless", "game-changer", "revolutionary", "unlock".

## The short way: describe the film, run one command

Most product, app and brand films are a list of scenes. You write `film/film.json`; the kit art-directs, records the voice, renders, adds the score and effects, checks the result and hands you one small picture to look at.

```json
{
  "size": "16:9",
  "look": "midnight",
  "brand": { "name": "Orbit", "tagline": "Every review, answered.", "accent": "#4f8cff", "accent2": "#9b5cff" },
  "scenes": [
    { "scene": "hook", "text": "Reviews pile up *faster than you can answer.*", "say": "Reviews pile up faster than you can answer." },
    { "scene": "problem", "lines": ["Five apps.", "Forty tabs.", "No time."], "items": ["Maps", "Email", "Chat", "Social"], "say": "Five apps. Forty tabs. No time." },
    { "scene": "reveal", "kicker": "Meet", "screen": "dashboard", "say": "Meet Orbit." },
    { "scene": "feature", "text": "Reply in *one tap.*", "visual": "flow", "say": "Reply in one tap." },
    { "scene": "finale", "text": "One inbox. *Every review.*", "say": ["One inbox. Every review.", "Orbit."] }
  ]
}
```

1. `npx @nayaverse/motion-kit scenes` lists every scene and the fields it reads (hook, problem, reveal, feature, stat, title, finale). Read it once.
2. Write `film/film.json` (a new folder starts with a sample for a made-up brand: read it, then replace all of it). `*stars*` mark the words to emphasise. `say` is what the voice says for that scene (leave it out for no voice). `seconds` fixes a scene's length; without it the scene fits its voice.
3. `npx @nayaverse/motion-kit make` makes the film: voice, picture, score, effects, checks. It works in the background and this command returns within about 100 seconds, either with the result or with a line saying how far it is.
4. While it says it is still making the film, run `npx @nayaverse/motion-kit wait` and nothing else, again and again, until it prints the result. Each call waits up to 100 seconds. Do not sleep, list folders, read logs or start another command: `wait` is the only thing to do.
5. The result names one contact sheet (one image, a frame per scene). **Look at that sheet**, not at full-size stills. If a line reads badly or a scene is wrong, fix `film.json` and run `make` again; otherwise tell the person where the film is (`out/`) and what you chose for them.

If `make` says the voice does not fit a scene, nothing was rendered: shorten that scene's `say`, or remove its `seconds`, and run `make` again. A line that is only a little long is said slightly faster automatically; the result tells you where.

For a long film (over a minute), or when you are unsure of the scenes, `make --preset draft` first gives a small quick copy to judge.

What you set, in words: `size` (16:9, 9:16, 1:1, 4:5), `look` (midnight, aurora, ember, gold, mono), the brand's two colours, `voice` (`{ "lang": "hi" }`, a voice name, or `false`), `music` (`"score"`, a file of their own, or `false`), `mood` (dark, warm).

Screens (dashboard, flow, chart, radar) show sample titles and numbers, marked "sample data". For a real product put its own titles and numbers in the scene's `data` and add `"sample": false`, but only numbers the person gave you.

`make` is safe to run again: recorded lines are kept until their words change, and a render picks up where it stopped.

## Spend little

Every line a command prints, and every file you open, is read again on each later step. So:

- One `make`, then `wait` until it is done: never separate voice, render and sound commands, and never polling of your own.
- Look at the one contact sheet, not many stills. Ask for a full-size still (`stills --at 12.5`) only for a frame you doubt.
- Do not open kit source, `node_modules`, or rendered JSON files. Do not print long logs; add `--json` only when you need a field.
- Do not run `doctor --bench` unless a render is slow or fails.
- Change `film.json` and run `make` again, instead of writing code, whenever a scene can say it.

## When the film needs more than scenes

Write the page by hand only when the film needs something no scene gives: the person's own video (a talking reel, a screen recording), words behind a person, a custom 3D set piece, a look the scenes do not have.

- `guide/API.md` (or `npx @nayaverse/motion-kit api`): every function on one page. Read this, not the source.
- `guide/CUSTOM.md` (or `npx @nayaverse/motion-kit guide custom`): the full method for hand-written films, footage and high-budget reels: brief, key frames, animation rules, sound, pitfalls.
- `npx @nayaverse/motion-kit parts` lists ready pieces with working code; `create <folder> --template <name>` starts from a finished example.

A custom page can still use the scene runtime's pieces (the product screens, the crystal, panels, the backdrop): see `/mk/film/` in the API page.

## Through MCP (a chat app)

The same steps as tools: `scenes`, `write_file` (film/film.json), `make_film` then `job_status`, `stills`, `preview`. `guide` returns this page; `guide` with `topic: "custom"` or `"api"` returns the others.

## If something goes wrong

- `make` says film.json needs fixing: it names each field. Fix and run again.
- `wait` says the make stopped: run `make` again; it keeps the recorded voice and the frames already rendered.
- The voice could not be recorded: the free neural voice needs Python with `pip install edge-tts` and the internet. Without it the computer's own voice is used for every line (flatter). Say which one they got.
- No browser: `npx playwright-core install chromium`.
- Render fails at the end in OneDrive, Dropbox or iCloud: render with `--out` outside the synced folder.
- A scene's voice is longer than its `seconds`: shorten the line or remove `seconds`.
