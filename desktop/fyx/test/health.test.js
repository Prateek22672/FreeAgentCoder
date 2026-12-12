'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createHealth, assess } = require('../lib/health');

const GB = 1024 ** 3;

/** A fake computer whose numbers the test sets, looked at every ten seconds. */
function fake({ cores = 4, total = 16 * GB, free = 8 * GB, disk = { blocks: 500, bsize: GB, bavail: 250 }, uptime = 3600 } = {}) {
    const state = { busy: 0.1, free, uptime, disk, clock: 1_000_000 };
    let ticks = [...Array(cores)].map(() => ({ idle: 0, user: 0 }));
    const os = {
        cpus: () => {
            // Ten seconds of 1000 ticks a core: busy share goes to user, the rest to idle.
            ticks = ticks.map((t) => ({ idle: t.idle + Math.round(1000 * (1 - state.busy)), user: t.user + Math.round(1000 * state.busy) }));
            return ticks.map((t) => ({ times: { ...t } }));
        },
        totalmem: () => total,
        freemem: () => state.free,
        uptime: () => state.uptime,
    };
    const h = createHealth({ os, statfs: async () => state.disk, drivePath: 'C:\\', drive: 'C:', now: () => state.clock, metrics: () => [{ type: 'Browser', cpu: { percentCPUUsage: 0.4 }, memory: { workingSetSize: 100_000, privateBytes: 60_000 } }] });
    const run = async (seconds) => {
        for (let s = 0; s < seconds; s += 10) {
            state.clock += 10_000;
            await h.look();
        }
    };
    return { h, state, run };
}

test('a quiet computer has nothing wrong, and the view carries the numbers', async () => {
    const { h, run } = fake();
    await run(300);
    assert.deepEqual(h.issues(), []);
    const v = h.view();
    assert.equal(v.ready, true);
    assert.equal(v.ram.used, 50);
    assert.equal(v.disk.used, 50);
    assert.equal(v.disk.drive, 'C:');
    assert.equal(v.fyx.ram, 60_000 * 1024, 'private memory is counted, not the shared working set');
    assert.ok(v.cpu >= 9 && v.cpu <= 11, `cpu ${v.cpu}`);
    assert.ok(v.spark.cpu.length > 10);
});

test('a processor busy for three minutes is told; a burst of a few seconds is not', async () => {
    const { h, state, run } = fake();
    await run(60);
    state.busy = 0.97;
    await run(30);
    assert.equal(h.issues().find((i) => i.id === 'cpu'), undefined, 'thirty seconds is a burst');
    await run(180);
    const cpu = h.issues().find((i) => i.id === 'cpu');
    assert.ok(cpu, 'three minutes running is a problem');
    assert.equal(cpu.level, 'bad');
    assert.equal(cpu.say, 'why is my laptop slow');
    assert.match(cpu.line, /9\d% of the time/);
    state.busy = 0.05;
    await run(200);
    assert.equal(h.issues().find((i) => i.id === 'cpu'), undefined, 'gone when it settles');
});

test('memory nearly full for two minutes, and a nearly full drive', async () => {
    const { h, state, run } = fake();
    state.free = 1 * GB;
    await run(60);
    assert.equal(h.issues().find((i) => i.id === 'ram'), undefined);
    await run(90);
    assert.equal(h.issues().find((i) => i.id === 'ram').level, 'warn');
    state.disk = { blocks: 500, bsize: GB, bavail: 20 };
    await run(70);
    const disk = h.issues().find((i) => i.id === 'disk');
    assert.ok(disk, 'a drive with 4% left');
    assert.equal(disk.level, 'bad');
    assert.equal(disk.say, 'free up space');
    assert.match(disk.line, /20 GB left of 500 GB/);
});

test('ten days without a restart is a hint, never told on its own', async () => {
    const { h, state, run } = fake();
    state.uptime = 12 * 86_400;
    await run(30);
    const up = h.issues().find((i) => i.id === 'uptime');
    assert.equal(up.level, 'info');
    assert.equal(up.say, '');
    assert.equal(h.due(), null, 'a hint is not worth interrupting for');
});

test('told at most twice a day, each not again for six hours, and "not now" leaves it for the day', async () => {
    const { h, state, run } = fake();
    state.busy = 0.97;
    state.free = 1 * GB;
    await run(300);
    const first = h.due();
    assert.ok(first);
    h.told(first.id);
    const second = h.due();
    assert.ok(second && second.id !== first.id, 'the other problem is next');
    h.told(second.id);
    assert.equal(h.due(), null, 'two a day');
    state.clock += 25 * 60 * 60_000;
    await run(300);
    assert.ok(h.due(), 'a day later it may speak again');

    const t = fake();
    t.state.busy = 0.97;
    await t.run(300);
    const only = t.h.due();
    t.h.snooze(only.id);
    assert.equal(t.h.due(), null);
    assert.equal(t.h.issues().find((i) => i.id === only.id).snoozed, true);
});

test('a cause found is kept with the issue', async () => {
    const { h, state, run } = fake();
    state.busy = 0.95;
    await run(300);
    h.setCause('cpu', 'chrome is using 62% of the processor. If you don\'t need it now, close it.');
    assert.match(h.issues().find((i) => i.id === 'cpu').cause, /^chrome is using 62%/);
});

test('assess alone: no looks, no issues', () => {
    assert.deepEqual(assess([]), []);
});
