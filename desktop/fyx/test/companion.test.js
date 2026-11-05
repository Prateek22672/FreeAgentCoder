'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HELLO_KIT, helloFill, helloPick, helloPools, pillItems } = require('../ui/hello-kit');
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

const at = (h, day = 4) => new Date(2026, 10, day, h, 30).getTime();
const you = { name: 'Maya', now: at(19), open: 2, done: 3, newMail: 2, nextTodo: 't1' };

test('the kit holds over 500 different things to say, with no line twice', () => {
    const all = Object.values(HELLO_KIT).flatMap((group) => Object.values(group).flat());
    assert.ok(all.length >= 500, `only ${all.length}`);
    for (const group of Object.values(HELLO_KIT)) {
        for (const [name, lines] of Object.entries(group)) {
            assert.equal(new Set(lines).size, lines.length, `a line twice in ${name}`);
        }
    }
});

test('every line reads properly, with a name, without one, and with the numbers', () => {
    const all = Object.values(HELLO_KIT).flatMap((group) => Object.values(group).flat());
    for (const line of all) {
        for (const c of [you, { ...you, name: '' }]) {
            const text = helloFill(line, c);
            assert.doesNotMatch(text, /[{}]|undefined|, \.|, \?|, !|  |^\s|\s$/, line);
        }
        assert.ok(helloFill(line, { ...you, name: 'Alexandra' }).length <= 42, line);
        assert.doesNotMatch(line, /shame|sorry|unfortunately|too bad/i);
    }
});

test('nothing comes round again until the rest have had their turn', () => {
    const seen = [];
    const said = [];
    for (let i = 0; i < 40; i++) {
        said.push(helloPick('ask', you, seen).bold);
    }
    assert.equal(new Set(said).size, said.length, 'a line came back too soon');
    const firsts = [];
    for (let i = 0; i < 30; i++) {
        firsts.push(helloPick('first', you, seen));
    }
    assert.equal(new Set(firsts).size, firsts.length);
});

test('when a kind has all been said, it carries on rather than stopping', () => {
    const seen = [...HELLO_KIT.ask.evening, ...HELLO_KIT.ask.note, ...HELLO_KIT.ask.open, ...HELLO_KIT.ask.mail, ...HELLO_KIT.ask.progress, ...HELLO_KIT.ask.focus];
    assert.ok(helloPick('ask', you, seen).bold);
});

test('it greets for the hour, and for the day of the week', () => {
    const kinds = (c) => helloPools('first', c).map(([path]) => path);
    assert.ok(kinds({ now: at(9) }).includes('first.morning'));
    assert.ok(kinds({ now: at(14) }).includes('first.midday'));
    assert.ok(kinds({ now: at(19) }).includes('first.evening'));
    assert.ok(kinds({ now: at(23) }).includes('first.late'));
    assert.ok(kinds({ now: at(19, 6) }).includes('first.friday'));
    assert.ok(kinds({ now: at(19, 2) }).includes('first.monday'));
    assert.ok(kinds({ now: at(19, 7) }).includes('first.weekend'));
});

test('it asks what suits the moment, and pressing it does what it says', () => {
    const asks = (c) => helloPools('ask', c).map(([path]) => path);
    assert.ok(asks(you).includes('ask.mail'));
    assert.ok(asks(you).includes('ask.progress'));
    assert.ok(!asks({ ...you, newMail: 0 }).includes('ask.mail'));
    assert.ok(asks({ ...you, open: 0 }).includes('ask.allDone'));
    assert.ok(!asks({ ...you, now: at(23) }).includes('ask.focus'), 'no pushing focus late at night');
    const always = (pool) => () => (pool === 0 ? 0 : 0);
    const focus = helloPick('ask', { now: at(19), nextTodo: 't1' }, [], always(0));
    assert.equal(focus.act, 'focus');
    assert.equal(focus.id, 't1');
    assert.equal(focus.min, 25);
});

const exam = { uid: 1, subject: 'IBM online test', headline: 'Exam today at 3 PM', urgent: true, isNew: true };
const quiet = { uid: 2, subject: 'Library notice', headline: 'Library notice' };

test('the pill names what it means, and what needs them comes first', () => {
    const items = pillItems({ status: { state: 'working', word: 'Working', task: 'Build the navbar', left: 'about 4 min left' }, mails: [quiet, exam], todos: [{ id: 'a', text: 'Call Maya', when: 'tomorrow' }], done: 1, open: 1, focusLeft: '12:00' });
    assert.deepEqual(items.map((i) => i.key), ['mail:1', 'agent', 'focus', 'mail:2', 'todo:a', 'day']);
    assert.equal(items[0].text, 'New: Exam today at 3 PM: IBM online test');
    assert.equal(items[0].urgent, true);
    assert.equal(items[1].text, 'Working (about 4 min left): Build the navbar');
    assert.equal(items[3].text, 'Library notice');
    assert.equal(items[4].text, 'To-do: Call Maya, tomorrow');
    assert.equal(items[5].text, '1 of 2 done today');
});

test('the agent asking for an OK comes before anything', () => {
    const items = pillItems({ status: { state: 'waiting', word: 'Needs your OK', task: 'Deploy', label: 'Run npm publish' }, mails: [exam] });
    assert.equal(items[0].text, 'Needs your OK: Run npm publish');
    assert.equal(items[0].urgent, true);
});

test('pressing each opens the right thing, and an empty day has nothing to go through', () => {
    const items = pillItems({ mails: [quiet], todos: [{ id: 'a', text: 'x' }], open: 1 });
    assert.deepEqual(items.map((i) => i.kind), ['mail', 'today', 'today']);
    assert.equal(items[0].uid, 2);
    assert.deepEqual(pillItems({}), []);
    assert.equal(pillItems({ done: 3 })[0].text, 'All 3 done today. Well played!');
});
