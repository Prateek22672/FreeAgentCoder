'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { senseMail } = require('../lib/mailSense');
const { whatsOn, whatsOnPlan, whatsOnQuestion } = require('../lib/whatsOn');
const { heardNothing } = require('../lib/agent');
const { offlinePlan, plainMailQuestion, parsePlan, withoutStrayCoding } = require('../lib/brain');

// A Thursday morning.
const now = new Date(2026, 10, 5, 8, 0).getTime();
const hours = (n) => now - n * 60 * 60 * 1000;
const mail = (uid, subject, text, extra = {}) => ({ uid, subject, text, from: 'Exam Cell', address: 'cell@college.edu', at: hours(30), unread: true, ...extra });
const inbox = [
    mail(1, 'IBM ONLINE TEST (IN CAMPUS) - 05 NOV 26', 'Your online assessment for IBM is today at 3:00 PM. Be seated by 2:45 PM.'),
    mail(2, 'SHNOOR registration deadline', 'Your registration closes on 6 Nov. Please submit the form.'),
    mail(3, 'Interview with Acme on 9 Nov', 'Your interview with Acme is on 9 Nov at 11:00 AM.'),
    mail(4, 'Flat 50% off on test series', 'Buy the mock test series today. Limited time offer. Unsubscribe here.', { tab: 'promotions', address: 'offers@shop.com' }),
];
const rows = inbox.map((m) => ({ mail: m, sense: senseMail(m, now) }));
const answer = (line, more = {}) => whatsOn(whatsOnQuestion(line, now), { rows, todos: [], now, ...more });

test('it knows these are questions about what is on, as they are really said', () => {
    for (const line of ['Which exam I am having today?', 'do i have any exam tomorrow', 'when is my interview', 'exam today', 'any deadlines this week', 'what do i have today', "what's on tomorrow?", 'anything important today', 'what is my schedule', 'which test is on 6 Nov']) {
        assert.ok(whatsOnQuestion(line, now), line);
    }
});

test('it leaves everything else alone', () => {
    for (const line of ['add a to-do for the exam tomorrow', 'remind me about my test', 'write a test for the login function', 'what is an exam', 'why do unit tests fail', 'npm test fails today', 'i have an exam today so wish me luck', 'open spotify', 'what is the capital of Peru?', 'who founded Stripe?']) {
        assert.equal(whatsOnQuestion(line, now), undefined, line);
    }
});

test('the question from the screenshot gets what it is and when', () => {
    const out = answer('Which exam I am having today?');
    assert.equal(out.found, 1);
    assert.match(out.say, /^You have 1 exam today: IBM ONLINE TEST/);
    assert.match(out.say, /at 3 PM\./);
    assert.match(out.say, /You’ve got this!/);
    assert.equal(out.mail.uid, 1);
});

test('tomorrow, and a date named, each find their own', () => {
    assert.match(answer('any deadline tomorrow').say, /^You have 1 deadline tomorrow: SHNOOR registration deadline/);
    const interview = answer('any interview on 9 Nov');
    assert.equal(interview.found, 1);
    assert.match(interview.say, /Interview with Acme/);
    assert.match(interview.say, /at 11 AM/);
});

test('with no day, it says the day as well', () => {
    const out = answer('when is my interview');
    assert.match(out.say, /Interview with Acme on 9 Nov, on Monday, Nov 9 at 11 AM/);
});

test('nothing today says what is next, and never makes it sound bad', () => {
    const out = answer('any interview today');
    assert.match(out.say, /^No interviews today\. Next up: Interview with Acme/);
    assert.doesNotMatch(out.say, /sorry|unfortunately|shame/i);
    const clear = whatsOn(whatsOnQuestion('any exam today', now), { rows: [], todos: [], now });
    assert.match(clear.say, /Enjoy the breather!/);
});

test('an advert never counts as an exam', () => {
    assert.ok(!answer('which exam today').say.includes('test series'));
});

test('"tomorrow" in a mail sent yesterday means today', () => {
    const late = mail(9, 'Mock exam', 'Your mock exam is tomorrow at 10:00 AM.');
    const out = whatsOn(whatsOnQuestion('any exam today', now), { rows: [{ mail: late, sense: senseMail(late, now) }], todos: [], now });
    assert.equal(out.found, 1);
    assert.match(out.say, /Mock exam at 10 AM/);
});

test('the day ahead brings mail and to-dos together', () => {
    const todos = [{ id: 'a', text: 'Call Maya', done: false, dueAt: new Date(2026, 10, 5, 17, 0).getTime() }, { id: 'b', text: 'Pay the fee', done: false }];
    const out = whatsOn(whatsOnQuestion('what do i have today', now), { rows, todos, now });
    assert.match(out.say, /IBM ONLINE TEST/);
    assert.match(out.say, /Call Maya at 5:00 PM/);
    assert.match(out.say, /Plus 2 to-dos on your list/);
});

test('with no mail connected it says how to fix that', () => {
    const out = whatsOn(whatsOnQuestion('any exam today', now), { rows: [], todos: [], now, connected: false });
    assert.match(out.say, /Connect your Gmail/);
});

test('a model that hears the question oddly can still ask for this', () => {
    assert.deepEqual(whatsOnPlan('tomorrow', 'exam', now).asked, 'exam');
    assert.equal(whatsOn(whatsOnPlan('today', 'exam', now), { rows, todos: [], now }).found, 1);
    const plan = parsePlan(JSON.stringify({ reply: '', actions: [{ type: 'whats_on', when: 'today', about: 'exam' }] }), [], 'desktop');
    assert.deepEqual(plan.actions, [{ type: 'whats_on', when: 'today', about: 'exam' }]);
});

test('questions about recent mail are answered without a model', () => {
    for (const line of ['what are my recent mails', 'any new mail', 'summarise my mails', 'latest email']) {
        assert.equal(plainMailQuestion(line), true, line);
    }
});

const HINTS = ['FreeAgentCoder', 'VS Code', 'py', 'fpack', 'pack6', 'agentic'];

test('the hint words said back from silence, misspelled, are heard as nothing', () => {
    assert.equal(heardNothing('FeeAgentCoder, VS Code, PY, fpack6, agentic', HINTS), true);
    assert.equal(heardNothing('Free Agent Coder, VS Code, PY, fpack, pack 6', HINTS), true);
    assert.equal(heardNothing('FreeAgentCoder, VS Code, Python, pack6, agentic', HINTS), true);
});

test('a real request naming the same things is still heard', () => {
    for (const line of ['open agentic in VS Code', 'run fpack', 'which exam today', 'fix the bug in agentic', 'open py']) {
        assert.equal(heardNothing(line, HINTS), false, line);
    }
});

test('something that is not coding is never sent to VS Code', () => {
    const plan = { reply: 'Got it! I’ve added the two to-dos and set up a coding task for you in VS Code on your Desktop.', actions: [{ type: 'add_todo', text: 'Study' }, { type: 'suggest_vscode', text: 'Study plan' }] };
    const out = withoutStrayCoding(plan, 'learn unit 3 and plan my study for the exam');
    assert.deepEqual(out.actions, [{ type: 'add_todo', text: 'Study' }]);
    assert.equal(out.reply, 'Got it!');
    const alone = withoutStrayCoding({ reply: 'That is for FreeAgentCoder in VS Code.', actions: [{ type: 'suggest_vscode', text: 'x' }] }, 'which exam is first');
    assert.deepEqual(alone.actions, []);
    assert.match(alone.reply, /Tell me a little more/);
});

test('coding work still goes there', () => {
    const plan = { reply: 'Sent it.', actions: [{ type: 'suggest_vscode', text: 'Fix the login bug' }] };
    assert.equal(withoutStrayCoding(plan, 'fix the login bug in my app'), plan);
});

test('with no model, an unclear line asks rather than offering VS Code', () => {
    const out = offlinePlan('that thing from before', { projects: [], todos: [], target: 'desktop', fallback: 'vscode', now });
    assert.deepEqual(out.actions, []);
    assert.equal(offlinePlan('fix the login bug', { projects: [], todos: [], target: 'desktop', fallback: 'vscode', now }).actions[0].type, 'suggest_vscode');
});
