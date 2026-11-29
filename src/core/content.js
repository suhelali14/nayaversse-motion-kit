// Editable content: a film's words, numbers and colours, kept apart from its code.
//
//   const c = await content({ title: 'Ship faster', price: '₹199', accent: '#7c5cff' });
//
// Values come from, in order: the defaults in the page, content.json next to the page (what the
// preview's edit panel saves), and ?content={...} in the URL (what `motion-kit batch` uses to render
// one version per row of a spreadsheet). Colours (#rrggbb) also become CSS variables: --accent.
export async function content(defaults = {}, { file = 'content.json' } = {}) {
  let saved = {};
  try {
    const r = await fetch(file, { cache: 'no-store' });
    if (r.ok) saved = await r.json();
  } catch { /* no saved content */ }
  let fromUrl = {};
  const q = new URLSearchParams(location.search).get('content');
  if (q) { try { fromUrl = JSON.parse(q); } catch { /* ignore a broken value */ } }
  const values = { ...defaults, ...pick(saved, defaults), ...pick(fromUrl, defaults) };
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v)) document.documentElement.style.setProperty(`--${k}`, v);
  }
  // the preview reads this to build its edit panel
  window.MK_CONTENT = { defaults, values, file };
  return values;
}

// only the fields the page declares, with the same kind of value (text stays text, numbers stay numbers)
function pick(src, defaults) {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  for (const k of Object.keys(defaults)) {
    if (!(k in src)) continue;
    const d = defaults[k], v = src[k];
    if (typeof d === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n; } else if (typeof d === 'boolean') out[k] = v === true || v === 'true';
    else if (v != null) out[k] = String(v).slice(0, 400);
  }
  return out;
}

/** Text safe to put into innerHTML (content can come from a spreadsheet or a form). */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
