'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createAutopilot } = require('../lib/autopilot');

function setup(pressed = 'Skip') {
    let clock = 100_000;
    const calls = [];
    const counted = [];
    const pilot = createAutopilot({ skip: async (hwnd, mode) => { calls.push([hwnd, mode]); return pressed; }, now: () => clock, counted: (w) => counted.push(w) });
    return { pilot, calls, counted, wait: (ms) => { clock += ms; } };
}

const YT = 'How to cook rice - YouTube - Google Chrome';

test('a YouTube tab in front gets its Skip pressed, once, and the count is kept', async () => {
    const { pilot, calls, counted, wait } = setup();
    assert.equal(await pilot.tick({ hwnd: 5 }, YT), 'Skipped an ad');
    assert.deepEqual(calls, [[5, 'ad']]);
    assert.deepEqual(counted, ['an ad']);
    wait(3000);
    assert.equal(await pilot.tick({ hwnd: 5 }, YT), null, 'not pressed again within six seconds');
    wait(4000);
    assert.equal((await pilot.tick({ hwnd: 5 }, YT)), 'Skipped an ad', 'the next ad, later');
});

test('looks only every few seconds, and nothing is asked when there was no button', async () => {
    const { pilot, calls, wait } = setup('');
    assert.equal(await pilot.tick({ hwnd: 5 }, YT), null);
    assert.equal(await pilot.tick({ hwnd: 5 }, YT), null);
    assert.equal(calls.length, 1, 'a second look straight after is skipped');
    wait(2600);
    await pilot.tick({ hwnd: 5 }, YT);
    assert.equal(calls.length, 2);
});

test('only the pages it has a chore for, only in a browser, and a streaming site gets "intro"', async () => {
    const { pilot, calls, wait } = setup();
    for (const title of ['YouTube - Google Chrome', 'Inbox - Gmail - Google Chrome', 'YouTube Studio - Google Chrome', 'main.js - Visual Studio Code', 'Notes about YouTube - Notepad', 'Prices - Amazon - Microsoft Edge']) {
        assert.equal(await pilot.tick({ hwnd: 9 }, title), null, title);
        wait(3000);
    }
    assert.equal(calls.length, 0, 'none of these is a video page');
    assert.equal(await pilot.tick(null, YT), null);
    assert.equal(await pilot.tick({ hwnd: 9 }, 'Stranger Things | Netflix - Microsoft Edge'), 'Skipped an intro');
    assert.deepEqual(calls, [[9, 'intro']]);
});

test('asked in words: "skip my yt ads" turns it on, "stop skipping ads" off; other lines are not about it', () => {
    const { skipAsk } = require('../lib/autopilot');
    assert.deepEqual(skipAsk('skip my yt ads'), { on: true, mode: 'ad' });
    assert.deepEqual(skipAsk('Skip YouTube ads for me'), { on: true, mode: 'ad' });
    assert.deepEqual(skipAsk('skip intros on netflix'), { on: true, mode: 'intro' });
    assert.deepEqual(skipAsk('stop skipping ads'), { on: false, mode: 'ad' });
    assert.deepEqual(skipAsk("don't skip ads"), { on: false, mode: 'ad' });
    for (const line of ['skip this song', 'add a to-do: skip breakfast', 'how do ads work', 'open youtube', '']) {
        assert.equal(skipAsk(line), null, line);
    }
});
