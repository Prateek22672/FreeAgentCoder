'use strict';

// Read-only checks on the real computer: the helpers work on this Windows, not only on fakes. Nothing is changed,
// stopped or opened: only plan() and read helpers run. Skipped off Windows, or with FYX_SKIP_LIVE=1.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const live = require('../lib/work/system/live');
const probes = require('../lib/work/system/probes');
const { recentWorkspaces, recentEditorFiles } = require('../lib/work/system/vscode');
const { recentFiles } = require('../lib/work/system/lnk');
const { gitState } = require('../lib/work/system/git');
const { walkSizes } = require('../lib/work/system/skills-fixes');
const skills = require('../lib/work/system');

const skip = process.platform !== 'win32' || process.env.FYX_SKIP_LIVE === '1' ? 'live checks run on Windows only' : false;
const refuse = () => {
    throw new Error('a live check tried to change something');
};
// Every change path is a trap: open, spawn, apply and clipboard writes throw.
const ctx = { fs, run: live.run, probe: live.probe, alive: live.alive, home: os.homedir(), now: Date.now, open: refuse, spawn: refuse, apply: refuse, clipboard: { writeText: refuse } };
const skill = (id) => skills.find((s) => s.id === id);

test('[live] processes and listening ports, both ways; PID 4 and services are never offered for stopping', { skip }, async () => {
    const pr = await probes.processes(ctx);
    assert.equal(pr.via, 'Win32_Process');
    assert.ok(pr.list.length > 20);
    assert.ok(pr.list.some((p) => p.pid === process.pid), 'this test runner is in the list');
    const viaNetstat = await probes.ports(ctx);
    const viaPs = await probes.ports(ctx, { order: ['powershell'] });
    assert.equal(viaNetstat.via, 'netstat');
    assert.ok(['Get-NetTCPConnection', undefined].includes(viaPs.via));
    assert.ok(viaNetstat.list.length > 0);
    const system = viaNetstat.list.find((l) => l.pid === 4);
    if (system) {
        const v = probes.stopVerdict(pr.list.find((p) => p.pid === 4), pr.list, ctx);
        assert.equal(v.ok, false);
    }
    for (const l of viaNetstat.list) {
        const p = pr.list.find((x) => x.pid === l.pid);
        if (p && p.sessionId === 0) {
            assert.equal(probes.stopVerdict(p, pr.list, ctx).ok, false, `${p.name} is a service`);
        }
    }
});

test('[live] VS Code’s recent folders and files, and Windows Recent shortcuts, read without changing them', { skip }, async () => {
    const vs = await recentWorkspaces(ctx, { limit: 5 });
    assert.ok(Array.isArray(vs.list));
    if (vs.list[0]) {
        const files = await recentEditorFiles(ctx, vs.list[0]);
        assert.ok(files.every((f) => f.toLowerCase().startsWith(vs.list[0].folder.toLowerCase())));
    }
    const recentDir = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Recent');
    const recent = await recentFiles(ctx, recentDir, { limit: 10 });
    assert.ok(recent.every((r) => /^[A-Za-z]:\\|^\\\\/.test(r.path)));
});

test('[live] this repository’s git state, without taking git’s lock', { skip }, async () => {
    const repo = path.resolve(__dirname, '..', '..', '..');
    const g = await gitState(ctx, repo);
    if (!g.repo) {
        return;
    }
    assert.ok(g.gitMissing || g.broken || typeof g.branch === 'string');
});

test('[live] plans only: dev servers, slow laptop, continue where I left off', { skip }, async () => {
    const dev = await skill('dev-servers').plan({ stop: false }, ctx);
    assert.equal(typeof dev.summary, 'string');
    assert.equal(dev.needsOk, false);
    const slow = await skill('slow-laptop').plan({}, ctx);
    assert.equal(typeof slow.summary, 'string');
    assert.ok(slow.details.some((d) => /Free memory/.test(d)));
    const cont = await skill('continue-where-i-left-off').plan({}, ctx);
    assert.equal(typeof cont.summary, 'string');
});

test('[live] the disk walk keeps to its time limit on the real profile', { skip }, async () => {
    const started = Date.now();
    const r = await walkSizes(ctx, os.homedir(), { maxMs: 1500 });
    assert.ok(Date.now() - started < 6000, 'stopped close to its limit');
    assert.ok(r.scanned > 0);
});
