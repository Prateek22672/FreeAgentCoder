'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { findDetails, rankMails, senseMail, whenText } = require('../lib/mailSense');

// A Monday morning.
const now = new Date(2026, 10, 2, 9, 0).getTime();
const hours = (n) => now - n * 60 * 60 * 1000;
const mail = (over) => ({ subject: '', text: '', address: 'maya@example.com', at: hours(1), unread: true, ...over });

test('an exam today, with its time, goes on top', () => {
    const s = senseMail(mail({ subject: 'Your online assessment', text: 'Your assessment is today at 3 PM. All the best.' }), now);
    assert.equal(s.kind, 'exam');
    assert.equal(s.headline, 'Exam today at 3 PM');
    assert.equal(s.urgent, true);
});

test('"tomorrow" in a mail sent yesterday means today', () => {
    const s = senseMail(mail({ subject: 'Interview schedule', text: 'Your interview is tomorrow at 11:30 am.', at: hours(20) }), now);
    assert.equal(s.headline, 'Interview today at 11:30 AM');
    assert.equal(s.urgent, true);
});

test('tomorrow is a holiday is said as that', () => {
    const s = senseMail(mail({ subject: 'Notice', text: 'Tomorrow is a holiday, the college will be closed.' }), now);
    assert.equal(s.kind, 'holiday');
    assert.equal(s.headline, 'Holiday tomorrow');
    assert.ok(s.score >= 40);
});

test('dates are understood however they are written', () => {
    for (const [text, want] of [
        ['The exam is on 5th November 2026.', 'Thursday'],
        ['The exam is on Nov 5.', 'Thursday'],
        ['The exam is on 2026-11-05.', 'Thursday'],
        ['The exam is on 05/11/2026.', 'Thursday'],
        ['The exam is on Thursday.', 'Thursday'],
        ['The exam is next Tuesday.', '10 Nov'],
        ['The exam is on 20 December.', '20 Dec'],
    ]) {
        assert.equal(senseMail(mail({ subject: 'Exam', text }), now).when, want, text);
    }
});

test('the date beside what the mail is about wins over another one in it', () => {
    const s = senseMail(mail({ subject: 'Update', text: 'Sent on Monday. Fees were due long ago, and your exam is on Friday at 10 am.' }), now);
    assert.equal(s.when, 'Friday at 10 AM');
});

test('it goes when it is over', () => {
    const later = new Date(2026, 10, 2, 19, 0).getTime();
    const m = mail({ subject: 'Exam', text: 'Your exam is today at 3 PM.' });
    assert.equal(senseMail(m, now).urgent, true);
    const s = senseMail(m, later);
    assert.equal(s.when, 'over');
    assert.equal(s.urgent, false);
    assert.equal(rankMails([m], later).length, 0);
    assert.equal(rankMails([mail({ subject: 'Exam', text: 'The exam was on 1 November.' })], now).length, 0);
});

test('offers and newsletters do not push in front', () => {
    const offer = senseMail(mail({ subject: '50% off today only', text: 'Sale ends today. Unsubscribe here.', address: 'offers@shop.example', bulk: true }), now);
    assert.ok(offer.score < 40);
    const prep = senseMail(mail({ subject: 'Exam prep course', text: 'Newsletter: unsubscribe', address: 'news@x.example', bulk: true, unread: false }), now);
    assert.equal(prep.urgent, false);
});

test('a code stops mattering in minutes', () => {
    const fresh = senseMail(mail({ subject: 'Your verification code', text: 'Code 123456', at: hours(0.1) }), now);
    const old = senseMail(mail({ subject: 'Your verification code', text: 'Code 123456', at: hours(5), unread: false }), now);
    assert.ok(fresh.score > old.score);
    assert.ok(old.score < 40);
});

test('what Gmail marks important counts', () => {
    const plain = senseMail(mail({ subject: 'Project meeting', text: 'on Friday' }), now);
    const marked = senseMail(mail({ subject: 'Project meeting', text: 'on Friday', important: true }), now);
    assert.ok(marked.score > plain.score);
    assert.ok(marked.why.includes('Gmail marks it important'));
});

test('ordinary mail is left out, and the most pressing comes first', () => {
    const ranked = rankMails([
        mail({ uid: 1, subject: 'Lunch?', text: 'Shall we eat?' }),
        mail({ uid: 2, subject: 'Holiday', text: 'Tomorrow is a holiday.' }),
        mail({ uid: 3, subject: 'Exam', text: 'Exam today at 3 PM.' }),
    ], now);
    assert.deepEqual(ranked.map((m) => m.mail.uid), [3, 2]);
});

test('login details and links are found, written either way', () => {
    assert.deepEqual(findDetails('Your Login ID: CAND-77 and Password: Xy7!pq. Go to https://exam.example.com/assessment/v4/.'), { id: 'CAND-77', password: 'Xy7!pq', links: ['https://exam.example.com/assessment/v4/'] });
    assert.equal(findDetails('Username is maya@example.com, password is hunter2').id, 'maya@example.com');
    const table = findDetails('Candidate ID 90817 Password Ab12cd');
    assert.equal(table.id, '90817');
    assert.equal(table.password, 'Ab12cd');
});

test('words that only sound like details are left alone', () => {
    const found = findDetails('To reset your password reset link, use the login page.');
    assert.equal(found.password, undefined);
    assert.equal(found.id, undefined);
});

test('the link to use comes before the rest, and never an unsubscribe', () => {
    const { links } = findDetails('See https://example.com/about or https://example.com/assessment/start. https://example.com/unsubscribe?x=1');
    assert.deepEqual(links, ['https://example.com/assessment/start', 'https://example.com/about']);
});

test('a mail with an exam says it holds login details', () => {
    assert.equal(senseMail(mail({ subject: 'Exam', text: 'Exam today. Login ID: A1 Password: B2c3' }), now).hasLogin, true);
    assert.equal(senseMail(mail({ subject: 'Exam', text: 'Exam today.' }), now).hasLogin, false);
});

test('when is said in plain words', () => {
    assert.equal(whenText({ at: new Date(2026, 10, 2, 15, 30).getTime(), hasTime: true }, now), 'today at 3:30 PM');
    assert.equal(whenText({ at: new Date(2026, 10, 3).getTime(), hasTime: false }, now), 'tomorrow');
});
