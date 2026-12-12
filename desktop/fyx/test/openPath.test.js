'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { quickPlan, parsePlan, pathIn } = require('../lib/brain');

const ctx = { now: Date.parse('2026-11-06T10:00:00'), projects: [] };
const opened = (text) => quickPlan(text, ctx, () => false)?.actions;

test('a file or folder given by its full path opens at once, with no model', () => {
    const deck = String.raw`C:\Users\Lenovo\AppData\Local\Temp\claude\ee321213e015148a\4970dff5-c52d-4512-9848-fb60b0f3a250\scratchpad\deckdev\agent-vizag.pdf`;
    // The real request that got "I'm not sure how to open that exact file path".
    assert.deepEqual(opened(`open this file - ${deck}`), [{ type: 'open_path', path: deck }]);
    assert.deepEqual(opened(`"${deck}"`), [{ type: 'open_path', path: deck }]);
    assert.deepEqual(opened(String.raw`show me D:\Work\notes.txt.`), [{ type: 'open_path', path: String.raw`D:\Work\notes.txt` }]);
    assert.deepEqual(opened(String.raw`open \\nas\share\plan.docx`), [{ type: 'open_path', path: String.raw`\\nas\share\plan.docx` }]);
    assert.deepEqual(opened('open ~/Documents/plan.docx'), [{ type: 'open_path', path: '~/Documents/plan.docx' }]);
    assert.equal(quickPlan(`open this file - ${deck}`, ctx).reply, 'Opening agent-vizag.pdf.');
});

test('a path mentioned without asking to open it is left to the model, and a plan may open one', () => {
    assert.equal(opened(String.raw`what is in C:\temp`), undefined);
    assert.equal(pathIn('open spotify'), undefined);
    const plan = parsePlan(JSON.stringify({ reply: 'Opening it.', actions: [{ type: 'open_path', path: String.raw`C:\Reports\q3.xlsx` }] }));
    assert.deepEqual(plan.actions, [{ type: 'open_path', path: String.raw`C:\Reports\q3.xlsx` }]);
});
