'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildToday, firstName, names } = require('../lib/today');
const { interpret } = require('../lib/commands');

const HOUR = 60 * 60 * 1000;
const NOW = new Date(2026, 9, 31, 9, 15).getTime();
const task = (prompt, hoursAgo, project, extra = {}) => ({ prompt, at: NOW - hoursAgo * HOUR, project, folder: `/w/${project}`, kind: 'build', outcome: 'completed', ...extra });

test('the card says what was finished since yesterday, and the task left paused', () => {
    const snapshot = {
        tasks: [task('zip it', 1, 'packlight', { kind: 'fyx:zip' }), task('add trip sharing', 3, 'packlight', { outcome: 'budget' }), task('add dark mode', 14, 'packlight'), task('fix the cart', 16, 'shop'), task('old work', 80, 'shop')],
        projects: [{ name: 'packlight', folder: '/w/packlight' }, { name: 'shop', folder: '/w/shop' }],
    };
    const today = buildToday({ snapshot, todos: [], git: [{ folder: '/w/packlight', branch: 'main', changes: 4 }], user: 'Prateek™', now: NOW });
    assert.equal(today.greeting, 'Good morning, Prateek');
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
    assert.deepEqual(today.counts, { open: 1, doneToday: 1 });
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
    assert.deepEqual(interpret('remind me to call the client', projects), { type: 'todo', text: 'call the client' });
    assert.deepEqual(interpret('search for express cors error', projects), { type: 'search', query: 'express cors error' });
    assert.equal(interpret('Open PackLight', projects).type, 'open');
    assert.equal(interpret('open my shop project', projects).project.folder, '/w/my-shop');
    assert.deepEqual(interpret('Run packlight.', projects), { type: 'vscode', text: 'Run it', folder: '/w/packlight' });
    assert.deepEqual(interpret('add dark mode to the dashboard', projects), { type: 'vscode', text: 'add dark mode to the dashboard' });
    assert.deepEqual(interpret('open the settings page and fix the save button', projects), { type: 'vscode', text: 'open the settings page and fix the save button' });
    assert.deepEqual(interpret('   ', projects), { type: 'empty' });
});
