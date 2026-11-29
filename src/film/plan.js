// A film as a short description (film.json): what each scene says and shows, never how it moves.
// This file is the description's rules, shared by the page (in the browser) and by `motion-kit make`
// (in Node): the scene list, sizes, looks, checking a description, and working out when everything
// happens from the scenes' lengths and the recorded voice.
import { compileCamera, MOVES } from '../camera/camera.js';

export const SIZES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350] };

/** Looks: a base colour and two accents that light the backdrop, the glass edges and emphasised words. */
export const LOOKS = {
  midnight: { base: '#04050b', accent: '#5b8cff', accent2: '#a35cff' },
  aurora: { base: '#03080a', accent: '#2fd6a3', accent2: '#3d9bff' },
  ember: { base: '#0b0605', accent: '#ff7a3d', accent2: '#ff3d77' },
  gold: { base: '#080705', accent: '#f0b24a', accent2: '#ff7a3d' },
  mono: { base: '#050506', accent: '#cfd3e6', accent2: '#8d93bd' },
};

/** Screens a scene can show on a glass panel (drawn in code, animated). */
export const SCREEN_KINDS = ['dashboard', 'flow', 'chart', 'radar'];

/**
 * The scenes. `seconds` is the length when the description does not give one and no voice needs longer.
 * fields: what the scene reads from its description (a * marks a required one).
 */
export const SCENES = {
  hook: {
    about: 'An opening line beside a floating glass crystal with orbit rings.',
    fields: { 'text*': 'the line; *stars* around the words to emphasise', kicker: 'a small label above the line', sub: 'a quieter line under it' },
    seconds: 4.5,
  },
  problem: {
    about: 'Scattered tool cards get wired into a tangle while up to three short lines land one by one (the last in the accent); everything then collapses to a point.',
    fields: { 'lines*': 'up to 3 short lines', items: 'up to 8 short labels for the cards (tools, tasks)' },
    seconds: 6,
  },
  reveal: {
    about: 'The brand name draws itself on beside its crystal mark, then the product rises: a browser window with a full app page, and its phone app beside it.',
    fields: { kicker: 'a small word above the name, such as "Meet"', screen: `the screen: ${SCREEN_KINDS.join(' | ')} (default dashboard)`, data: 'the screen\'s own titles and numbers' },
    seconds: 6.5,
  },
  feature: {
    about: 'One feature: a numbered label, a headline and a call-out on one side; the app page that proves it, animated, on the other. Sides alternate.',
    fields: { 'text*': 'the headline', kicker: 'the label beside the number (default: the page name)', sub: 'a quieter line under the headline', chip: 'the call-out under it (default: from the screen, such as "Campaign live"); false for none', visual: `the screen: ${SCREEN_KINDS.join(' | ')}`, data: 'the screen\'s own titles and numbers', side: 'left | right: where the panel sits (default alternates)' },
    seconds: 4.2,
  },
  stat: {
    about: 'One big number that counts up, with a label under it.',
    fields: { 'value*': 'the number as text: "38%", "₹199", "4.2x"', 'label*': 'what it is', kicker: 'a small label above' },
    seconds: 3.8,
  },
  title: {
    about: 'A centred line with rings of light behind it: a chapter title or a single statement.',
    fields: { 'text*': 'the line; *stars* to emphasise', kicker: 'a small label above the line' },
    seconds: 3.5,
  },
  finale: {
    about: 'The whole product stands together under a closing line (main screen, phone, two more screens, a ring of light), folds into the crystal, and the brand name and tagline hold to the end.',
    fields: { text: 'the closing line; leave out for a plain logo ending', screens: `which screens to show (default: the ones used earlier)`, url: 'a web address under the tagline' },
    seconds: 8,
  },
};

const str = (v) => typeof v === 'string' && v.trim().length > 0;

/** Problems in a description, in plain words. An empty list means it is fine. */
export function validate(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object') return ['film.json must be an object: { "brand": { "name": ... }, "scenes": [ ... ] }'];
  if (spec.size && !SIZES[spec.size]) out.push(`"size" is "${spec.size}": use one of ${Object.keys(SIZES).join(', ')}.`);
  if (spec.look && !LOOKS[spec.look]) out.push(`"look" is "${spec.look}": use one of ${Object.keys(LOOKS).join(', ')}.`);
  if (!str(spec.brand?.name)) out.push('"brand.name" is missing: the name the film reveals and ends on.');
  for (const k of ['accent', 'accent2']) if (spec.brand?.[k] && !/^#[0-9a-f]{6}$/i.test(spec.brand[k])) out.push(`"brand.${k}" must be a colour like #5b8cff.`);
  if (!Array.isArray(spec.scenes) || !spec.scenes.length) { out.push('"scenes" is missing: a list such as [{ "scene": "hook", "text": "..." }, { "scene": "finale" }].'); return out; }
  spec.scenes.forEach((s, i) => {
    const at = `Scene ${i + 1}`;
    const R = SCENES[s?.scene];
    if (!R) { out.push(`${at} has "scene": "${s?.scene}": use one of ${Object.keys(SCENES).join(', ')}.`); return; }
    for (const f of Object.keys(R.fields)) {
      if (!f.endsWith('*')) continue;
      const k = f.slice(0, -1), v = s[k];
      if (k === 'lines' ? !(Array.isArray(v) && v.length && v.every(str)) : !str(String(v ?? ''))) out.push(`${at} (${s.scene}) needs "${k}": ${R.fields[f]}.`);
    }
    if (s.lines && s.lines.length > 3) out.push(`${at} has ${s.lines.length} lines: a problem scene reads up to 3.`);
    if (s.items && s.items.length > 8) out.push(`${at} has ${s.items.length} items: up to 8 cards fit.`);
    for (const k of ['visual', 'screen']) if (s[k] && !SCREEN_KINDS.includes(s[k])) out.push(`${at} has "${k}": "${s[k]}": use one of ${SCREEN_KINDS.join(', ')}.`);
    if (s.seconds != null && !(+s.seconds >= 1.5 && +s.seconds <= 60)) out.push(`${at} has "seconds": ${s.seconds}: between 1.5 and 60.`);
    if (s.camera != null) { try { compileCamera(s.camera, { duration: 4 }); } catch (e) { out.push(`${at} has a "camera" that cannot be used: ${e.message}`); } }
    if (s.say != null && !(str(s.say) || (Array.isArray(s.say) && s.say.every(str)))) out.push(`${at} has a "say" that is not text (or a list of lines).`);
    const long = [s.text, ...(s.lines || [])].filter(str).find((x) => x.replace(/\*/g, '').length > 70);
    if (long) out.push(`${at}: "${long.slice(0, 40)}..." is ${long.length} characters; a line on screen reads best under 60.`);
  });
  return out;
}

/** What each scene says, as a list of lines: [[line, ...], ...]. */
export const sayLines = (spec) => spec.scenes.map((s) => (Array.isArray(s.say) ? s.say : str(s.say) ? [s.say] : []).map((x) => x.trim()));

/** Seconds before a scene's first spoken word, and between two lines in one scene. */
export const VOICE_LEAD = 0.35, VOICE_GAP = 0.4;

/**
 * When everything happens. voice: [[{ seconds, words }, ...], ...] per scene (from the recordings), or nothing.
 * Returns { duration, scenes: [{ start, dur, voice: [{ at, seconds, words }], beats }], cuts, notes }.
 * A scene's `at` times and beats are in seconds from the scene's own start.
 */
export function plan(spec, voice = null) {
  let t = 0;
  const notes = [];
  const scenes = spec.scenes.map((s, i) => {
    const R = SCENES[s.scene];
    const recs = (voice && voice[i]) || [];
    const spoken = recs.reduce((a, r) => a + r.seconds, 0) + Math.max(0, recs.length - 1) * VOICE_GAP;
    const need = recs.length ? VOICE_LEAD + spoken + 0.45 : 0;
    const base = s.scene === 'finale' && !str(s.text) ? 4.5 : R.seconds;
    const dur = s.seconds != null ? +s.seconds : Math.max(base, +(need + (s.scene === 'finale' ? 1.2 : 0)).toFixed(2));
    if (s.seconds != null && need > dur + 0.05) notes.push(`Scene ${i + 1} (${s.scene}) is ${dur} s but its voice needs ${need.toFixed(1)} s: shorten what it says, or remove "seconds" so the scene fits the voice.`);
    // the lines one after another; a finale's last line waits for the logo
    const beats = {};
    let at = VOICE_LEAD;
    const lines = recs.map((r) => { const o = { at: +at.toFixed(3), seconds: r.seconds, words: r.words || [] }; at += r.seconds + VOICE_GAP; return o; });
    if (s.scene === 'finale') {
      const hasText = str(s.text);
      const first = lines.length > 1 ? lines[0].at + lines[0].seconds : 0;
      beats.fold = hasText ? Math.min(dur - 3.2, Math.max(dur * 0.4, first + 0.35)) : 0;
      beats.logo = beats.fold + (hasText ? 0.75 : 0.15);
      if (lines.length > 1 || !hasText) { const last = lines[lines.length - 1]; if (last) last.at = +Math.max(hasText ? beats.logo + 0.1 : VOICE_LEAD, lines.length > 1 ? lines[lines.length - 2].at + lines[lines.length - 2].seconds + 0.2 : 0).toFixed(3); }
    }
    const o = { i, scene: s.scene, start: +t.toFixed(3), dur, voice: lines, beats };
    t += dur;
    return o;
  });
  return { duration: +t.toFixed(3), scenes, cuts: scenes.slice(1).map((s) => s.start), notes };
}

/** The scene list as short text, for a person or an AI assistant choosing scenes. */
export function describeScenes() {
  const lines = ['A film is a list of scenes in film.json. Each scene: { "scene": name, ...fields, "say": what the voice says (optional), "seconds": length (optional) }.', ''];
  for (const [name, R] of Object.entries(SCENES)) {
    lines.push(`${name}  (${R.seconds} s)  ${R.about}`);
    for (const [f, d] of Object.entries(R.fields)) lines.push(`    ${f.padEnd(9)} ${d}`);
  }
  lines.push('', `Top level: "size" (${Object.keys(SIZES).join(' | ')}), "look" (${Object.keys(LOOKS).join(' | ')}), "brand": { "name", "tagline", "accent", "accent2" }, "voice": { "lang", "voice" } or false, "music": "score" | a file | false, "mood": "dark" | "warm".`);
  lines.push(`Any scene may add "camera": a move by name (${Object.keys(MOVES).join(', ')}), or { "move", "angle" (degrees), "amount", "shake", "lens" (mm) }, or a list of those with "seconds" each.`);
  lines.push('Screens are pages of one app: dashboard (overview: four numbers, a growth line, engagement, channels), flow (a campaign: channel switches, steps that tick, live), chart (analytics: a number, its line, sources, an insight), radar (opportunities: a sweep, a top card with a score and a button).');
  lines.push('They show sample titles and numbers, marked "Sample data". For a real product give its own in "data" (for example { "title": ..., "kpis": [{ "label", "value", "delta" }], "steps": [...], "value": "+38%", "cards": [{ "label", "score" }] }) with "sample": false.');
  return lines.join('\n');
}
