'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pickAgent, currentTask, lastWindow, LONG_MS, RESULT_MS } = require('../lib/live');
const { signCommand, sendCommand, sweepOld } = require('../lib/inbox');

const now = 10_000_000;
const left = now - 60_000;
const task = (over = {}) => ({ v: 1, window: 'w1', at: now, focused: false, focusedAt: left, state: 'working', task: 'add dark mode', startedAt: now - 2 * 60_000, steps: 4, ...over });

test('nothing shows in VS Code, or the moment the person glances away', () => {
    assert.equal(pickAgent([task({ focused: true })], { now }), null);
    assert.equal(pickAgent([task({ focusedAt: now - 3000 })], { now }), null);
    // Two windows: being in either one is being in VS Code.
    assert.equal(pickAgent([task(), task({ window: 'w2', focused: true, task: undefined, state: 'idle' })], { now }), null);
});

test('Fyx beside VS Code follows sooner: a few seconds away, and a short task too (the owner, 22 Nov)', () => {
    const { COMPANION_AWAY_MS, COMPANION_LONG_MS } = require('../lib/live');
    const soon = { awayMs: COMPANION_AWAY_MS, longMs: COMPANION_LONG_MS };
    // Three seconds after leaving VS Code, a task 10 seconds old: the full app waits, the pill shows.
    const fresh = task({ focusedAt: now - 3000, startedAt: now - 10_000 });
    assert.equal(pickAgent([fresh], { now }), null);
    assert.equal(pickAgent([fresh], { now, ...soon }).view, 'pill');
    // Still nothing while VS Code is in front.
    assert.equal(pickAgent([task({ focused: true })], { now, ...soon }), null);
});

test('a question it waits on comes first, as a card', () => {
    const pick = pickAgent([task(), task({ window: 'w2', state: 'waiting', approval: { id: 'a1', label: 'Run npm install', dangerous: false } })], { now });
    assert.equal(pick.view, 'card');
    assert.equal(pick.status.window, 'w2');
});

test('a result that came in while away shows as a card; one that ended before they left does not', () => {
    assert.equal(pickAgent([task({ state: 'done', endedAt: now - 30_000 })], { now }).view, 'card');
    assert.equal(pickAgent([task({ state: 'done', endedAt: left - 1000 })], { now }), null);
    assert.equal(pickAgent([task({ state: 'failed', endedAt: now - RESULT_MS - 1 })], { now }), null);
});

test('a long task still going is a slim pill; a quick one is not shown at all', () => {
    assert.equal(pickAgent([task()], { now }).view, 'pill');
    assert.equal(pickAgent([task({ startedAt: now - LONG_MS + 5000 })], { now }), null);
    // Expected to take minutes: worth following from the start.
    assert.equal(pickAgent([task({ startedAt: now - 10_000, estimate: { low: 2, high: 5 } })], { now }).view, 'pill');
});

test('the person decides: only when needed, never, and what they closed stays closed', () => {
    assert.equal(pickAgent([task()], { now, mode: 'needs' }), null);
    assert.equal(pickAgent([task({ state: 'done', endedAt: now - 1000 })], { now, mode: 'needs' }).view, 'card');
    assert.equal(pickAgent([task({ state: 'done', endedAt: now - 1000 })], { now, mode: 'never' }), null);
    assert.equal(pickAgent([task()], { now, dismissed: new Set([`w1:${now - 2 * 60_000}`]) }), null);
    assert.equal(pickAgent([task()], { now, fullscreen: true }), null);
});

test('the tiles show what the agent is really on: an OK first, then the task, then what just ended, else nothing', () => {
    const waiting = task({ window: 'w2', state: 'waiting', approval: { id: 'a1', label: 'Run npm install', dangerous: false } });
    assert.equal(currentTask([task(), waiting], now).status.window, 'w2');
    assert.equal(currentTask([task()], now).status.state, 'working');
    assert.equal(currentTask([task({ state: 'done', endedAt: now - 60_000 })], now).status.state, 'done');
    assert.equal(currentTask([task({ state: 'done', endedAt: now - 11 * 60_000 })], now).status, null);
    assert.equal(currentTask([task({ state: 'idle', task: undefined })], now).connected, true);
    assert.deepEqual(currentTask([], now), { connected: false, status: null, key: '', project: undefined, folder: undefined, recent: [] });
});

test('connected names the project of the window used last, and recent answers come newest first', () => {
    const lives = [task({ window: 'a', state: 'idle', task: undefined, project: 'old', folder: 'C:/old', focusedAt: 5, recent: [{ task: 'one', state: 'done', at: 100 }] }), task({ window: 'b', state: 'idle', task: undefined, project: 'pack2', folder: 'C:/pack2', focusedAt: 9, recent: [{ task: 'hi', state: 'answered', reply: 'Hi!', at: 200 }] })];
    const now2 = currentTask(lives, now);
    assert.equal(now2.project, 'pack2');
    assert.equal(now2.folder, 'C:/pack2');
    assert.deepEqual(now2.recent.map((r) => r.task), ['hi', 'one']);
    assert.equal(now2.recent[0].project, 'pack2');
});

test('work from the desktop goes to the window used last', () => {
    assert.equal(lastWindow([task({ window: 'old', focusedAt: 5 }), task({ window: 'new', focusedAt: 9 })]).window, 'new');
});

test('answers are signed exactly as the extension checks them (freeagentcoder/src/fyx/live.test.ts has this example too)', () => {
    const c = { action: 'allow', window: '11111111-2222-4333-8444-555555555555', id: 'ap-1', text: '', at: 1793500000000, nonce: 'abcdef0123456789' };
    assert.equal(signCommand(c, 'a'.repeat(64)), '4e776923cd9958fd87bc5efe55bd438c61417ec598f97fdde53e7caf0efacf26');
});

test('a task for a project not open yet says which project, signed, in one whole file', () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-inbox-'));
    const secret = 'a'.repeat(64);
    const c = sendCommand(dir, secret, { action: 'queue', window: 'any', text: 'build it', folder: 'C:/Work/bakery' });
    const names = fs.readdirSync(dir);
    assert.deepEqual(names, [`any.${c.nonce}.json`]);
    const written = JSON.parse(fs.readFileSync(path.join(dir, names[0]), 'utf8'));
    assert.equal(written.folder, 'C:/Work/bakery');
    assert.equal(written.sig, signCommand(c, secret));
    assert.notEqual(written.sig, signCommand({ ...c, folder: undefined }, secret));
    sweepOld(dir, Date.now());
    assert.equal(fs.readdirSync(dir).length, 1);
    sweepOld(dir, Date.now() + 7 * 60 * 1000);
    assert.equal(fs.readdirSync(dir).length, 0);
});
