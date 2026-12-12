'use strict';
/* The form helper's line of commands, and what must live through a long attach (the owner, 10 Dec 2026). */
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { createHand } = require('../lib/work/forms/uia');
const { createWork } = require('../lib/work');

/** A helper that answers only when the test says so, one line per command, in order. */
function fakeHelpers() {
    const made = [];
    const spawn = () => {
        const child = new EventEmitter();
        child.sent = [];
        child.killed = false;
        child.stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
        child.stderr = Object.assign(new EventEmitter(), { setEncoding() {} });
        child.stdin = { write: (line) => child.sent.push(JSON.parse(line)), end() {} };
        child.kill = () => {
            child.killed = true;
        };
        child.answer = (data) => child.stdout.emit('data', `${JSON.stringify(data)}\n`);
        made.push(child);
        return child;
    };
    return { made, spawn };
}

test('a look waiting behind an attach does not time out or stop the helper', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { made, spawn } = fakeHelpers();
    const hand = createHand({ spawn });
    const attach = hand.attach(1, 'C:\\x\\resume.pdf');
    const look = hand.page(1);
    t.mock.timers.tick(40000);
    assert.strictEqual(made[0].killed, false);
    made[0].answer({ ok: true, done: true, shown: true });
    assert.deepStrictEqual(await attach, { done: true, step: undefined, shown: true });
    // Its own 20 seconds start now.
    t.mock.timers.tick(19000);
    made[0].answer({ ok: true, found: true, submit: false });
    assert.deepStrictEqual(await look, { upload: true, submit: false });
    assert.strictEqual(made.length, 1);
    hand.close();
});

test('a helper that is truly stuck is stopped, and the next command gets a new one', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { made, spawn } = fakeHelpers();
    const hand = createHand({ spawn });
    const first = assert.rejects(hand.page(1), /took too long/);
    const behind = assert.rejects(hand.page(1), /stopped/);
    t.mock.timers.tick(20001);
    await first;
    assert.strictEqual(made[0].killed, true);
    const next = hand.page(2);
    // The old one's exit arrives late: it must not take the new command with it.
    made[0].emit('exit');
    await behind;
    made[1].answer({ ok: true, found: false, submit: true });
    assert.deepStrictEqual(await next, { upload: false, submit: true });
    hand.close();
});

test('a question asked while a plan is running can still be answered', async () => {
    let release;
    let runs = 0;
    const slow = {
        id: 'slow',
        category: 1,
        title: 'Slow',
        examples: ['slow'],
        match: (text) => (/slow|quick/.test(text) ? { score: 1, params: { text } } : null),
        plan: async ({ text }) => ({ summary: `${text}?`, needsOk: true, text }),
        run: async (plan) => {
            runs++;
            if (plan.text === 'slow') {
                await new Promise((r) => (release = r));
            }
            return { ok: true, summary: `${plan.text} done` };
        },
    };
    const work = createWork({ ctx: {}, skills: [slow] });
    const a = await work.route('slow');
    const running = work.answer(a.confirm, true);
    await new Promise((r) => setImmediate(r));
    const b = await work.route('quick');
    release();
    assert.strictEqual((await running).reply, 'slow done');
    assert.strictEqual((await work.answer(b.confirm, true)).reply, 'quick done');
    assert.strictEqual(runs, 2);
});

test('an attach the helper could not finish says so, and leaves the path to paste', async () => {
    const upload = require('../lib/work/forms/skills').find((s) => s.id === 'upload-resume');
    let copied;
    const out = await upload.run(
        { attach: 'C:\\x\\resume.pdf' },
        {
            target: { hwnd: 1 },
            hand: { attach: async () => Promise.reject(new Error('the form helper took too long')) },
            clipboard: { writeText: (v) => (copied = v) },
            log: () => {},
        },
    );
    assert.strictEqual(out.ok, false);
    assert.match(out.summary, /close any file box/);
    assert.strictEqual(copied, 'C:\\x\\resume.pdf');
});
