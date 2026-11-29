import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handle } from '../src/mcp/server.js';
import { createFilm, TEMPLATES, templateName } from '../src/cli/create.js';

const call = async (name, args) => handle('tools/call', { name, arguments: args });
const textOf = (r) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');

test('create makes a folder any assistant can work in', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-create-'));
  try {
    const r = createFilm(path.join(dir, 'My Film'), { template: 'reel', install: false });
    assert.equal(r.template, 'kinetic-reel');
    for (const f of ['AGENTS.md', 'guide/API.md', 'guide/CUSTOM.md', 'CLAUDE.md', 'GEMINI.md', 'START-HERE.md', 'package.json', '.github/copilot-instructions.md', 'film/index.html']) {
      assert.ok(fs.existsSync(path.join(r.dir, f)), f);
    }
    const pkg = JSON.parse(fs.readFileSync(path.join(r.dir, 'package.json'), 'utf8'));
    assert.equal(pkg.name, 'my-film');
    assert.ok(pkg.dependencies['@nayaverse/motion-kit']);
    assert.match(fs.readFileSync(path.join(r.dir, 'CLAUDE.md'), 'utf8'), /@AGENTS\.md/);
    assert.throws(() => createFilm(r.dir, { install: false }), /not empty/);
    assert.throws(() => templateName('nope'), /No template/);
    assert.ok(Object.keys(TEMPLATES).every((t) => fs.existsSync(new URL(`../examples/${t}/index.html`, import.meta.url))));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the MCP server answers the protocol and keeps files inside the film folder', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-mcp-'));
  process.env.MOTION_KIT_HOME = home;
  try {
    const init = await handle('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.equal(init.protocolVersion, '2025-06-18');
    assert.equal(init.serverInfo.name, 'motion-kit');
    assert.equal((await handle('initialize', { protocolVersion: '1999-01-01' })).protocolVersion, '2025-11-25');
    const { tools } = await handle('tools/list');
    for (const t of ['guide', 'scenes', 'make_film', 'new_film', 'write_file', 'check', 'stills', 'preview', 'render', 'job_status', 'voice', 'sound']) assert.ok(tools.some((x) => x.name === t), t);
    assert.ok(tools.every((t) => t.inputSchema?.type === 'object' && t.description.length > 20));
    await assert.rejects(handle('nope'), (e) => e.code === -32601);

    assert.match(textOf(await call('guide', {})), /film\.json/);
    assert.match(textOf(await call('guide', { topic: 'custom' })), /`frame\(t\)` sets everything from `t` alone/);
    assert.match(textOf(await call('guide', { topic: 'api' })), /defineScene/);
    assert.match(textOf(await call('scenes', {})), /finale/);
    assert.ok(!(await call('new_film', { name: 'shop' })).isError);
    assert.ok((await call('new_film', { name: '../escape' })).isError);
    assert.ok((await call('read_file', { film: 'shop', path: '../../x.txt' })).isError);
    assert.ok((await call('write_file', { film: 'shop', path: path.join(home, 'x.html'), content: 'x' })).isError);
    assert.ok((await call('write_file', { film: 'shop', path: 'film/run.exe', content: 'x' })).isError);
    assert.ok((await call('import_file', { film: 'shop', source: path.join(home, 'shop', 'package.json'), path: 'film/p.json' })).isError);
    assert.ok((await call('read_file', { film: 'ghost' })).isError);
    assert.ok(!(await call('write_file', { film: 'shop', path: 'film/notes.md', content: 'hello' })).isError);
    assert.equal(textOf(await call('read_file', { film: 'shop', path: 'film/notes.md' })), 'hello');
    assert.match(textOf(await call('list_films', {})), /- shop/);
    const res = await handle('resources/read', { uri: 'motion-kit://guide' });
    assert.match(res.contents[0].text, /Making films with motion-kit/);
  } finally {
    delete process.env.MOTION_KIT_HOME;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
