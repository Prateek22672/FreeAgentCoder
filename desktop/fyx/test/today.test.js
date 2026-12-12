'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildToday, firstName, names, settleAgentTodos } = require('../lib/today');
const { interpret } = require('../lib/commands');

const HOUR = 60 * 60 * 1000;
const NOW = new Date(2026, 9, 31, 9, 15).getTime();
const task = (prompt, hoursAgo, project, extra = {}) => ({ prompt, at: NOW - hoursAgo * HOUR, project, folder: `/w/${project}`, kind: 'build', outcome: 'completed', ...extra });

test('the card says what was finished since yesterday, and the task left paused', () => {
    const snapshot = {
        tasks: [task('zip it', 1, 'packlight', { kind: 'fyx:zip' }), task('add trip sharing', 3, 'packlight', { outcome: 'budget' }), task('add dark mode', 14, 'packlight'), task('fix the cart', 16, 'shop'), task('old work', 80, 'shop')],
        projects: [{ name: 'packlight', folder: '/w/packlight' }, { name: 'shop', folder: '/w/shop' }],
    };
    const today = buildToday({ snapshot, todos: [], git: [{ folder: '/w/packlight', branch: 'main', changes: 4 }], user: 'Maya™', now: NOW });
    assert.equal(today.greeting, 'Good morning, Maya');
    assert.equal(today.summary, 'You finished 2 tasks since yesterday in packlight and shop.');
    assert.deepEqual(today.finished.map((t) => t.prompt), ['add dark mode', 'fix the cart']);
    assert.equal(today.pickUp.prompt, 'add trip sharing');
    assert.match(today.pickUp.when, /^today /);
    assert.deepEqual(today.projects[0], { name: 'packlight', folder: '/w/packlight', branch: 'main', changes: 4, note: '4 changes not committed' });
    assert.equal(today.projects[1].note, '');
});

test('a paused task finished later in the same project is not offered again', () => {
    const snapshot = { tasks: [task('add trip sharing', 2, 'packlight'), task('add trip sharing', 5, 'packlight', { outcome: 'budget' })], projects: [] };
    assert.equal(buildToday({ snapshot, now: NOW }).pickUp, null);
});

test('with nothing yet, it starts fresh, and open to-dos come before ones done today', () => {
    const todos = [{ id: 'a', text: 'done one', done: true, doneAt: NOW - HOUR }, { id: 'b', text: 'open one', done: false }, { id: 'c', text: 'old done', done: true, doneAt: NOW - 50 * HOUR }];
    const today = buildToday({ todos, now: NOW });
    assert.equal(today.summary, 'A fresh start. What are we making today?');
    assert.deepEqual(today.todos.map((t) => t.id), ['b', 'a']);
    // dueToday (audit 20, 12 Dec): open to-dos due before the day ends; none here.
    assert.deepEqual(today.counts, { open: 1, doneToday: 1, dueToday: 0 });
    assert.equal(today.greeting, 'Good morning');
});

test('names read as people say them', () => {
    assert.equal(names(['a']), 'a');
    assert.equal(names(['a', 'b', 'c']), 'a, b and c');
    assert.equal(firstName('  '), '');
});

test('what a typed or spoken line means', () => {
    const projects = [{ name: 'packlight', folder: '/w/packlight' }, { name: 'my-shop', folder: '/w/my-shop' }];
    assert.deepEqual(interpret('Add a to-do: buy milk.', projects), { type: 'todo', text: 'buy milk' });
    assert.deepEqual(interpret('todo send the invoice', projects), { type: 'todo', text: 'send the invoice' });
    // A reminder is a reminder, with its time still in the words for the time reader (12 Dec audit, finding 2).
    assert.deepEqual(interpret('remind me to call the client', projects), { type: 'remind', text: 'to call the client' });
    assert.deepEqual(interpret('kal subah 9 baje mummy ko call karna yaad dila dena', projects), { type: 'remind', text: 'kal subah 9 baje mummy ko call karna' });
    // A detail about them is not a to-do (finding 10).
    assert.equal(interpret('note that my college is JNTU Hyderabad', projects).type, 'vscode');
    assert.equal(interpret('note down my exam is on 15 dec', projects).type, 'vscode');
    assert.deepEqual(interpret('search for express cors error', projects), { type: 'search', query: 'express cors error' });
    assert.equal(interpret('Open PackLight', projects).type, 'open');
    assert.equal(interpret('open my shop project', projects).project.folder, '/w/my-shop');
    assert.deepEqual(interpret('Run packlight.', projects), { type: 'vscode', text: 'Run it', folder: '/w/packlight' });
    assert.deepEqual(interpret('add dark mode to the dashboard', projects), { type: 'vscode', text: 'add dark mode to the dashboard' });
    assert.deepEqual(interpret('open the settings page and fix the save button', projects), { type: 'vscode', text: 'open the settings page and fix the save button' });
    assert.deepEqual(interpret('   ', projects), { type: 'empty' });
});

test('now is the to-do the person chose, else the first one not already with FreeAgentCoder', () => {
    const todos = [{ id: 'a', text: 'fix login', done: false, agent: 'working' }, { id: 'b', text: 'study', done: false }, { id: 'c', text: 'call', done: false }];
    assert.equal(buildToday({ todos, now: NOW }).focus.id, 'b');
    assert.equal(buildToday({ todos: todos.map((t) => (t.id === 'c' ? { ...t, pinned: true } : t)), now: NOW }).focus.id, 'c');
    assert.equal(buildToday({ todos: [], now: NOW }).focus, null);
});

test("a to-do handed to FreeAgentCoder ticks itself off when the agent finishes it, or says it stopped", () => {
    const sentAt = NOW - 10 * 60 * 1000;
    const todos = [
        { id: 'a', text: 'Fix the login error in packlight', done: false, agent: 'working', sentAt },
        { id: 'b', text: 'Add dark mode', done: false, agent: 'working', sentAt },
        { id: 'c', text: 'Write tests', done: false, agent: 'working', sentAt },
    ];
    const tasks = [
        { prompt: 'fix the login error in packlight', outcome: 'completed', at: NOW - 60 * 1000 },
        { prompt: 'Add dark mode', outcome: 'budget', at: NOW - 30 * 1000 },
        { prompt: 'Write tests', outcome: 'completed', at: sentAt - 60 * 60 * 1000 },
    ];
    const { todos: next, changed } = settleAgentTodos(todos, tasks);
    assert.deepEqual(next.map((t) => [t.id, t.done, t.agent]), [['a', true, 'done'], ['b', false, 'stopped'], ['c', false, 'working']]);
    assert.deepEqual(changed.map((t) => t.id), ['a', 'b']);
});

test('a request sent with a screen grab is followed by the words that were sent, not its short label', () => {
    const sentAt = NOW - 5 * 60 * 1000;
    const todos = [{ id: 's', text: 'Fix this error (from your screen)', prompt: 'Fix this error\n\n(The attached picture is what I see on my screen.)', done: false, agent: 'working', sentAt }];
    const tasks = [{ prompt: 'Fix this error\n\n(The attached picture is what I see on my screen.)', outcome: 'completed', at: NOW }];
    assert.equal(settleAgentTodos(todos, tasks).todos[0].done, true);
});
