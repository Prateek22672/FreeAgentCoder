'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { decide } = require('../lib/decide');
const { todoWhen } = require('../lib/todoWhen');

// A Wednesday, 10 in the morning.
const now = new Date(2026, 10, 4, 10, 0).getTime();
const at = (day, h, m = 0) => new Date(2026, 10, day, h, m).getTime();

test('the time in a to-do becomes its due time, and comes out of its words', () => {
    assert.deepEqual(todoWhen('call Maya tomorrow 5pm', now), { text: 'call Maya', dueAt: at(5, 17) });
    assert.deepEqual(todoWhen('submit the report by 6 Nov at 3 pm', now), { text: 'submit the report', dueAt: at(6, 15) });
    assert.deepEqual(todoWhen('gym at 7pm', now), { text: 'gym', dueAt: at(4, 19) });
});

test('a day with no time means that morning, and a time already gone means tomorrow', () => {
    assert.deepEqual(todoWhen('pay the fee tomorrow', now), { text: 'pay the fee', dueAt: at(5, 9) });
    assert.deepEqual(todoWhen('standup at 8am', now), { text: 'standup', dueAt: at(5, 8) });
});

test('words around the time stay in order, and today and tonight mean later on', () => {
    assert.deepEqual(todoWhen('call Maya at 5pm tomorrow about the visa', now), { text: 'call Maya about the visa', dueAt: at(5, 17) });
    assert.deepEqual(todoWhen('send the form today', now), { text: 'send the form', dueAt: at(4, 18) });
    assert.deepEqual(todoWhen('pack tonight', now), { text: 'pack', dueAt: at(4, 20) });
    assert.deepEqual(todoWhen('send the form today', at(4, 23)), { text: 'send the form' });
});

test('a to-do with no time stays exactly as it is', () => {
    assert.deepEqual(todoWhen('learn unit 3 of software testing', now), { text: 'learn unit 3 of software testing' });
});

test('when the whole line was the time, what they said is kept', () => {
    assert.equal(todoWhen('tomorrow', now).text, 'tomorrow');
});

const base = { now, widgets: ['now', 'mail', 'projects'], todos: [], mails: [], projects: [] };

test('in the morning it says what the day holds, once', () => {
    const out = decide({ ...base, todos: [{ id: 'a', text: 'Revise maths' }, { id: 'b', text: 'Call Maya' }] });
    assert.equal(out.hint.id, 'morning');
    assert.match(out.hint.text, /2 things today\. First: Revise maths/);
    assert.equal(decide({ ...base, todos: [{ id: 'a', text: 'Revise maths' }], skipped: new Set(['morning']) }).hint?.id === 'morning', false);
    assert.equal(decide(base).hint, null);
});

test('the most pressing thing still comes before the morning note', () => {
    const mail = { uid: 7, subject: 'IBM test', label: 'Exam', when: 'today at 3 PM', headline: 'Exam today at 3 PM', timed: true, at: at(4, 15), unread: true };
    const out = decide({ ...base, mails: [mail] });
    assert.equal(out.top, 'mail:7');
    assert.deepEqual(out.line, { plain: '', bold: 'Exam today at 3 PM' });
    assert.ok(out.order.includes('hint'));
});

test('in the evening it says how the day went and offers to move the rest', () => {
    const evening = new Date(2026, 10, 4, 19, 0).getTime();
    const out = decide({ ...base, now: evening, doneToday: 3, todos: [{ id: 'a', text: 'Revise maths' }] });
    assert.equal(out.hint.id, 'evening');
    assert.equal(out.hint.text, 'You finished 3 today, and 1 is left.');
    assert.equal(out.hint.act, 'tomorrow');
    const clear = decide({ ...base, now: evening, doneToday: 3 });
    assert.equal(clear.hint.text, 'You finished all 3 today. Nice work.');
    assert.equal(clear.hint.act, null);
});

test('in a call nothing moves', () => {
    assert.equal(decide({ ...base, front: 'meeting' }).quiet, true);
});

test('what the person goes to most comes sooner', () => {
    const out = decide({ ...base, widgets: ['now', 'projects', 'clock'], use: { clock: 9, projects: 1 } });
    assert.deepEqual(out.order.filter((id) => id !== 'hint'), ['now', 'clock', 'projects']);
});

test('what a cut-out date leaves empty goes too (14 Nov: "(Application Deadline: )" on Today)', () => {
    const now = Date.parse('2026-11-14T10:00:00');
    assert.equal(todoWhen('PayPal AI Hackathon 2026 (Application Deadline: 20 Nov)', now).text, 'PayPal AI Hackathon 2026');
    assert.equal(todoWhen('Register (TCS HackQuest) - deadline: 18 November', now).text, 'Register (TCS HackQuest)');
    assert.equal(todoWhen('Submit report (draft) by Friday', now).text, 'Submit report (draft)');
    assert.equal(todoWhen('Meet (room 4)', now).text, 'Meet (room 4)');
});
