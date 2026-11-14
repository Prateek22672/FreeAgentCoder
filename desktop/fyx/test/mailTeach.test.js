'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { topicWords, alike, teach, taughtFor } = require('../lib/mailTeach');
const { senseMail } = require('../lib/mailSense');

const now = new Date(2026, 10, 2, 9, 0).getTime();
const mail = (over) => ({ subject: '', text: '', address: 'office@college.example', at: now - 3600_000, unread: true, ...over });

test('a subject comes down to the words that say what it is about', () => {
    assert.deepEqual(topicWords('Fwd: IMP: Placement drive for 2027 batch - Acme on 3rd Nov'), ['placement', 'drive', 'acme']);
    assert.deepEqual(topicWords('Re: Re:'), []);
});

test('one office, two kinds of mail: each answer keeps to its own topic (14 Nov)', () => {
    let store = teach({}, 'cgc', topicWords('Placement drive - Acme'), 1, 1);
    store = teach(store, 'cgc', topicWords('Cultural fest night, register now'), -1, 2);
    assert.equal(taughtFor(store, 'cgc', topicWords('Placement drive - Globex registration')), 1);
    assert.equal(taughtFor(store, 'cgc', topicWords('Fest night tickets')), -1);
    // Something new from a sender who sends both kinds: the rules decide.
    assert.equal(taughtFor(store, 'cgc', topicWords('Library timings changed')), 0);
});

test('a sender whose mails all went one way only leans, and an old sender-only answer leans too', () => {
    const store = teach({}, 'bank', topicWords('Statement for October'), -1, 1);
    assert.equal(taughtFor(store, 'bank', topicWords('Loan offer just for you')), -0.5);
    assert.equal(taughtFor({}, 'mom', topicWords('Dinner'), 1), 0.5);
    assert.equal(taughtFor({}, 'stranger', topicWords('Hello')), 0);
});

test('answering the same topic again replaces the old answer, and undo removes it', () => {
    let store = teach({}, 'x', ['exam', 'schedule'], 1, 1);
    store = teach(store, 'x', ['exam', 'schedule'], -1, 2);
    assert.equal(store.x.length, 1);
    assert.equal(taughtFor(store, 'x', ['exam', 'schedule']), -1);
    store = teach(store, 'x', ['exam', 'schedule'], 0, 3);
    assert.equal(store.x, undefined);
});

test('alike needs two shared words when both subjects say much', () => {
    assert.equal(alike(['placement', 'drive', 'acme'], ['placement', 'cell', 'office']), 0);
    assert.ok(alike(['placement', 'drive', 'acme'], ['placement', 'drive', 'globex', 'registration']) >= 0.6);
});

test('a leaning nudges the rules; an answer about the topic decides', () => {
    const lunch = mail({ subject: 'Lunch?', text: 'Friday?', address: 'maya@example.com' });
    assert.equal(senseMail(lunch, now, 0).important, false);
    assert.equal(senseMail(lunch, now, 1).important, true);
    const offer = mail({ subject: '50% off today only', text: 'Sale ends today. Unsubscribe here.', address: 'offers@shop.example', bulk: true });
    // Leaning towards a sender never lifts an advert.
    assert.equal(senseMail(offer, now, 0.5).important, false);
});

test('a receipt is not a bill, and reading about interviews is not having one', () => {
    const receipt = senseMail(mail({ subject: 'Your invoice from Vercel', text: 'Payment received. Thank you for your payment.', address: 'invoice@vercel.example' }), now);
    assert.equal(receipt.important, false);
    const due = senseMail(mail({ subject: 'Invoice: payment due on 5 Nov', text: 'Your payment is due on 5 Nov.', address: 'billing@isp.example' }), now);
    assert.equal(due.important, true);
    const tips = senseMail(mail({ subject: '10 interview questions you must know', text: 'Read the guide.', address: 'news@jobs.example' }), now);
    assert.equal(tips.important, false);
    const real = senseMail(mail({ subject: 'Interview scheduled for tomorrow at 11 AM', text: 'You are shortlisted. Please join on time.', address: 'hr@acme.example' }), now);
    assert.equal(real.urgent, true);
});

test('close calls are asked about, never adverts', () => {
    // An exam mail from four days ago with no date in it: it may still matter, so it is asked about.
    const close = senseMail(mail({ subject: 'Exam pattern changed', text: 'The pattern has changed.', unread: false, at: now - 4 * 86400_000 }), now);
    assert.equal(close.important, false);
    assert.equal(close.unsure, true);
    assert.equal(senseMail(mail({ subject: 'Seminar on Friday', text: 'There is a seminar on Friday in hall 2.' }), now).important, true);
    const offer = senseMail(mail({ subject: 'Exam prep: 50% off', text: 'Limited time. Unsubscribe.', address: 'offers@shop.example', bulk: true }), now);
    assert.equal(offer.unsure, false);
    const sure = senseMail(mail({ subject: 'Exam pattern changed', text: 'The pattern has changed.', unread: false, at: now - 4 * 86400_000 }), now, -1);
    assert.equal(sure.unsure, false);
});
