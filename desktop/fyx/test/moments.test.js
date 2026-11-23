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
    // Never asked whether they are going: it can still be put away.
    assert.deepEqual(m.actions.map((a) => a.a), ['details', 'join', 'out']);
});

test('at the start: join now, even past the day\'s limit; never during a call', () => {
    const busy = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`day:x${i}`, { shown: at(10), acted: 'closed' }]));
    const m = momentNow({ now: at(14, 26), events: [interview], seen: busy });
    assert.equal(m.id, 'start:k1');
    assert.equal(m.actions[0].a, 'join');
    assert.equal(momentNow({ now: at(14, 26), events: [interview], front: 'meeting' }), null);
});

test('after it: never assumes they went; said they were going, it hopes it went well, with a thank-you to write', () => {
    const unknown = momentNow({ now: at(15, 45), events: [interview] });
    assert.equal(unknown.id, 'after:k1');
    assert.equal(unknown.title, 'Did you make it to the interview?');
    assert.deepEqual(unknown.actions.map((a) => a.a), ['good', 'meh', 'skipped']);
    const going = momentNow({ now: at(15, 45), events: [interview], seen: { 'ask:k1': { shown: at(11), acted: 'in' } } });
    assert.equal(going.title, 'Hope the interview went well!');
    assert.deepEqual(going.actions.map((a) => a.a), ['good', 'meh', 'thanks']);
});

test('a few hours before, it asks first; not for me, and nothing more is said about it', () => {
    const ask = momentNow({ now: at(12, 0), events: [interview] });
    assert.equal(ask.id, 'ask:k1');
    assert.equal(ask.title.toLowerCase(), 'are you joining the interview at 2:30 pm?');
    assert.deepEqual(ask.actions.map((a) => a.a), ['in', 'out']);
    const out = { 'ask:k1': { shown: at(12), acted: 'out' } };
    for (const h of [[14, 0], [14, 28], [15, 45]]) {
        assert.equal(momentNow({ now: at(...h), events: [interview], seen: out }), null);
    }
    const inSeen = { 'ask:k1': { shown: at(12), acted: 'in' } };
    assert.equal(momentNow({ now: at(14, 0), events: [interview], seen: inSeen }).title, "Interview in 30 min. You've got this.");
});

test('could have gone better: a friend offers a practice slot, once; a session is called a session', () => {
    const seen = { 'ask:k1': { acted: 'in' }, 'after:k1': { shown: at(15, 40), acted: 'meh' } };
    const m = momentNow({ now: at(15, 41), events: [interview], seen });
    assert.equal(m.id, 'practice:k1');
    assert.equal(m.title, 'That happens, and it all counts as practice.');
    const session = { ...interview, id: 's1', kind: 'exam', label: 'Exam', title: 'TMCG Upskilling Session-188' };
    assert.equal(momentNow({ now: at(12, 0), events: [session] }).title.toLowerCase(), 'are you joining the session at 2:30 pm?');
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

test('an event from a mail sent to a whole list: only "are you joining?", nothing more until they say it is theirs', () => {
    const listed = { ...interview, id: 'b1', bulk: true };
    assert.equal(momentNow({ now: at(14, 0), events: [listed] }).id, 'ask:b1', 'asked even half an hour before');
    assert.equal(momentNow({ now: at(14, 27), events: [listed], seen: { 'ask:b1': { shown: at(14, 0), acted: 'closed' } } }), null, 'no start');
    assert.equal(momentNow({ now: at(15, 45), events: [listed] }), null, 'no after');
    assert.equal(momentNow({ now: at(14, 27), events: [listed], seen: { 'ask:b1': { shown: at(12), acted: 'in' } } }).id, 'start:b1', 'theirs: followed');
});
