'use strict';

// Dates and times read the way people in India write and say them (12 Dec 2026 audit, findings 1, 2 and 4).
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readWhen, cutOut, whenWords, nextRepeat } = require('../lib/when');
const { datesIn, timesIn, senseMail } = require('../lib/mailSense');
const { whatsOnQuestion, whatsOn } = require('../lib/whatsOn');

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const pad = (n) => String(n).padStart(2, '0');
const stamp = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const SAT_10AM = at(2026, 12, 12, 10);
const SAT_630PM = at(2026, 12, 12, 18, 30);
/** What a reminder said at `now` comes to: "2026-12-12 16:30", with "daily" or "weekly", or "ask:<kind>". */
const read = (text, now = SAT_10AM) => {
    const r = readWhen(text, now);
    return r?.at ? `${stamp(r.at)}${r.repeat ? ` ${r.repeat}` : ''}` : r?.ask ? `ask:${r.ask.kind}` : r;
};

test('mail dates in the forms Indian mails write them, day first', () => {
    const sent = at(2026, 12, 12, 9);
    const days = (text, from = sent) => datesIn(text, from).map((d) => stamp(d.day).slice(0, 10));
    assert.deepEqual(days('Your interview is scheduled on 14-Dec-2026 at 11:00 AM IST'), ['2026-12-14']);
    assert.deepEqual(days('Due Date: 20-DEC-2026. Pay before the due date.'), ['2026-12-20']);
    assert.deepEqual(days('Hyderabad to Bengaluru, 14 Dec 2026, Departure 06:15'), ['2026-12-14']);
    assert.deepEqual(days('the walk-in is on Dec 14'), ['2026-12-14']);
    assert.deepEqual(days('the drive is on 14th December'), ['2026-12-14']);
    assert.deepEqual(days('register on or before 15/12 5 PM'), ['2026-12-15']);
    assert.deepEqual(days('extended to 20/12/2026 without fine'), ['2026-12-20']);
    assert.deepEqual(days('Payment Due Date: 05/01/2027'), ['2027-01-05']);
    // No year: the one nearest the mail. In December "12/01" is next month; in January "20 Dec" is the one just gone.
    assert.deepEqual(days('submit by 12/01'), ['2027-01-12']);
    assert.deepEqual(days('the fest was on 20 Dec', at(2027, 1, 5)), ['2026-12-20']);
    // Said in Hinglish.
    assert.deepEqual(days('Sabhi students kal subah 10 baje seminar hall mein aayein'), ['2026-12-13']);
    // Not a date: how long something takes.
    assert.deepEqual(days('reply within 24 hours'), []);
});

test('a range starts on its first day and keeps its last', () => {
    const sent = at(2026, 12, 12, 9);
    for (const text of ['conducted from 18th-20th December 2026', 'exams from 18 to 20 Dec', 'from Dec 18 - 20']) {
        const [d] = datesIn(text, sent);
        assert.equal(stamp(d.day).slice(0, 10), '2026-12-18', text);
        assert.equal(stamp(d.until).slice(0, 10), '2026-12-20', text);
    }
});

test('mail times: am and pm, 24-hour, and "hrs"', () => {
    const times = (text) => timesIn(text).map((t) => `${pad(t.h)}:${pad(t.min)}`);
    assert.deepEqual(times('at 11:00 AM IST'), ['11:00']);
    assert.deepEqual(times('the round starts 11 am sharp'), ['11:00']);
    assert.deepEqual(times('please report at 1100 hrs'), ['11:00']);
    assert.deepEqual(times('Departure 17:40'), ['17:40']);
    assert.deepEqual(times('register by 15/12 5 PM'), ['17:00']);
});

test('"Examinations" is an exam, and the interview mail is found for "any interview this week"', () => {
    const now = at(2026, 12, 12, 9, 30);
    const M = (o) => ({ unread: true, important: false, bulk: false, group: false, tab: '', at: at(2026, 12, 12, 8), ...o });
    const mails = [
        M({ uid: 1, from: 'Accenture Talent Acquisition', address: 'campus.hiring@accenture.com', subject: 'Interview Schedule - Associate Software Engineer', text: 'Dear Candidate,\nCongratulations! You have been shortlisted for the technical interview. Your interview is scheduled on 14-Dec-2026 at 11:00 AM IST on Microsoft Teams. Please join 10 minutes early.' }),
        M({ uid: 2, from: 'Exam Cell CBIT', address: 'examcell@cbit.ac.in', subject: 'Mid Semester Examinations - B.E. III Year I Sem - Time Table', text: 'Dear Students,\nThe mid semester examinations for III year I semester will be conducted from 18th-20th December 2026. Students must carry their ID cards.' }),
        M({ uid: 3, from: 'TCS iON', address: 'noreply@tcsion.com', subject: 'TCS NQT - Hall Ticket', text: 'Dear Candidate, your hall ticket for TCS National Qualifier Test is now available. Test Date: 16-Dec-2026. Reporting Time: 9:00 AM.' }),
    ];
    const rows = mails.map((mail) => ({ mail, sense: senseMail(mail, now) }));
    assert.equal(rows[1].sense.kind, 'exam');
    assert.equal(stamp(rows[0].sense.at), '2026-12-14 11:00');
    const answer = (q) => whatsOn(whatsOnQuestion(q, now), { rows, todos: [], now, connected: true });

    const interview = answer('Do I have any interview this week?');
    assert.equal(interview.found, 1);
    assert.match(interview.say, /Interview Schedule - Associate Software Engineer, on Monday, Dec 14 at 11 AM/);
    // An exam on any day of the range is found on that day.
    const nineteenth = answer('any exam on 19th december?');
    assert.equal(nineteenth.found, 1);
    assert.match(nineteenth.say, /Mid Semester Examinations/);
    // A name in the question picks its own mail.
    const tcs = answer('when is my TCS test');
    assert.equal(tcs.found, 1);
    assert.match(tcs.say, /TCS NQT/);
    assert.doesNotMatch(tcs.say, /Mid Semester/);
    // Hinglish.
    assert.equal(whatsOnQuestion('kal mera exam hai kya', now).asked, 'exam');
});

test('a reminder said with a time: am or pm, or read as the day goes', () => {
    assert.equal(read('call Rahul at 4:30'), '2026-12-12 16:30');
    assert.equal(read('at 5'), '2026-12-12 17:00');
    assert.equal(read('at 5 pm'), '2026-12-12 17:00');
    assert.equal(read('9:30 pm'), '2026-12-12 21:30');
    assert.equal(read('12 noon'), '2026-12-12 12:00');
    assert.equal(read('tonight'), '2026-12-12 20:00');
    assert.equal(read('in 30 minutes'), '2026-12-12 10:30');
    assert.equal(read('in 2 hours'), '2026-12-12 12:00');
    assert.equal(read('by eod'), '2026-12-12 18:00');
    assert.equal(read('tomorrow at 9'), '2026-12-13 09:00');
    assert.equal(read('standup at 9.30', at(2026, 12, 12, 8)), '2026-12-12 09:30');
    // "call Kal at 5": Kal is a name here, not tomorrow.
    assert.equal(read('call Kal at 5'), '2026-12-12 17:00');
});

test('a bare time already gone today: tomorrow when it can only be the morning, else a question', () => {
    // 9:30 AM has gone at 10 AM, and 9:30 PM is still ahead: which one is not for Fyx to guess.
    assert.equal(read('standup at 9.30'), 'ask:ampm');
    assert.equal(read('at 5', SAT_630PM), 'ask:ampm');
    assert.equal(read('at 9', SAT_630PM), 'ask:ampm');
    assert.equal(read('at 9', at(2026, 12, 12, 23, 30)), '2026-12-13 09:00');
    // Said with pm, it is tomorrow; said with today, it is asked.
    assert.equal(read('at 5 pm', SAT_630PM), '2026-12-13 17:00');
    assert.equal(read('today at 5pm', SAT_630PM), 'ask:passed');
    assert.match(readWhen('today at 5pm', SAT_630PM).ask.say, /^5 PM today has already gone\. Shall I make it 5 PM tomorrow\?$/);
});

test('days: Hinglish, dates, weekdays and repeats', () => {
    assert.equal(read('kal subah 9 baje'), '2026-12-13 09:00');
    assert.equal(read('shaam 7 baje'), '2026-12-12 19:00');
    assert.equal(read('parso'), '2026-12-14 09:00');
    assert.equal(read('submit the form parso'), '2026-12-14 09:00');
    assert.equal(read('on 25 Dec'), '2026-12-25 09:00');
    assert.equal(read('on 15/12'), '2026-12-15 09:00');
    assert.equal(read('on 15/12', at(2026, 12, 16, 10)), '2027-12-15 09:00');
    // Weeks start on Monday: "next Monday" on a Saturday is the Monday of next week.
    assert.equal(read('next monday'), '2026-12-14 09:00');
    assert.equal(read('every day at 9pm'), '2026-12-12 21:00 daily');
    assert.equal(read('roz raat 10 baje'), '2026-12-12 22:00 daily');
    assert.equal(read('every monday'), '2026-12-14 09:00 weekly');
    assert.equal(read('every month'), 'ask:repeat');
    // In the past, or not a time at all.
    assert.equal(read('kal exam tha'), 'ask:past');
    assert.equal(read('the fee is Rs 9.30'), undefined);
    assert.equal(read('my CGPA 9.30 is good'), undefined);
});

test('the words for the time come out, and the time is said back exactly', () => {
    const left = (text) => cutOut(text, readWhen(text, SAT_10AM).cuts);
    assert.equal(left('call Rahul at 4:30'), 'call Rahul');
    assert.equal(left('mummy ko kal subah 9 baje call karna'), 'mummy ko call karna');
    assert.equal(left('take medicine every day at 9pm'), 'take medicine');
    assert.equal(whenWords(at(2026, 12, 12, 16, 30), SAT_10AM), '4:30 PM today');
    assert.equal(whenWords(at(2026, 12, 12, 10, 30), SAT_10AM), '10:30 AM today, in 30 minutes');
    assert.equal(whenWords(at(2026, 12, 13, 9), SAT_10AM), '9 AM tomorrow');
    assert.equal(whenWords(at(2026, 12, 14, 9), SAT_10AM), '9 AM on Monday');
    assert.equal(whenWords(at(2026, 12, 25, 9), SAT_10AM), '9 AM on Fri, 25 Dec');
    assert.equal(whenWords(at(2026, 12, 12, 21), SAT_10AM, 'daily'), 'every day at 9 PM');
    assert.equal(whenWords(at(2026, 12, 14, 9), SAT_10AM, 'weekly'), 'every Monday at 9 AM');
});

test('a repeating reminder rolls on to its next time', () => {
    assert.equal(stamp(nextRepeat({ dueAt: at(2026, 12, 11, 21), repeat: 'daily' }, SAT_10AM)), '2026-12-12 21:00');
    assert.equal(stamp(nextRepeat({ dueAt: at(2026, 12, 7, 9), repeat: 'weekly' }, SAT_10AM)), '2026-12-14 09:00');
    assert.equal(nextRepeat({ dueAt: at(2026, 12, 11, 21) }, SAT_10AM), 0);
});
