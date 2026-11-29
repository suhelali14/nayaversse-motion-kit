#!/usr/bin/env node
// What a Claude Code session cost: requests, tokens by kind, time, and the tools it used.
//
//   node scripts/session-usage.mjs <session.jsonl> [more.jsonl ...]
//
// Session files live in ~/.claude/projects/<project>/<session-id>.jsonl (subagents under
// <session-id>/subagents/). A request's context is counted every time it is sent, which is why a
// long session of small steps costs far more than its output: total ≈ requests × context size.
import fs from 'node:fs';
import path from 'node:path';

function usage(file) {
  const seen = new Map();
  const tools = new Map();
  let first = null, last = null, toolResultChars = 0;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    const ts = e.timestamp ? Date.parse(e.timestamp) : null;
    if (ts) { first ??= ts; last = ts; }
    const m = e.message;
    if (!m) continue;
    if (e.type === 'assistant' && m.usage) {
      // one request streams as several lines with the same message id: keep the last (complete) usage
      seen.set(m.id || e.requestId || e.uuid, m.usage);
      for (const c of Array.isArray(m.content) ? m.content : []) if (c.type === 'tool_use') tools.set(c.name, (tools.get(c.name) || 0) + 1);
    }
    if (e.type === 'user' && Array.isArray(m.content)) {
      for (const c of m.content) if (c.type === 'tool_result') toolResultChars += JSON.stringify(c.content ?? '').length;
    }
  }
  const t = { requests: seen.size, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  for (const u of seen.values()) {
    t.input += u.input_tokens || 0; t.cacheWrite += u.cache_creation_input_tokens || 0; t.cacheRead += u.cache_read_input_tokens || 0; t.output += u.output_tokens || 0;
  }
  t.total = t.input + t.cacheWrite + t.cacheRead + t.output;
  t.minutes = first && last ? (last - first) / 60000 : 0;
  t.tools = [...tools].sort((a, b) => b[1] - a[1]);
  t.toolResultChars = toolResultChars;
  return t;
}

const files = process.argv.slice(2);
if (!files.length) { console.log('usage: node scripts/session-usage.mjs <session.jsonl> [more.jsonl ...]'); process.exit(1); }
const M = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} K` : String(n));
for (const f of files) {
  const t = usage(f);
  console.log(`${path.basename(f)}`);
  console.log(`  requests ${t.requests}   time ${t.minutes.toFixed(1)} min   total ${M(t.total)} tokens`);
  console.log(`  input ${M(t.input)}   cache write ${M(t.cacheWrite)}   cache read ${M(t.cacheRead)}   output ${M(t.output)}`);
  console.log(`  context per request (average) ${M(Math.round((t.input + t.cacheWrite + t.cacheRead) / Math.max(1, t.requests)))}   tool results ${M(Math.round(t.toolResultChars / 4))} tokens (estimate)`);
  console.log(`  tools: ${t.tools.map(([n, c]) => `${n} ${c}`).join(', ') || 'none'}`);
}
