'use strict';

// Your day (routines, end of day, new folders) and small breakdowns (disk full, slow laptop, an app that won't open,
// failed downloads). Titles start with [condition] so REPORT.md can count passes per condition.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFileSync } = require('node:child_process');
const live = require('../lib/work/system/live');
const { applyChanges } = require('../lib/work/changes');
const { fakeMachine, fakeClock } = require('../lib/work/system/fakes');
const { walkSizes } = require('../lib/work/system/skills-fixes');
const { safeName } = require('../lib/work/system/skills-day');
const skills = require('../lib/work/system');

const skill = (id) => skills.find((s) => s.id === id);

async function sandbox() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fyx-day-'));
    const setAside = path.join(root, 'Set aside');
    const dirs = { documents: path.join(root, 'Documents'), downloads: path.join(root, 'Downloads'), desktop: path.join(root, 'Desktop') };
    for (const d of Object.values(dirs)) {
        await fs.mkdir(d, { recursive: true });
    }
    const ctx = { fs, root, home: root, dirs, setAside, vscode: false, now: Date.now, apply: (c) => applyChanges(c, { fs, setAside, now: Date.now }) };
    return { root, ctx };
}

// --- routines ---------------------------------------------------------------------------------------------------

test('[routine] "save … as my morning routine" reads apps, links, folders, projects and dev servers; saved only after OK', async () => {
    const { root, ctx } = await sandbox();
    const pack = path.join(root, 'packlight');
    await fs.mkdir(pack);
    await fs.writeFile(path.join(pack, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    const saved = [];
    const rctx = { ...ctx, projects: [{ name: 'packlight', folder: pack }], routines: { list: async () => saved, save: async (r) => saved.push(r) }, startApps: [{ Name: 'Google Chrome', AppID: 'Chrome' }, { Name: 'Notion', AppID: 'Notion' }, { Name: 'Visual Studio Code', AppID: 'Code' }] };
    const s = skill('prepare-my-workspace');
    const text = 'save chrome, vs code, Notion, packlight project, packlight dev server, C:\\Users\\me\\नोट्स folder, https://mail.google.com and sheets.new as my morning routine';
    const m = s.match(text);
    assert.equal(m.params.mode, 'save');
    const plan = await s.plan(m.params, rctx);
    assert.equal(plan.summary, 'Save your morning routine');
    assert.deepEqual(plan.routine.apps, ['Google Chrome', 'Visual Studio Code', 'Notion']);
    assert.deepEqual(plan.routine.projects, ['packlight']);
    assert.deepEqual(plan.routine.devServers, ['packlight']);
    assert.deepEqual(plan.routine.urls, ['https://mail.google.com', 'https://sheets.new']);
    assert.equal(plan.routine.folders.length, 1);
    assert.equal(plan.needsOk, true);
    assert.equal(saved.length, 0, 'nothing saved before OK');
    const r = await s.run(plan, rctx);
    assert.equal(r.ok, true);
    assert.equal(saved[0].name, 'morning');
    // Nothing listed: it asks instead of saving an empty routine.
    const empty = await s.plan(s.match('save this as my work routine').params, rctx);
    assert.match(empty.summary, /Tell me what goes in it/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[routine] "start my day" opens the morning routine; its dev server waits for OK; missing parts are said', async () => {
    const { root, ctx } = await sandbox();
    const pack = path.join(root, 'pack light');
    await fs.mkdir(pack);
    await fs.writeFile(path.join(pack, 'package.json'), JSON.stringify({ scripts: { start: 'node server.js' } }));
    const nodeDir = path.join(root, 'nodejs');
    await fs.mkdir(path.join(nodeDir, 'node_modules', 'npm', 'bin'), { recursive: true });
    await fs.writeFile(path.join(nodeDir, 'node.exe'), '');
    await fs.writeFile(path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), '');
    const routines = [
        { name: 'evening', apps: ['Spotify'] },
        { name: 'morning', apps: ['Google Chrome'], folders: [ctx.dirs.documents, path.join(root, 'gone')], urls: ['https://mail.google.com', 'javascript:alert(1)'], projects: ['pack light', 'nope'], devServers: ['pack light'] },
    ];
    const opened = [];
    const spawned = [];
    const clock = fakeClock(new Date(2026, 11, 9, 8, 15).getTime());
    const rctx = { ...ctx, now: clock.now, env: { PATH: nodeDir }, projects: [{ name: 'pack light', folder: pack }], routines: { list: async () => routines }, open: async (t) => (opened.push(t), t.name === 'Google Chrome' ? { ok: true } : { ok: true }), spawn: (f, a, o) => (spawned.push([path.basename(f), a.slice(1), o.cwd]), { pid: 1, stop() {} }) };
    const s = skill('prepare-my-workspace');
    const m = s.match('start my day');
    assert.equal(m.params.mode, 'start');
    const plan = await s.plan(m.params, rctx);
    assert.match(plan.summary, /^Open your morning routine: Google Chrome, Documents, https:\/\/mail\.google\.com, pack light, pack light dev server/);
    assert.equal(plan.needsOk, true);
    assert.ok(plan.details.includes(`Folder not found: ${path.join(root, 'gone')}`));
    assert.ok(plan.details.includes('Not a web address: javascript:alert(1)'));
    assert.ok(plan.details.includes('Project not found: nope'));
    const r = await s.run(plan, rctx);
    assert.equal(r.ok, true);
    assert.deepEqual(opened.map((o) => o.kind), ['app', 'folder', 'url', 'vscode']);
    assert.deepEqual(spawned, [['node.exe', ['run', 'start'], pack]]);
    const none = await s.plan({ mode: 'start' }, { ...ctx, routines: { list: async () => [] } });
    assert.match(none.summary, /no routine saved yet/);
    await fs.rm(root, { recursive: true, force: true });
});

// --- new folders ------------------------------------------------------------------------------------------------

test('[new-folders] templates by kind; unicode and spaced names; reserved names refused; existing folders only filled in; undo', async () => {
    const { root, ctx } = await sandbox();
    const s = skill('new-project-folders');
    const cases = [
        ['make folders for a new project called Bakery site', 'software', 'Bakery site'],
        ['create folders for my job application at Infosys', 'job', 'Infosys'],
        ['set up a folder structure for client Acme Corp', 'client', ''],
        ['new course folders for Physics 101', 'study', 'Physics 101'],
        ['folders for the wedding called Riya & Arjun शादी', 'event', 'Riya & Arjun शादी'],
    ];
    for (const [text, kind, name] of cases) {
        const m = s.match(text);
        assert.ok(m, text);
        assert.equal(m.params.kind, kind, text);
        if (name) {
            assert.equal(m.params.name, name, text);
        }
    }
    const plan = await s.plan({ kind: 'event', name: 'Riya & Arjun शादी', where: 'desktop' }, ctx);
    assert.equal(plan.changes.length, 6);
    assert.equal(plan.needsOk, true);
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, true);
    const made = await fs.readdir(path.join(ctx.dirs.desktop, 'Riya & Arjun शादी'));
    assert.equal(made.length, 5);
    // Already there: only what is missing.
    await fs.rm(path.join(ctx.dirs.desktop, 'Riya & Arjun शादी', 'Photos'), { recursive: true });
    await fs.writeFile(path.join(ctx.dirs.desktop, 'Riya & Arjun शादी', 'Plans and checklists', 'keep.txt'), 'mine');
    const again = await s.plan({ kind: 'event', name: 'Riya & Arjun शादी', where: 'desktop' }, ctx);
    assert.match(again.summary, /Add 1 folders? to/);
    // Undo of the first run removes only empty folders it made: the one with the person's file stays.
    const back = await applyChanges(r.undo, { fs, setAside: ctx.setAside, now: Date.now });
    assert.equal(back.failed.length, 0);
    assert.equal(await fs.readFile(path.join(ctx.dirs.desktop, 'Riya & Arjun शादी', 'Plans and checklists', 'keep.txt'), 'utf8'), 'mine');
    assert.equal(safeName('CON'), '');
    assert.equal(safeName('a<b>c:d?.'), 'a b c d');
    const reserved = await s.plan({ kind: 'general', name: 'NUL' }, ctx);
    assert.match(reserved.summary, /What should the new folder be called/);
    await fs.rm(root, { recursive: true, force: true });
});

// --- end of day ---------------------------------------------------------------------------------------------------

test('[end-of-day] commits and files changed today, to-dos done and left, and work not committed', { skip: (() => { try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return false; } catch { return 'git missing'; } })() }, async () => {
    const { root, ctx } = await sandbox();
    const dir = path.join(root, 'shop ☕');
    const G = ['-c', 'user.name=Maya', '-c', 'user.email=m@e', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];
    execFileSync('git', [...G, 'init', '-q', dir]);
    await fs.writeFile(path.join(dir, 'a.js'), '1');
    execFileSync('git', [...G, 'add', '.'], { cwd: dir });
    execFileSync('git', [...G, 'commit', '-q', '-m', 'Cart total fixed'], { cwd: dir });
    await fs.writeFile(path.join(dir, 'b.js'), '2');
    const plain = path.join(root, 'notes');
    await fs.mkdir(plain);
    await fs.writeFile(path.join(plain, 'today.md'), 'x');
    await fs.writeFile(path.join(plain, 'package.json'), '{}');
    await fs.writeFile(path.join(plain, 'old.md'), 'x');
    await fs.utimes(path.join(plain, 'old.md'), new Date(2020, 0, 1), new Date(2020, 0, 1));
    const todos = [{ text: 'Call the bank', done: true, doneAt: Date.now() }, { text: 'Old one', done: true, doneAt: Date.now() - 3 * 86_400_000 }, { text: 'Send invoice', done: false }];
    const s = skill('end-of-day');
    assert.ok(s.match('wrap up my day'));
    assert.ok(s.match('aaj kya kiya'));
    const plan = await s.plan({}, { ...ctx, run: live.run, projects: [{ name: 'shop', folder: dir }, { name: 'notes', folder: plain }], todos: async () => todos });
    assert.match(plan.summary, /^Today: 1 commit, 4 files changed in 2 projects, 1 to-do done, 1 left$/);
    assert.match(plan.output.text, /shop: 1 commit, 2 files changed, 1 not committed/);
    assert.match(plan.output.text, /Cart total fixed/);
    assert.match(plan.output.text, /✓ Call the bank/);
    assert.match(plan.output.text, /○ Send invoice/);
    assert.match(plan.output.text, /Before you stop: shop has work not committed/);
    assert.equal(plan.needsOk, false);
    await fs.rm(root, { recursive: true, force: true });
});

// --- failed downloads -------------------------------------------------------------------------------------------

test('[downloads] unfinished downloads are set aside after OK; one still downloading is left alone; nothing deleted', async () => {
    const { root, ctx } = await sandbox();
    const dl = ctx.dirs.downloads;
    const old = new Date(Date.now() - 2 * 86_400_000);
    for (const n of ['Unconfirmed 123456.crdownload', 'movie ☕.mkv.part', 'setup.exe.partial', 'report.pdf']) {
        await fs.writeFile(path.join(dl, n), 'x'.repeat(100));
        await fs.utimes(path.join(dl, n), old, old);
    }
    await fs.mkdir(path.join(dl, 'sub'));
    await fs.writeFile(path.join(dl, 'sub', 'big.zip.crdownload'), 'x');
    await fs.utimes(path.join(dl, 'sub', 'big.zip.crdownload'), old, old);
    await fs.writeFile(path.join(dl, 'going.iso.crdownload'), 'x');
    const s = skill('failed-downloads');
    const plan = await s.plan({}, ctx);
    assert.match(plan.summary, /Set aside 4 failed downloads/);
    assert.ok(plan.details.some((d) => /still downloading: 1/.test(d)));
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, true);
    assert.deepEqual((await fs.readdir(dl)).sort(), ['going.iso.crdownload', 'report.pdf', 'sub']);
    const aside = await fs.readdir(ctx.setAside);
    assert.equal((await fs.readdir(path.join(ctx.setAside, aside[0]))).length, 4);
    const clean = await s.plan({}, { ...ctx, dirs: { downloads: path.join(root, 'empty') } });
    assert.match(clean.summary, /No failed downloads/);
    await fs.rm(root, { recursive: true, force: true });
});

// --- disk full ----------------------------------------------------------------------------------------------------

test('[huge-tree] the disk walk stops at its time limit, says the sizes are a minimum, and never follows links', async () => {
    let t = 0;
    let readdirs = 0;
    const entry = (name, kind) => ({ name, isDirectory: () => kind === 'dir', isFile: () => kind === 'file', isSymbolicLink: () => kind === 'link' });
    const fakeFs = {
        readdir: async (dir) => {
            readdirs++;
            t += 5;
            if (dir === 'C:\\Users\\me') {
                return [entry('Videos', 'dir'), entry('OneDrive', 'link'), entry('AppData', 'dir')];
            }
            return [entry('more', 'dir'), entry('more2', 'dir'), entry('clip.mp4', 'file'), entry('loop', 'link')];
        },
        lstat: async (p) => ({ size: /clip\.mp4$/.test(p) ? 600 * 1024 * 1024 : 10, mtimeMs: 0, isSymbolicLink: () => false, isFile: () => true }),
    };
    const r = await walkSizes({ fs: fakeFs, now: () => t }, 'C:\\Users\\me', { maxMs: 2000 });
    assert.equal(r.partial, true);
    assert.ok(readdirs < 2000, `stopped after ${readdirs} folders`);
    assert.ok(!(r.folders.get('OneDrive') > 0), 'the OneDrive link is not followed');
    assert.ok(r.folders.get('Videos') > 600 * 1024 * 1024);
    assert.ok(r.files[0].size === 600 * 1024 * 1024);
});

test('[disk-full] biggest folders, regrowable caches named, Storage Sense offered; moving only what the person picks', async () => {
    const { root, ctx } = await sandbox();
    const home = path.join(root, 'me');
    const local = path.join(home, 'AppData', 'Local');
    await fs.mkdir(path.join(home, 'Videos', 'Trips'), { recursive: true });
    await fs.writeFile(path.join(home, 'Videos', 'Trips', 'goa.mp4'), Buffer.alloc(3 * 1024 * 1024));
    await fs.mkdir(path.join(local, 'npm-cache', '_cacache'), { recursive: true });
    await fs.writeFile(path.join(local, 'npm-cache', '_cacache', 'blob'), Buffer.alloc(2 * 1024 * 1024));
    await fs.mkdir(path.join(home, 'Downloads'), { recursive: true });
    await fs.writeFile(path.join(home, 'Downloads', 'VSCodeSetup.exe'), Buffer.alloc(1024 * 1024));
    const opened = [];
    const D = path.join(root, 'D-drive');
    await fs.mkdir(D);
    const dctx = {
        ...ctx,
        home,
        dirs: { downloads: path.join(home, 'Downloads') },
        env: { LOCALAPPDATA: local, APPDATA: path.join(home, 'AppData', 'Roaming'), TEMP: path.join(local, 'Temp') },
        driveLetters: [],
        cacheMinBytes: 256 * 1024,
        fs: { ...fs, statfs: async () => ({ bavail: 10, bsize: 1024 ** 3 / 1, blocks: 500 }) },
        open: async (t) => (opened.push(t), { ok: true }),
    };
    const s = skill('disk-full');
    assert.ok(s.match('C drive bhar gaya'));
    assert.ok(s.match('laptop mein jagah nahi hai'));
    const plan = await s.plan({}, dctx);
    assert.match(plan.summary, /has 10\.0 GB free\. Open Windows' Storage Sense/);
    assert.equal(plan.output.rows[0][0], 'Videos\\Trips');
    assert.ok(plan.caches.some((c) => c.label === 'npm cache'));
    assert.ok(plan.caches.some((c) => /installers in Downloads/.test(c.label)));
    // The yes opens Storage Sense; nothing is deleted by Fyx.
    assert.equal(plan.needsOk, true);
    assert.deepEqual(plan.changes, []);
    assert.deepEqual(plan.offers[0].target, { kind: 'uri', uri: 'ms-settings:storagesense' });
    const r = await s.run(plan, dctx);
    assert.equal(r.ok, true);
    assert.equal(opened[0].uri, 'ms-settings:storagesense');
    // Moving: only to a drive with room that the plan named, only items the plan listed.
    const withDrive = { ...plan, offers: [...plan.offers, { kind: 'move', drives: [{ drive: `${path.parse(D).root}`, free: 1e12 }], items: [{ path: path.join(home, 'Videos', 'Trips'), size: 3 }] }] };
    const bad = await s.run({ ...withDrive, picked: [path.join(home, 'Documents', 'secret')], moveTo: D }, dctx);
    assert.equal(bad.ok, false);
    const moved = await s.run({ ...withDrive, picked: [path.join(home, 'Videos', 'Trips')], moveTo: D }, dctx);
    assert.equal(moved.ok, true, moved.summary);
    await fs.access(path.join(D, 'Moved by Fyx', 'Videos', 'Trips', 'goa.mp4'));
    await fs.rm(root, { recursive: true, force: true });
});

// --- slow laptop ----------------------------------------------------------------------------------------------------

test('[slow] CPU sampled twice, memory grouped by app, nearly full memory and many startup apps explained plainly', async () => {
    const procs = [
        ...Array.from({ length: 30 }, (_, i) => ({ pid: 100 + i, name: 'chrome.exe', memory: 150 * 1024 ** 2, cpu: i === 0 ? 0.2 : 0 })),
        { pid: 300, name: 'MsMpEng.exe', sessionId: 0, memory: 200 * 1024 ** 2, cpu: 0.05, denied: true },
        { pid: 400, name: 'Teams.exe', memory: 600 * 1024 ** 2, cpu: 3.2 },
    ];
    const machine = fakeMachine({ procs, startup: 14 });
    const ctx = { fs: { statfs: async () => ({ bavail: 5, bsize: 1024 ** 3, blocks: 256 }) }, run: machine.run, home: 'C:\\Users\\me', os: { cpus: () => new Array(4), totalmem: () => 8 * 1024 ** 3, freemem: () => 0.6 * 1024 ** 3 } };
    const s = skill('slow-laptop');
    for (const t of ['my laptop is slow', 'laptop slow ho gaya', 'pc hang ho raha hai', 'computer is lagging', "what's eating my RAM", 'laptp bohot slwo hai']) {
        assert.ok(s.match(t), t);
    }
    const plan = await s.plan({}, ctx);
    assert.match(plan.summary, /^Teams is using 80% of the processor/);
    assert.ok(plan.details.some((d) => /Memory is nearly full: .*chrome alone uses 4\.4 GB across 30 windows and tabs/.test(d)));
    assert.ok(plan.details.some((d) => /C: is nearly full/.test(d)));
    assert.ok(plan.details.some((d) => /14 apps start with Windows/.test(d)));
    // The yes goes where the leading cause is fixed: Task Manager, to close Teams.
    assert.deepEqual(plan.open, { kind: 'app', name: 'task manager' });
    assert.equal(plan.needsOk, true);
    assert.equal(plan.output.rows[0][0], 'chrome');
});

test('[slow] the owner\'s laptop (12 Dec): memory 85% used with Chrome the heaviest leads, not the 15 startup apps', async () => {
    const procs = [
        ...Array.from({ length: 40 }, (_, i) => ({ pid: 100 + i, name: 'chrome.exe', memory: 150 * 1024 ** 2, cpu: 0 })),
        { pid: 400, name: 'Code.exe', memory: 3 * 1024 ** 3, cpu: 0.1 },
    ];
    const machine = fakeMachine({ procs, startup: 15 });
    const ctx = { fs: { statfs: async () => ({ bavail: 182, bsize: 1024 ** 3, blocks: 475 }) }, run: machine.run, home: 'C:\\Users\\me', os: { cpus: () => new Array(8), totalmem: () => 15.7 * 1024 ** 3, freemem: () => 2.4 * 1024 ** 3 } };
    const plan = await skill('slow-laptop').plan({}, ctx);
    assert.match(plan.summary, /^Memory is nearly full: 85% used/);
    assert.match(plan.summary, /chrome alone uses 5\.9 GB across 40 windows and tabs/);
    assert.ok(plan.details.some((d) => /15 apps start with Windows/.test(d)), 'startup apps are still told, after');
    assert.ok(!plan.details.some((d) => /C: is nearly full/.test(d)), 'a drive with 182 GB free is not a cause');
    assert.deepEqual(plan.open, { kind: 'app', name: 'task manager' });
    assert.equal(plan.details.at(-1), 'Yes opens Task Manager, where you can close it');
});

test('[missing-cmdlet] slow laptop without Get-Process: memory from the process list, and it says the processor was not measured', async () => {
    const machine = fakeMachine({ procs: [{ pid: 1, name: 'chrome.exe', memory: 1024 ** 3 }], broken: { cmdlets: ['Get-Process'] } });
    const ctx = { fs: { statfs: async () => ({ bavail: 100, bsize: 1024 ** 3, blocks: 256 }) }, run: machine.run, home: 'C:\\Users\\me', os: { cpus: () => [1], totalmem: () => 16 * 1024 ** 3, freemem: () => 8 * 1024 ** 3 } };
    const plan = await skill('slow-laptop').plan({}, ctx);
    assert.ok(plan.details.includes('I could not measure the processor this time, only memory'));
    assert.match(plan.summary, /Memory has room/);
});

// --- app not opening ---------------------------------------------------------------------------------------------

test('[app] a frozen Excel: restart offered, stopped and started again from its own program after OK', async () => {
    const machine = fakeMachine({ procs: [{ pid: 2000, name: 'EXCEL.EXE', exe: 'C:\\Office\\EXCEL.EXE', commandLine: 'EXCEL.EXE', window: 1234, title: 'Budget ☕.xlsx - Excel', responding: false }] });
    const opened = [];
    const ctx = { fs, run: machine.run, pid: 7000, open: async (t) => (opened.push(t), { ok: true }), wait: async () => undefined };
    const s = skill('app-not-opening');
    const m = s.match('excel hang ho gaya');
    assert.equal(m.params.app, 'excel');
    const plan = await s.plan(m.params, ctx);
    assert.match(plan.summary, /excel is not responding \("Budget ☕\.xlsx - Excel"\)\. Restart it\?/);
    assert.equal(plan.needsOk, true);
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, true);
    assert.deepEqual(opened, [{ kind: 'exe', path: 'C:\\Office\\EXCEL.EXE' }]);
    assert.ok(!machine.procs.some((p) => p.pid === 2000));
});

test('[app] not running → offer to open; running in the background → restart; File Explorer and other accounts refused', async () => {
    const machine = fakeMachine({
        procs: [
            { pid: 10, name: 'explorer.exe', exe: 'C:\\Windows\\explorer.exe', window: 1, responding: false },
            { pid: 11, name: 'Teams.exe', exe: 'C:\\T\\Teams.exe', window: 0 },
            { pid: 12, name: 'Teams.exe', exe: 'C:\\T\\Teams.exe', window: 0 },
            { pid: 13, name: 'Zoom.exe', sessionId: 3, exe: 'C:\\Z\\Zoom.exe', window: 5 },
        ],
    });
    const ctx = { fs, run: machine.run, pid: 7000, sessionId: 1 };
    const s = skill('app-not-opening');
    const chrome = await s.plan(s.match('chrome is not opening').params, ctx);
    assert.match(chrome.summary, /chrome isn't running\. Open it\?/);
    assert.deepEqual(chrome.open, { kind: 'app', name: 'chrome' });
    const teams = await s.plan(s.match('teams khul nahi raha').params, ctx);
    assert.match(teams.summary, /running in the background with no window/);
    assert.deepEqual(teams.changes[0].pids, [11, 12]);
    const explorer = await s.plan(s.match('file explorer is frozen').params, ctx);
    assert.equal(explorer.needsOk, false);
    assert.match(explorer.details[0], /part of Windows/);
    const zoom = await s.plan({ app: 'zoom' }, ctx);
    assert.match(zoom.details[0], /another person/);
    for (const t of ['my laptop is frozen', 'dev server not starting', 'download is stuck']) {
        assert.equal(s.match(t), null, t);
    }
});
