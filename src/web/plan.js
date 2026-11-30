// A described film (film.json): what the film shows and says, never how it moves. These are its
// rules, shared by the page and by `motion-kit make`: the scene recipes, checking a description in
// plain words, and when every scene starts (from fixed lengths, recipe defaults and the voice).
import { LOOKS, FONTS, STYLES } from './look.js';
import { checkFigures } from './figures.js';

export const SIZES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350] };
export const DEVICE_KINDS = ['phone', 'desktop', 'laptop', 'tablet', 'browser'];
export const TRANSITIONS = ['blur', 'fade', 'cut', 'push', 'zoom', 'black'];

/** The recipes. seconds: the length when the description gives none and no voice needs longer. */
export const RECIPES = {
  statement: {
    about: 'A line (or up to 3 lines one after another) centred on the stage, words arriving one by one.',
    fields: { 'text|lines': 'the line, *stars* around accent words; or "lines": [up to 3]', kicker: 'small label above', sub: 'quieter line below', props: '"papers": documents piled behind the words', notes: 'with papers: up to 4 handwritten notes stuck on them that show the problem, such as ["Who paid?", "Invoice #??"]', objects: 'up to 6 named objects around the line, such as ["receipt", "hourglass-not-done"] (about 3,000: motion-kit objects --search word)' },
    aliases: ['hook', 'problem', 'question', 'title'],
    seconds: 2.5,
  },
  reveal: {
    about: 'The brand (mark, name, tagline) arrives while devices rise into place under it, screens loading.',
    fields: { devices: 'screens to show, e.g. ["dashboard", "home"] (each screen says its device)', tagline: 'a line under the name', kicker: 'a small label above the name (rarely needed)' },
    aliases: ['intro', 'brand'],
    seconds: 2.5,
  },
  screen: {
    about: 'A device shows one screen; the camera moves in and holds while its figures count up, its chart draws and its rows arrive.',
    fields: { 'screen': 'which screen', device: 'which device (default: the screen\'s own)', focus: 'a part to move in on: "stats", "chart", "list" or a label such as "Total Revenue"', text: 'a caption beside it', kicker: 'small label above the caption', sub: 'quieter line under it', side: 'left | right: where the caption sits', stage: '"keep": stay on the last scene\'s devices and move the camera' },
    aliases: ['dashboard', 'feature', 'showcase'],
    seconds: 3,
  },
  flow: {
    about: 'A device acts: taps a button by its label, types, changes screens, shows a toast. The camera frames it, a caption beside.',
    fields: { 'steps': 'in order: a screen name, {"tap": "Create Invoice", "then": "new-invoice"}, {"type": {"field": "Customer", "text": "..."}}, {"toast": "..."}, {"wait": 0.5}, {"scroll": 200}', screen: 'the first screen (default: the first step)', device: 'default phone', text: 'caption', kicker: 'label', sub: 'quieter line', side: 'left | right', stage: '"keep" to move the camera from the last scene' },
    aliases: ['demo', 'interaction'],
    seconds: 3.5,
  },
  hero: {
    about: 'One device alone: it rises out of the stage and turns from its back to its live screen (real 3D hardware), then settles while a caption lands beside it.',
    fields: { screen: 'the screen it shows', device: 'which device (default: the screen\'s own)', text: 'caption, one or two lines', kicker: 'small label above', side: 'left | right: where the caption sits', stage: '"keep": stay with the last scene\'s devices' },
    aliases: ['turn', 'product-hero'],
    seconds: 3,
  },
  stat: {
    about: 'One big figure that counts up and lands on exactly its text, with a label.',
    fields: { 'value': 'the figure as text: "₹2,48,500", "38%", "4.2x"', 'label': 'what it is', kicker: 'small label above' },
    seconds: 2.5,
  },
  endcard: {
    about: 'The mark settles as its colour rises through it, the name wipes in beside it, the tagline follows; it holds to the end.',
    fields: { tagline: 'default: brand.tagline', text: 'a closing line before the logo', url: 'a web address or call to action under it' },
    aliases: ['finale', 'end', 'outro'],
    seconds: 2.5,
  },
  html: {
    about: 'Your own scene: an HTML file with a <script> that adds to the film\'s timeline (see guide).',
    fields: { 'file': 'the HTML file, beside film.json' },
    aliases: ['custom'],
    seconds: 3,
  },
};

const ALIAS = {};
for (const [k, R] of Object.entries(RECIPES)) for (const a of R.aliases || []) ALIAS[a] = k;
Object.assign(ALIAS, { dashboard: 'screen', feature: 'screen', showcase: 'screen', product: 'screen', interaction: 'flow', tap: 'flow', number: 'stat', figure: 'stat', logo: 'endcard', close: 'endcard', line: 'statement', text: 'statement' });
export const recipeOf = (s) => { const n = String(s?.scene || s?.type || '').toLowerCase(); return RECIPES[n] ? n : ALIAS[n] || null; };

const str = (v) => typeof v === 'string' && v.trim().length > 0;
const near = (want, list) => list.map((x) => [x, lev(String(want).toLowerCase(), x)]).sort((a, b) => a[1] - b[1])[0]?.[0];
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Problems in a description, each with its fix. An empty list means it is fine. */
export function validate(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object') return ['film.json must be an object: { "brand": { "name": ... }, "scenes": [ ... ] }'];
  // a misspelt field is reported, never silently ignored
  const TOP = ['$schema', 'engine', 'size', 'fps', 'duration', 'look', 'style', 'devices', 'set', 'card', 'mood', 'music', 'voice', 'brand', 'app', 'screens', 'scenes'];
  for (const k of Object.keys(spec)) if (!TOP.includes(k)) out.push(`"${k}" is not a film.json field. Fix: remove it${near(k, TOP) && lev(k, near(k, TOP)) <= 3 ? ` or use "${near(k, TOP)}"` : ''}.`);
  if (spec.size && !SIZES[spec.size]) out.push(`"size": "${spec.size}" is not a size. Fix: one of ${Object.keys(SIZES).join(', ')}.`);
  if (spec.style && !Object.hasOwn(STYLES, spec.style)) out.push(`"style": "${spec.style}" is not a style. Fix: one of ${Object.keys(STYLES).join(', ')}.`);
  if (spec.look && !LOOKS[spec.look]) out.push(`"look": "${spec.look}" is not a look. Fix: one of ${Object.keys(LOOKS).join(', ')} (did you mean "${near(spec.look, Object.keys(LOOKS))}"?).`);
  const brand = spec.brand || {};
  if (!str(brand.name) && !str(spec.app?.name)) out.push('"brand.name" is missing. Fix: { "brand": { "name": "Clario" } }.');
  for (const k of ['accent', 'accent2']) if (brand[k] && !/^#[0-9a-f]{6}$/i.test(brand[k])) out.push(`"brand.${k}": "${brand[k]}" is not a colour. Fix: six-digit hex such as "#3978F6".`);
  if (brand.font && !FONTS[String(brand.font).toLowerCase()]) out.push(`"brand.font": "${brand.font}". Fix: one of ${Object.keys(FONTS).join(', ')}.`);
  if (spec.fps && ![24, 25, 30, 50, 60].includes(+spec.fps)) out.push(`"fps": ${spec.fps}. Fix: 24, 25, 30, 50 or 60.`);
  const screens = spec.app?.screens || spec.screens || {};
  for (const [name, sc] of Object.entries(screens)) {
    if (sc.on && !DEVICE_KINDS.includes(sc.on)) out.push(`Screen "${name}": "on": "${sc.on}". Fix: one of ${DEVICE_KINDS.join(', ')}.`);
  }
  if (!Array.isArray(spec.scenes) || !spec.scenes.length) { out.push('"scenes" is missing. Fix: a list such as [{ "scene": "statement", "text": "..." }, { "scene": "endcard" }].'); return out; }
  spec.scenes.forEach((s, i) => {
    const at = `Scene ${i + 1}`;
    const r = recipeOf(s);
    const SCENE_KEYS = ['scene', 'seconds', 'at', 'say', 'text', 'lines', 'kicker', 'sub', 'tagline', 'url', 'cta', 'props', 'count', 'notes', 'objects', 'show', 'devices', 'device', 'screen', 'focus', 'zoom', 'side', 'stage', 'continue', 'steps', 'value', 'label', 'file', 'transition', 'entrance', 'size', 'camera', 'items', 'visual', 'data', 'chip'];
    for (const k of Object.keys(s || {})) if (!SCENE_KEYS.includes(k)) out.push(`${at}: "${k}" is not a scene field. Fix: remove it${lev(k, near(k, SCENE_KEYS)) <= 3 ? ` or use "${near(k, SCENE_KEYS)}"` : ''}.`);
    if (!r) { out.push(`${at}: "scene": "${s?.scene}" is not a recipe. Fix: one of ${Object.keys(RECIPES).join(', ')} (did you mean "${near(s?.scene || '', [...Object.keys(RECIPES), ...Object.keys(ALIAS)])}"?).`); return; }
    if (r === 'statement' && !str(s.text) && !(Array.isArray(s.lines) && s.lines.some(str))) out.push(`${at} (statement) has no "text". Fix: "text": "the line".`);
    if (r === 'stat' && (!str(String(s.value ?? '')) || !str(s.label))) out.push(`${at} (stat) needs "value" and "label". Fix: "value": "₹2,48,500", "label": "Total revenue".`);
    if (r === 'html' && !str(s.file)) out.push(`${at} (html) needs "file". Fix: "file": "my-scene.html".`);
    for (const k of ['screen']) if (s[k] && !screens[s[k]]) out.push(`${at}: "screen": "${s[k]}" is not in app.screens. Fix: add it, or use one of ${Object.keys(screens).join(', ') || '(none yet)'}.`);
    if (Array.isArray(s.devices)) for (const d of s.devices) { const n = typeof d === 'string' ? d : d.screen; if (n && !screens[n] && !DEVICE_KINDS.includes(n)) out.push(`${at}: device screen "${n}" is not in app.screens.`); }
    if (Array.isArray(s.steps)) s.steps.forEach((st, k) => {
      const nm = typeof st === 'string' ? st : st?.then || st?.screen;
      if (nm && !screens[nm]) out.push(`${at}, step ${k + 1}: screen "${nm}" is not in app.screens.`);
      if (st && typeof st === 'object' && !['tap', 'type', 'toast', 'wait', 'scroll', 'scan', 'then', 'screen'].some((x) => x in st)) out.push(`${at}, step ${k + 1}: unknown step ${JSON.stringify(st).slice(0, 60)}. Fix: {"tap": "label", "then": "screen"}, {"type": {...}}, {"toast": "..."}, {"wait": 0.5}.`);
    });
    if (s.device && !DEVICE_KINDS.includes(s.device)) out.push(`${at}: "device": "${s.device}". Fix: one of ${DEVICE_KINDS.join(', ')}.`);
    if (s.transition && !TRANSITIONS.includes(s.transition)) out.push(`${at}: "transition": "${s.transition}". Fix: one of ${TRANSITIONS.join(', ')}.`);
    if (s.seconds != null && !(+s.seconds >= 0.8 && +s.seconds <= 60)) out.push(`${at}: "seconds": ${s.seconds}. Fix: between 0.8 and 60.`);
    if (s.say != null && !(str(s.say) || (Array.isArray(s.say) && s.say.every(str)))) out.push(`${at}: "say" must be text or a list of lines.`);
    const long = [...(Array.isArray(s.text) ? s.text : [s.text]), ...(Array.isArray(s.lines) ? s.lines : [])].filter(str).find((x) => x.replace(/\*/g, '').length > 72);
    if (long) out.push(`${at}: "${long.slice(0, 40)}..." is ${long.length} characters. Fix: a line on screen reads best under 60.`);
  });
  return out;
}

const onOf = (sc) => sc.on || (sc.nav ? 'desktop' : 'phone');
const rowsOf = (l) => (Array.isArray(l) ? l : l?.rows || []);

/**
 * What keeps a film from being ready for a client and can only be fixed in the description: screens
 * that read as wireframes. make stops on these before rendering (unless --force); the fix is in each.
 */
export function direct(spec) {
  const out = [];
  const screens = spec.app?.screens || spec.screens || {};
  const bigList = Object.values(screens).some((sc) => onOf(sc) !== 'phone' && rowsOf(sc.list).length);
  for (const [name, sc] of Object.entries(screens)) {
    if (sc.image) continue;
    const on = onOf(sc);
    const figures = !!(sc.stats?.length || sc.chart || sc.hero);
    if (on !== 'phone' && figures && rowsOf(sc.list).length < 3) out.push(`Screen "${name}" (${on}) shows figures${sc.chart ? ' and a chart' : ''} but no list of records, so it reads as a wireframe. Fix: add "list": {"title": "Recent invoices", "rows": [["Kaveri Foods", "INV-1042", "₹24,800", "Paid"], ...]} with 4 or 5 rows: example records of the product's own kind (a name, a number or date, an amount, a status). Records are fine to make up; claims about the product (growth, counts, ratings) are not.`);
    if (on === 'phone' && figures && !sc.list && !sc.form && !sc.success && !sc.chat && !bigList) out.push(`Screen "${name}" (phone) has figures and nothing under them, so half the phone is empty. Fix: add "list": {"title": "Recent", "rows": [...3 rows]}.`);
  }
  // a new invoice is new: not the same customer and amount as a record the lists already show
  for (const [name, sc] of Object.entries(screens)) {
    if (!Array.isArray(sc.form)) continue;
    const vals = sc.form.map((p) => String(Array.isArray(p) ? p[1] : p?.value ?? '').trim().toLowerCase());
    const total = String(Array.isArray(sc.total) ? sc.total[1] : sc.total?.value ?? '').trim().toLowerCase();
    let found = null;
    for (const other of Object.values(screens)) for (const row of rowsOf(other.list)) {
      if (found) break;
      const raw = (Array.isArray(row) ? row : Object.values(row || {})).map((x) => String(x ?? '').trim());
      const who = raw.find((x) => vals.includes(x.toLowerCase()) && x.length > 2 && !/^\d/.test(x) && !/^[A-Za-z]{2,5}-?\d/.test(x));
      const amount = raw.find((x) => /\d/.test(x) && (x.toLowerCase() === total || vals.includes(x.toLowerCase())));
      if (who && amount) found = [who, amount];
    }
    if (found) out.push(`Screen "${name}" makes an invoice for ${found[0]} of ${found[1]}, which a list already shows, so it looks like the same invoice twice. Fix: a different customer or amount for the new one.`);
  }
  // the business using the app never bills or pays itself: the customer on a form or a receipt is someone else
  const self = String(spec.app?.user || spec.brand?.user || '').trim().toLowerCase();
  if (self) for (const [name, sc] of Object.entries(screens)) {
    const S = typeof sc.success === 'object' ? sc.success : {};
    const cells = [...(Array.isArray(sc.form) ? sc.form.map((p) => (Array.isArray(p) ? p[1] : p?.value)) : []), S.note, ...(S.rows || []).map((p) => (Array.isArray(p) ? p[1] : p?.value))];
    const hit = cells.find((v) => v != null && String(v).toLowerCase().replace(/^(from|to|billed to)\s+/, '').trim() === self);
    if (hit) out.push(`Screen "${name}" bills "${hit}", which is the business using the app (app.user), so it bills itself. Fix: a customer of theirs, such as a name from the list.`);
  }
  // a record the film makes (a form, then a result) takes a new number, never one the lists already show
  const idsIn = (v) => String(v ?? '').match(/\b[A-Z]{2,5}-?\d{2,6}\b/g) || [];
  const listed = new Map();
  for (const sc of Object.values(screens)) for (const row of rowsOf(sc.list)) for (const cell of (Array.isArray(row) ? row : Object.values(row || {}))) for (const id of idsIn(cell)) listed.set(id, row);
  (spec.scenes || []).forEach((s, i) => {
    if (recipeOf(s) !== 'flow' || !Array.isArray(s.steps)) return;
    const names = s.steps.map((st) => (typeof st === 'string' ? st : st?.then || st?.screen)).filter(Boolean);
    if (!names.some((n) => screens[n]?.form)) return;
    for (const n of names) {
      const sc = screens[n] || {};
      const S = typeof sc.success === 'object' ? sc.success : {};
      const cells = [...(Array.isArray(sc.form) ? sc.form.flat() : []), ...(S.rows || []).flat(), S.note, S.value, S.title];
      for (const id of cells.flatMap(idsIn)) {
        if (!listed.has(id)) continue;
        const m = id.match(/^(.*?)(\d+)$/), same = [...listed.keys()].filter((x) => x.startsWith(m[1])).map((x) => +x.slice(m[1].length));
        const next = `${m[1]}${String(Math.max(...same) + 1).padStart(m[2].length, '0')}`;
        out.push(`Scene ${i + 1}: the invoice made in the film is numbered ${id}, but a list already shows ${id}, so the story contradicts itself. Fix: give the new record the next number, ${next}, on the screen "${n}".`);
      }
    }
  });
  // a flow that goes from one tap straight to its result skips the moment the viewer came to see
  (spec.scenes || []).forEach((s, i) => {
    if (recipeOf(s) !== 'flow' || !Array.isArray(s.steps)) return;
    const taps = s.steps.filter((st) => st && typeof st === 'object' && st.tap);
    const last = taps[taps.length - 1];
    const to = last && (last.then || last.screen);
    if (taps.length === 1 && to && screens[to]?.success) out.push(`Scene ${i + 1}: one tap goes straight to the result "${to}", so nothing is seen being made. Fix: a screen the tap opens (a form; it opens as a sheet) and a second tap to the result: "steps": [..., {"tap": "${last.tap}", "then": "new"}, {"tap": "Send", "then": "${to}"}].`);
  });
  // the figures, by arithmetic: totals equal their rows, one label reads one figure everywhere, weekdays
  // match their dates, rupees group the Indian way (figures.js)
  out.push(...checkFigures(spec));
  // a line never repeats the words its own screen already shows: the frame would say it twice
  const plain = (x) => String(x ?? '').replace(/\*/g, '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  (spec.scenes || []).forEach((sc, i) => {
    const lines = (Array.isArray(sc.text) ? sc.text : [sc.text]).map(plain).filter((x) => x.split(' ').length >= 2);
    if (!lines.length) return;
    const names = [sc.screen, ...(Array.isArray(sc.steps) ? sc.steps.map((st) => (typeof st === 'string' ? st : st?.then || st?.screen || st?.show)) : [])].filter(Boolean);
    for (const n of names) {
      const scr = screens[n];
      if (!scr) continue;
      const own = [scr.title, typeof scr.success === 'object' ? scr.success.title : scr.success].map(plain).filter((x) => x.split(' ').length >= 2);
      const hit = lines.find((l) => own.some((o) => l === o || l.includes(o) || o.includes(l)));
      if (hit) { out.push(`Scene ${i + 1}'s line "${hit}" repeats the words screen "${n}" already shows, so the frame says it twice. Fix: say what it means for the business in other words, or drop the line.`); break; }
    }
  });
  return out;
}

/** Advice that does not stop a film: things a viewer would notice. */
export function advise(spec) {
  const out = [];
  const screens = spec.app?.screens || spec.screens || {};
  const PARTS = ['nav', 'tabs', 'action', 'hero', 'stats', 'chart', 'list', 'button', 'form', 'toggle', 'total', 'success', 'chat', 'search', 'image'];
  for (const [name, sc] of Object.entries(screens)) {
    if (sc.image) continue;
    const on = onOf(sc);
    if (!sc.success) {
      const n = PARTS.filter((k) => sc[k] != null && sc[k] !== false).length;
      if (n < 3) out.push(`Screen "${name}" has ${n} part${n === 1 ? '' : 's'}: real apps show 3 to 5 (add a list, stats or a chart with the person's own content) or it reads as an empty mockup.`);
    }
    if (on !== 'phone' && (sc.stats?.length || sc.chart) && !sc.subtitle) out.push(`Screen "${name}": a "subtitle" under the title, such as the date ("Monday, 30 November"), makes a dashboard read as live.`);
    if (sc.stats?.some((st) => Array.isArray(st) ? !st[2] : !st?.note)) out.push(`Screen "${name}": give every stat a note, its third item ("This year", "6 invoices"), so no card looks unfinished.`);
    if (sc.chart && !Array.isArray(sc.chart.labels)) out.push(`Screen "${name}": the chart has no "labels" (such as months), so its axis is blank.`);
    if (sc.success && typeof sc.success === 'object' && (sc.success.rows || []).length < 3) out.push(`Screen "${name}": a result reads as real with 3 or 4 detail rows (number, customer, paid via, date).`);
    if (sc.form && on === 'phone' && (Array.isArray(sc.form) ? sc.form.length : 0) + (sc.toggle ? 1 : 0) < 4) out.push(`Screen "${name}": a form reads as real with 4 or more rows (who, what, how much, when) and often a toggle.`);
  }
  return out;
}

export const sayLines = (spec) => spec.scenes.map((s) => (Array.isArray(s.say) ? s.say : str(s.say) ? [s.say] : []).map((x) => x.trim()));
export const VOICE_LEAD = 0.35, VOICE_GAP = 0.4;

/**
 * When everything happens. voice: [[{ seconds, words }], ...] per scene, or nothing.
 * A scene's length: its "seconds", else enough for its voice, else its recipe's default.
 * "at" pins a scene's start (the scene before stretches or the gap holds).
 */
export function plan(spec, voice = null) {
  let t = 0;
  const notes = [];
  const scenes = spec.scenes.map((s, i) => {
    const name = recipeOf(s) || 'statement';
    const R = RECIPES[name];
    const recs = (voice && voice[i]) || [];
    const spoken = recs.reduce((a, r) => a + r.seconds, 0) + Math.max(0, recs.length - 1) * VOICE_GAP;
    const need = recs.length ? VOICE_LEAD + spoken + 0.45 : 0;
    if (s.at != null && +s.at > t) t = +s.at;
    const dur = s.seconds != null ? +s.seconds : Math.max(R.seconds, +need.toFixed(2));
    if (s.seconds != null && need > dur + 0.05) notes.push(`Scene ${i + 1} (${name}) is ${dur} s but its voice needs ${need.toFixed(1)} s: shorten what it says, or remove "seconds".`);
    let at = VOICE_LEAD;
    const lines = recs.map((r) => { const o = { at: +at.toFixed(3), seconds: r.seconds, words: r.words || [] }; at += r.seconds + VOICE_GAP; return o; });
    const o = { i, scene: name, start: +t.toFixed(3), dur, voice: lines };
    t += dur;
    return o;
  });
  const total = spec.duration ? Math.max(+spec.duration, t) : t;
  if (spec.duration && +spec.duration < t - 0.01) notes.push(`"duration" is ${spec.duration} s but the scenes need ${t.toFixed(1)} s.`);
  if (spec.duration && +spec.duration > t + 0.01 && scenes.length) scenes[scenes.length - 1].dur += +spec.duration - t;
  return { duration: +total.toFixed(3), scenes, cuts: scenes.slice(1).map((s) => s.start), notes };
}

/** The recipes, looks and devices as short text: what an assistant reads to write a description. */
export function catalog() {
  const L = [];
  L.push('RECIPES (film.json "scenes": [{ "scene": name, ...fields, "seconds": n, "say": "voice line" }])');
  for (const [n, R] of Object.entries(RECIPES)) {
    L.push(`  ${n}${R.aliases ? ` (also ${R.aliases.join(', ')})` : ''}, ${R.seconds} s: ${R.about}`);
    for (const [f, d] of Object.entries(R.fields)) L.push(`      ${f.padEnd(8)} ${d}`);
  }
  L.push('', `STYLES ("style"): ${Object.entries(STYLES).map(([k, v]) => `${k} (${v.about})`).join('; ')}`);
  L.push(`LOOKS ("look"): ${Object.entries(LOOKS).map(([k, v]) => `${k} (${v.about})`).join('; ')}`);
  L.push(`DEVICES: ${DEVICE_KINDS.join(', ')}. FONTS ("brand.font"): ${Object.keys(FONTS).join(', ')}. TRANSITIONS: ${TRANSITIONS.join(', ')}.`);
  L.push('SCREENS ("app.screens": { name: {...} }): on (device), title, subtitle, nav [items], action (button), stats [[label, value, note]], chart {title, type: area|line|bars, labels, values}, list {title, rows: [[title, sub, value, status]]}, hero [label, value], button, form [[label, value]], toggle [label, true], total [label, value], success {title, value, rows: [[k, v]]}, chat [{from: me|them, text}], search, tabs [items], image (a screenshot file), back (true).');
  return L.join('\n');
}
