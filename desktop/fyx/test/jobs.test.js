'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { senseMail } = require('../lib/mailSense');
const { planJobs, jobsToShow, didToday, jobsLine, draftReply, shortSubject } = require('../lib/jobs');

// A Sunday evening, the night before the owner's exam (22 Nov 2026, 10 PM).
const now = new Date(2026, 10, 22, 22, 0).getTime();
const hours = (n) => now - n * 60 * 60 * 1000;
const mail = (uid, subject, text, extra = {}) => ({ uid, subject, text, from: 'CGC Visakhapatnam', address: 'cgc@college.edu', at: hours(5), unread: true, ...extra });
const rowsOf = (mails) => mails.map((m) => ({ mail: m, sense: senseMail(m, now) }));

const EXAM = mail(1, 'GENTLE REMINDER HCL TECH ONLINE TEST SEATING PLAN - 08:45 AM, 23 NOV 26 (MONDAY)', 'Your HCL Tech online test is on 23 Nov at 08:45 AM. Login at https://assess.hcltech.com/start with your ID 22CS114. Seating plan attached.');
const HACKATHON = mail(2, 'PayPal AI Hackathon 2026: application deadline', 'Your application must be submitted by 28 Nov. Please submit the form before the deadline.', { from: 'Unstop', address: 'team@unstop.com' });
const PERSON = mail(3, 'Project review on Tuesday', 'Hi Prateek, can you confirm your attendance for the project review meeting on 24 Nov at 3:00 PM? Please reply.', { from: 'Asha Rao', address: 'asha.rao@college.edu' });
const ADVERT = mail(4, 'Flat 50% off on test series', 'Buy the mock test series today. Limited time offer. Unsubscribe here.', { tab: 'promotions', address: 'offers@shop.com' });

test('an exam tomorrow morning is got ready by itself: when, the link and that a login is in the mail', () => {
    const jobs = planJobs({ now, rows: rowsOf([EXAM]) });
    const prep = jobs.find((j) => j.kind === 'prep');
    assert.ok(prep, 'a prep pack');
    assert.equal(prep.auto, true);
    assert.match(prep.title, /^Exam: /);
    assert.doesNotMatch(prep.title, /GENTLE REMINDER/, 'no shouting');
    assert.equal(prep.pack.hasLogin, true);
    assert.match(prep.pack.links[0], /assess\.hcltech\.com/);
    // An event is not a to-do: it is got ready, and the mail's own reminder an hour before still comes.
    assert.equal(jobs.filter((j) => j.kind === 'date').length, 0);
});

test('a deadline goes on the list with its date, reminded the evening before, once', () => {
    const jobs = planJobs({ now, rows: rowsOf([HACKATHON]) });
    const date = jobs.find((j) => j.kind === 'date');
    assert.ok(date, 'a dated to-do');
    assert.match(date.todo.text, /^Deadline: PayPal AI Hackathon/);
    assert.equal(date.todo.allDay, true);
    assert.equal(new Date(date.todo.dueAt).getDate(), 28);
    assert.equal(new Date(date.todo.remindAt).getDate(), 27);
    assert.equal(new Date(date.todo.remindAt).getHours(), 18);
    // Made once: known next time, and not again when it is already on the list.
    assert.equal(planJobs({ now, rows: rowsOf([HACKATHON]), known: new Set([date.id]) }).filter((j) => j.kind === 'date').length, 0);
    assert.equal(planJobs({ now, rows: rowsOf([HACKATHON]), todos: [{ text: date.todo.text }] }).filter((j) => j.kind === 'date').length, 0);
});

test('a person asking for a reply gets one written, which waits for the person; a list or an advert gets none', () => {
    const jobs = planJobs({ now, rows: rowsOf([PERSON, ADVERT]), me: 'Prateek' });
    const reply = jobs.find((j) => j.kind === 'reply');
    assert.ok(reply, 'a reply');
    assert.equal(reply.auto, false);
    assert.equal(reply.draft.to, 'asha.rao@college.edu');
    assert.equal(reply.draft.subject, 'Re: Project review on Tuesday');
    assert.match(reply.draft.body, /^Hi Asha,\n\nThank you for the details\. I confirm I will attend the meeting/);
    assert.match(reply.draft.body, /Regards,\nPrateek$/);
    assert.equal(jobs.filter((j) => j.uid === 4).length, 0, 'nothing from an advert');
    const listed = planJobs({ now, rows: rowsOf([{ ...PERSON, uid: 5, bulk: true }]) });
    assert.equal(listed.filter((j) => j.kind === 'reply').length, 0, 'no reply to a whole list');
});

test('a reply to a place says "Hi," and promises only what was asked', () => {
    const sense = senseMail(HACKATHON, now);
    const draft = draftReply(HACKATHON, sense, 'Prateek');
    assert.match(draft.body, /^Hi,\n\nThank you for letting me know\. I will complete it before/);
});

test('what shows today, the receipt and the morning line', () => {
    const today = new Date(2026, 10, 22, 9, 0).getTime();
    const log = [
        { id: 'a', kind: 'date', state: 'done', made: today },
        { id: 'b', kind: 'prep', title: 'Exam: HCL', state: 'done', made: today },
        { id: 'c', kind: 'reply', state: 'ready', made: today - 2 * 86_400_000 },
        { id: 'd', kind: 'date', state: 'undone', made: today },
        { id: 'e', kind: 'date', state: 'done', made: today - 86_400_000 },
    ];
    assert.deepEqual(jobsToShow(log, now).map((j) => j.id), ['c', 'a', 'b'].sort((x, y) => (x === 'c' ? -1 : y === 'c' ? 1 : 0)));
    assert.equal(didToday(log, now), 2);
    assert.equal(jobsLine(log.slice(0, 3)), 'Added 1 date to your list, got exam ready, wrote 1 reply for you to check');
    assert.equal(shortSubject('Fwd: RE: Hello there'), 'Hello there');
});

test('the evening says what Fyx did first, and the jobs card leads the morning', () => {
    const { decide } = require('../lib/decide');
    const evening = new Date(2026, 10, 22, 19, 0).getTime();
    const hint = decide({ now: evening, todos: [{ id: 't', text: 'Read chapter 4', done: false }], doneToday: 3, fyxDid: 2 }).hint;
    assert.equal(hint.text, 'Fyx did 2 things for you today. You finished 3, and 1 is left.');
    const morning = new Date(2026, 10, 23, 8, 0).getTime();
    const first = decide({ now: morning, widgets: ['now', 'mail'], jobs: [{ id: 'a', state: 'done' }] });
    assert.equal(first.top, 'jobs');
});

test('one event sent as three reminder mails is got ready once, and not again from the log', () => {
    const text = 'Your HCL Tech online test is on 23 Nov at 08:45 AM. Login at https://assess.hcltech.com/start with your ID 22CS114.';
    const three = [1, 2, 3].map((uid) => mail(uid, 'HCL Tech online test reminder', text, { at: hours(uid) }));
    const jobs = planJobs({ now, rows: rowsOf(three) }).filter((j) => j.kind === 'prep');
    assert.equal(jobs.length, 1);
    const { jobSig } = require('../lib/jobs');
    const again = planJobs({ now, rows: rowsOf(three), known: new Set([jobSig('prep', jobs[0].title, jobs[0].at)]) });
    assert.equal(again.filter((j) => j.kind === 'prep').length, 0);
});
