'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LAYOUTS, layoutOf, TILES, tileOrder, dayPart, emptyUsage, normalizeUsage, recordUse, usageDays, usageReady, tileOfAct } = require('../lib/tileOrder');
const { weekDone, buildToday } = require('../lib/today');

const DAY = 24 * 60 * 60 * 1000;
const at = (h, m = 0, d = 10) => new Date(2026, 11, d, h, m).getTime();
const NOON = at(14);

// ---- widgetLayout validation ----

test('only the four known layouts are accepted, and anything else is Classic', () => {
    assert.deepEqual(LAYOUTS, ['classic', 'bento', 'glance', 'blackgrid']);
    for (const name of LAYOUTS) {
        assert.equal(layoutOf(name), name);
    }
    for (const odd of [undefined, null, '', 'Bento', 'grid', 7, {}, [], 'blackGrid', '__proto__']) {
        assert.equal(layoutOf(odd), 'classic');
    }
});

// ---- tileOrder: the state wins ----

test('an agent that waits for an OK is the big tile, whatever the hour', () => {
    for (const hour of [7, 14, 21]) {
        const out = tileOrder({ now: at(hour), state: { agent: 'waiting', timer: true, replyReady: true, hasBrief: true } });
        assert.equal(out.hero, 'agent');
        assert.equal(out.reason, 'state');
    }
});

test('an agent at work is the big tile, ahead of a running timer and a reply that waits', () => {
    const out = tileOrder({ now: at(9), state: { agent: 'working', timer: true, replyReady: true, hasBrief: true } });
    assert.equal(out.hero, 'agent');
    assert.deepEqual(out.order.slice(0, 3), ['agent', 'focus', 'mail']);
});

test('a running timer is the big tile when the agent is not busy', () => {
    const out = tileOrder({ now: at(9), state: { agent: 'idle', timer: true, hasBrief: true } });
    assert.equal(out.hero, 'focus');
    assert.equal(out.reason, 'state');
});

test('a reply that waits for a look puts mail first, and plain mail does not', () => {
    const waiting = tileOrder({ now: at(9), state: { agent: 'idle', replyReady: true, mailCount: 1, hasBrief: true } });
    assert.equal(waiting.hero, 'mail');
    assert.equal(waiting.reason, 'state');
    const plain = tileOrder({ now: at(9), state: { agent: 'idle', mailCount: 2, hasBrief: true } });
    assert.equal(plain.hero, 'brief');
    assert.ok(plain.order.includes('mail'));
});

test('a task that just ended is still the big tile for a while, and one that failed is up with the working ones', () => {
    assert.equal(tileOrder({ now: at(9), state: { agent: 'done', hasBrief: true } }).hero, 'agent');
    assert.equal(tileOrder({ now: at(20), state: { agent: 'failed' } }).hero, 'agent');
});

// ---- tileOrder: then the time of day ----

test('the morning opens with the brief and Today', () => {
    const out = tileOrder({ now: at(8), state: { agent: 'idle', hasBrief: true, hasWeek: true } });
    assert.equal(dayPart(at(8)), 'morning');
    assert.deepEqual(out.order.slice(0, 2), ['brief', 'today']);
    assert.equal(out.reason, 'time');
});

test('work hours open with the agent and Focus', () => {
    const out = tileOrder({ now: NOON, state: { agent: 'idle', hasBrief: true } });
    assert.equal(dayPart(NOON), 'work');
    assert.deepEqual(out.order.slice(0, 2), ['agent', 'focus']);
});

test('the evening is the wrap-up: the brief, then the week', () => {
    const out = tileOrder({ now: at(19), state: { agent: 'idle', hasBrief: true, hasWeek: true } });
    assert.equal(dayPart(at(19)), 'evening');
    assert.deepEqual(out.order.slice(0, 2), ['brief', 'week']);
    assert.equal(dayPart(at(2)), 'evening');
    assert.equal(dayPart(at(5)), 'morning');
    assert.equal(dayPart(at(12)), 'work');
    assert.equal(dayPart(at(18)), 'evening');
});

test('a tile with nothing to show is left out: no brief, no mail, no week history', () => {
    const out = tileOrder({ now: at(8), state: { agent: 'idle' } });
    assert.deepEqual(out.order.slice().sort(), ['agent', 'focus', 'today']);
    assert.ok(!out.order.includes('brief') && !out.order.includes('mail') && !out.order.includes('week'));
});

test('every tile that is there appears once', () => {
    const out = tileOrder({ now: at(8), state: { agent: 'working', timer: true, mailCount: 1, hasBrief: true, hasWeek: true } });
    assert.deepEqual(out.order.slice().sort(), TILES.slice().sort());
});

// ---- the usage record ----

test('a press is counted with its hour, and the old record is not changed', () => {
    const start = emptyUsage(NOON);
    const next = recordUse(start, 'focus', at(15, 30));
    assert.deepEqual(start, emptyUsage(NOON));
    assert.equal(next.counts.focus, 1);
    assert.equal(next.hours.focus[15], 1);
    assert.equal(next.hours.focus.length, 24);
    const again = recordUse(next, 'focus', at(15, 59));
    assert.equal(again.counts.focus, 2);
    assert.equal(again.hours.focus[15], 2);
    assert.equal(again.since, NOON);
});

test('only counts are ever kept: an unknown tile, or anything but numbers, is dropped', () => {
    assert.deepEqual(recordUse(emptyUsage(NOON), 'secret notes', NOON).counts, {});
    const dirty = normalizeUsage({ v: 1, since: NOON, counts: { focus: 3.9, today: -2, mail: 'ten', agent: 5, hack: 99 }, hours: { focus: [1, 'x', 2], agent: null }, text: 'a to-do I wrote' }, NOON + DAY);
    assert.deepEqual(Object.keys(dirty).sort(), ['counts', 'hours', 'since', 'v']);
    assert.deepEqual(dirty.counts, { focus: 3, agent: 5 });
    assert.deepEqual(dirty.hours.focus.slice(0, 3), [1, 0, 2]);
    assert.equal(dirty.hours.focus.length, 24);
    assert.equal(normalizeUsage('nonsense', NOON).since, NOON);
    assert.deepEqual(normalizeUsage(null, NOON).counts, {});
});

test('a record from the future is not trusted', () => {
    assert.equal(normalizeUsage({ since: NOON + 10 * DAY, counts: { focus: 4 } }, NOON).since, NOON);
});

test('about a week of counts is needed before habit counts', () => {
    let usage = emptyUsage(NOON - 7 * DAY);
    assert.equal(usageReady(usage, NOON), false);
    for (let i = 0; i < 20; i++) {
        usage = recordUse(usage, 'focus', NOON - 6 * DAY + i * 1000);
    }
    assert.equal(usageDays(usage, NOON), 7);
    assert.equal(usageReady(usage, NOON), true);
    assert.equal(usageReady({ ...usage, since: NOON - 2 * DAY }, NOON), false, 'two days is too early');
    const few = recordUse(emptyUsage(NOON - 9 * DAY), 'focus', NOON);
    assert.equal(usageReady(few, NOON), false, 'a few presses are no pattern');
});

test('until a week has passed, usage changes nothing', () => {
    let young = emptyUsage(NOON - 2 * DAY);
    for (let i = 0; i < 40; i++) {
        young = recordUse(young, 'focus', at(8, i));
    }
    const state = { agent: 'idle', hasBrief: true };
    const without = tileOrder({ now: at(8), state, adapt: false });
    const withYoung = tileOrder({ now: at(8), state, usage: young });
    assert.deepEqual(withYoung.order, without.order);
    assert.equal(withYoung.learned, false);
});

// ---- tileOrder: what the person really uses ----

test('after a week, the tile pressed most in this hour comes first among the calm ones', () => {
    let usage = emptyUsage(at(8, 0, 1));
    for (let day = 1; day <= 7; day++) {
        for (let i = 0; i < 4; i++) {
            usage = recordUse(usage, 'focus', at(8, i * 5, day));
        }
        usage = recordUse(usage, 'today', at(8, 30, day));
    }
    const now = at(8, 10, 10);
    const state = { agent: 'idle', hasBrief: true };
    const plain = tileOrder({ now, state, usage, adapt: false });
    assert.equal(plain.hero, 'brief');
    const learned = tileOrder({ now, state, usage });
    assert.equal(learned.learned, true);
    assert.equal(learned.hero, 'focus');
    assert.equal(learned.reason, 'usage');
});

test('habit never beats what is happening now', () => {
    let usage = emptyUsage(at(8, 0, 1));
    for (let day = 1; day <= 8; day++) {
        for (let i = 0; i < 6; i++) {
            usage = recordUse(usage, 'today', at(14, i, day));
        }
    }
    const now = at(14, 5, 10);
    assert.equal(tileOrder({ now, state: { agent: 'waiting' }, usage }).hero, 'agent');
    assert.equal(tileOrder({ now, state: { agent: 'working' }, usage }).hero, 'agent');
    assert.equal(tileOrder({ now, state: { agent: 'idle', timer: true }, usage }).hero, 'focus');
    assert.equal(tileOrder({ now, state: { agent: 'idle', replyReady: true, mailCount: 1 }, usage }).hero, 'mail');
});

test('with the switch off, habit is ignored however much there is', () => {
    let usage = emptyUsage(at(8, 0, 1));
    for (let day = 1; day <= 8; day++) {
        for (let i = 0; i < 6; i++) {
            usage = recordUse(usage, 'focus', at(8, i, day));
        }
    }
    const now = at(8, 5, 10);
    const state = { agent: 'idle', hasBrief: true };
    const off = tileOrder({ now, state, usage, adapt: false });
    assert.equal(off.hero, 'brief');
    assert.equal(off.learned, false);
});

test('the same inputs always give the same order', () => {
    const state = { agent: 'idle', hasBrief: true, hasWeek: true, mailCount: 3 };
    assert.deepEqual(tileOrder({ now: at(10), state }), tileOrder({ now: at(10), state }));
});

// ---- which button belongs to which tile ----

test('buttons are counted for the tile they belong to', () => {
    assert.equal(tileOfAct('stop'), 'agent');
    assert.equal(tileOfAct('allow'), 'agent');
    assert.equal(tileOfAct('toggle'), 'today');
    assert.equal(tileOfAct('addtodo'), 'today');
    assert.equal(tileOfAct('pause'), 'focus');
    assert.equal(tileOfAct('focus'), 'focus');
    assert.equal(tileOfAct('job'), 'brief');
    assert.equal(tileOfAct('mailtop'), 'mail');
    assert.equal(tileOfAct('askopen'), null);
    assert.equal(tileOfAct('wlook'), null);
    assert.equal(tileOfAct(undefined), null);
});

// ---- the week ----

const NOW = new Date(2026, 11, 10, 15, 0).getTime();
const done = (daysAgo, hour = 11) => {
    const d = new Date(NOW);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, 0, 0, 0);
    return { id: `t${daysAgo}${hour}${Math.random()}`, text: 'x', done: true, doneAt: d.getTime() };
};

test('the week is the last seven days from each to-do\'s doneAt, today last', () => {
    const todos = [done(0), done(0, 9), done(1), done(3), done(3, 14), done(3, 16), done(6), { id: 'open', text: 'y', done: false }, { id: 'no-time', text: 'z', done: true }];
    const week = weekDone(todos, NOW);
    assert.equal(week.days.length, 7);
    assert.deepEqual(week.days.map((d) => d.done), [1, 0, 0, 3, 0, 1, 2]);
    assert.equal(week.days[6].today, true);
    assert.equal(week.days.filter((d) => d.today).length, 1);
    assert.equal(week.total, 7);
    assert.equal(week.best, 3);
});

test('a to-do finished seven days ago is outside the week', () => {
    assert.equal(weekDone([done(7)], NOW).total, 0);
    assert.equal(weekDone([done(6, 0)], NOW).total, 1);
});

test('no history is a week of zeros and nothing invented', () => {
    const none = weekDone([], NOW);
    assert.equal(none.total, 0);
    assert.equal(none.streak, 0);
    assert.equal(none.best, 0);
    assert.ok(none.days.every((d) => d.done === 0));
    assert.equal(weekDone(undefined, NOW).total, 0);
    assert.equal(weekDone([{ done: false }, null, { done: true, doneAt: 'soon' }], NOW).total, 0);
});

test('the streak counts back from today, or from yesterday while today has none yet', () => {
    assert.equal(weekDone([done(0), done(1), done(2)], NOW).streak, 3);
    assert.equal(weekDone([done(1), done(2), done(4)], NOW).streak, 2);
    assert.equal(weekDone([done(0), done(2)], NOW).streak, 1);
    assert.equal(weekDone([done(3)], NOW).streak, 0);
});

test('Today carries the week, from the same to-dos', () => {
    const today = buildToday({ todos: [done(0), done(2)], now: NOW });
    assert.equal(today.week.total, 2);
    assert.equal(today.week.days[4].done, 1);
    assert.equal(buildToday({ now: NOW }).week.total, 0);
});

// ---- The Smart Stack: which card is on top, and who may move it ----

const { stackNext, stackWorthy, stackPages, stackDwell, stackAutoNext, isPage, DWELL, agendaRows, whenLabel, STACK_HANDS_OFF } = require('../lib/tileOrder');

// ---- The stack turning by itself (6 Dec 2026: about every 2 min, longer for what matters, shorter for timers and the rest) ----

test('what matters stays longest: an agent at work or waiting, a deadline mail, a to-do put first', () => {
    assert.equal(stackDwell('agent', { agent: 'working' }), DWELL.high);
    assert.equal(stackDwell('agent', { agent: 'waiting' }), DWELL.high);
    assert.equal(stackDwell('agent', { agent: 'done' }), DWELL.mid);
    assert.equal(stackDwell('mail', { mailUrgent: true }), DWELL.high);
    assert.equal(stackDwell('mail:1', { mailUrgent: true }), DWELL.mid, 'the second mail is useful, not the deadline');
    assert.equal(stackDwell('today', { priorityOpen: 1 }), DWELL.high);
    assert.equal(stackDwell('today', { priorityOpen: 0 }), DWELL.mid);
    assert.equal(stackDwell('brief', { jobCount: 2 }), DWELL.mid);
    assert.equal(stackDwell('fyx', {}), DWELL.mid);
    for (const light of ['focus', 'week', 'notes', 'brief']) {
        assert.equal(stackDwell(light, {}), DWELL.low, light);
    }
    assert.equal(DWELL.high, 120_000, 'two minutes');
    assert.ok(DWELL.high > DWELL.mid && DWELL.mid > DWELL.low);
});

test('the stack turns to the next page and round again; one page does not turn', () => {
    assert.equal(stackAutoNext(['mail', 'today', 'fyx'], 'mail'), 'today');
    assert.equal(stackAutoNext(['mail', 'today', 'fyx'], 'fyx'), 'mail');
    assert.equal(stackAutoNext(['mail', 'today'], 'gone'), 'mail');
    assert.equal(stackAutoNext(['agent'], 'agent'), 'agent');
    assert.equal(stackAutoNext([], ''), '');
});

test('pages: the tiles, the second and third mail, and the pages that are not tiles; nothing else', () => {
    for (const ok of ['mail', 'mail:1', 'mail:2', 'today', 'fyx', 'notes', 'agent']) {
        assert.equal(isPage(ok), true, ok);
    }
    for (const bad of ['', 'mail:', 'mail:12', 'Mail', 'notes:x', 'bogus', '__proto__', 7, null]) {
        assert.equal(isPage(bad), false, String(bad));
    }
    const s = stackNext(undefined, { order: ['mail', 'mail:1', 'fyx', 'today', 'evil'], hero: 'mail' }, NOON);
    assert.deepEqual(s.ids, ['mail', 'mail:1', 'fyx', 'today']);
});

const orderOf = (state, hour = 14) => tileOrder({ now: at(hour), state });

// ---- Which cards are pages of the stack at all (6 Dec 2026: only the ones with something worth saying) ----

const SUN_EVE = new Date(2026, 11, 6, 20).getTime(); // a Sunday, 8 pm
const quiet = { now: NOON, agentLive: false, openCount: 1, priorityOpen: 0, timer: false, jobCount: 0, hintAct: false, mailCount: 0, replyReady: false, streak: 0, weekTotal: 2 };

test('on a quiet day the filler cards are not pages: an idle agent, a light list, an idle timer, a recap, a small week', () => {
    for (const tile of TILES) {
        assert.equal(stackWorthy(tile, quiet), false, tile);
    }
    assert.equal(stackWorthy('week', { ...quiet, now: SUN_EVE }), false, 'two done is not worth a Sunday look back');
});

test('a card earns its page when there is something real: live agent, put-first or heavy to-dos, a running timer, jobs or a press, mail, a streak', () => {
    assert.equal(stackWorthy('agent', { ...quiet, agentLive: true }), true);
    assert.equal(stackWorthy('today', { ...quiet, priorityOpen: 1 }), true);
    assert.equal(stackWorthy('today', { ...quiet, openCount: 3 }), true);
    assert.equal(stackWorthy('today', { ...quiet, openCount: 2 }), false);
    assert.equal(stackWorthy('focus', { ...quiet, timer: true }), true);
    assert.equal(stackWorthy('focus', { ...quiet, priorityOpen: 1 }), true);
    assert.equal(stackWorthy('brief', { ...quiet, jobCount: 1 }), true);
    assert.equal(stackWorthy('brief', { ...quiet, hintAct: true }), true);
    assert.equal(stackWorthy('mail', { ...quiet, mailCount: 1 }), true);
    assert.equal(stackWorthy('mail', { ...quiet, replyReady: true }), true);
    assert.equal(stackWorthy('week', { ...quiet, streak: 3 }), true);
    assert.equal(stackWorthy('week', { ...quiet, streak: 2 }), false);
    assert.equal(stackWorthy('week', { ...quiet, now: SUN_EVE, weekTotal: 3 }), true);
    assert.equal(stackWorthy('week', { ...quiet, now: NOON, weekTotal: 9 }), false, 'the look back is Sunday evening only');
    assert.equal(stackWorthy('nope', quiet), false);
    assert.equal(stackWorthy('mail'), false, 'no facts: nothing worth a page');
});

test('the stack keeps the order it was given and drops the cards that have nothing; it is never empty', () => {
    const order = ['mail', 'agent', 'today', 'brief', 'focus', 'week'];
    const facts = { ...quiet, mailCount: 1, openCount: 4, hintAct: true };
    assert.deepEqual(stackPages(order, facts), ['mail', 'today', 'brief']);
    // nothing worth a page: the agent card stays (its New task is the way in)
    assert.deepEqual(stackPages(order, quiet), ['agent']);
    // no agent card at all: the first card stays rather than an empty stack
    assert.deepEqual(stackPages(['today', 'week'], quiet), ['today']);
    assert.deepEqual(stackPages([], quiet), []);
    assert.deepEqual(stackPages(['bogus', 'mail'], { ...quiet, mailCount: 1 }), ['mail']);
});

test('a mail with a deadline, or a to-do the person put first, is worth the top card; the agent still wins when it is working', () => {
    const base = { agent: 'idle', hasBrief: true, mailCount: 1 };
    assert.equal(orderOf({ ...base, mailUrgent: true, priorityOpen: 0 }, 14).hero, 'mail');
    assert.equal(orderOf({ ...base, mailUrgent: false, priorityOpen: 1 }, 14).hero, 'today');
    assert.equal(orderOf({ ...base, mailUrgent: true, agent: 'working' }, 14).hero, 'agent');
    assert.equal(orderOf({ ...base, mailUrgent: true, priorityOpen: 1 }, 14).hero, 'mail', 'a deadline is above a to-do');
    // without the new facts nothing changes
    assert.equal(orderOf({ agent: 'idle' }, 14).hero, 'agent');
});

test('the stack opens on the card tileOrder puts first, with every card that has something to show', () => {
    const o = orderOf({ agent: 'working', timer: true, mailCount: 1, hasBrief: true, hasWeek: true });
    const s = stackNext(undefined, o, NOON);
    assert.equal(s.top, 'agent');
    assert.deepEqual(s.ids, o.order);
    assert.deepEqual(s.ids.slice().sort(), ['agent', 'brief', 'focus', 'mail', 'today', 'week']);
    // cards with nothing behind them are not pages
    const bare = stackNext(undefined, orderOf({ agent: 'idle' }), NOON);
    assert.deepEqual(bare.ids.slice().sort(), ['agent', 'focus', 'today']);
});

test('what tileOrder decides comes to the top when it changes, and a page the person chose stays until then', () => {
    const idle = orderOf({ agent: 'idle', hasBrief: true });
    let s = stackNext(undefined, idle, NOON);
    assert.equal(s.top, idle.hero);
    // the person goes to another page more than 45 s ago: it stays while Fyx's own choice stays the same
    const chosen = idle.order.find((id) => id !== idle.hero);
    s = { ...s, top: chosen, touched: NOON - 2 * STACK_HANDS_OFF };
    s = stackNext(s, idle, NOON);
    assert.equal(s.top, chosen);
    // then the agent starts working: its card comes up
    const busy = orderOf({ agent: 'working', hasBrief: true });
    s = stackNext(s, busy, NOON + 1000);
    assert.equal(s.top, 'agent');
});

test('a card never moves from under a hand: for 45 s after a touch the order and the top hold still', () => {
    const idle = orderOf({ agent: 'idle', hasBrief: true, mailCount: 1 });
    let s = stackNext(undefined, idle, NOON);
    const going = idle.order[2];
    s = { ...s, top: going, touched: NOON };
    const busy = orderOf({ agent: 'working', timer: true, hasBrief: true, mailCount: 1 });
    const held = stackNext(s, busy, NOON + 10_000);
    assert.equal(held.top, going);
    assert.deepEqual(held.ids.filter((id) => idle.order.includes(id)), idle.order);
    // after the 45 s it follows Fyx again
    const later = stackNext(held, busy, NOON + STACK_HANDS_OFF + 1);
    assert.equal(later.top, 'agent');
    assert.deepEqual(later.ids, busy.order);
});

test('a card that is gone gives its place to a card that is there, and an empty stack has no top', () => {
    const withMail = orderOf({ agent: 'idle', mailCount: 1, replyReady: true });
    let s = stackNext(undefined, withMail, NOON);
    assert.equal(s.top, 'mail');
    s = { ...s, touched: NOON };
    const gone = stackNext(s, orderOf({ agent: 'idle' }), NOON + 1000);
    assert.ok(!gone.ids.includes('mail'));
    assert.ok(gone.ids.includes(gone.top));
    assert.deepEqual(stackNext(undefined, { order: [], hero: '' }, NOON), { ids: [], top: '', touched: 0, decided: '' });
    assert.deepEqual(stackNext({ top: 'zzz', ids: ['zzz'], touched: 5 }, { order: ['agent', 'bogus'], hero: 'agent' }, NOON).ids, ['agent']);
    assert.equal(stackNext(7, undefined, NOON).top, '');
});

test('the stack decides nothing from usage that the order did not: the same order gives the same stack', () => {
    const o = orderOf({ agent: 'idle', hasBrief: true, hasWeek: true });
    assert.deepEqual(stackNext(undefined, o, NOON), stackNext(undefined, o, NOON));
});

// ---- The Stocks-style list under the stack ----

const todo = (id, text, extra = {}) => ({ id, text, done: false, at: NOON - 1000, ...extra });

test('the list puts priority first, then what has a time (soonest first), then the rest, and only real rows', () => {
    const rows = agendaRows({
        now: NOON,
        todos: [todo('a', 'No time'), todo('b', 'Later today', { dueAt: NOON + 5 * 3600_000 }), todo('c', 'Soon', { dueAt: NOON + 30 * 60_000 }), todo('d', 'Put first', { priority: true }), todo('e', 'Done', { done: true })],
        mails: [{ uid: 9, subject: 'Interview at 4', label: 'Interview', from: 'HR', timed: true, at: NOON + 2 * 3600_000 }, { uid: 8, subject: 'No date', timed: false, at: 0 }],
        max: 10,
    });
    assert.deepEqual(rows.map((r) => r.id), ['d', 'c', '9', 'b', 'a']);
    assert.equal(rows[0].sub, 'Priority');
    assert.equal(rows[0].priority, true);
    assert.equal(rows[2].kind, 'mail');
    assert.match(rows[2].sub, /Interview · HR/);
    assert.equal(rows[1].tone, 'soon');
    assert.equal(rows[4].when, '');
});

test('the list leaves out what is shown elsewhere, past events, and honours the maximum', () => {
    const rows = agendaRows({
        now: NOON,
        todos: [todo('a', 'One'), todo('b', 'Two'), todo('c', 'Three')],
        mails: [{ uid: 1, subject: 'Old event', timed: true, at: NOON - 5 * 3600_000 }, { uid: 2, subject: 'On the card', timed: true, at: NOON + 3600_000 }],
        max: 2,
        skip: ['a', 'mail:2'],
    });
    assert.deepEqual(rows.map((r) => r.id), ['b', 'c']);
    assert.deepEqual(agendaRows({ now: NOON }), []);
    assert.deepEqual(agendaRows({ now: NOON, todos: [null, {}, { id: 'x', text: '' }], mails: [null, {}], max: 5 }), []);
});

test('a time is a clock today, Tomorrow, a weekday, or Overdue; nothing without a time', () => {
    assert.match(whenLabel(NOON + 3600_000, NOON).text, /\d{1,2}:\d{2}/);
    assert.equal(whenLabel(NOON + 86_400_000, NOON).text, 'Tomorrow');
    assert.equal(whenLabel(NOON - 2 * 86_400_000, NOON).text, 'Overdue');
    assert.equal(whenLabel(NOON - 2 * 86_400_000, NOON).tone, 'late');
    assert.equal(whenLabel(NOON - 1800_000, NOON).tone, 'late');
    assert.equal(whenLabel(0, NOON).text, '');
    assert.equal(whenLabel(undefined, NOON).text, '');
    assert.ok(whenLabel(NOON + 4 * 86_400_000, NOON).text.length >= 3);
});

test('the notice answers belong to their tile, so they count for the habit that orders the stack', () => {
    assert.equal(tileOfAct('mailweb'), 'mail');
    assert.equal(tileOfAct('mailprio'), 'mail');
    assert.equal(tileOfAct('mailgot'), 'mail');
    assert.equal(tileOfAct('briefgot'), 'brief');
    assert.equal(tileOfAct('briefprio'), 'brief');
    assert.equal(tileOfAct('sstackto'), null);
});

// ---- Up next, ranked (12 Dec 2026, the owner: priorities that are smart, with no model, and no true words lost) ----

const { rankNext, tidyTitle, whenFull, kindOf } = require('../lib/tileOrder');

test('rankNext: what is due today first, then tomorrow, then the marked exam on Monday; plain and newsletter to-dos last', () => {
    const now = new Date(2026, 11, 12, 13, 50).getTime();
    const monday1pm = new Date(2026, 11, 14, 13, 0).getTime();
    const rows = rankNext({
        now,
        todos: [
            { id: 1, text: 'buy milk', at: now - 3600e3 },
            { id: 2, text: 'JTP ONLINE TEST (IN CAMPUS) - 01 PM, 14 DEC 26 (MONDAY)', dueAt: monday1pm, pinned: true },
            { id: 3, text: 'read the product newsletter', at: now },
            { id: 4, text: 'pay the hostel fees', dueAt: new Date(2026, 11, 12, 18, 0).getTime() },
        ],
        mails: [{ uid: 9, subject: 'Interview for the SDR role, tomorrow', label: 'Interview', from: 'Kratikal HR', timed: true, at: new Date(2026, 11, 13, 10, 30).getTime() }],
    });
    assert.deepEqual(rows.map((r) => r.id), ['t4', 'm9', 't2', 't1', 't3']);
    assert.equal(rows[0].label, 'Payment');
    assert.equal(rows[0].when, 'Today, 6 PM');
    assert.equal(rows[1].label, 'Interview');
    assert.equal(rows[1].when, 'Tomorrow, 10:30 AM');
    assert.equal(rows[2].label, 'Exam');
    assert.equal(rows[2].title, 'JTP ONLINE TEST (IN CAMPUS)', 'the date goes to the time line, once');
    assert.equal(rows[2].full, 'JTP ONLINE TEST (IN CAMPUS) - 01 PM, 14 DEC 26 (MONDAY)', 'and the words as they were stay');
    assert.equal(rows[2].when, 'Mon 14 Dec, 1 PM · in 2 days');
});

test('tidyTitle drops a date only when it is exactly the due day and time; anything else stays word for word', () => {
    const mon1pm = new Date(2026, 11, 14, 13, 0).getTime();
    assert.equal(tidyTitle('JTP ONLINE TEST (IN CAMPUS) - 01 PM, 14 DEC 26 (MONDAY)', mon1pm), 'JTP ONLINE TEST (IN CAMPUS)');
    assert.equal(tidyTitle('Submit the report by 14 Dec', mon1pm), 'Submit the report by', 'a bare day with no time in the words');
    // The words say 3 PM, the due time is 1 PM: the words are kept.
    assert.equal(tidyTitle('JTP ONLINE TEST - 03 PM, 14 DEC 26', mon1pm), 'JTP ONLINE TEST - 03 PM, 14 DEC 26');
    // Another day: kept.
    assert.equal(tidyTitle('JTP ONLINE TEST - 15 DEC 26', mon1pm), 'JTP ONLINE TEST - 15 DEC 26');
    // No due time, a short line, a date in the middle: kept.
    assert.equal(tidyTitle('JTP ONLINE TEST - 14 DEC 26', 0), 'JTP ONLINE TEST - 14 DEC 26');
    assert.equal(tidyTitle('14 Dec exam', mon1pm), '14 Dec exam');
    assert.equal(tidyTitle('On 14 Dec the lab test, bring the record', mon1pm), 'On 14 Dec the lab test, bring the record');
});

test('kindOf and whenFull read plainly; a guessed 9:00 is not shown as a time', () => {
    assert.equal(kindOf('Mid-sem exam on Monday'), 'Exam');
    assert.equal(kindOf('Electricity bill due'), 'Payment');
    assert.equal(kindOf('call mom'), '');
    const now = new Date(2026, 11, 12, 12, 0).getTime();
    assert.equal(whenFull(new Date(2026, 11, 13, 9, 0).getTime(), now).text, 'Tomorrow');
    assert.equal(whenFull(new Date(2026, 11, 11, 18, 0).getTime(), now).tone, 'late');
    assert.equal(whenFull(0, now).text, '');
});
