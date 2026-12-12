'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CALL_OPTIONS, callName, callPatch, cleanCustom } = require('../lib/callme');

test('until the person chooses, Fyx calls them by their first name, as before', () => {
    assert.equal(callName({}, 'Prateek'), 'Prateek');
    assert.equal(callName(undefined, 'Prateek'), 'Prateek');
    assert.equal(callName({ callMe: 'name' }, 'Prateek'), 'Prateek');
    assert.equal(callName({ callMe: 'nonsense' }, 'Prateek'), 'Prateek');
});

test('the popular words, and a custom one, exactly as the person picked them', () => {
    assert.equal(callName({ callMe: 'boss' }, 'Prateek'), 'Boss');
    assert.equal(callName({ callMe: 'maam' }, 'Prateek'), 'Ma’am');
    assert.equal(callName({ callMe: 'agent' }, 'Prateek'), 'Agent');
    assert.equal(callName({ callMe: 'custom', callMeCustom: 'Captain P' }, 'Prateek'), 'Captain P');
    // An empty custom word falls back to the name rather than calling them nothing.
    assert.equal(callName({ callMe: 'custom', callMeCustom: '  ' }, 'Prateek'), 'Prateek');
    assert.ok(CALL_OPTIONS.some((o) => o.id === 'sir') && CALL_OPTIONS.some((o) => o.id === 'dude') && CALL_OPTIONS.some((o) => o.id === 'dear'));
});

test('a choice is checked before it is kept: unknown ids, empty and unsafe custom words', () => {
    assert.deepEqual(callPatch('boss'), { callMe: 'boss', callMeCustom: undefined });
    assert.equal(callPatch('emperor'), null);
    assert.equal(callPatch('custom', ''), null);
    assert.deepEqual(callPatch('custom', '<b>Big</b> Boss!!'), { callMe: 'custom', callMeCustom: 'bBigb Boss' });
    assert.equal(cleanCustom('a'.repeat(50)).length, 20);
});
