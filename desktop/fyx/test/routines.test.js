'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoutines, learnable, clockOf, labelOf } = require('../lib/routines');

const open = (type = 'open_app') => ({ actions: [{ type }] });

function setup(start = new Date(2026, 11, 7, 9, 0).getTime()) {
    let data;
    let clock = start;
    const r = createRoutines({ load: () => data, save: (d) => (data = JSON.parse(JSON.stringify(d))), now: () => clock, id: () => 'sc1' });
    return { r, at: (t) => (clock = t), data: () => data };
}

/** The same three requests a few minutes apart, on the given days at the given time. */
function morning(s, days, hour = 9, extra = []) {
    for (const day of days) {
        const base = new Date(2026, 11, day, hour, 2).getTime();
        ['open vs code', 'open chrome', 'play spotify', ...extra].forEach((line, i) => {
            s.at(base + i * 4 * 60 * 1000);
            s.r.note(line, open(line.startsWith('play') ? 'media' : 'open_app'));
        });
    }
}

test('only safe requests Fyx did itself are learned from: never a mail, a message, a to-do or anything that failed', () => {
    assert.equal(learnable(open('open_app')), true);
    assert.equal(learnable({ actions: [{ type: 'open_url' }, { type: 'timer' }] }), true);
    for (const type of ['compose_mail', 'compose_message', 'add_todo', 'read_mail', 'vscode_task', 'run_project', 'remind']) {
        assert.equal(learnable({ actions: [{ type }] }), false, type);
    }
    assert.equal(learnable({ actions: [{ type: 'open_app' }, { type: 'compose_mail' }] }), false);
    assert.equal(learnable(open(), [{ ok: false }]), false);
    assert.equal(learnable({ actions: [] }), false);
});

test('three weekday mornings of the same requests become one suggested shortcut, at the usual time', () => {
    const s = setup();
    morning(s, [7, 8]);
    assert.equal(s.r.suggestion(), null, 'two days are not a routine');
    morning(s, [9], 9, ['open gmail']);
    const sug = s.r.suggestion();
    assert.deepEqual(sug.lines.sort(), ['open chrome', 'open vs code', 'play spotify']);
    assert.equal(sug.name, 'Start work');
    assert.equal(sug.when, 'weekdays around 9 AM');
    assert.deepEqual(sug.labels.sort(), ['Open chrome', 'Open vs code', 'Play spotify']);
});

test('yes makes it a shortcut said by name; it is offered as a card near its time once a day; no rests the idea', () => {
    const s = setup();
    morning(s, [7, 8, 9]);
    const sug = s.r.suggestion();
    const sc = s.r.answer(sug.key, 'yes');
    assert.equal(sc.name, 'Start work');
    assert.equal(s.r.suggestion(), null, 'not offered again once made');
    assert.equal(s.r.match('start work').id, 'sc1');
    assert.equal(s.r.match('run start work please').id, 'sc1');
    assert.equal(s.r.match('start working on my essay'), null);

    s.at(new Date(2026, 11, 10, 8, 40).getTime());
    assert.equal(s.r.due().id, 'sc1');
    s.r.doneToday('sc1');
    assert.equal(s.r.due(), null, 'once a day');
    s.at(new Date(2026, 11, 11, 13, 0).getTime());
    assert.equal(s.r.due(), null, 'not far from its time');
    s.at(new Date(2026, 11, 12, 9, 0).getTime());
    assert.equal(s.r.due(), null, 'a weekday routine is not offered on Saturday');

    assert.equal(s.r.remove('sc1'), true);
    const t = setup();
    morning(t, [7, 8, 9]);
    t.r.answer(t.r.suggestion().key, 'no');
    assert.equal(t.r.suggestion(), null, 'no rests it');
    morning(t, [18, 19, 20].map((d) => d + 31), 9);
    assert.ok(t.r.suggestion(), 'after 30 days it may be offered again');
});

test('requests on different days with nothing in common, or hours apart, are not a routine', () => {
    const s = setup();
    for (const [day, line] of [[7, 'open spotify'], [8, 'open chrome'], [9, 'open notion'], [10, 'open spotify']]) {
        s.at(new Date(2026, 11, day, 9).getTime());
        s.r.note(line, open());
        s.at(new Date(2026, 11, day, 14).getTime());
        s.r.note('open vs code', open());
    }
    assert.equal(s.r.suggestion(), null);
});

test('the same habit in other words is learned from what was done, and a shortcut keeps the actions to run', () => {
    const s = setup();
    const said = ['open spotify', 'launch spotify', 'open spotify please', 'start spotify', 'open Spotify app'];
    said.forEach((line, n) => {
        const base = new Date(2026, 11, 7 + n, 9, 0).getTime();
        s.at(base);
        s.r.note(line, { actions: [{ type: 'open_app', name: /app$/.test(line) ? 'Spotify app' : 'spotify' }] });
        s.at(base + 3 * 60 * 1000);
        // One request that did two things (as "open youtube and gmail" does), worded differently each day.
        s.r.note(n % 2 ? 'youtube and gmail pls' : 'open yt and mail', { actions: [{ type: 'open_url', url: 'https://www.youtube.com/' }, { type: 'open_url', url: 'https://mail.google.com/' }] });
    });
    const sug = s.r.suggestion();
    assert.ok(sug, 'five mornings of the same thing in five wordings is a routine');
    assert.deepEqual([...sug.labels].sort(), ['Open Spotify', 'Open mail.google.com', 'Open youtube.com']);
    const sc = s.r.answer(sug.key, 'yes');
    assert.deepEqual(sc.acts.map((a) => a.type).sort(), ['open_app', 'open_url', 'open_url']);
    // Pause, stop, next song and volume steps are not habits; a timer keeps its length.
    const { actionKey } = require('../lib/routines');
    assert.equal(actionKey({ type: 'media', do: 'next' }), '');
    assert.equal(actionKey({ type: 'timer', do: 'pause' }), '');
    assert.equal(actionKey({ type: 'timer', do: 'start', seconds: 1500 }), 'timer:1500');
    assert.equal(actionKey({ type: 'compose_mail' }), '');
});

test('forget clears what was learned but keeps the shortcuts made; words for times and cards', () => {
    const s = setup();
    morning(s, [7, 8, 9]);
    s.r.answer(s.r.suggestion().key, 'yes', 'Morning <b>!');
    assert.equal(s.r.shortcuts()[0].name, 'Morning b');
    s.r.forget();
    assert.equal(s.r.summary().requests, 0);
    assert.equal(s.r.shortcuts().length, 1);
    assert.equal(clockOf(9 * 60 + 2), '9 AM');
    assert.equal(clockOf(18 * 60 + 28), '6:30 PM');
    assert.equal(clockOf(11 * 60 + 55), '12 PM');
    assert.equal(labelOf('open spotify please'), 'Open spotify');
});
