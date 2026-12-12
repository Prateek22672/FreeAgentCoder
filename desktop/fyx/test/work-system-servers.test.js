'use strict';

// Processes, ports, dev servers, "port 3000 is busy" and the keeper, on a pretend Windows (lib/work/system/fakes.js).
// Titles start with [condition] so REPORT.md can count passes per condition.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { fakeMachine, fakeClock } = require('../lib/work/system/fakes');
const probes = require('../lib/work/system/probes');
const { exec, psArgs } = require('../lib/work/system/commands');
const { createKeeper } = require('../lib/work/system/keeper');
const skills = require('../lib/work/system');

const skill = (id) => skills.find((s) => s.id === id);
const FYX_PID = 7000;

/** A desk with Fyx, VS Code, two dev servers (one orphaned and old), Windows and another user's program. */
async function desk(extra = {}) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fyx-srv-'));
    const shop = path.join(root, 'My Projects', 'bakery shop ☕');
    const api = path.join(root, 'api');
    await fs.mkdir(path.join(shop, 'node_modules', 'vite', 'bin'), { recursive: true });
    await fs.mkdir(api, { recursive: true });
    const clock = fakeClock();
    const t = clock.now();
    const machine = fakeMachine({
        procs: [
            { pid: 4, name: 'System', sessionId: 0, denied: true },
            { pid: 900, name: 'svchost.exe', sessionId: 0, denied: true },
            { pid: FYX_PID, name: 'Fyx.exe', exe: 'C:\\Program Files\\Fyx\\Fyx.exe', commandLine: '"C:\\Program Files\\Fyx\\Fyx.exe"' },
            { pid: 3100, ppid: 3000, name: 'cmd.exe', commandLine: 'cmd.exe /d /s /c "vite"' },
            { pid: 3000, name: 'Code.exe', exe: 'C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe' },
            { pid: 5173, ppid: 3100, name: 'node.exe', exe: 'C:\\Program Files\\nodejs\\node.exe', commandLine: `"C:\\Program Files\\nodejs\\node.exe" "${shop}\\node_modules\\vite\\bin\\vite.js"`, started: t - 20 * 60_000 },
            { pid: 8000, ppid: 1, name: 'python.exe', exe: 'C:\\Python312\\python.exe', commandLine: `C:\\Python312\\python.exe ${api}\\manage.py runserver 8000`, started: t - 30 * 3_600_000 },
            { pid: 9000, name: 'node.exe', sessionId: 2, commandLine: null, exe: null, denied: true },
            { pid: 9100, name: 'postgres.exe', exe: 'C:\\PG\\postgres.exe', commandLine: 'postgres -D data' },
            ...(extra.procs || []),
        ],
        listeners: [
            { port: 445, pid: 4 },
            { port: 135, pid: 900 },
            { port: 5173, pid: 5173, address: '::1' },
            { port: 5173, pid: 5173, address: '127.0.0.1' },
            { port: 8000, pid: 8000 },
            { port: 3000, pid: 9000 },
            { port: 5432, pid: 9100 },
            ...(extra.listeners || []),
        ],
        broken: extra.broken,
        listenWord: extra.listenWord,
    });
    const ctx = { fs, run: machine.run, pid: FYX_PID, now: clock.now, wait: clock.wait, vscode: false };
    return { root, shop, api, machine, ctx, clock };
}

test('[allow-list] only the fixed commands run: commits, pushes, process trees, PID 4 and free-form PowerShell are refused', async () => {
    const calls = [];
    const ctx = { run: async (f, a) => (calls.push([f, a]), { code: 0, stdout: '', stderr: '' }), fs };
    for (const [id, args] of [
        ['git', ['-C', 'x', 'commit', '-m', 'hi']],
        ['git', ['-C', 'x', 'push']],
        ['git', ['-C', 'x', 'checkout', '.']],
        ['git', ['-C', 'x', 'log', '--output=C:\\evil.txt']],
        ['git', ['-c', 'core.sshCommand=evil', '-C', 'x', 'status']],
        ['taskkill', ['/PID', '4', '/F']],
        ['taskkill', ['/PID', '1234', '/T', '/F']],
        ['taskkill', ['/IM', 'node.exe', '/F']],
        ['powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Remove-Item C:\\ -Recurse']],
        ['powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from('Stop-Computer', 'utf16le').toString('base64')]],
        ['cmd', ['/c', 'del', '*']],
        ['npm', ['C:\\x\\npm-cli.js', 'publish']],
        ['python', ['-c', 'import os']],
    ]) {
        const r = await exec(ctx, id, args);
        assert.equal(r.refused, true, `${id} ${args.join(' ')} should be refused`);
    }
    assert.equal(calls.length, 0);
    assert.equal((await exec(ctx, 'git', ['-c', 'core.quotepath=false', '--no-optional-locks', '-C', 'C:\\a b', 'status', '--porcelain=v2'])).refused, undefined);
    assert.equal((await exec(ctx, 'powershell', psArgs('processes'))).refused, undefined);
    assert.equal(calls.length, 2);
});

test('[netstat] listeners from netstat in any language, IPv4 and IPv6 rows merged, connections ignored', async () => {
    const { ctx, root } = await desk({ listenWord: 'ABHÖREN' });
    const r = await probes.ports(ctx);
    assert.equal(r.via, 'netstat');
    assert.deepEqual(r.list.map((l) => [l.port, l.pid]), [[135, 900], [445, 4], [3000, 9000], [5173, 5173], [5432, 9100], [8000, 8000]]);
    assert.deepEqual(r.list.find((l) => l.port === 5173).addresses.sort(), ['127.0.0.1', '::1']);
    await fs.rm(root, { recursive: true, force: true });
});

test('[missing-cmdlet] Get-NetTCPConnection missing: ports fall back to netstat; netstat missing: to the cmdlet; both: said plainly', async () => {
    const a = await desk({ broken: { cmdlets: ['Get-NetTCPConnection'] } });
    const viaPs = await probes.ports(a.ctx, { order: ['powershell', 'netstat'] });
    assert.equal(viaPs.via, 'netstat');
    assert.equal(viaPs.list.length, 6);
    const b = await desk({ broken: { netstat: true } });
    const viaNet = await probes.ports(b.ctx);
    assert.equal(viaNet.via, 'Get-NetTCPConnection');
    assert.equal(viaNet.list.length, 6);
    const c = await desk({ broken: { netstat: true, cmdlets: ['Get-NetTCPConnection'] } });
    const none = await probes.ports(c.ctx);
    assert.deepEqual(none.list, []);
    assert.match(none.error, /couldn't see which ports.*netstat: not available.*not on this Windows/);
    for (const x of [a, b, c]) {
        await fs.rm(x.root, { recursive: true, force: true });
    }
});

test('[missing-cmdlet] Get-CimInstance missing: processes come from tasklist (no command lines), and that is said', async () => {
    const { ctx, root } = await desk({ broken: { cmdlets: ['Get-CimInstance'] } });
    const r = await probes.processes(ctx);
    assert.equal(r.via, 'tasklist');
    assert.match(r.note, /folders are unknown/);
    const node = r.list.find((p) => p.pid === 5173);
    assert.equal(node.name, 'node.exe');
    assert.equal(node.commandLine, null);
    const nothing = await probes.processes({ fs, run: async () => ({ code: -1, error: 'ENOENT', stdout: '', stderr: '' }) });
    assert.match(nothing.error, /couldn't list running programs/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[system-pid] PID 4, services, Windows parts, other sessions, hidden details and Fyx itself are never offered for stopping', async () => {
    const { ctx, root } = await desk();
    const list = (await probes.processes(ctx)).list;
    const why = (pid) => probes.stopVerdict(list.find((p) => p.pid === pid), list, ctx);
    assert.match(why(4).why, /Windows itself/);
    assert.match(why(900).why, /part of Windows/);
    assert.match(why(9000).why, /another person/);
    assert.match(why(FYX_PID).why, /Fyx itself/);
    assert.equal(why(5173).ok, true);
    assert.equal(why(8000).ok, true);
    assert.match(probes.stopVerdict(undefined, list, ctx).why, /not running/);
    assert.match(probes.stopVerdict({ pid: 50, name: 'lsass.exe', sessionId: 1 }, list, ctx).why, /part of Windows/);
    assert.match(probes.stopVerdict({ pid: 51, name: 'tool.exe', sessionId: 1, denied: true }, list, ctx).why, /would not show me/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[cmdline] command lines split like Windows does; project folders found under node_modules, .venv and scripts', () => {
    assert.deepEqual(probes.splitCommandLine('"C:\\Program Files\\nodejs\\node.exe" "C:\\a b\\vite.js" --port 5173'), ['C:\\Program Files\\nodejs\\node.exe', 'C:\\a b\\vite.js', '--port', '5173']);
    assert.deepEqual(probes.splitCommandLine('a\\\\"b c" "d\\"e" f\\g'), ['a\\b c', 'd"e', 'f\\g']);
    assert.deepEqual(probes.splitCommandLine(''), []);
    assert.equal(probes.folderOf({ commandLine: '"C:\\Program Files\\nodejs\\node.exe" "D:\\Work\\café shop\\node_modules\\next\\dist\\bin\\next" dev' }), 'D:\\Work\\café shop');
    assert.equal(probes.folderOf({ exe: 'C:\\site\\.venv\\Scripts\\python.exe', commandLine: 'python -m uvicorn app:app' }), 'C:\\site');
    assert.equal(probes.folderOf({ commandLine: 'node C:\\srv\\api\\server.js' }), 'C:\\srv\\api');
    assert.equal(probes.folderOf({ commandLine: '"C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\http-server\\bin\\http-server"' }), undefined);
    assert.equal(probes.folderOf({ commandLine: 'node server.js' }), undefined);
});

test('[dev-servers] lists node and python dev servers with folders; marks the orphaned day-old one stale', async () => {
    const { ctx, root, shop, api } = await desk();
    const p = await skill('dev-servers').plan({ stop: false }, ctx);
    assert.match(p.summary, /2 dev servers running: vite 5173, django 8000/);
    assert.equal(p.needsOk, false);
    const rows = p.output.rows;
    assert.deepEqual(rows.map((r) => [r[0], r[1], r[2]]), [['5173', 'vite', shop], ['8000', 'django', api]]);
    assert.match(rows[1][5], /terminal that started it is closed.*running since/);
    assert.equal(rows[0][5], '');
    // Postgres on 5432 is not a dev server; the other user's node on 3000 is not listed as one (its details are hidden).
    assert.ok(!rows.some((r) => r[0] === '5432' || r[0] === '3000'));
    await fs.rm(root, { recursive: true, force: true });
});

test('[dev-servers] "stop stale dev servers": only picked ones stop, checked again first; nothing picked stops nothing', async () => {
    const { ctx, root, machine } = await desk();
    const s = skill('dev-servers');
    const plan = await s.plan({ stop: true }, ctx);
    assert.equal(plan.needsOk, true);
    assert.deepEqual(plan.choose.options.map((o) => [o.id, o.picked]), [['5173', false], ['8000', true]]);
    assert.match(plan.summary, /^Stop 1 stale dev server: django on port 8000/);
    // Picked nothing from the list: nothing stops.
    const none = await s.run({ ...plan, picked: [] }, ctx);
    assert.equal(none.ok, false);
    assert.equal(machine.calls.filter((c) => /taskkill/i.test(c.file)).length, 0);
    // A plain yes stops exactly the ticked (stale) one the plan named; the fresh vite keeps running.
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.done, 1);
    assert.ok(machine.procs.some((p) => p.pid === 5173));
    assert.ok(!machine.procs.some((p) => p.pid === 8000));
    // Run again with the same plan: it is already gone, nothing else is touched.
    const again = await s.run({ ...plan, picked: ['8000'] }, ctx);
    assert.match(again.output.text, /already stopped/);
    // Two fresh servers and none stale: Fyx asks which, it does not guess.
    const fresh = await desk();
    fresh.machine.procs.find((p) => p.pid === 8000).ppid = 3000;
    fresh.machine.procs.find((p) => p.pid === 8000).started = fresh.clock.now() - 60_000;
    const ask = await s.plan({ stop: true }, fresh.ctx);
    assert.equal(ask.needsOk, false);
    assert.match(ask.summary, /none looks stale\. Which one\?/);
    await fs.rm(fresh.root, { recursive: true, force: true });
    await fs.rm(root, { recursive: true, force: true });
});

test('[router] through lib/work/index.js: routed by words, planned, and run only on yes', async () => {
    const { createWork } = require('../lib/work');
    const { ctx, root, machine } = await desk();
    const work = createWork({ ctx: { ...ctx, log: () => undefined } });
    assert.ok(work.list().some((s) => s.id === 'port-busy'));
    const asked = await work.route('port 5173 is busy');
    assert.equal(asked.id, 'port-busy');
    assert.ok(asked.confirm);
    assert.equal(machine.calls.filter((c) => /taskkill/i.test(c.file)).length, 0, 'nothing stopped before the yes');
    const no = await work.answer(asked.confirm, false);
    assert.equal(no.reply, 'Okay, I left it.');
    const again = await work.route('port 5173 is busy');
    const yes = await work.answer(again.confirm, true);
    assert.equal(yes.reply, 'Port 5173 is free now');
    await fs.rm(root, { recursive: true, force: true });
});

test('[port-busy] port 5173 held by my vite: offered, stopped after OK, and the port is checked free', async () => {
    const { ctx, root, machine } = await desk();
    const s = skill('port-busy');
    const m = s.match('EADDRINUSE: address already in use :::5173');
    assert.equal(m.params.port, 5173);
    const plan = await s.plan(m.params, ctx);
    assert.equal(plan.needsOk, true);
    assert.match(plan.summary, /Port 5173 is used by node\.exe \(PID 5173\) from .*bakery shop/);
    assert.ok(plan.details.some((d) => /use port 5174/.test(d)));
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.summary, 'Port 5173 is free now');
    assert.ok(!machine.listeners.some((l) => l.port === 5173));
    await fs.rm(root, { recursive: true, force: true });
});

test('[system-pid] port 445 held by System (PID 4) and 135 by a service: refused, with a free port suggested', async () => {
    const { ctx, root, machine } = await desk();
    const s = skill('port-busy');
    for (const port of [445, 135]) {
        const plan = await s.plan({ port }, ctx);
        assert.equal(plan.needsOk, false);
        assert.deepEqual(plan.changes, []);
        assert.match(plan.summary, /I won't stop it/);
        assert.ok(plan.details.some((d) => /free: start your app on that/.test(d)));
    }
    assert.equal(machine.calls.filter((c) => /taskkill/i.test(c.file)).length, 0);
    await fs.rm(root, { recursive: true, force: true });
});

test('[access-denied] port 3000 held by another user’s hidden node: refused; a protected process that refuses taskkill is reported', async () => {
    const { ctx, root } = await desk({ procs: [{ pid: 6000, name: 'node.exe', exe: 'C:\\n\\node.exe', commandLine: 'node C:\\x\\srv.js', protected: true }], listeners: [{ port: 4000, pid: 6000 }] });
    const s = skill('port-busy');
    const p3000 = await s.plan({ port: 3000 }, ctx);
    assert.equal(p3000.needsOk, false);
    assert.match(p3000.details[0], /another person/);
    const p4000 = await s.plan({ port: 4000 }, ctx);
    assert.equal(p4000.needsOk, true);
    const r = await s.run(p4000, ctx);
    assert.equal(r.ok, false);
    assert.match(r.summary, /still in use: Windows did not allow it/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[port-busy] nobody on the port, a different program took it before OK, and odd phrasings', async () => {
    const { ctx, root, machine } = await desk();
    const s = skill('port-busy');
    const free = await s.plan({ port: 3999 }, ctx);
    assert.match(free.summary, /Nothing is using port 3999/);
    const plan = await s.plan({ port: 8000 }, ctx);
    // Between the plan and the OK, the server restarted under a new program.
    machine.procs.find((p) => p.pid === 8000).name = 'other.exe';
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, false);
    assert.match(r.output.text, /different program holds it/);
    for (const [text, port] of [['port 3000 is busy', 3000], ['who is using port 8080?', 8080], ['kill whatever is on 3000', 3000], ['prot 5173 already in use hai', 5173], ['Error: listen EADDRINUSE: address already in use 127.0.0.1:4200', 4200]]) {
        const m = s.match(text);
        assert.ok(m && m.score >= 0.6, text);
        assert.equal(m.params.port, port, text);
    }
    assert.equal(s.match('my laptop has 8 GB ram'), null);
    await fs.rm(root, { recursive: true, force: true });
});

// --- the keeper -------------------------------------------------------------------------------------------------

/** A pretend spawn: each start runs `script(n)`, which says how that run ends. */
function fakeSpawn(script) {
    const starts = [];
    const spawn = (file, args, { cwd, onLine, onExit }) => {
        const n = starts.length + 1;
        starts.push({ file, args, cwd });
        const plan = script(n);
        if (plan.throws) {
            throw new Error(plan.throws);
        }
        for (const l of plan.lines || []) {
            onLine(l);
        }
        if (plan.exit !== undefined) {
            if (plan.sync) {
                onExit({ code: plan.exit });
            } else {
                setImmediate(() => onExit({ code: plan.exit }));
            }
        }
        return { pid: 100 + n, stop: () => undefined };
    };
    return { spawn, starts };
}

test('[crash] a server that crashes is restarted with the same command and folder, at most 3 times in 10 minutes, then left off', async () => {
    const clock = fakeClock();
    const { spawn, starts } = fakeSpawn(() => ({ lines: ['VITE ready', 'Error: Cannot find module ./routes'], exit: 1 }));
    const events = [];
    const k = createKeeper({ name: 'vite', file: 'C:\\node.exe', args: ['vite.js'], cwd: 'C:\\My Projects\\café shop', port: 5173 }, { spawn, probe: async () => ({ ok: false }), now: clock.now, wait: clock.wait, report: (e) => events.push(e) });
    k.start();
    const end = await k.done;
    assert.equal(end.status, 'gave-up');
    assert.equal(starts.length, 4);
    assert.ok(starts.every((s) => s.cwd === 'C:\\My Projects\\café shop' && s.args[0] === 'vite.js'));
    assert.deepEqual(events.map((e) => e.kind).filter((k2) => k2 !== 'slow'), ['started', 'restarting', 'restarting', 'restarting', 'gave-up']);
    assert.match(events.find((e) => e.kind === 'restarting').text, /stopped with code 1: "Error: Cannot find module \.\/routes"\. Starting it again \(1 of 3\)/);
    const gave = events.find((e) => e.kind === 'gave-up');
    assert.match(gave.text, /stopped 4 times in 10 minutes, so I left it off/);
    assert.deepEqual(gave.lines, ['VITE ready', 'Error: Cannot find module ./routes']);
});

test('[crash] crashes spread over more than 10 minutes keep being restarted; the port is checked after each start', async () => {
    const clock = fakeClock();
    let runs = 0;
    const { spawn, starts } = fakeSpawn(() => {
        runs++;
        return runs <= 5 ? { exit: 1, lines: [`run ${runs}`] } : {};
    });
    const probes2 = [];
    const events = [];
    const ctx = {
        spawn,
        now: clock.now,
        wait: async (ms) => clock.advance(ms + 6 * 60_000), // every backoff also lets 6 minutes pass
        probe: async (url) => (probes2.push(url), { ok: true, status: 200 }),
        report: (e) => events.push(e),
    };
    const k = createKeeper({ name: 'api', file: 'python.exe', args: ['manage.py', 'runserver'], cwd: 'C:\\api', port: 8000 }, ctx);
    k.start();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(starts.length, 6);
    assert.equal(k.state().status, 'running');
    assert.ok(probes2.length >= 1 && probes2.every((u) => u === 'http://127.0.0.1:8000/'));
    assert.ok(events.some((e) => e.kind === 'up'));
    k.stop({ server: true });
    assert.equal((await k.done).status, 'stopped');
});

test('[instant-exit] a command that exits at once (or cannot start) gives up after 3 tries and says so', async () => {
    const clock = fakeClock();
    const { spawn, starts } = fakeSpawn(() => ({ exit: 0, sync: true }));
    const events = [];
    const k = createKeeper({ name: 'dev', file: 'node.exe', args: ['x.js'], cwd: 'C:\\p' }, { spawn, now: clock.now, wait: clock.wait, report: (e) => events.push(e) });
    k.start();
    assert.equal((await k.done).status, 'gave-up');
    assert.equal(starts.length, 4);
    assert.match(events.at(-1).text, /ended by itself again/);
    const bad = fakeSpawn(() => ({ throws: 'spawn node.exe ENOENT' }));
    const ev2 = [];
    const k2 = createKeeper({ name: 'dev', file: 'node.exe', args: [], cwd: 'C:\\p' }, { spawn: bad.spawn, now: clock.now, wait: clock.wait, report: (e) => ev2.push(e) });
    k2.start();
    assert.equal((await k2.done).status, 'gave-up');
    assert.match(ev2.find((e) => e.kind === 'restarting').text, /could not start: spawn node\.exe ENOENT/);
});

test('[crash] adopting a running server: watched by PID; when it dies it is started again; without its command it is only reported', async () => {
    const clock = fakeClock();
    let alive = 2;
    const { spawn, starts } = fakeSpawn(() => ({}));
    const k = createKeeper({ name: 'vite', pid: 5173, file: 'node.exe', args: ['vite.js'], cwd: 'C:\\shop' }, { spawn, now: clock.now, wait: clock.wait, alive: () => alive-- > 0 });
    k.start();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(starts.length, 1);
    assert.equal(k.state().restarts, 1);
    k.stop();
    let up = 1;
    const ev = [];
    const watchOnly = createKeeper({ name: 'tool', pid: 42 }, { spawn, now: clock.now, wait: clock.wait, alive: () => up-- > 0, report: (e) => ev.push(e) });
    watchOnly.start();
    assert.equal((await watchOnly.done).status, 'gave-up');
    assert.match(ev[0].text, /if it stops I'll tell you/);
    assert.match(ev.at(-1).text, /don't know the command to start it again/);
});

test('[keep-running] the skill: watches the running vite with its own command; nothing running starts npm run dev', async () => {
    const { ctx, root, shop } = await desk();
    const s = skill('keep-dev-server-running');
    const plan = await s.plan({ project: 'bakery' }, ctx);
    assert.equal(plan.needsOk, true);
    assert.equal(plan.keeper.pid, 5173);
    assert.equal(plan.keeper.cwd, shop);
    assert.equal(plan.keeper.file, 'C:\\Program Files\\nodejs\\node.exe');
    // No server for "packlight": its package.json dev script is started under the keeper.
    const pack = path.join(root, 'packlight');
    await fs.mkdir(pack);
    await fs.writeFile(path.join(pack, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    const nodeDir = path.join(root, 'nodejs');
    await fs.mkdir(path.join(nodeDir, 'node_modules', 'npm', 'bin'), { recursive: true });
    await fs.writeFile(path.join(nodeDir, 'node.exe'), '');
    await fs.writeFile(path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), '');
    const ctx2 = { ...ctx, projects: [{ name: 'packlight', folder: pack }], env: { PATH: nodeDir } };
    const p2 = await s.plan({ project: 'packlight' }, ctx2);
    assert.match(p2.summary, /Start packlight's dev server \(npm run dev\)/);
    assert.deepEqual(p2.keeper.args.slice(1), ['run', 'dev']);
    const started = [];
    const r = await s.run(p2, { ...ctx2, spawn: (f, a, o) => (started.push([f, a, o.cwd]), { pid: 1, stop() {} }) });
    assert.equal(r.ok, true);
    assert.equal(started[0][2], pack);
    r.keeper.stop();
    await fs.rm(root, { recursive: true, force: true });
});
