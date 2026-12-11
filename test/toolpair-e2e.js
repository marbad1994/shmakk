#!/usr/bin/env node
// Throwaway check: a strict OpenAI-compatible endpoint that rejects an
// assistant tool_calls message not followed by one tool message per call id.
const http = require('http');
const assert = require('assert');

const PORT = 7919;

function validate(messages) {
  let i = 0;
  while (i < messages.length) {
    const m = messages[i];
    if (m.role === 'tool') return `orphan tool message at ${i}`;
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      const need = new Set(m.tool_calls.map((c) => c.id));
      i += 1;
      while (i < messages.length && messages[i].role === 'tool') { need.delete(messages[i].tool_call_id); i += 1; }
      if (need.size) return `insufficient tool messages following tool_calls message`;
      continue;
    }
    i += 1;
  }
  return null;
}

let seen = 0;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    seen += 1;
    const payload = JSON.parse(body || '{}');
    const problem = validate(payload.messages || []);
    if (problem) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `An assistant message with 'tool_calls' must be followed by tool messages responding to each 'tool_call_id'. (${problem})` } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      id: 'x', object: 'chat.completion', model: payload.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
    }));
  });
});

const broken = [
  { role: 'user', content: 'open volume control' },
  { role: 'assistant', content: 'Working on it.', tool_calls: [
    { id: 'call_00_a', type: 'function', function: { name: 'run', arguments: '{}' } },
    { id: 'call_01_b', type: 'function', function: { name: 'run', arguments: '{}' } },
  ] },
  { role: 'tool', tool_call_id: 'call_00_a', content: '{"exitCode":0}' },
  // call_01_b never answered: the run was stopped mid round
];

server.listen(PORT, async () => {
  process.env.SHMAKK_BASE_URL = `http://127.0.0.1:${PORT}/v1`;
  process.env.SHMAKK_MODEL = 'strict-test';
  process.env.SHMAKK_API_KEY = 'test';
  try {
    const { makeClientForModel } = require('../src/llm');
    const { client, model } = makeClientForModel('strict-test');
    // Prove the harness is strict: the raw SDK with the same messages fails.
    const OpenAI = require('openai');
    const raw = new OpenAI({ baseURL: process.env.SHMAKK_BASE_URL, apiKey: 'test' });
    let rejected = false;
    try { await raw.chat.completions.create({ model, messages: broken, stream: false }); }
    catch (e) { rejected = /tool_call_id/.test(e.message); }
    assert.strictEqual(rejected, true, 'harness must reject the broken transcript');
    console.log('harness rejects the unrepaired transcript');
    const out = await client.chat.completions.create({ model, messages: broken, stream: false });
    assert.strictEqual(out.choices[0].message.content, 'ok');
    console.log(`pass: strict endpoint accepted the repaired transcript (${seen} request)`);
    process.exitCode = 0;
  } catch (e) {
    console.log('FAIL:', e.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
