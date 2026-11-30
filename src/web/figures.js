// The figures a film shows, checked by arithmetic before anything is drawn. A viewer who pauses on a
// frame should find every total equal to its rows, every figure the same on every screen, every
// weekday true to its date and every rupee amount grouped the Indian way. Nothing here guesses: a
// relation is checked only when the film states it (a count, a period, a status), and every stop says
// the exact number that would make it true. The numbers themselves stay the user's.

/** @typedef {{ value: number, currency: string, unit: string, decimals: number, indian: boolean, text: string }} Figure */

const UNITS = { k: 1e3, K: 1e3, L: 1e5, lakh: 1e5, lakhs: 1e5, Cr: 1e7, cr: 1e7, crore: 1e7, M: 1e6, m: 1e6, B: 1e9, bn: 1e9 };

/** A figure in text ("₹2,48,500", "$12.4k", "₹1.2 L", "128") as a number, or null when it is not one. */
export function parseFigure(text) {
  if (text == null) return null;
  const t = String(text).trim();
  const m = /^([+\-−]?)\s*([₹$€£¥]|Rs\.?\s?|INR\s?)?\s*([\d][\d,]*(?:\.\d+)?)\s*(k|K|L|lakh|lakhs|Cr|cr|crore|M|m|B|bn)?\b\s*(%?)$/.exec(t);
  if (!m) return null;
  const digits = m[3];
  const num = parseFloat(digits.replace(/,/g, ''));
  if (!Number.isFinite(num)) return null;
  const unit = m[4] || '';
  const sign = m[1] === '-' || m[1] === '−' ? -1 : 1;
  const value = sign * num * (UNITS[unit] || 1);
  const groups = digits.split('.')[0].split(',');
  // Indian grouping: the last group of three, every group before it of two (2,48,500)
  const indian = groups.length < 2 || (groups[groups.length - 1].length === 3 && groups.slice(1, -1).every((g) => g.length === 2) && groups[0].length <= 2);
  const currency = (m[2] || '').replace(/\s+/g, '').replace(/^Rs\.?$|^INR$/, '₹');
  return { value, currency, unit, decimals: (digits.split('.')[1] || '').length, indian, text: t, percent: m[5] === '%' };
}

/** n grouped the Indian way: 248500 -> "2,48,500". */
export function indianGroups(n) {
  const neg = n < 0;
  const [int, frac] = Math.abs(n).toFixed(0).split('.');
  const last = int.slice(-3), rest = int.slice(0, -3);
  const head = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '';
  return `${neg ? '-' : ''}${head}${last}${frac ? '.' + frac : ''}`;
}

/** n as the film writes money, matching a sample figure's currency and grouping. */
export function formatMoney(n, like) {
  const cur = like?.currency || '';
  if (cur === '₹') return `₹${indianGroups(Math.round(n))}`;
  return `${cur}${Math.round(n).toLocaleString('en-US')}`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Dates in a piece of text: [{ day, month (0-11), year|null, weekday|null, text }]. */
export function datesIn(text) {
  const out = [];
  const re = /(?:(mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)[a-z]*,?\s+)?(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?/gi;
  let m;
  while ((m = re.exec(String(text)))) {
    const wd = m[1] ? DAYS.findIndex((d) => d.startsWith(m[1].toLowerCase().slice(0, 3))) : null;
    out.push({ day: +m[2], month: MONTHS.indexOf(m[3].toLowerCase()), year: m[4] ? +m[4] : null, weekday: wd, text: m[0] });
  }
  return out;
}

/** The day of the week (0 = Sunday) of a calendar date, by the proleptic Gregorian calendar. */
export function weekdayOf(year, month, day) {
  return new Date(Date.UTC(year, month, day)).getUTCDay();
}

const words = (s) => String(s ?? '').replace(/\*/g, '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const rowsOf = (list) => (Array.isArray(list) ? list : list?.rows || []);
const cellsOf = (row) => (Array.isArray(row) ? row : row && typeof row === 'object' ? [row.title, row.sub, row.value, row.status] : []);
const pairOf = (p) => (Array.isArray(p) ? [p[0], p[1], p[2]] : p && typeof p === 'object' ? [p.label, p.value, p.sub ?? p.note] : [null, null, null]);

/** Every figure a film shows, with where it shows: [{ where, label, figure, sub }]. */
export function figuresOf(spec) {
  const screens = spec.app?.screens || spec.screens || {};
  const out = [];
  for (const [name, sc] of Object.entries(screens)) {
    for (const st of sc.stats || []) {
      const [label, value, sub] = pairOf(st);
      const f = parseFigure(value);
      if (f) out.push({ where: name, kind: 'stat', label: String(label ?? ''), figure: f, sub: sub ?? '' });
    }
    if (sc.hero) {
      const [label, value, sub] = pairOf(sc.hero);
      const f = parseFigure(value);
      if (f) out.push({ where: name, kind: 'hero', label: String(label ?? ''), figure: f, sub: sub ?? '' });
    }
    for (const row of rowsOf(sc.list)) {
      const c = cellsOf(row);
      const f = c.map(parseFigure).find((x) => x && (x.currency || x.unit));
      if (f) out.push({ where: name, kind: 'row', label: String(c[0] ?? ''), figure: f, sub: String(c[1] ?? ''), status: String(c[3] ?? '') });
    }
  }
  return out;
}

// overdue first: "overdue" contains "due"
/** @type {[string, RegExp][]} */
const STATUS = [['overdue', /overdue|late/], ['pending', /pending|outstanding|due|unpaid|awaiting/], ['paid', /\bpaid\b|received|collected|settled/]];
const statusOf = (s) => { const w = words(s); for (const [k, re] of STATUS) if (re.test(w)) return k; return null; };
const countIn = (s) => { const m = /(\d+)\s+(invoices?|bills?|payments?|orders?|records?|customers?|items?)/i.exec(String(s ?? '')); return m ? +m[1] : null; };

/**
 * The figure checks: a list of stops, each naming the figures involved and the number that would make
 * them agree. Empty when the film's numbers are consistent (or say too little to check).
 */
export function checkFigures(spec) {
  const out = [];
  const screens = spec.app?.screens || spec.screens || {};
  const figs = figuresOf(spec);
  const say = (f) => f.figure.text;

  // rupees grouped the Indian way
  for (const f of figs) {
    if (f.figure.currency === '₹' && !f.figure.unit && !f.figure.indian) {
      out.push(`"${say(f)}" on screen "${f.where}" is grouped the Western way. Fix: "${formatMoney(f.figure.value, f.figure)}" (lakhs and crores, as Indian businesses write it).`);
    }
  }

  // one label, one figure: the same total cannot read differently on two screens
  const byLabel = new Map();
  for (const f of figs) {
    if (f.kind === 'row') continue;
    const key = words(f.label).replace(/s\b/g, '');
    if (!key) continue;
    if (!byLabel.has(key)) byLabel.set(key, []);
    byLabel.get(key).push(f);
  }
  for (const list of byLabel.values()) {
    const first = list[0];
    for (const f of list.slice(1)) {
      if (Math.abs(f.figure.value - first.figure.value) > 0.005 * Math.max(1, Math.abs(first.figure.value)) && f.figure.unit === first.figure.unit) {
        out.push(`"${first.label}" reads ${say(first)} on screen "${first.where}" and ${say(f)} on screen "${f.where}". Fix: the same figure on both.`);
      }
    }
  }

  // a status total with a count ("Pending payments ₹32,000 · 4 invoices"): when the lists show exactly that
  // many records of that status, their amounts add up to it
  const rows = figs.filter((f) => f.kind === 'row');
  for (const f of figs) {
    if (f.kind === 'row' || !f.figure.currency) continue;
    const st = statusOf(f.label);
    const n = countIn(f.sub);
    if (!st || n == null) continue;
    // the rows of that status, once each (the same record can show on a phone and a desktop)
    const seen = new Map();
    for (const r of rows) if (statusOf(r.status) === st) seen.set(words(r.label) + '|' + words(r.sub).split(' ')[0] + '|' + r.figure.value, r);
    const mine = [...seen.values()];
    if (mine.length !== n) continue;
    const sum = mine.reduce((a, r) => a + r.figure.value, 0);
    if (Math.abs(sum - f.figure.value) > 0.5) {
      out.push(`"${f.label}" says ${say(f)} for ${n} records, but the ${n} ${st} records in the lists add up to ${formatMoney(sum, f.figure)}. Fix: make it ${formatMoney(sum, f.figure)}, or change the records so they add up to ${say(f)}.`);
    }
  }

  // a total over a period the chart shows ("Last 6 months" over six bars) is the chart's sum
  for (const [name, sc] of Object.entries(screens)) {
    const ch = sc.chart;
    const vals = Array.isArray(ch?.values) ? ch.values.map(Number).filter(Number.isFinite) : [];
    if (vals.length < 2) continue;
    const sum = vals.reduce((a, b) => a + b, 0);
    for (const f of figs.filter((x) => x.where === name && x.kind !== 'row')) {
      const per = /(?:last|past)?\s*(\d+)\s*months?/i.exec(String(f.sub));
      if (!per || +per[1] !== vals.length || !f.figure.currency) continue;
      if (words(f.label).split(' ').some((w) => words(ch.title || '').includes(w) && w.length > 3) || /total|revenue|sales|income|collected/.test(words(f.label))) {
        if (Math.abs(sum - f.figure.value) > 0.005 * f.figure.value) {
          out.push(`"${f.label}" ${say(f)} is over ${per[0].trim()}, but the chart's ${vals.length} values add up to ${formatMoney(sum, f.figure)}. Fix: one of them, so the chart and the figure agree.`);
        }
      }
    }
    // a percentage change stated beside the chart matches its last two points
    for (const f of figs.filter((x) => x.where === name)) {
      const pc = /([+\-−↑↓]?)\s*(\d+(?:\.\d+)?)\s*%/.exec(String(f.sub));
      if (!pc || !/month|week|last|previous|vs/i.test(String(f.sub))) continue;
      const a = vals[vals.length - 2], b = vals[vals.length - 1];
      if (!a) continue;
      const real = ((b - a) / a) * 100;
      const said = (pc[1] === '-' || pc[1] === '−' || pc[1] === '↓' ? -1 : 1) * +pc[2];
      if (Math.abs(real - said) > 1) out.push(`"${f.sub}" beside "${f.label}" says ${said > 0 ? '+' : ''}${said}%, but the chart's last two points change by ${real >= 0 ? '+' : ''}${real.toFixed(1)}%. Fix: say ${real >= 0 ? '+' : ''}${real.toFixed(0)}% or change the chart.`);
    }
  }

  // weekdays true to their dates; the year from the film's own dates, else the one most dates share
  const all = JSON.stringify(spec);
  const dated = datesIn(all);
  const years = dated.map((d) => d.year).filter(Boolean);
  const year = years.length ? years.sort((a, b) => years.filter((y) => y === b).length - years.filter((y) => y === a).length)[0] : null;
  if (year) {
    for (const d of dated) {
      if (d.weekday == null || d.month < 0) continue;
      const y = d.year || year;
      const real = weekdayOf(y, d.month, d.day);
      if (real !== d.weekday) {
        const name = DAYS[real][0].toUpperCase() + DAYS[real].slice(1);
        out.push(`"${d.text}" is not that day: ${d.day} ${MONTHS[d.month][0].toUpperCase() + MONTHS[d.month].slice(1)} ${y} is a ${name}. Fix: "${name}, ${d.text.replace(/^[a-z]+,?\s+/i, '')}".`);
      }
    }
  }

  // a result repeats what was made: the amount and the customer of the form it follows
  for (const [name, sc] of Object.entries(screens)) {
    const S = typeof sc.success === 'object' ? sc.success : null;
    if (!S) continue;
    const got = parseFigure(S.value);
    if (!got) continue;
    for (const [fname, form] of Object.entries(screens)) {
      if (!Array.isArray(form.form)) continue;
      const total = parseFigure(Array.isArray(form.total) ? form.total[1] : form.total?.value);
      const amounts = form.form.map((p) => parseFigure(pairOf(p)[1])).filter((x) => x && x.currency);
      const made = total || (amounts.length === 1 ? amounts[0] : null);
      if (made && Math.abs(made.value - got.value) > 0.5 && sameFlow(spec, fname, name)) {
        out.push(`Screen "${name}" shows ${S.value} for the invoice made on screen "${fname}", which totals ${made.text}. Fix: the same amount on both.`);
      }
      // a form's line amounts add up to its total
      if (total && amounts.length > 1) {
        const sum = amounts.reduce((a, x) => a + x.value, 0);
        if (Math.abs(sum - total.value) > 0.5 && !form.form.some((p) => /tax|gst|vat|discount/i.test(String(pairOf(p)[0])))) {
          out.push(`Screen "${fname}": the amounts add up to ${formatMoney(sum, total)} but the total says ${total.text}. Fix: a total of ${formatMoney(sum, total)}.`);
        }
      }
    }
  }
  return out;
}

/** Whether two screens are steps of the same flow scene. */
function sameFlow(spec, a, b) {
  for (const s of spec.scenes || []) {
    const names = new Set([s.screen, ...(Array.isArray(s.steps) ? s.steps.map((st) => (typeof st === 'string' ? st : st?.then || st?.screen || st?.show)) : [])].filter(Boolean));
    if (names.has(a) && names.has(b)) return true;
  }
  return false;
}
