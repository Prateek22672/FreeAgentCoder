// The chat works end to end without a key (demo mode), and a key is recognised by its provider.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { conversation, MAX_TURNS, provider, PROVIDERS } from '../llm.js';
import { app } from '../server.js';

let server;
let base;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

// Every test starts with no key at all, whatever .env holds.
beforeEach(() => {
  for (const p of PROVIDERS) for (const name of p.keys) delete process.env[name];
  for (const name of ['LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL']) process.env[name] = '';
  process.env.DEMO_DELAY_MS = '0';
});

test('health says demo mode without a key', async () => {
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true, demo: true, provider: null, model: null });
});

test('a question gets a streamed demo answer', async () => {
  const res = await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'What is photosynthesis?' }] }) });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(text.startsWith('Demo mode:'));
  assert.ok(text.includes('What is photosynthesis?'));
});

test('an empty conversation is refused', async () => {
  const res = await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [] }) });
  assert.equal(res.status, 422);
});

test('a key is recognised by its provider', () => {
  process.env.LLM_API_KEY = 'gsk_example';
  assert.equal(provider().id, 'groq');
  process.env.LLM_API_KEY = 'AIzaExample';
  assert.equal(provider().id, 'gemini');
});

test('the conversation sent starts with the prompt and keeps the latest turns', () => {
  const turns = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i}` }));
  const sent = conversation(turns);
  assert.equal(sent[0].role, 'system');
  assert.ok(!sent[0].content.includes('<!--'));
  assert.equal(sent.length, MAX_TURNS + 1);
  assert.equal(sent.at(-1).content, 'turn 29');
});

test('the page is served', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('<textarea'));
});
