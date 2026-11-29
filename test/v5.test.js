import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extractBrand } from '../src/brand/brand.js';
import { readRows } from '../src/render/batch.js';

test('brand: name, colours, fonts and logo come out of a page', () => {
  const html = `<html><head><title>Glow Salon | Book in seconds</title>
    <meta name="description" content="Haircuts &amp; colour in Baner.">
    <meta name="theme-color" content="#7C5CFF">
    <link rel="stylesheet" href="/a.css"><link rel="icon" href="/fav.png"><link rel="apple-touch-icon" href="/touch.png">
    <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600&family=Inter" rel="stylesheet">
    <style>.btn{background:#ff6a2b;color:#fff} .x{border-color:#ff6a2b} h1{font-family:'Brand Sans', sans-serif}</style></head>
    <body><img src="/img/logo.svg" alt="Glow logo"></body></html>`;
  const b = extractBrand(html, 'https://glow.example/', ['.k{color:#ff6a2b}']);
  assert.equal(b.name, 'Glow Salon');
  assert.equal(b.description, 'Haircuts & colour in Baner.');
  assert.equal(b.accent, '#7c5cff');
  assert.ok(b.colors.includes('#ff6a2b'));
  assert.ok(!b.colors.includes('#ffffff'), 'white is not a brand colour');
  assert.equal(b.fonts[0], 'Playfair Display');
  assert.equal(b.logos[0].url, 'https://glow.example/img/logo.svg');
});

test('batch: versions come from CSV (with quotes) or JSON', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-batch-'));
  try {
    fs.writeFileSync(path.join(dir, 'v.csv'), 'name,price,line\nmumbai,"₹199","Fast, fresh"\npune,₹249,"He said ""hi"""\n');
    const rows = readRows(path.join(dir, 'v.csv'));
    assert.deepEqual(rows, [{ name: 'mumbai', price: '₹199', line: 'Fast, fresh' }, { name: 'pune', price: '₹249', line: 'He said "hi"' }]);
    fs.writeFileSync(path.join(dir, 'v.json'), JSON.stringify([{ name: 'a' }, { name: 'b' }]));
    assert.equal(readRows(path.join(dir, 'v.json')).length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
