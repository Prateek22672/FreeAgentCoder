'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { greetLine } = require('../lib/greet');

const at = (h, day = 4) => new Date(2026, 10, day + 1, h, 10).getTime();

test('an evening greeting asks about the day, and says the plan in a sentence', () => {
    const line = greetLine({ name: 'Prateek', now: at(19), open: 2, done: 1, first: 'reply to the reviews' });
    assert.match(line, /Prateek/);
    assert.match(line, /day|today|week/i);
    assert.match(line, /one thing already\. Two to go, starting with reply to the reviews\./);
});

test('the morning, a clear list, and a finished list each sound different', () => {
    assert.match(greetLine({ now: at(8), open: 3, done: 0, first: 'study unit 3' }), /^(Good morning|Morning).*three things on your list\. First up: study unit 3\.$/);
    assert.match(greetLine({ now: at(14), open: 0, done: 0 }), /clear|planned/);
    assert.match(greetLine({ now: at(20), open: 0, done: 4 }), /done|cleared/);
    assert.match(greetLine({ now: at(2), open: 0, done: 0 }), /up|night/i);
});

test('the same hour on different days can be said differently, and never empty', () => {
    const lines = new Set([1, 2, 3, 4, 5, 6, 7].map((d) => greetLine({ now: at(19, d), open: 1, done: 0 })));
    assert.ok(lines.size > 1);
    for (const l of lines) {
        assert.ok(l.length > 20 && !/undefined|\s\s/.test(l));
    }
});

test('the hello when the laptop opens asks nothing and is short', () => {
    const { helloLine } = require('../lib/greet');
    const morning = new Date(2026, 10, 2, 9).getTime();
    assert.equal(helloLine({ name: 'Prateek', now: morning, open: 2 }), 'Good morning, Prateek. Two things on your list today.');
    assert.equal(helloLine({ name: '', now: morning, open: 0 }), 'Good morning.');
    assert.ok(!helloLine({ name: 'Prateek', now: morning, open: 1 }).includes('?'));
});
