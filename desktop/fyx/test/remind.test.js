'use strict';

// Reminders asked for in words, by a person or a model, set at the right time and said back (12 Dec 2026 audit, findings 2,
// 4, 10 and 17).
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const { quickPlan, offlinePlan, parsePlan, dueAt } = require('../lib/brain');
const { todoWhen } = require('../lib/todoWhen');
const { whatsOnQuestion, factOf } = require('../lib/whatsOn');

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const SAT_10AM = at(2026, 12, 12, 10);
const SAT_630PM = at(2026, 12, 12, 18, 30);
const ctx = (now, history = []) => ({ now, projects: [], todos: [], target: 'desktop', history });
const ask = (line, now = SAT_10AM, history = []) => quickPlan(line, ctx(now, history));
/** A conversation: each line with what Fyx said before it. The last plan. */
function talk(now, ...lines) {
    const history = [];
    let plan;
    for (const line of lines) {
        plan = ask(line, now, history.slice());
        history.push({ said: line, reply: plan?.reply || '' });
    }
    return plan;
}

test('a reminder is set for the time said, and the time is said back', () => {
    const set = (line, now) => {
        const plan = ask(line, now);
        assert.equal(plan.actions.length, 1, line);
        assert.equal(plan.actions[0].type, 'remind');
        return plan;
    };
    const rahul = set('remind me to call Rahul at 4:30');
    assert.equal(rahul.reply, 'Reminder set for 4:30 PM today: call Rahul.');
    assert.deepEqual(rahul.actions[0], { type: 'remind', text: 'call Rahul', at: at(2026, 12, 12, 16, 30) });
    assert.equal(set('remind me in 30 minutes to drink water').reply, 'Reminder set for 10:30 AM today, in 30 minutes: drink water.');
    assert.equal(set('remind me tomorrow at 9 to pay rent').actions[0].at, at(2026, 12, 13, 9));
    assert.equal(set('Remind me tomorrow at 9, to call mom.').reply, 'Reminder set for 9 AM tomorrow: call mom.');
    assert.equal(set('remind me on 25 Dec to wish Ana').reply, 'Reminder set for 9 AM on Fri, 25 Dec: wish Ana.');
    assert.equal(set('remind me by eod to send the invoice').actions[0].at, at(2026, 12, 12, 18));
    assert.equal(set('remind me parso to submit the form').actions[0].at, at(2026, 12, 14, 9));
    // Hinglish, the asking first or last.
    const mummy = set('kal subah 9 baje mummy ko call karna yaad dila dena');
    assert.deepEqual(mummy.actions[0], { type: 'remind', text: 'mummy ko call karna', at: at(2026, 12, 13, 9) });
    assert.equal(set('mujhe yaad dilana shaam 7 baje dawai lena').actions[0].at, at(2026, 12, 12, 19));
});

test('a repeating reminder stays repeating', () => {
    const daily = ask('remind me every day at 9pm to take medicine');
    assert.equal(daily.reply, 'Reminder set, every day at 9 PM: take medicine.');
    assert.deepEqual(daily.actions[0], { type: 'remind', text: 'take medicine', at: at(2026, 12, 12, 21), repeat: 'daily' });
    const weekly = ask('remind me every monday to file the report');
    assert.equal(weekly.reply, 'Reminder set, every Monday at 9 AM: file the report.');
    assert.equal(weekly.actions[0].repeat, 'weekly');
    // What Fyx cannot repeat is said, and nothing is set.
    const monthly = ask('remind me every month to pay rent');
    assert.deepEqual(monthly.actions, []);
    assert.match(monthly.reply, /^I can repeat a reminder every day or every week, not every month yet\./);
});

test('when the time is not clear, one short question and nothing set', () => {
    for (const [line, now, question] of [
        ['remind me to call the client', SAT_10AM, 'When should I remind you to call the client?'],
        ['remind me about my exam', SAT_10AM, 'When should I remind you about your exam?'],
        ['remind me at 5 to stretch', SAT_630PM, 'Is that 5 AM or 5 PM tomorrow?'],
        ['remind me at 9 to call Rahul', SAT_630PM, 'Is that 9 tonight, or 9 tomorrow morning?'],
        ['remind me to call Rahul today at 5pm', SAT_630PM, '5 PM today has already gone. Shall I make it 5 PM tomorrow?'],
        ['remind me every day at 9 to walk', SAT_630PM, 'Is that 9 in the morning, or 9 at night?'],
        ['remind me at 5', SAT_10AM, 'What should I remind you about at 5 PM today?'],
    ]) {
        const plan = ask(line, now);
        assert.equal(plan.reply, question, line);
        assert.deepEqual(plan.actions, [], line);
    }
    // Never "Added to your to-dos" for a reminder that was not set, with a model or without one.
    const offline = offlinePlan('remind me to call the client', { projects: [], target: 'desktop', fallback: 'todo', now: SAT_10AM });
    assert.deepEqual(offline, { reply: 'When should I remind you to call the client?', actions: [] });
    // Another job in the same line is for the model, which splits it.
    assert.equal(ask('remind me to call Rahul and open spotify at 5'), undefined);
});

test('the answer to the question sets the reminder', () => {
    const tonight = talk(SAT_630PM, 'remind me at 9 to call Rahul', 'tonight');
    assert.deepEqual(tonight.actions, [{ type: 'remind', text: 'call Rahul', at: at(2026, 12, 12, 21) }]);
    assert.equal(talk(SAT_630PM, 'remind me at 9 to call Rahul', 'tomorrow morning').actions[0].at, at(2026, 12, 13, 9));
    assert.equal(talk(SAT_630PM, 'remind me at 9 to call Rahul', '9 pm').actions[0].at, at(2026, 12, 12, 21));
    assert.equal(talk(SAT_630PM, 'remind me at 5 to stretch', 'pm').actions[0].at, at(2026, 12, 13, 17));
    assert.equal(talk(SAT_630PM, 'remind me at 5 to stretch', 'AM').actions[0].at, at(2026, 12, 13, 5));
    assert.equal(talk(SAT_630PM, 'remind me to call Rahul today at 5pm', 'yes').actions[0].at, at(2026, 12, 13, 17));
    assert.equal(talk(SAT_630PM, 'remind me to call Rahul today at 5pm', 'no, make it 7 pm').actions[0].at, at(2026, 12, 12, 19));
    assert.equal(talk(SAT_630PM, 'remind me to call Rahul today at 5pm', 'tomorrow').actions[0].at, at(2026, 12, 13, 17));
    assert.deepEqual(talk(SAT_630PM, 'remind me every day at 9 to walk', 'at night').actions[0], { type: 'remind', text: 'walk', at: at(2026, 12, 12, 21), repeat: 'daily' });
    assert.equal(talk(SAT_10AM, 'remind me to call the client', 'at 5').reply, 'Reminder set for 5 PM today: call the client.');
    assert.equal(talk(SAT_10AM, 'remind me to call the client', '5').actions[0].at, at(2026, 12, 12, 17));
    assert.equal(talk(SAT_10AM, 'remind me at 5', 'drink water').reply, 'Reminder set for 5 PM today: drink water.');
    assert.deepEqual(talk(SAT_10AM, 'remind me to call the client', 'no'), { reply: 'Okay, no reminder then.', actions: [] });
    // A yes to a question that offered nothing asks it again; something else entirely goes on as usual.
    assert.equal(talk(SAT_630PM, 'remind me at 9 to call Rahul', 'ok').reply, 'Is that 9 tonight, or 9 tomorrow morning?');
    assert.equal(talk(SAT_10AM, 'remind me to call the client', 'open spotify'), undefined);
    // Once set, "ok" is only a word of thanks.
    assert.deepEqual(talk(SAT_10AM, 'remind me to call the client', 'tomorrow', 'ok').actions, []);
});

test('a to-do with a time says it back, and one whose time is unclear says so', () => {
    assert.deepEqual(ask('add a todo call Maya tomorrow 5pm'), { reply: 'Added to your to-dos, for 5 PM tomorrow.', actions: [{ type: 'add_todo', text: 'call Maya tomorrow 5pm' }] });
    assert.equal(ask('remember to call the bank').reply, 'Added to your to-dos.');
    assert.equal(ask('add a todo submit the report at 5', SAT_630PM).reply, 'Added to your to-dos. I didn’t set a reminder, as I wasn’t sure of the time.');
    // What main.js saves for it.
    assert.deepEqual(todoWhen('call Rahul at 4:30', SAT_10AM), { text: 'call Rahul', dueAt: at(2026, 12, 12, 16, 30) });
    assert.deepEqual(todoWhen('take medicine every day at 9pm', SAT_10AM), { text: 'take medicine', dueAt: at(2026, 12, 12, 21), repeat: 'daily' });
    assert.equal(todoWhen('submit at 5', SAT_630PM).dueAt, undefined);
    assert.equal(todoWhen('submit at 5', SAT_630PM).text, 'submit at 5');
});

test('a detail about them is not a to-do (finding 10)', () => {
    assert.equal(ask('note that my college is JNTU Hyderabad'), undefined);
    assert.equal(ask('note down my exam is on 15 dec'), undefined);
    assert.equal(ask('note: meeting with HOD on monday 11am').actions[0].type, 'add_todo');
});

test('"my exam is on 15 dec" is told, not asked: Fyx offers to remind them (finding 17)', () => {
    for (const line of ['my exam is on 15 dec', 'mera exam 15 dec ko hai', 'I have an interview tomorrow at 11', 'my mom’s birthday is on 20 Dec']) {
        assert.ok(factOf(line, SAT_10AM), line);
        assert.equal(whatsOnQuestion(line, SAT_10AM), undefined, line);
    }
    for (const line of ['when is my exam', 'is my exam on 15 dec?', 'my exam was on 10 dec', 'kal mera exam hai kya', 'remind me about my exam']) {
        assert.equal(factOf(line, SAT_10AM), undefined, line);
    }
    const exam = ask('my exam is on 15 dec');
    assert.deepEqual(exam, { reply: 'Your exam is on Tuesday. Shall I remind you at 7 PM on Monday?', actions: [] });
    assert.deepEqual(talk(SAT_10AM, 'my exam is on 15 dec', 'yes').actions, [{ type: 'remind', text: 'Exam tomorrow', at: at(2026, 12, 14, 19) }]);
    assert.equal(ask('I have an interview tomorrow at 11').reply, 'Your interview is at 11 AM tomorrow. Shall I remind you at 10 AM tomorrow?');
    assert.deepEqual(talk(SAT_10AM, 'I have an interview tomorrow at 11', 'haan').actions, [{ type: 'remind', text: 'Interview at 11 AM today', at: at(2026, 12, 13, 10) }]);
    assert.equal(talk(SAT_10AM, 'my exam is on 15 dec', 'make it 8 pm on monday').actions[0].at, at(2026, 12, 14, 20));
    assert.deepEqual(talk(SAT_10AM, 'my exam is on 15 dec', 'no'), { reply: 'Okay, no reminder then.', actions: [] });
    assert.deepEqual(ask('my exam is today'), { reply: 'All the best for your exam today! You’ve got this.', actions: [] });
});

test("a model's reminder may have a date and a repeat, and one it cannot set is asked about", () => {
    const plan = (actions, opts = { now: SAT_10AM }, reply = 'Done!') => parsePlan(JSON.stringify({ reply, actions }), [], 'desktop', opts);
    assert.deepEqual(plan([{ type: 'remind', text: 'Wish Ana', time: '10:00', date: '2026-12-25' }]).actions, [{ type: 'remind', text: 'Wish Ana', time: '10:00', date: '2026-12-25' }]);
    assert.deepEqual(plan([{ type: 'remind', text: 'Take medicine', time: '21:00', repeat: 'daily' }]).actions, [{ type: 'remind', text: 'Take medicine', time: '21:00', repeat: 'daily' }]);
    assert.deepEqual(plan([{ type: 'remind', text: 'File report', time: '09:00', repeat: 'weekly', day: 'monday' }]).actions[0], { type: 'remind', text: 'File report', time: '09:00', repeat: 'weekly', day: 1 });
    assert.equal(plan([{ type: 'remind', text: 'Pay LIC', minutes: 13 * 24 * 60 }]).actions[0].minutes, 18720);
    // "Tomorrow at 9" with only "09:00" from the model, said at 8 AM, is tomorrow.
    const early = { said: 'remind me tomorrow at 9 to call the bank', now: at(2026, 12, 12, 8) };
    const bank = plan([{ type: 'remind', text: 'Call the bank', time: '09:00' }], early).actions[0];
    assert.equal(bank.date, '2026-12-13');
    assert.equal(dueAt(bank, early.now), at(2026, 12, 13, 9));
    // With no said, the model's own reply names the day.
    assert.equal(plan([{ type: 'remind', text: 'Call the bank', time: '09:00' }], { now: at(2026, 12, 12, 8) }, 'Okay, tomorrow at 9 AM.').actions[0].date, '2026-12-13');
    // Not set: asked about, and listed as dropped, so no "Done!" is shown for it.
    const gone = plan([{ type: 'remind', text: 'Call Rahul', time: '09:00', date: '2026-12-01' }]);
    assert.deepEqual(gone.actions, []);
    assert.equal(gone.reply, 'That time has already gone. When should I remind you to call Rahul?');
    assert.deepEqual(gone.dropped, [{ type: 'remind', text: 'Call Rahul', why: 'that time has already gone' }]);
    assert.equal(plan([{ type: 'remind', text: 'Call my mom' }]).reply, 'When should I remind you to call your mom?');
    assert.equal(plan([{ type: 'remind', text: 'Call Rahul', time: '09:00', date: '2026-02-30' }]).dropped[0].why, 'not a real date');
    const alarm = plan([{ type: 'set_alarm', time: '07:00' }], { now: SAT_10AM }, 'Alarm set for 7!');
    assert.deepEqual(alarm.actions, []);
    assert.match(alarm.reply, /^That’s not something I can do yet\./);
    // A model that only talks drops nothing.
    assert.deepEqual(plan([{ type: 'none' }], { now: SAT_10AM }, 'Hi!'), { reply: 'Hi!', actions: [] });
});

test('when a reminder is due', () => {
    assert.equal(dueAt({ at: at(2026, 12, 12, 16, 30) }, SAT_10AM), at(2026, 12, 12, 16, 30));
    assert.equal(dueAt({ at: at(2026, 12, 11, 21), repeat: 'daily' }, SAT_10AM), at(2026, 12, 12, 21));
    assert.equal(dueAt({ time: '09:00', date: '2026-12-25' }, SAT_10AM), at(2026, 12, 25, 9));
    assert.equal(dueAt({ date: '2026-12-25' }, SAT_10AM), at(2026, 12, 25, 9));
    assert.equal(dueAt({ time: '21:00', repeat: 'daily' }, SAT_10AM), at(2026, 12, 12, 21));
    assert.equal(dueAt({ time: '09:00', repeat: 'daily' }, SAT_10AM), at(2026, 12, 13, 9));
    assert.equal(dueAt({ time: '09:00', repeat: 'weekly', day: 1 }, SAT_10AM), at(2026, 12, 14, 9));
    assert.equal(dueAt({ time: '09:00', repeat: 'weekly', day: 6 }, SAT_10AM), at(2026, 12, 19, 9));
    assert.equal(dueAt({ time: '17:00' }, SAT_10AM), at(2026, 12, 12, 17));
    assert.equal(dueAt({ time: '09:00' }, SAT_10AM), at(2026, 12, 13, 9));
    assert.equal(dueAt({ minutes: 30 }, SAT_10AM), SAT_10AM + 30 * 60 * 1000);
});
