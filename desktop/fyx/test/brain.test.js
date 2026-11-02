'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePlan, offlinePlan, dueAt, messages } = require('../lib/brain');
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
    assert.deepEqual(parsePlan('{"reply":"Hi Prateek!","actions":[]}', projects), { reply: 'Hi Prateek!', actions: [] });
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
    assert.deepEqual(offlinePlan('remind me to call the client', card).actions, [{ type: 'add_todo', text: 'call the client' }]);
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
