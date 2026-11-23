'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { momentNow, afterAnswer, trimSeen } = require('../lib/moments');

const at = (h, m = 0, day = 23) => new Date(2026, 10, day, h, m).getTime();
const interview = { id: 'k1', kind: 'interview', label: 'Interview', title: 'Kratikal (SDR & ISR)', at: at(14, 30), link: 'https://meet.example.com/k', hasLogin: false, uid: 7, address: 'hr.lead@kratikal.com' };
const paypal = { id: 't1', text: 'Deadline: PayPal AI Hackathon application', dueAt: at(23, 59, 24), allDay: true, mail: 9 };

test('before an event: half an hour ahead, with what is ready, and getting ready is one press', () => {
    const m = momentNow({ now: at(14, 0), events: [interview] });
    assert.equal(m.id, 'before:k1');
    assert.equal(m.title, 'Interview in 30 min');
    assert.match(m.line, /I have the link ready/);
    assert.deepEqual(m.actions.map((a) => a.a), ['details', 'join']);
});

test('at the start: join now, even past the day\'s limit; never during a call', () => {
    const busy = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`day:x${i}`, { shown: at(10), acted: 'closed' }]));
    const m = momentNow({ now: at(14, 26), events: [interview], seen: busy });
    assert.equal(m.id, 'start:k1');
    assert.equal(m.actions[0].a, 'join');
    assert.equal(momentNow({ now: at(14, 26), events: [interview], front: 'meeting' }), null);
});

test('after it: asked how it went, with a thank-you to write for an interview', () => {
    const m = momentNow({ now: at(15, 45), events: [interview] });
    assert.equal(m.id, 'after:k1');
    assert.equal(m.title, 'How did the interview go?');
    assert.deepEqual(m.actions.map((a) => a.a), ['good', 'bad', 'thanks']);
});

test('a deadline: the evening before, then on its day; put off, it comes back when asked', () => {
    const eve = momentNow({ now: at(19, 0), dues: [paypal] });
    assert.equal(eve.id, 'eve:t1');
    assert.equal(eve.title, 'Due tomorrow');
    assert.equal(eve.actions[0].a, 'details');
    const day = momentNow({ now: at(10, 0, 24), dues: [paypal] });
    assert.equal(day.id, 'day:t1');
    const later = afterAnswer({ 'day:t1': { shown: at(10, 0, 24) } }, 'day:t1', 'later', at(10, 1, 24));
    assert.equal(momentNow({ now: at(11, 0, 24), dues: [paypal], seen: later }), null, 'not before its time');
    assert.equal(momentNow({ now: at(12, 5, 24), dues: [paypal], seen: later })?.id, 'day:t1', 'back after two hours');
});

test('each shows for two minutes and is then done; answered, it does not come back', () => {
    const shown = { 'before:k1': { shown: at(14, 0), event: true } };
    assert.equal(momentNow({ now: at(14, 1), events: [interview], seen: shown })?.id, 'before:k1');
    assert.equal(momentNow({ now: at(14, 3), events: [interview], seen: shown }), null);
    const answered = afterAnswer(shown, 'before:k1', 'details', at(14, 0));
    assert.equal(momentNow({ now: at(14, 1), events: [interview], seen: answered }), null);
    assert.equal(Object.keys(trimSeen({ old: { shown: at(10, 0, 1) }, fresh: { shown: at(10) } }, at(12))).join(), 'fresh');
});
