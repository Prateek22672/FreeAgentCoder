'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePlan, offlinePlan, dueAt, messages, plainMailQuestion, wantsTheMailItself } = require('../lib/brain');
const { findApp } = require('../lib/apps');

const projects = [{ name: 'packlight', folder: 'C:\\Work\\packlight' }, { name: 'bakery-shop', folder: 'C:\\Work\\bakery-shop' }];

test("the model's plan is held to the actions Fyx has, and to real projects", () => {
    const plan = parsePlan(
        'Sure! {"reply":"Opening it.","actions":[{"type":"open_app","name":"File Explorer"},{"type":"run_shell","command":"rm -rf /"},{"type":"run_project","project":"PackLight"},{"type":"run_project","project":"secret-app"},{"type":"open_url","url":"javascript:alert(1)"},{"type":"remind","text":"call","minutes":30}]}',
        projects,
        'vscode',
    );
    assert.equal(plan.reply, 'Opening it.');
    assert.deepEqual(plan.actions.map((a) => a.type), ['open_app', 'run_project', 'remind']);
    assert.equal(plan.actions[1].project.folder, 'C:\\Work\\packlight');
    assert.equal(parsePlan('not json', projects), undefined);
    assert.deepEqual(parsePlan('{"reply":"Hi Maya!","actions":[]}', projects), { reply: 'Hi Maya!', actions: [] });
});

test('a reminder is due at the next time of day, or in so many minutes', () => {
    const now = new Date(2026, 9, 31, 16, 30).getTime();
    assert.equal(new Date(dueAt({ time: '17:00' }, now)).getHours(), 17);
    assert.equal(new Date(dueAt({ time: '09:00' }, now)).getDate(), 1);
    assert.equal(dueAt({ minutes: 30 }, now), now + 30 * 60 * 1000);
});

test('without a model: greetings are answered, apps opened, and nothing said is saved blindly as a to-do', () => {
    const card = { projects, fallback: 'todo' };
    assert.deepEqual(offlinePlan('hi', card).actions, []);
    assert.deepEqual(offlinePlan('Hey!', card).actions, []);
    assert.deepEqual(offlinePlan('Open file explorer.', card).actions, [{ type: 'open_app', name: 'file explorer' }]);
    assert.deepEqual(offlinePlan('open my downloads folder', card).actions, [{ type: 'open_folder', place: 'downloads' }]);
    assert.equal(offlinePlan('run packlight', card).actions[0].type, 'run_project');
    assert.equal(offlinePlan('open packlight', card).actions[0].type, 'open_project');
    // A reminder with no time is asked about, never saved as a to-do that says it was done (12 Dec audit, finding 2).
    const remind = offlinePlan('remind me to call the client', card);
    assert.deepEqual(remind.actions, []);
    assert.equal(remind.reply, 'When should I remind you to call the client?');
    assert.equal(offlinePlan('study software testing unit 3', card).actions[0].type, 'add_todo');
    assert.equal(offlinePlan('add dark mode to the dashboard', { projects, fallback: 'vscode', target: 'vscode' }).actions[0].type, 'vscode_task');
    // Chosen Desktop: offered as a button, never sent by itself.
    assert.equal(offlinePlan('add dark mode to the dashboard', { projects, fallback: 'vscode', target: 'desktop' }).actions[0].type, 'suggest_vscode');
});

test('the request reaches the model with the time, the projects and the to-dos', () => {
    const [system, user] = messages('open packlight', { now: Date.now(), projects, todos: [{ text: 'call the client' }], spoken: true });
    assert.match(system.content, /JSON only/);
    assert.match(user.content, /Projects: packlight, bakery-shop/);
    assert.match(user.content, /"call the client"/);
    assert.match(user.content, /The person said: "open packlight"/);
});

test('apps open by what people call them, never an uninstaller', () => {
    const start = [
        { Name: 'Google Chrome', AppID: 'Chrome' },
        { Name: 'Visual Studio Code', AppID: 'Microsoft.VisualStudioCode' },
        { Name: 'Uninstall Spotify', AppID: 'x-uninstall' },
        { Name: 'Spotify', AppID: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify' },
    ];
    assert.deepEqual(findApp('file explorer', start), { kind: 'command', value: 'explorer.exe', label: 'File Explorer' });
    assert.equal(findApp('Settings', start).kind, 'uri');
    assert.equal(findApp('chrome', start).value, 'Chrome');
    assert.equal(findApp('VS Code', start).value, 'Microsoft.VisualStudioCode');
    assert.equal(findApp('the spotify app', start).value, 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify');
    assert.equal(findApp('photoshop', start), undefined);
});

test('chosen Desktop, coding work from the model is offered, not sent; a request may hold several jobs', () => {
    const raw = JSON.stringify({ reply: 'ok', actions: [{ type: 'add_todo', text: 'Learn Unit 3 of Software Testing' }, { type: 'add_todo', text: 'Learn Unit 3 of Disaster Management' }, { type: 'vscode_task', text: 'add a login page', project: 'packlight' }, { type: 'run_project', project: 'packlight' }] });
    const plan = parsePlan(raw, projects, 'desktop');
    assert.deepEqual(plan.actions.map((a) => a.type), ['add_todo', 'add_todo', 'suggest_vscode', 'suggest_vscode']);
    assert.equal(plan.actions[2].project.name, 'packlight');
    assert.equal(parsePlan(raw, projects, 'vscode').actions[2].type, 'vscode_task');
});

test("keys shared from FreeAgentCoder open only with this computer's secret", () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const path = require('node:path');
    const { readSharedKeys, writeSharedKeys } = require('../lib/keys');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-keys-'));
    try {
        const keys = [{ provider: 'groq', label: 'Groq 1', last4: 'ab12', secret: 'gsk_secret' }];
        writeSharedKeys(dir, 'a'.repeat(64), keys);
        assert.ok(!fs.readFileSync(path.join(dir, 'keys.enc'), 'utf8').includes('gsk_secret'));
        assert.deepEqual(readSharedKeys(dir, 'a'.repeat(64)), keys);
        assert.deepEqual(readSharedKeys(dir, 'b'.repeat(64)), []);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('asking for a key opens the page to make one, with no key at all', () => {
    const ctx = { projects: [], target: 'desktop', fallback: 'todo' };
    for (const said of ['get a groq key', 'I need a free key', 'add my API key', 'open the groq key page']) {
        const plan = offlinePlan(said, ctx);
        assert.equal(plan.actions[0].type, 'open_url', said);
        assert.equal(plan.actions[0].url, 'https://console.groq.com/keys');
    }
    assert.notEqual(offlinePlan('call the landlord about the key', ctx).actions[0]?.type, 'open_url');
});

test('a plain question about the mail asks no model, and only "open" opens it', () => {
    for (const asked of ['any new mails today?', 'check my mail', 'do i have any mail', 'how many unread emails', 'important mails', 'read my mail']) {
        assert.equal(plainMailQuestion(asked), true, asked);
        assert.equal(wantsTheMailItself(asked), false, asked);
    }
    for (const asked of ['write a mail to maya', 'any mail from the college about fees', 'check my mail and remind me at 5', 'what is the password for the exam in my mail', 'add dark mode']) {
        assert.equal(plainMailQuestion(asked), false, asked);
    }
    for (const asked of ['open my mail', 'open gmail', 'show my inbox', 'show all my mails']) {
        assert.equal(wantsTheMailItself(asked), true, asked);
    }
});

test('mail and messages: read on request, written for the person to send, and only addresses they gave', () => {
    for (const line of ['read my mail', 'Check my email.', 'show me my inbox', 'any new emails?', 'open gmail']) {
        assert.deepEqual(offlinePlan(line, { projects: [], target: 'desktop' }).actions, [{ type: 'read_mail' }], line);
    }
    const write = offlinePlan('write an email to maya@example.com', { projects: [], target: 'desktop' });
    assert.deepEqual(write.actions, [{ type: 'compose_mail', to: 'maya@example.com', subject: '', body: '' }]);
    assert.equal(offlinePlan('send a whatsapp message', { projects: [], target: 'desktop' }).actions[0].type, 'compose_message');
    const chats = offlinePlan('read my whatsapp messages', { projects: [], target: 'desktop' });
    assert.deepEqual(chats.actions, []);
    assert.match(chats.reply, /can’t/);

    const plan = parsePlan('{"reply":"Here.","actions":[{"type":"compose_mail","to":"not an address&bcc=x@evil.com","subject":"Hi","body":"Hello"},{"type":"compose_message","to":"call Maya","body":"On my way"},{"type":"compose_message","to":"+91 98765 43210","body":"Hi"},{"type":"read_mail","folder":"all"},{"type":"send_mail","to":"x@evil.com"}]}', projects);
    assert.deepEqual(plan.actions, [
        { type: 'compose_mail', to: '', subject: 'Hi', body: 'Hello' },
        { type: 'compose_message', to: '', body: 'On my way' },
        { type: 'compose_message', to: '+91 98765 43210', body: 'Hi' },
        { type: 'read_mail' },
    ]);
});

test('asking for what is in a mail looks for it, by the words and the site given', () => {
    const plan = offlinePlan('the id and pass for writing this exam is inside the mail give them - https://www.mhtechin.com/assessment/v4/', { projects: [], target: 'desktop' });
    assert.equal(plan.actions[0].type, 'find_mail');
    assert.ok(plan.actions[0].words.includes('mhtechin'));
    assert.ok(plan.actions[0].words.includes('exam'));
    assert.deepEqual(parsePlan('{"reply":"Looking.","actions":[{"type":"find_mail","words":["exam",""]},{"type":"find_mail","words":[]}]}', projects).actions, [{ type: 'find_mail', words: ['exam'] }]);
});

test('what a mail says is never part of what goes to the model', () => {
    const sent = JSON.stringify(messages('read my mail', { now: Date.now(), projects: [], todos: [], target: 'desktop', mails: [{ subject: 'SECRET-SUBJECT' }] }));
    assert.ok(!sent.includes('SECRET-SUBJECT'));
});

test('the model may start the island timer and press the media keys, within bounds', () => {
    const { parsePlan } = require('../lib/brain');
    const plan = parsePlan('{"reply":"ok","actions":[{"type":"timer","do":"start","minutes":2},{"type":"timer","minutes":0.5},{"type":"timer","do":"stop"},{"type":"media","do":"next"},{"type":"media","do":"volume"},{"type":"timer","do":"start","minutes":999}]}');
    assert.deepEqual(plan.actions, [
        { type: 'timer', do: 'start', seconds: 120 },
        { type: 'timer', do: 'start', seconds: 30 },
        { type: 'timer', do: 'stop' },
        { type: 'media', do: 'next' },
    ]);
});
