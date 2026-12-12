'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { firstGood, quickPlan } = require('../lib/brain');

const ctx = { now: new Date(2026, 10, 4, 22, 40).getTime(), projects: [{ name: 'agentic', folder: 'C:/agentic' }], todos: [] };
const installed = (name) => ['spotify', 'chrome', 'vs code', 'file explorer'].includes(name.toLowerCase());
const plan = (line) => quickPlan(line, ctx, installed);
const kinds = (line) => plan(line)?.actions.map((a) => a.type);

test('what the words make clear is done with no model', () => {
    assert.deepEqual(kinds('hello'), []);
    assert.deepEqual(kinds('Thanks!'), []);
    assert.deepEqual(kinds('open spotify'), ['open_app']);
    assert.deepEqual(kinds('Open Spotify.'), ['open_app']);
    assert.deepEqual(kinds('open my downloads'), ['open_folder']);
    assert.deepEqual(kinds('open agentic'), ['open_project']);
    assert.deepEqual(kinds('add a to-do call Maya tomorrow 5pm'), ['add_todo']);
    // With no time it is asked about; with one it is set (12 Dec audit, finding 2).
    assert.deepEqual(kinds('remind me to pay the fee'), []);
    assert.deepEqual(kinds('remind me tomorrow at 5 to pay the fee'), ['remind']);
    assert.deepEqual(kinds('search for cheap flights to Goa'), ['web_search']);
});

test('the time and the date are answered from the clock', () => {
    assert.match(plan('what time is it?').reply, /^It's 10:40/);
    assert.match(plan("what's the date").reply, /November/);
});

test('more than one job goes to the model, which splits it', () => {
    assert.equal(plan('open spotify and remind me at 6 to stretch'), undefined);
    assert.equal(plan('add a to-do learn unit 3 of software testing and disaster'), undefined);
    assert.equal(plan('open chrome, then search for flights'), undefined);
});

test('anything that needs thought goes to the model', () => {
    for (const line of ['what is the capital of Peru?', 'learn unit 3 of software testing', 'open it', 'open that file', 'open the first one', 'open my new project', 'fix the login bug']) {
        assert.equal(plan(line), undefined, line);
    }
});

const after = (ms, value) => () => new Promise((resolve) => setTimeout(() => resolve(value), ms));
const never = (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped'))));

test('the first good answer wins, and one model saying nothing holds nobody up', async () => {
    const t = Date.now();
    assert.equal(await firstGood([never, after(10, 'second')], { stagger: 50, limit: 1000 }), 'second');
    assert.ok(Date.now() - t < 300);
});

test('a failure starts the next at once, without waiting for its turn', async () => {
    const t = Date.now();
    assert.equal(await firstGood([after(1, undefined), after(1, 'next')], { stagger: 5000, limit: 8000 }), 'next');
    assert.ok(Date.now() - t < 200);
});

test('a broken one counts as a failure', async () => {
    assert.equal(await firstGood([() => { throw new Error('no'); }, after(1, 'next')], { stagger: 5000, limit: 8000 }), 'next');
});

test('the others are stopped once one answers', async () => {
    let stopped = false;
    const slow = (signal) => new Promise((resolve) => signal.addEventListener('abort', () => { stopped = true; resolve(); }));
    await firstGood([slow, after(1, 'quick')], { stagger: 5, limit: 1000 });
    assert.equal(stopped, true);
});

test('nothing answering ends at the limit, and no models at all ends at once', async () => {
    const t = Date.now();
    assert.equal(await firstGood([never], { stagger: 10, limit: 60 }), undefined);
    assert.ok(Date.now() - t < 300);
    assert.equal(await firstGood([]), undefined);
});

test('a timer and the music, said outright, are done with no model (29 Nov: "2 min timer" got a made-up answer)', () => {
    const start = (line) => plan(line)?.actions[0];
    assert.deepEqual(start('2 min timer'), { type: 'timer', do: 'start', seconds: 120 });
    assert.deepEqual(start('set a timer for 2 minutes'), { type: 'timer', do: 'start', seconds: 120 });
    assert.deepEqual(start('Set a 10-minute timer.'), { type: 'timer', do: 'start', seconds: 600 });
    assert.deepEqual(start('timer 30 sec'), { type: 'timer', do: 'start', seconds: 30 });
    assert.deepEqual(start('twenty five minute timer'), { type: 'timer', do: 'start', seconds: 1500 });
    assert.deepEqual(start('set a timer for an hour'), { type: 'timer', do: 'start', seconds: 3600 });
    assert.match(plan('2 min timer').reply, /^2 min timer, started/);
    assert.deepEqual(kinds('4 hour timer'), []);
    assert.deepEqual(start('stop the timer'), { type: 'timer', do: 'stop' });
    assert.deepEqual(start('pause timer'), { type: 'timer', do: 'pause' });
    assert.deepEqual(start('pause the music'), { type: 'media', do: 'pause' });
    assert.deepEqual(start('next song'), { type: 'media', do: 'next' });
    // A song by name, or a timer with no length, is for the model.
    assert.equal(plan('play despacito'), undefined);
    assert.equal(plan('timer'), undefined);
    assert.equal(plan('2 min timer and open spotify'), undefined);
});

test('the volume, said outright, is set with no model, and mute is never a toggle (0.8.56)', () => {
    const first = (line) => plan(line)?.actions[0];
    assert.deepEqual(first('volume 40'), { type: 'volume', level: 40 });
    assert.deepEqual(first('set the volume to 75%'), { type: 'volume', level: 75 });
    assert.deepEqual(first('volume up'), { type: 'volume', step: 10 });
    assert.deepEqual(first('turn it down'), { type: 'volume', step: -10 });
    assert.deepEqual(first('a bit quieter'), { type: 'volume', step: -10 });
    assert.deepEqual(first('mute'), { type: 'volume', mute: true });
    assert.deepEqual(first('unmute the sound'), { type: 'volume', mute: false });
});

// 12 Dec 2026: a website opens in one ask, after projects and installed apps.
test('quickPlan opens a website, searches one, and still prefers an installed app of the same name', () => {
    const { quickPlan } = require('../lib/brain');
    const ctx = { now: Date.now(), projects: [] };
    const yt = quickPlan('open youtube', ctx, () => false);
    assert.deepEqual(yt.actions, [{ type: 'open_url', url: 'https://www.youtube.com/' }]);
    const found = quickPlan('play lofi on youtube', ctx, () => false);
    assert.match(found.actions[0].url, /youtube\.com\/results\?search_query=lofi$/);
    assert.match(found.reply, /Searching YouTube/);
    const app = quickPlan('open spotify', ctx, (name) => name === 'spotify');
    assert.equal(app.actions[0].type, 'open_app', 'an installed app comes first');
    assert.equal(quickPlan('open the login page', ctx, () => false), undefined);
    const { needsYes } = require('../lib/agent');
    assert.equal(needsYes(yt), false, 'typed, one site opens without asking');
});

test('a project opens by its whole name; an app or site of that name wins unless "project" is said (audit 7)', () => {
    const projects = ['app', 'chat', 'web', 'notes', 'pack-light'].map((name) => ({ name, folder: `C:/code/${name}` }));
    const c = { ...ctx, projects };
    const apps = (n) => ['whatsapp', 'spotify', 'sticky notes'].includes(n.toLowerCase());
    const what = (line) => quickPlan(line, c, apps)?.actions.map((a) => `${a.type}:${a.project ? a.project.name : a.name || a.url}`).join(' ');
    assert.equal(what('open whatsapp'), 'open_app:whatsapp');
    assert.equal(what('open chatgpt'), 'open_url:https://chatgpt.com/');
    assert.equal(what('open web whatsapp'), 'open_url:https://web.whatsapp.com/');
    assert.equal(what('open sticky notes'), 'open_app:sticky notes');
    assert.equal(what('open spotify app'), 'open_app:spotify');
    assert.equal(what('go to the website'), undefined);
    assert.equal(what('open pack light'), 'open_project:pack-light');
    assert.equal(what('open packlight repo'), 'open_project:pack-light');
    assert.equal(what('open the chat project'), 'open_project:chat');
});

test('12 Dec showcase: pomodoro, a list, a site search, mail from someone, two apps at once, all with no model', () => {
    const { toEnglish } = require('../lib/hinglish');
    const hindi = (line) => plan(toEnglish(line));
    assert.deepEqual(plan('set a 25 minute pomodoro').actions, [{ type: 'timer', do: 'start', seconds: 1500 }]);
    assert.deepEqual(plan('start a focus session for 45 minutes').actions, [{ type: 'timer', do: 'start', seconds: 2700 }]);
    assert.equal(plan('focus'), undefined);
    assert.deepEqual(plan('add buy milk to my list').actions, [{ type: 'add_todo', text: 'buy milk' }]);
    assert.notDeepEqual(kinds('add dark mode to my app'), ['add_todo']);
    assert.deepEqual(plan('search youtube for lo-fi beats').actions, [{ type: 'open_url', url: 'https://www.youtube.com/results?search_query=lo%20fi%20beats' }]);
    assert.deepEqual(plan('show me mails from my bank').actions, [{ type: 'find_mail', words: ['bank'] }]);
    assert.deepEqual(plan('open spotify and chrome').actions, [{ type: 'open_app', name: 'spotify' }, { type: 'open_app', name: 'chrome' }]);
    assert.deepEqual(kinds('open spotify and youtube'), ['open_app', 'open_url']);
    // One part Fyx does not know: the model reads it, not a guessed app called "nothinghere and spotify".
    assert.equal(plan('open nothinghere and spotify'), undefined);
    assert.deepEqual(hindi('volume 30 kar do').actions, [{ type: 'volume', level: 30 }]);
    assert.deepEqual(kinds(toEnglish('spotify chala do')), ['open_app']);
});
