# Making films with motion-kit

For an AI assistant (Claude, Codex, Cursor, Gemini CLI, Copilot or any other) making a video with [@nayaverse/motion-kit](https://github.com/suhelali14/nayaversse-motion-kit). This page is all you need. Do not read the kit's source or examples folder: it costs a lot and tells you nothing this page does not.

Run every command as `npx @nayaverse/motion-kit <command>` from the film folder.

## Who you are working for

Assume the person does not write code. They describe the film; you do the rest. Ask once, in one message, then work; decide what they left open and say what you chose. If they have not said how it should look, that message also asks which style they want: `clean` (a premium product film with real-looking devices, the default), `toon` (a cartoon: flat colours from their brand colour, bold outlines, springy motion), `sketch` (drawn by hand, lines drawing themselves on paper) or `cinematic` (large-format cinema: a letterboxed frame that opens for the product, low-key light, slow heavy camera, cuts through black); and for `clean`, which ground: a bright white studio (`studio`), warm paper (`paper`), cool `mist`, or a dark stage (`midnight`, `graphite`, `aurora`, `ember`, `gold`, `mono`). A brief that already describes the look needs no question. **Never invent claims**: no made-up statistics, growth figures, ratings, reviews, customer counts or quotes about the product; the figures they gave go on screen exactly. A logo only from a file they supply; otherwise their name in type. Copy names concrete things, not "seamless" or "revolutionary".

**Make the screens look shipped.** Believable example records inside the app are expected (customer names, invoice numbers, dates, amounts, a status); new claims about the product are not. What each screen needs:

- A desktop dashboard: `subtitle` (the date), 3 or 4 `stats` each with a note, a `chart` with 6 to 12 `labels` and `values` that move like a real business (ups and downs, never a straight ramp or a flat end), and a `list` of 5 or 6 records. `make` stops on a dashboard without a list.
- A phone home: a `hero` figure, 2 `stats`, the main `button`, and a short `list` (it borrows the dashboard's rows when it has none).
- A form: 4 rows (who, what, how much, when), often a `toggle`, a `total` and the button. It opens as a sheet over the screen before it.
- A result: its title, the amount, a `note` (from whom), 3 or 4 detail rows (number, paid via, date, status).

Keep the story consistent: the same customer and amount on the form and the receipt, pending rows that add up to the pending total, chart values that add up to a total that is their sum, and a record made in the film with the next number (INV-0129 when the list ends at INV-0128). Record numbers run past every count shown: with 128 invoices paid and 4 pending, the newest is INV-0132 or later, never INV-0128. Show the problem, not only say it: an opener with `"props": "papers"` can carry 2 to 4 `notes`, the questions a business run by hand keeps asking ("Who paid?", "Invoice #??", "Due when?"); they float as cards around the line. A caption on a `flow` scene says what happens ("Create an invoice in *one tap.*"), with a one-word `kicker` above it.

## Describe the film, run one command

A film is `film/film.json`: the brand, the product's screens as data, and a list of scenes. The kit lays out the devices and screens, times every move, counts figures up, draws charts, taps buttons, records the voice, scores it and renders. Motion, easing, holds and transitions are already art-directed: you choose what is shown and said.

```json
{
  "size": "16:9", "fps": 30, "look": "studio",
  "brand": { "name": "Careline", "accent": "#0E9F6E", "tagline": "Your clinic. *Fully booked.*" },
  "app": {
    "user": "Sunrise Clinic",
    "screens": {
      "today": { "on": "desktop", "title": "Today", "subtitle": "Thursday, 12 March", "nav": ["Today", "Appointments", "Patients", "Billing"], "action": "New appointment",
        "stats": [["Appointments", "42", "6 still to come"], ["Collected", "₹38,400", "Today"], ["Waiting", "3", "Now"]],
        "chart": { "title": "Visits", "type": "bars", "labels": ["Mon", "Tue", "Wed", "Thu"], "values": [31, 36, 38, 42] },
        "list": { "title": "Next up", "rows": [["Anita Rao", "10:30 · Dr. Mehta", "₹600", "Confirmed"], ["Vikram Shah", "10:45 · Dr. Iyer", "₹800", "Waiting"], ["Meera Pillai", "11:00 · Dr. Mehta", "₹600", "Confirmed"], ["Arjun Das", "11:15 · Dr. Iyer", "₹800", "Booked"]] } },
      "home": { "on": "phone", "title": "Careline", "hero": ["Next visit", "Today, 10:30", "Dr. Mehta"], "stats": [["Visits", "12", "This year"], ["Due", "₹0", "All paid"]], "button": "Book a visit", "tabs": ["Home", "Visits", "Profile"] },
      "book": { "on": "phone", "title": "Book a visit", "form": [["Patient", "Arjun Das"], ["Doctor", "Dr. Iyer"], ["Day", "Thu, 12 Mar"], ["Time", "11:15 am"]], "toggle": ["Remind me by SMS", true], "total": ["Fee", "₹800"], "button": "Confirm visit" },
      "booked": { "on": "phone", "success": { "title": "Visit booked", "value": "Thu, 11:15 am", "note": "with Dr. Iyer", "rows": [["Token", "B-14"], ["Fee", "₹800"], ["Pay", "At the clinic"]] }, "button": "Done" }
    }
  },
  "scenes": [
    { "scene": "statement", "seconds": 2.5, "text": "Still booking patients *on paper?*", "props": "papers", "notes": ["Who's next?", "Fee paid?"] },
    { "scene": "reveal", "seconds": 2.5, "devices": ["today", "home"], "tagline": "Appointments and payments in one place." },
    { "scene": "screen", "seconds": 3.5, "stage": "keep", "screen": "today" },
    { "scene": "flow", "seconds": 4, "stage": "keep", "kicker": "Booking", "text": ["Patients book in two taps.", "Visit *confirmed.*"],
      "steps": ["home", { "tap": "Book a visit", "then": "book" }, { "tap": "Confirm visit", "then": "booked" }] },
    { "scene": "endcard", "seconds": 3, "url": "careline.example" }
  ]
}
```

1. Write `film/film.json` (a new folder starts with a full sample like the one above: replace all of it). `*stars*` mark accent words. `seconds` fixes a scene's length, so a storyboard's exact times are kept. `say` adds a voice line to a scene; leave it out for no voice.
2. `npx @nayaverse/motion-kit make` checks the description, renders, adds sound and checks the film. It runs in the background and returns within about 100 seconds with the result or how far it is.
3. While it says it is still making the film, run `npx @nayaverse/motion-kit wait` and nothing else until it prints the result.
4. **Look at the one contact sheet it names.** If something is wrong, change `film.json` and run `make` again. To check a new description quickly first, `make --sketch` gives the key frames of every scene in seconds, without rendering the film. For a frame you doubt: `npx @nayaverse/motion-kit stills film/index.html --at 8.5 --preset standard`.

If the description has a mistake, or a screen that would read as a wireframe, `make` names each one with its fix before anything starts.

## Before you deliver: the art director's pass

Clients judge a film at a few moments, strictly. After `make`, look at its sheet (two frames a scene) and score each point 1 to 10 the way a strict creative director would. Fix anything under 9 in `film.json` and make again; two or three rounds are normal.

1. Every beat lands at its time, and every frame shows a finished state: nothing half-loaded, empty or cut by the frame's edge.
2. The brief's exact figures and words, and the same figure the same everywhere it appears.
3. Screens look shipped: 3 to 5 parts each, believable example content, rows that add up to the totals shown.
4. The story is told in words: a `flow` caption can be two lines, `"text": ["Create an invoice.", "Get *paid.*"]`; the second lands with the result as the first steps back.
5. Nothing generic: the brand's own words and one accent colour, and no claim the person did not give.

Ship only when every point is 9 or more, and say what you scored.

## What you can say

- `size`: 16:9, 9:16, 1:1, 4:5. `fps`: 24, 25, 30, 60. `style`: clean (default), toon, sketch, cinematic. `look`: studio, paper, mist (light); midnight, graphite, aurora, ember, gold, mono (dark). `devices`: 3d (real hardware around the live screens; clean and cinematic) or html.
- `make` also checks the figures: totals equal their rows, one label one figure on every screen, weekdays match dates, rupees in lakhs.
- Places (3d devices): `"set": "counter" | "table" | "desk"`; `"card": {"title", "line", "call", "url", "colors"}` prints a counter card with a real QR code; a flow step `{"scan": "the card", "then": "review"}` shows the phone's camera reading it. Screens can have `rating` ["How was it?", 5] (stars a tap fills) and `chips` (phrases to tap).
- `objects` on a statement: up to 6 named things around the line, from about 3,000 (lit renders; drawings in toon and sketch; those marked (3D) are real models): `"objects": ["receipt", "coin"]`. Find names with `npx @nayaverse/motion-kit objects --search money`.
- `brand`: `name`, `accent` (and `accent2`), `tagline`, `logo` (an image file beside film.json), `font` (inter, jakarta, anton, playfair).
- `music`: `"score"` (made to fit the cuts), a file of theirs, or `false`. `voice`: `{ "lang": "hi" }`, a voice name, or `false`.
- Scenes: `statement` (a line, or `lines` one after another; `kicker`, `sub`, `props: "papers"`), `reveal` (brand plus `devices`), `screen` (a device shows a screen; the camera moves in, figures count up, charts draw; `focus` on a part such as "Total Revenue"; optional caption `text`), `flow` (a device acts: `steps`), `hero` (one device turns from its back to its live screen, a caption beside), `stat` (one big figure that counts up), `endcard` (logo, tagline, `url`), `html` (your own scene, below).
- `"stage": "keep"` on a scene stays with the last scene's devices and moves the camera between them, instead of cutting.
- Steps: a screen name; `{"tap": "Button label", "then": "next-screen"}` (found by its visible label); `{"type": {"field": "Customer", "text": "Mehta Textiles"}}`; `{"toast": "Payment received"}`; `{"wait": 0.5}`; `{"scroll": 200}`.
- Screens (each says its device with `on`: phone, desktop, laptop, tablet, browser): `title`, `subtitle`, `nav`, `tabs`, `action`, `hero` [label, value], `stats` [[label, value, note]], `chart` {title, type: area | line | bars, labels, values}, `list` {title, rows: [[title, sub, value, status]]}, `button`, `form` [[label, value]], `toggle` [label, true], `total` [label, value], `success` {title, value, rows}, `chat` [{from: "me", text}], `search`, `image` (a screenshot file of the real product).
- Figures are text and land exactly as written ("₹2,48,500" counts up in lakh groups, "38%" and "4.2x" keep their marks). Status words colour themselves (Paid, Pending, Overdue...).

`npx @nayaverse/motion-kit catalog` prints all of this as one list.

## Spend where it shows

Quality first: two or three `make` rounds are normal. But every line a command prints and every file you open is read again on each later step.

- Each round: one `make`, then `wait` until it is done. Never separate render and sound commands, never polling of your own.
- Look at the one contact sheet; ask for a still only for a frame you doubt.
- Do not open kit source, `node_modules`, rendered JSON or logs.
- Change `film.json` instead of writing code whenever a scene can say it.

## When a scene needs more

Add `{ "scene": "html", "file": "chart.html", "seconds": 3 }` and write that file beside film.json: HTML for the scene, and a `<script>` that adds to the film's timeline. It is given `tl` (the timeline: `to`, `from`, `fromTo`, `set` with named eases such as `"expo.out"`, `stagger`, positions in seconds), `at` (the scene's start), `dur`, `el` (the scene's element), `W`, `H`:

```html
<div class="big" style="position:absolute;inset:0;display:grid;place-items:center;font:700 120px var(--display)">3x faster</div>
<script>
  tl.from(el.querySelector('.big'), { opacity: 0, scale: 0.9, blur: 10, duration: 0.7, ease: 'expo.out' }, at + 0.2);
</script>
```

Everything stays a pure function of time: no timers, no `Math.random()`, no CSS animations. Colours: `var(--ink)`, `var(--muted)`, `var(--accent)`, `var(--bg)`.

A film that is mostly the person's own footage, or a hand-written page: `npx @nayaverse/motion-kit guide custom` and `guide api`.

## If something goes wrong

- `make` says film.json needs fixing: it names each field and the fix.
- `wait` says the make stopped: run `make` again; finished frames are kept.
- No browser: `npx playwright-core install chromium`.
- Renders use the graphics card when there is one (about six times faster); `--gl software` gives the same pixels on every machine.
