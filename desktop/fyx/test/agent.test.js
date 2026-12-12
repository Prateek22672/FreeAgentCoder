'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { askLine, doneLine, heardNothing, needsYes, shouldListenAgain } = require('../lib/agent');

const HINTS = ['Fyx', 'FreeAgentCoder', 'VS Code', 'py', 'fpack', 'pack6', 'agentic'];

test('the real thing that happened: silence came back as the hints, and it counts as nothing', () => {
    assert.equal(heardNothing('FreeAgentCoder, VS Code, py, fpack, pack6, agentic,', HINTS), true);
    assert.equal(heardNothing('FeeAgentCoder, VS Code, py, fpack6, agentic,', [...HINTS, 'FeeAgentCoder', 'fpack6']), true);
    assert.equal(heardNothing('', HINTS), true);
    assert.equal(heardNothing('Thanks for watching!', HINTS), true);
});

test('a real request is never thrown away, even with a name in it', () => {
    for (const said of ['open pack6', 'open agentic in VS Code', 'what time is it', 'remind me to call Maya', 'thank you']) {
        assert.equal(heardNothing(said, HINTS), false, said);
    }
});

test('said aloud, anything that reaches outside Fyx waits for a yes', () => {
    assert.equal(needsYes({ actions: [{ type: 'open_project' }] }, { spoken: true }), true);
    assert.equal(needsYes({ actions: [{ type: 'open_app' }] }, { spoken: true }), true);
    assert.equal(needsYes({ actions: [{ type: 'add_todo' }] }, { spoken: true }), false);
    assert.equal(needsYes({ actions: [{ type: 'read_mail' }] }, { spoken: true }), false);
    assert.equal(needsYes({ actions: [] }, { spoken: true }), false);
});

test('typed, one clear thing just happens, and several at once asks', () => {
    assert.equal(needsYes({ actions: [{ type: 'open_project' }] }, { spoken: false }), false);
    assert.equal(needsYes({ actions: [{ type: 'open_project' }, { type: 'open_project' }] }, { spoken: false }), true);
});

test('the question says exactly what it will do', () => {
    assert.equal(askLine([{ type: 'open_project', project: { name: 'pack6' } }]), 'Open pack6 in VS Code?');
    assert.equal(askLine([{ type: 'open_app', name: 'VS Code' }, { type: 'open_project', project: { name: 'py' } }, { type: 'open_project', project: { name: 'agentic' } }]), 'Open VS Code, open py in VS Code and open agentic in VS Code?');
    assert.equal(askLine([{ type: 'open_url', url: 'https://www.github.com/x' }]), 'Open github.com?');
    assert.ok(askLine([{ type: 'vscode_task', text: 'x'.repeat(400) }]).length <= 181);
});

test('it says only what really happened', () => {
    assert.equal(doneLine([{ ok: true }]), 'Done.');
    assert.equal(doneLine([{ ok: true }, { ok: false }]), 'Some of that worked.');
    assert.equal(doneLine([{ ok: false }]), 'That did not work.');
});

test('it listens again only after asking something, and never in a loop', () => {
    assert.equal(shouldListenAgain({ spoken: true, reply: 'Which project?' }), true);
    assert.equal(shouldListenAgain({ spoken: true, reply: 'Done.' }), false);
    assert.equal(shouldListenAgain({ spoken: true, reply: 'Open pack6?', confirm: 'x' }), false);
    assert.equal(shouldListenAgain({ spoken: true, reply: 'Which?', results: [{ ok: true }] }), false);
    assert.equal(shouldListenAgain({ spoken: false, reply: 'Which project?' }), false);
    assert.equal(shouldListenAgain({ spoken: true, reply: 'Which project?', times: 2 }), false);
});

test('how far the coding task is, answered from its live status (28 Nov: "how far is the task came?" got "which task?")', () => {
    const { asksAboutTask, taskAnswer } = require('../lib/agent');
    for (const line of ['how far is the task came?', 'is the build done?', "what's the agent doing", 'status?', 'how long left for the task']) {
        assert.equal(asksAboutTask(line), true, line);
    }
    // 12 Dec: "the job" can be the job hunt now; main.js gives the coding task's status when no Fyx agent was ever run.
    assert.equal(require('../lib/agent').asksAboutAgents('any update on the job'), true);
    for (const line of ['build me a todo app', 'add a task to call Maya', 'open vs code', '2 min timer', 'what is the time']) {
        assert.equal(asksAboutTask(line), false, line);
    }
    const now = Date.UTC(2026, 10, 29, 12);
    const working = { task: 'Pet salon app', state: 'working', startedAt: now - 5 * 60000, plan: { done: 3, total: 9, now: 'Booking page' }, estimate: { low: 8, high: 14 } };
    assert.equal(taskAnswer(working, now), 'Working on “Pet salon app”: step 4 of 9 (Booking page), 5 min in, about 9 min left.');
    assert.match(taskAnswer({ task: 'Pet salon app', state: 'waiting', startedAt: now - 60000, approval: { label: 'Run npm install' } }, now), /waiting for your OK: Run npm install/);
    assert.match(taskAnswer({ task: 'Pet salon app', state: 'done', startedAt: now - 12 * 60000, endedAt: now }, now), /is done, in 12 min/);
    assert.match(taskAnswer(undefined, now), /^No FreeAgentCoder task is running/);
});
