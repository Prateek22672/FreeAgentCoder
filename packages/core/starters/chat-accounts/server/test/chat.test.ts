// The chat's own rules: titles, search text and what is sent to the model. Run with: npm test (in server/)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { literal, titleFrom } from '../src/lib/title.js';
import { history, MAX_TURNS, status } from '../src/llm.js';

test('a title is the first message on one line, cut at a word', () => {
  assert.equal(titleFrom('  Plan my\nweekend  '), 'Plan my weekend');
  const long = titleFrom('Give me a three course dinner menu for six people with one vegetarian guest');
  assert.ok(long.length <= 49 && long.endsWith('…') && !long.includes('  '), long);
});

test('search text is taken as written', () => {
  assert.ok(new RegExp(literal('cost (approx)?')).test('what is the cost (approx)? thanks'));
});

test('the model gets the system prompt and only the latest turns', () => {
  const turns = Array.from({ length: MAX_TURNS + 5 }, (_, i) => ({ role: 'user' as const, content: `q${i}` }));
  const sent = history(turns);
  assert.equal(sent[0]!.role, 'system');
  assert.equal(sent.length, MAX_TURNS + 1);
  assert.equal(sent.at(-1)!.content, `q${MAX_TURNS + 4}`);
});

test('with no key it is demo mode', () => {
  const kept = { ...process.env };
  for (const name of Object.keys(process.env)) if (/API_KEY$|^LLM_/.test(name)) delete process.env[name];
  assert.equal(status().demo, true);
  Object.assign(process.env, kept);
});
