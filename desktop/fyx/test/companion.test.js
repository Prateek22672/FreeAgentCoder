'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { helloWords, firstLines, moments } = require('../lib/hello');
const { SYSTEM, messages } = require('../lib/brain');
const { kindWords, mailMeant } = require('../lib/notForMe');

const ibm = { uid: 1, subject: 'IBM ONLINE TEST (IN CAMPUS) - 04 NOV 26', from: 'CGC Visakhapatnam', label: 'Exam', headline: 'Exam today' };
const tcs = { uid: 2, subject: 'TCS CodeVita Season 14 registration', from: 'Placement Cell', label: 'Deadline', headline: 'Deadline tomorrow' };
const cards = [tcs, ibm];

test('what someone actually said takes that mail off, and no other', () => {
    assert.equal(mailMeant('the exam today of ibm is not me i did not applied', cards), ibm);
    assert.equal(mailMeant('you can remove showing me the exam today and on the mail', cards), ibm);
    assert.equal(mailMeant('hide the codevita one', cards), tcs);
    assert.equal(mailMeant('the placement cell mail is not for me', cards), tcs);
});

test('with nothing named, "that" means what is on top', () => {
    assert.equal(mailMeant("that's not for me, i did not get shortlisted", [ibm, tcs]), ibm);
    assert.equal(mailMeant('this one is not for me', [ibm, tcs]), ibm);
});

test('it never takes a mail off for anything else', () => {
    for (const line of ['remove the to-do about milk', 'hide for an hour', 'is this exam for me?', 'open my mail', 'what is the ibm test about', 'remove it', 'i did not get the mail', 'hide the sphere', 'not now']) {
        assert.equal(mailMeant(line, cards), undefined, line);
    }
    assert.equal(mailMeant('that is not for me', []), undefined);
});

test('what it says back is on their side', () => {
    for (const line of ['i did not get shortlisted', 'i did not apply', 'remove it', 'i was rejected']) {
        assert.doesNotMatch(kindWords(line), /shame|sorry|unfortunately|too bad/i);
    }
    assert.match(kindWords('i did not get shortlisted'), /next one/);
});

test('the model is told to be warm, and that the conversation carries on', () => {
    assert.match(SYSTEM, /Never say[^.]*shame/);
    assert.match(SYSTEM, /same conversation/);
    const said = messages('what about the second one?', { now: Date.now(), projects: [], todos: [], history: [{ said: 'list my options', reply: 'One or two.' }] });
    assert.match(said[said.length - 1].content, /list my options/);
});

const at = (h) => new Date(2026, 10, 4, h, 30).getTime();

test('it greets for the hour, the plain way first, and differently after that', () => {
    assert.equal(firstLines({ name: 'Maya', now: at(9) })[0], 'Good morning, Maya.');
    assert.equal(firstLines({ name: 'Maya', now: at(14) })[0], 'Good afternoon, Maya.');
    assert.equal(firstLines({ name: 'Maya', now: at(19) })[0], 'Good evening, Maya.');
    assert.equal(firstLines({ name: 'Maya', now: at(23) })[0], 'Still up, Maya?');
    const lines = firstLines({ name: 'Maya', now: at(19) });
    assert.equal(new Set(lines).size, lines.length);
    assert.ok(lines.length >= 3);
    assert.doesNotMatch(firstLines({ now: at(19) }).join(' '), /undefined|, \.|  /);
});

test('friday gets its own hello', () => {
    assert.ok(firstLines({ name: 'Maya', now: new Date(2026, 10, 6, 19).getTime() }).includes('Happy Friday, Maya!'));
});

test('it asks things it can act on, and every line fits on one line', () => {
    const list = moments({ now: at(19), open: 2, done: 3, newMail: 2, nextTodo: 't1' });
    assert.ok(list.every((m) => m.act && m.bold.length <= 30), JSON.stringify(list.filter((m) => m.bold.length > 30)));
    assert.equal(list[0].bold, '2 new mails. Read them?');
    assert.ok(list.some((m) => m.act === 'focus' && m.id === 't1'));
    assert.ok(list.some((m) => m.bold === 'Anything special today?'));
});

test('with everything done it says so, and late at night it does not push focus', () => {
    assert.equal(moments({ now: at(19), open: 0, done: 3 })[0].bold, 'All done today. Well played!');
    assert.ok(!moments({ now: at(23), open: 2, nextTodo: 't1' }).some((m) => m.act === 'focus'));
    assert.ok(helloWords({ name: 'Maya', now: at(19) }).firsts.length);
});
