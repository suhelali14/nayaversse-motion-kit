// motion-kit batch: one film, many versions. Each row of a CSV or JSON file becomes a video: its
// fields override the page's content() (prices, products, offers, languages, colours).
import fs from 'node:fs';
import path from 'node:path';
import { renderVideo } from './render.js';

/** Rows from CSV (first line is the header; quotes and commas inside quotes are handled) or JSON. */
export function readRows(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  if (/\.json$/i.test(file)) {
    const j = JSON.parse(text);
    if (!Array.isArray(j)) throw new Error(`${file} must hold a list of versions: [{ "name": "...", ... }, ...]`);
    return j;
  }
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const slug = (s) => String(s).normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'film';

/**
 * batch({ page, data, out, preset, ... }) -> [{ name, file, check }]
 *   out: a pattern, e.g. 'out/{name}.mp4' ({field} is any column; {n} the row number)
 */
export async function batch({ page, data, out = 'out/{name}.mp4', log = (s) => process.stdout.write(s + '\n'), ...render }) {
  const rows = readRows(path.resolve(data));
  if (!rows.length) throw new Error(`${data} has no versions in it.`);
  const done = [];
  for (const [i, row] of rows.entries()) {
    const name = row.name || row.title || `version-${i + 1}`;
    const file = out.replace(/\{(\w+)\}/g, (_, k) => slug(k === 'n' ? i + 1 : k === 'name' ? name : row[k] ?? ''));
    log(`[${i + 1}/${rows.length}] ${name} -> ${file}`);
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const r = await renderVideo({ ...render, page, out: file, query: { ...(render.query || {}), content: JSON.stringify(row) } });
    done.push({ name, file: r.file, check: r.check });
  }
  return done;
}
