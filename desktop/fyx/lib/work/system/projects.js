'use strict';

/**
 * The person's projects and what is wrong with them, found without building anything.
 * Where projects come from, in order: `ctx.projects` (the folders FreeAgentCoder worked in, from main.js's
 * projectsList()), the folders VS Code used last (vscode.js), and one level inside each of `ctx.projectRoots`
 * (e.g. C:\My Projects). Only folders that look like code count: a package.json, a .git, a requirements.txt…
 */

const nodePath = require('path');
const { recentWorkspaces } = require('./vscode');
const { gitState } = require('./git');
const { exec, findNpm, findPython, firstLine } = require('./commands');

const MARKERS = ['package.json', '.git', 'requirements.txt', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'composer.json', 'Gemfile', 'pubspec.yaml', '.vscode'];
const LOCKS = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'npm-shrinkwrap.json'];

const exists = (ctx, p) => ctx.fs.access(p).then(() => true, () => false);
const mtime = (ctx, p) => ctx.fs.stat(p).then((s) => s.mtimeMs, () => undefined);

async function looksLikeProject(ctx, folder) {
    for (const m of MARKERS) {
        if (await exists(ctx, nodePath.join(folder, m))) {
            return true;
        }
    }
    return false;
}

/**
 * Projects, most recently used first: [{ name, folder, lastUsed?, source, storageId?, storageHome? }].
 * @param {{ limit?: number, includeVsCode?: boolean }} [opts]
 */
async function findProjects(ctx, { limit = 12, hint = '' } = {}) {
    const seen = new Map();
    const notes = [];
    const add = (p) => {
        if (!p || !p.folder) {
            return;
        }
        const key = nodePath.resolve(p.folder).toLowerCase();
        const had = seen.get(key);
        if (had) {
            had.lastUsed = Math.max(had.lastUsed || 0, p.lastUsed || 0) || undefined;
            had.storageId = had.storageId || p.storageId;
            had.storageHome = had.storageHome || p.storageHome;
            return;
        }
        seen.set(key, { name: p.name || nodePath.win32.basename(p.folder), folder: p.folder, lastUsed: p.lastUsed, source: p.source, storageId: p.storageId, storageHome: p.storageHome });
    };
    let given = [];
    try {
        given = typeof ctx.projects === 'function' ? await ctx.projects() : ctx.projects || [];
    } catch {
        given = [];
    }
    for (const p of given) {
        add({ ...p, source: 'fyx' });
    }
    if (ctx.vscode !== false) {
        const vs = await recentWorkspaces(ctx, { limit: 40 });
        notes.push(...vs.notes);
        if (!vs.installs.length) {
            notes.push('VS Code is not installed (or has never been opened) on this computer');
        }
        for (const w of vs.list) {
            add({ ...w, source: w.app });
        }
    }
    for (const root of ctx.projectRoots || []) {
        let names = [];
        try {
            names = await ctx.fs.readdir(root, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const d of names.filter((n) => n.isDirectory() && !n.name.startsWith('.') && n.name !== 'node_modules').slice(0, 200)) {
            const folder = nodePath.join(root, d.name);
            if (await looksLikeProject(ctx, folder)) {
                add({ folder, lastUsed: await mtime(ctx, folder), source: 'folder' });
            }
        }
    }
    // Only folders that are there and look like code. A named project is looked for among all of them, not only the
    // most recent few (VS Code may know hundreds, and FreeAgentCoder's projects carry no time).
    const out = [];
    const sorted = [...seen.values()].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));
    for (const p of hint ? pickProjects(sorted, hint) : sorted) {
        if (out.length >= limit) {
            break;
        }
        try {
            if ((await ctx.fs.stat(p.folder)).isDirectory() && (p.source === 'fyx' || (await looksLikeProject(ctx, p.folder)))) {
                out.push(p);
            }
        } catch {
            // Moved or deleted.
        }
    }
    return { list: out, notes };
}

/** Projects whose name fits a hint ("packlight", "bakery shop"); all of them when there is no hint. */
function pickProjects(list, hint) {
    if (!hint) {
        return list;
    }
    const h = hint.toLowerCase().replace(/[\s_-]+/g, '');
    const exact = list.filter((p) => p.name.toLowerCase().replace(/[\s_-]+/g, '') === h);
    if (exact.length) {
        return exact;
    }
    return list.filter((p) => p.name.toLowerCase().replace(/[\s_-]+/g, '').includes(h) || p.folder.toLowerCase().includes(hint.toLowerCase()));
}

/**
 * What is wrong in one project, read only, with the one fix each:
 *   [{ id, what, fix: { kind, label, needsOk, ... } }]
 * kinds: 'npm-install', 'python-venv', 'copy-env', 'aside-lock', 'say' (nothing Fyx can do itself).
 */
async function checkProject(ctx, folder, { git } = {}) {
    const problems = [];
    const has = (n) => exists(ctx, nodePath.join(folder, n));
    const pkg = nodePath.join(folder, 'package.json');
    if (await has('package.json')) {
        let pkgJson;
        try {
            pkgJson = JSON.parse(await ctx.fs.readFile(pkg, 'utf8'));
        } catch {
            problems.push({ id: 'bad-package-json', what: 'package.json is not valid JSON, so nothing can install', fix: { kind: 'say', label: 'Fix package.json (a missing comma or quote)', needsOk: false } });
        }
        const deps = pkgJson ? Object.keys({ ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) }).length : 0;
        const manager = (await has('pnpm-lock.yaml')) ? 'pnpm' : (await has('yarn.lock')) ? 'yarn' : (await has('bun.lockb')) ? 'bun' : 'npm';
        if (pkgJson && deps > 0 && !(await has('node_modules'))) {
            problems.push({ id: 'no-node-modules', what: `its packages are not installed (no node_modules, ${deps} needed)`, fix: installFix(manager, folder) });
        } else if (pkgJson && deps > 0) {
            const pkgTime = await mtime(ctx, pkg);
            const installed = await mtime(ctx, nodePath.join(folder, 'node_modules', '.package-lock.json'));
            if (pkgTime && installed && pkgTime > installed + 1000) {
                problems.push({ id: 'stale-node-modules', what: 'package.json changed after the last install, so packages may not match', fix: installFix(manager, folder) });
            }
        }
        for (const lock of LOCKS) {
            const lockTime = await mtime(ctx, nodePath.join(folder, lock));
            const pkgTime = await mtime(ctx, pkg);
            if (lockTime && pkgTime && pkgTime > lockTime + 1000) {
                problems.push({ id: 'old-lockfile', what: `${lock} is older than package.json (a package was added or changed without installing)`, fix: installFix(manager, folder) });
                break;
            }
        }
    }
    if (await has('requirements.txt')) {
        const venv = await findVenv(ctx, folder);
        if (!venv) {
            problems.push({ id: 'no-venv', what: 'its Python packages have no virtual environment (no .venv)', fix: { kind: 'python-venv', label: 'Make .venv and pip install -r requirements.txt', needsOk: true, folder } });
        }
    }
    if ((await has('.env.example')) && !(await has('.env'))) {
        problems.push({ id: 'no-env', what: '.env.example is there but .env is not, so its settings and keys are missing', fix: { kind: 'copy-env', label: 'Copy .env.example to .env (you fill in the values)', needsOk: true, folder } });
    }
    const g = git || (await gitState(ctx, folder));
    if (g.repo && g.broken) {
        problems.push({ id: 'broken-git', what: `its git repository is damaged: ${g.broken}`, fix: { kind: 'say', label: 'Fyx will not repair git by itself; a fresh clone next to it is safest', needsOk: false } });
    }
    if (g.lock && g.lock.age > 10 * 60_000 && !(await gitRunning(ctx))) {
        problems.push({ id: 'stale-index-lock', what: `git is blocked by an old .git\\index.lock (${Math.round(g.lock.age / 60_000)} min old, no git running)`, fix: { kind: 'aside-lock', label: 'Set the old index.lock aside', needsOk: true, path: g.lock.path } });
    }
    if (g.files && g.files.some((f) => f.kind === 'conflict')) {
        problems.push({ id: 'conflicts', what: `${g.files.filter((f) => f.kind === 'conflict').length} files have unfinished merge conflicts`, fix: { kind: 'say', label: 'Open them in VS Code and pick the changes to keep', needsOk: false } });
    }
    return { problems, git: g };
}

function installFix(manager, folder) {
    if (manager !== 'npm') {
        return { kind: 'say', label: `Run ${manager} install in this folder (it uses ${manager}; Fyx only runs npm itself)`, needsOk: false, folder };
    }
    return { kind: 'npm-install', label: 'npm install', needsOk: true, folder };
}

async function findVenv(ctx, folder) {
    for (const name of ['.venv', 'venv', 'env', '.env-py']) {
        if (await exists(ctx, nodePath.join(folder, name, 'pyvenv.cfg'))) {
            return nodePath.join(folder, name);
        }
    }
    return undefined;
}

/** Whether a git program is running now (then a lock is in use, not stale). */
async function gitRunning(ctx) {
    try {
        const { processes } = require('./probes');
        const pr = await processes(ctx);
        return (pr.list || []).some((p) => /^git(?:\.exe)?$/i.test(p.name));
    } catch {
        return false;
    }
}

const tail = (text, n = 6) => String(text || '').split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean).slice(-n);

/**
 * Carries out one fix the person approved. Returns { ok, text, lines? } said plainly; never throws.
 */
async function applyFix(ctx, fix) {
    if (fix.kind === 'npm-install') {
        const npm = await findNpm(ctx);
        if (!npm) {
            return { ok: false, text: 'npm is not installed on this computer (install Node.js from nodejs.org first)' };
        }
        const r = await exec(ctx, 'npm', [npm.cli, 'install', '--no-audit', '--no-fund'], { cwd: fix.folder, timeoutMs: ctx.installTimeoutMs || 10 * 60_000, npm });
        if (r.timedOut) {
            return { ok: false, text: 'npm install took longer than 10 minutes and was stopped; run it yourself to see why', lines: tail(r.stderr || r.stdout) };
        }
        if (r.code !== 0) {
            const why = /ERESOLVE/.test(r.stderr) ? 'two packages want different versions of the same thing (ERESOLVE)' : /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network/i.test(r.stderr) ? 'it could not reach the npm registry (internet?)' : /EPERM|EBUSY/.test(r.stderr) ? 'a file was locked (close VS Code or the dev server and try again)' : firstLine(r.stderr.split(/\r?\n/).filter((l) => /ERR!/.test(l)).join('\n')) || `it ended with code ${r.code}`;
            return { ok: false, text: `npm install failed: ${why}`, lines: tail(r.stderr || r.stdout) };
        }
        const added = /added (\d+) packages?/.exec(r.stdout);
        return { ok: true, text: added ? `Installed: ${added[1]} packages added` : 'npm install finished', lines: tail(r.stdout, 3) };
    }
    if (fix.kind === 'python-venv') {
        const py = await findPython(ctx);
        if (!py) {
            return { ok: false, text: 'Python is not installed on this computer (the Microsoft Store shortcut does not count)' };
        }
        const launcher = /\\py\.exe$/i.test(py);
        const made = await exec(ctx, 'python', launcher ? ['-3', '-m', 'venv', '.venv'] : ['-m', 'venv', '.venv'], { cwd: fix.folder, python: py, timeoutMs: 3 * 60_000 });
        if (made.code !== 0) {
            return { ok: false, text: `Making .venv failed: ${firstLine(made.stderr) || `code ${made.code}`}`, lines: tail(made.stderr) };
        }
        const venvPy = nodePath.join(fix.folder, '.venv', 'Scripts', 'python.exe');
        const r = await exec(ctx, 'python', ['-m', 'pip', 'install', '-r', 'requirements.txt'], { cwd: fix.folder, python: venvPy, timeoutMs: ctx.installTimeoutMs || 10 * 60_000 });
        if (r.timedOut) {
            return { ok: false, text: 'pip install took longer than 10 minutes and was stopped', lines: tail(r.stderr || r.stdout) };
        }
        if (r.code !== 0) {
            return { ok: false, text: `pip install failed: ${firstLine(r.stderr.split(/\r?\n/).filter((l) => /ERROR/.test(l)).join('\n')) || `code ${r.code}`}`, lines: tail(r.stderr || r.stdout) };
        }
        return { ok: true, text: 'Made .venv and installed requirements.txt into it', lines: tail(r.stdout, 2) };
    }
    if (fix.kind === 'copy-env') {
        const run = await ctx.apply([{ op: 'copy', from: nodePath.join(fix.folder, '.env.example'), to: nodePath.join(fix.folder, '.env') }]);
        return run.failed.length ? { ok: false, text: `Could not copy .env.example: ${run.failed[0].error}` } : { ok: true, text: 'Made .env from .env.example; fill in your own values', undo: run.undo };
    }
    if (fix.kind === 'aside-lock') {
        const run = await ctx.apply([{ op: 'aside', from: fix.path }]);
        return run.failed.length ? { ok: false, text: `Could not move index.lock: ${run.failed[0].error}` } : { ok: true, text: 'Set the old index.lock aside; git works again', undo: run.undo };
    }
    return { ok: false, text: fix.label };
}

module.exports = { findProjects, pickProjects, checkProject, applyFix, findVenv, looksLikeProject, MARKERS };
