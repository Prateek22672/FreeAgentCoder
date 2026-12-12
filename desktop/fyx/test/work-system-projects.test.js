'use strict';

// Projects: git state on real repositories made here (normal, detached HEAD, no commits, damaged, locked), project
// health and its fixes, installing what is missing, a commit message, a handover, and "continue where I left off".
// Titles start with [condition] so REPORT.md can count passes per condition.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFileSync } = require('node:child_process');
const live = require('../lib/work/system/live');
const { gitState, diffStats } = require('../lib/work/system/git');
const { applyChanges } = require('../lib/work/changes');
const { suggestMessage, parseSince, findTodos } = require('../lib/work/system/skills-projects');
const skills = require('../lib/work/system');

const skill = (id) => skills.find((s) => s.id === id);

let hasGit = true;
try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
} catch {
    hasGit = false;
}
const needGit = { skip: !hasGit && 'git is not installed' };

const G = ['-c', 'user.name=Maya Tester', '-c', 'user.email=maya@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=main'];
const git = (cwd, ...args) => execFileSync('git', [...G, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

async function sandbox() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fyx-proj-'));
    const setAside = path.join(root, 'Set aside');
    const ctx = {
        fs,
        run: live.run,
        vscode: false,
        setAside,
        now: Date.now,
        dirs: { documents: path.join(root, 'Documents') },
        apply: (changes) => applyChanges(changes, { fs, setAside, now: Date.now }),
    };
    return { root, ctx };
}

/** A repository with two commits and some work in progress, in a folder with spaces and non-Latin letters. */
async function shopRepo(root) {
    const dir = path.join(root, 'My Projects', 'bakery shop ☕ दुकान');
    await fs.mkdir(path.join(dir, 'src', 'cart'), { recursive: true });
    await fs.mkdir(path.join(dir, 'tests'), { recursive: true });
    git(root, 'init', '-q', dir);
    await fs.writeFile(path.join(dir, 'README.md'), '# Shop\n');
    await fs.writeFile(path.join(dir, 'src', 'cart', 'total.js'), 'module.exports = (a) => a;\n// TODO: coupons\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'Start the shop');
    await fs.writeFile(path.join(dir, 'src', 'cart', 'total.js'), 'module.exports = (a, c) => a - c;\n// FIXME: rounding of paise\n');
    git(dir, 'commit', '-q', '-am', 'Apply coupons to the total');
    // Work in progress: one change, one new file with three lines, one new test.
    await fs.writeFile(path.join(dir, 'src', 'cart', 'total.js'), 'module.exports = (a, c) => Math.max(0, a - c);\n// FIXME: rounding of paise\n');
    await fs.writeFile(path.join(dir, 'src', 'cart', 'tax.js'), 'a\nb\nc\n');
    await fs.writeFile(path.join(dir, 'tests', 'tax.test.js'), 'test\n');
    await fs.writeFile(path.join(dir, 'café ☕.md'), 'notes\n');
    return dir;
}

test('[git] state, changes and lines in a repo whose path has spaces and unicode', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = await shopRepo(root);
    const g = await gitState(ctx, dir);
    assert.equal(g.repo, true);
    assert.equal(g.branch, 'main');
    assert.equal(g.detached, false);
    assert.equal(g.last.subject, 'Apply coupons to the total');
    assert.deepEqual(g.files.map((f) => [f.path, f.kind]).sort(), [['café ☕.md', 'new'], ['src/cart/tax.js', 'new'], ['src/cart/total.js', 'changed'], ['tests/', 'new']].sort());
    const d = await diffStats(ctx, dir, g);
    const byPath = Object.fromEntries(d.files.map((f) => [f.path, [f.added, f.removed]]));
    assert.deepEqual(byPath['src/cart/total.js'], [1, 1]);
    assert.deepEqual(byPath['src/cart/tax.js'], [3, 0]);
    assert.deepEqual(byPath['café ☕.md'], [1, 0]);
    // Reading never takes git's lock.
    await assert.rejects(fs.access(path.join(dir, '.git', 'index.lock')));
    await fs.rm(root, { recursive: true, force: true });
});

test('[git-detached] a detached HEAD is said plainly, and git-prep warns before committing', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = await shopRepo(root);
    git(dir, 'stash', '-q', '-u');
    git(dir, 'checkout', '-q', 'HEAD~1');
    await fs.writeFile(path.join(dir, 'README.md'), '# Shop\nmore\n');
    const g = await gitState(ctx, dir);
    assert.equal(g.detached, true);
    assert.equal(g.branch, '');
    const plan = await skill('git-prep').plan({}, { ...ctx, projects: [{ name: 'shop', folder: dir }] });
    assert.match(plan.summary, /1 file changed \(\+1 -0\) on a detached HEAD/);
    assert.match(plan.details[0], /not on a branch \(detached HEAD\)/);
    const cont = await skill('continue-where-i-left-off').plan({}, { ...ctx, projects: [{ name: 'shop', folder: dir }], hasVsCode: true });
    assert.ok(cont.details.some((l) => /detached HEAD/.test(l)));
    await fs.rm(root, { recursive: true, force: true });
});

test('[git-empty] a repository with no commits: staged and new files counted, first commit noted', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = path.join(root, 'fresh');
    git(root, 'init', '-q', dir);
    await fs.writeFile(path.join(dir, 'index.html'), '<h1>hi</h1>\n<p>x</p>\n');
    await fs.writeFile(path.join(dir, 'app.js'), 'x\n');
    git(dir, 'add', 'index.html');
    const g = await gitState(ctx, dir);
    assert.equal(g.noCommits, true);
    assert.equal(g.last, undefined);
    const plan = await skill('git-prep').plan({}, { ...ctx, projects: [{ name: 'fresh', folder: dir }] });
    assert.match(plan.summary, /2 files changed \(\+3 -0\)/);
    assert.ok(plan.details.includes('This would be the first commit'));
    assert.match(plan.message, /^Add index\.html and app\.js|^Add top-level files/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[git-broken] a .git file pointing nowhere and a damaged HEAD are reported, never repaired', needGit, async () => {
    const { root, ctx } = await sandbox();
    const a = path.join(root, 'worktree');
    await fs.mkdir(a);
    await fs.writeFile(path.join(a, '.git'), 'gitdir: ../gone/.git/worktrees/a\n');
    await fs.writeFile(path.join(a, 'package.json'), '{}');
    const ga = await gitState(ctx, a);
    assert.match(ga.broken, /points to .* which is not there/);
    const b = await shopRepo(root);
    await fs.writeFile(path.join(b, '.git', 'HEAD'), 'garbage\n');
    const gb = await gitState(ctx, b);
    assert.ok(gb.broken, 'damaged HEAD is reported');
    const health = await skill('project-health').plan({}, { ...ctx, projects: [{ name: 'worktree', folder: a }, { name: 'shop', folder: b }] });
    assert.ok(health.details.filter((d) => /git repository is damaged/.test(d)).length === 2);
    assert.ok(!health.changes.some((c) => c.problem === 'broken-git'), 'no automatic git repair');
    await fs.rm(root, { recursive: true, force: true });
});

test('[git-missing] git not installed: projects still open; git-prep says why it cannot help', async () => {
    const { root, ctx } = await sandbox();
    const dir = path.join(root, 'proj');
    await fs.mkdir(path.join(dir, '.git'), { recursive: true });
    await fs.writeFile(path.join(dir, 'index.js'), 'x');
    const noGit = { ...ctx, run: async () => ({ code: -1, stdout: '', stderr: 'spawn git ENOENT', error: 'ENOENT' }), projects: [{ name: 'proj', folder: dir }], hasVsCode: false };
    const g = await gitState(noGit, dir);
    assert.equal(g.gitMissing, true);
    const p = await skill('git-prep').plan({}, noGit);
    assert.match(p.summary, /git is not installed/);
    const c = await skill('continue-where-i-left-off').plan({}, noGit);
    assert.equal(c.summary, "Open proj's folder");
    assert.deepEqual(c.open, { kind: 'folder', path: dir });
    assert.ok(c.details.some((l) => /VS Code isn't installed/.test(l)));
    await fs.rm(root, { recursive: true, force: true });
});

test('[health] packages not installed, an old lockfile, .env.example alone and a stale index.lock; fixes after OK, with undo', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = await shopRepo(root);
    await fs.writeFile(path.join(dir, 'package-lock.json'), '{}');
    await fs.utimes(path.join(dir, 'package-lock.json'), new Date(2026, 10, 1), new Date(2026, 10, 1));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { vite: '^6' } }));
    await fs.writeFile(path.join(dir, '.env.example'), 'API_KEY=\n');
    const lock = path.join(dir, '.git', 'index.lock');
    await fs.writeFile(lock, '');
    await fs.utimes(lock, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000));
    const npmCalls = [];
    const nodeDir = path.join(root, 'nodejs');
    await fs.mkdir(path.join(nodeDir, 'node_modules', 'npm', 'bin'), { recursive: true });
    await fs.writeFile(path.join(nodeDir, 'node.exe'), '');
    await fs.writeFile(path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), '');
    const hctx = {
        ...ctx,
        env: { PATH: nodeDir },
        projects: [{ name: 'shop', folder: dir }],
        processes: async () => [],
        run: async (file, args, opts) => (/node\.exe$/.test(file) ? (npmCalls.push([args.slice(1), opts.cwd]), { code: 0, stdout: 'added 31 packages in 4s', stderr: '' }) : live.run(file, args, opts)),
    };
    const s = skill('project-health');
    const plan = await s.plan({}, hctx);
    const ids = plan.output.rows.map((r) => r[1]);
    assert.ok(ids.some((x) => /packages are not installed/.test(x)));
    assert.ok(ids.some((x) => /package-lock\.json is older than package\.json/.test(x)));
    assert.ok(ids.some((x) => /\.env\.example is there but \.env is not/.test(x)));
    assert.ok(ids.some((x) => /old \.git\\index\.lock/.test(x)));
    assert.equal(plan.needsOk, true);
    const r = await s.run(plan, hctx);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(npmCalls.length, 1, 'one npm install for the folder, not one per problem');
    assert.deepEqual(npmCalls[0], [['install', '--no-audit', '--no-fund'], dir]);
    assert.equal(await fs.readFile(path.join(dir, '.env'), 'utf8'), 'API_KEY=\n');
    await assert.rejects(fs.access(lock));
    // Undo: .env is set aside (not deleted) and the lock comes back.
    const back = await applyChanges(r.undo, { fs, setAside: ctx.setAside, now: Date.now });
    assert.equal(back.failed.length, 0);
    await fs.access(lock);
    await assert.rejects(fs.access(path.join(dir, '.env')));
    await fs.rm(root, { recursive: true, force: true });
});

test('[health] a lock held by git that is running now is left alone; a healthy project says so', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = await shopRepo(root);
    const lock = path.join(dir, '.git', 'index.lock');
    await fs.writeFile(lock, '');
    await fs.utimes(lock, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000));
    const busy = await skill('project-health').plan({}, { ...ctx, projects: [{ name: 'shop', folder: dir }], processes: async () => [{ pid: 10, name: 'git.exe' }] });
    assert.equal(busy.summary, 'shop looks fine');
    await fs.rm(lock);
    const fine = await skill('project-health').plan({ project: 'shop' }, { ...ctx, projects: [{ name: 'shop', folder: dir }], processes: async () => [] });
    assert.equal(fine.summary, 'shop looks fine');
    await fs.rm(root, { recursive: true, force: true });
});

test('[deps] npm install: success, a version conflict, a timeout, and npm not installed are each said honestly', async () => {
    const { root, ctx } = await sandbox();
    const dir = path.join(root, 'app');
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { react: '19' } }));
    const nodeDir = path.join(root, 'node js');
    await fs.mkdir(path.join(nodeDir, 'node_modules', 'npm', 'bin'), { recursive: true });
    await fs.writeFile(path.join(nodeDir, 'node.exe'), '');
    await fs.writeFile(path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'), '');
    const s = skill('missing-dependencies');
    const base = { ...ctx, env: { PATH: `C:\\nothing;${nodeDir}` }, projects: [{ name: 'app', folder: dir }] };
    const plan = await s.plan({ project: 'app' }, base);
    assert.equal(plan.summary, "Install app's packages (npm install)");
    assert.equal(plan.needsOk, true);
    const answers = [
        [{ code: 0, stdout: 'added 4 packages in 2s' }, true, /Installed: 4 packages added/],
        [{ code: 1, stderr: 'npm ERR! code ERESOLVE\nnpm ERR! ERESOLVE unable to resolve dependency tree' }, false, /two packages want different versions/],
        [{ code: -1, stderr: '', error: 'TIMEOUT' }, false, /longer than 10 minutes/],
        [{ code: 1, stderr: 'npm ERR! code ENOTFOUND\nnpm ERR! network request failed' }, false, /could not reach the npm registry/],
    ];
    for (const [answer, ok, said] of answers) {
        const r = await s.run(plan, { ...base, run: async () => ({ stdout: '', stderr: '', ...answer }) });
        assert.equal(r.ok, ok);
        assert.match(r.output.text, said);
    }
    const noNpm = await s.run(plan, { ...base, env: { PATH: 'C:\\nothing' } });
    assert.match(noNpm.output.text, /npm is not installed on this computer/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[deps] Python: a .venv is made and requirements installed into it; the Store alias is never used', async () => {
    const { root, ctx } = await sandbox();
    const dir = path.join(root, 'flask app');
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, 'requirements.txt'), 'flask\n');
    const store = path.join(root, 'Microsoft', 'WindowsApps');
    await fs.mkdir(store, { recursive: true });
    await fs.writeFile(path.join(store, 'python.exe'), '');
    const s = skill('missing-dependencies');
    const env = { PATH: `${store}\\` };
    const plan = await s.plan({}, { ...ctx, env, projects: [{ name: 'flask app', folder: dir }] });
    assert.match(plan.summary, /make \.venv, then pip install -r requirements\.txt/);
    const r = await s.run(plan, { ...ctx, env });
    assert.match(r.output.text, /Python is not installed/);
    const real = path.join(root, 'Python312');
    await fs.mkdir(real);
    await fs.writeFile(path.join(real, 'python.exe'), '');
    const calls = [];
    const ok = await s.run(plan, { ...ctx, env: { PATH: `${store};${real}` }, run: async (f, a, o) => (calls.push([path.basename(f), a.join(' '), o.cwd]), { code: 0, stdout: 'Successfully installed flask', stderr: '' }) });
    assert.equal(ok.ok, true);
    assert.deepEqual(calls, [['python.exe', '-m venv .venv', dir], ['python.exe', '-m pip install -r requirements.txt', dir]]);
    await fs.rm(root, { recursive: true, force: true });
});

test('[git-prep] commit messages from the shape of a change; never commits', () => {
    assert.equal(suggestMessage([{ path: 'README.md', added: 2, removed: 0, kind: 'changed' }]).split('\n')[0], 'Update README.md');
    assert.equal(suggestMessage([{ path: 'docs/a.md', added: 1, removed: 0, kind: 'new' }, { path: 'docs/b.md', added: 1, removed: 0, kind: 'new' }]).split('\n')[0], 'Add docs: a.md, b.md');
    const mixed = suggestMessage([
        { path: 'src/agent/chain.ts', added: 40, removed: 3, kind: 'changed' },
        { path: 'src/agent/session.ts', added: 10, removed: 2, kind: 'changed' },
        { path: 'src/ui/main.ts', added: 5, removed: 5, kind: 'changed' },
        { path: 'test/chain.test.ts', added: 30, removed: 0, kind: 'changed' },
    ]);
    assert.equal(mixed.split('\n')[0], 'Update src/agent, test and 1 more');
    assert.match(mixed, /- src\/agent: 2 files \(\+50 -5\)/);
    assert.equal(suggestMessage([{ path: 'old.js', added: 0, removed: 9, kind: 'deleted' }]).split('\n')[0], 'Remove old.js');
    assert.equal(suggestMessage([]), '');
    assert.equal(skill('git-prep').run.toString().includes('commit\''), false);
});

test('[handover] since a date: commits, areas, work not committed and TODO/FIXME; saved only after OK as a new file', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = await shopRepo(root);
    const now = Date.now();
    const s = skill('handover');
    const m = s.match('handover notes for shop since monday');
    assert.ok(m && m.params.project === 'shop');
    const plan = await s.plan({ project: 'shop', sinceText: 'since 2020-01-01' }, { ...ctx, projects: [{ name: 'shop', folder: dir }] });
    assert.match(plan.summary, /shop since .*: 2 commits, 2 files changed, 1 TODO\/FIXME/);
    const text = plan.output.text;
    assert.match(text, /2 commits by Maya Tester/);
    assert.match(text, /- Apply coupons to the total/);
    assert.match(text, /## Not committed yet/);
    assert.match(text, /FIXME src\/cart\/total\.js:2 rounding of paise/);
    assert.equal(plan.needsOk, true);
    const r = await s.run(plan, ctx);
    assert.equal(r.ok, true);
    assert.match(await fs.readFile(r.output.path, 'utf8'), /# shop: progress since/);
    // Run twice: the second is saved beside it, never over it.
    const r2 = await s.run(plan, ctx);
    assert.notEqual(r2.output.path, r.output.path);
    // Date words.
    const at = new Date(2026, 11, 9, 15).getTime();
    assert.equal(new Date(parseSince('since monday', at)).getDay(), 1);
    assert.equal(new Date(parseSince('since 1 dec', at)).getDate(), 1);
    assert.equal(new Date(parseSince('since 25 dec', at)).getFullYear(), 2025);
    assert.equal(parseSince('since yesterday', at), new Date(2026, 11, 8).getTime());
    assert.equal(parseSince('past 3 days', at), new Date(2026, 11, 6).getTime());
    assert.equal(parseSince('no date here', at), undefined);
    assert.ok(now > 0);
    await fs.rm(root, { recursive: true, force: true });
});

test('[huge-tree] the TODO scan stops at its time budget and says it did not read everything', async () => {
    let t = 0;
    const fakeFs = {
        readdir: async (dir) => {
            t += 50;
            return Array.from({ length: 30 }, (_, i) => ({ name: i < 20 ? `d${i}` : `f${i}.js`, isDirectory: () => i < 20, isFile: () => i >= 20 }));
        },
        stat: async () => ({ size: 10 }),
        readFile: async () => '// TODO: x\n',
    };
    const r = await findTodos({ fs: fakeFs, now: () => t }, 'C:\\huge', { maxMs: 1000 });
    assert.equal(r.partial, true);
    assert.ok(r.todos.length > 0 && r.todos.length <= 200);
});

test('[continue] the last project, its 3 most recent files from Windows Recent, and a last-session line', needGit, async () => {
    const { root, ctx } = await sandbox();
    const dir = await shopRepo(root);
    const recent = path.join(root, 'Recent');
    await fs.mkdir(recent);
    const { parseLnk } = require('../lib/work/system/lnk');
    assert.equal(typeof parseLnk, 'function');
    // Shortcuts like Windows writes, made with the readers test's layout (LinkInfo with a unicode path).
    const mk = (target) => {
        const h = Buffer.alloc(0x4c);
        h.writeUInt32LE(0x4c, 0);
        Buffer.from('0114020000000000c000000000000046', 'hex').copy(h, 4);
        h.writeUInt32LE(0x82, 0x14);
        const vol = Buffer.alloc(0x11);
        vol.writeUInt32LE(0x11, 0);
        const ansi = Buffer.from('?\0', 'latin1');
        const suf = Buffer.from('\0', 'latin1');
        const ub = Buffer.concat([Buffer.from(target, 'utf16le'), Buffer.alloc(2)]);
        const us = Buffer.alloc(2);
        const hs = 0x24;
        const info = Buffer.alloc(hs);
        const body = Buffer.concat([vol, ansi, suf, ub, us]);
        info.writeUInt32LE(hs + body.length, 0);
        info.writeUInt32LE(hs, 4);
        info.writeUInt32LE(1, 8);
        info.writeUInt32LE(hs, 12);
        info.writeUInt32LE(hs + vol.length, 16);
        info.writeUInt32LE(hs + vol.length + ansi.length, 24);
        info.writeUInt32LE(hs + vol.length + ansi.length + suf.length, 28);
        info.writeUInt32LE(hs + vol.length + ansi.length + suf.length + ub.length, 32);
        return Buffer.concat([h, info, body]);
    };
    const files = ['src\\cart\\total.js', 'README.md', 'src\\cart\\tax.js', 'café ☕.md'];
    for (let i = 0; i < files.length; i++) {
        const f = path.join(recent, `r${i}.lnk`);
        await fs.writeFile(f, mk(path.join(dir, files[i])));
        await fs.utimes(f, new Date(2026, 11, 9, 10, i), new Date(2026, 11, 9, 10, i));
    }
    await fs.writeFile(path.join(recent, 'other.lnk'), mk('C:\\Elsewhere\\x.txt'));
    const s = skill('continue-where-i-left-off');
    const opened = [];
    const cctx = { ...ctx, recentDir: recent, hasVsCode: true, projects: [{ name: 'bakery', folder: dir }], open: async (t) => (opened.push(t), { ok: true }) };
    const plan = await s.plan(s.match('continue where I left off').params, cctx);
    assert.equal(plan.summary, 'Open bakery in VS Code and its 3 most recent files');
    assert.deepEqual(plan.open.files, [path.join(dir, 'café ☕.md'), path.join(dir, 'src', 'cart', 'tax.js'), path.join(dir, 'README.md')]);
    assert.match(plan.output.text, /^Last session: bakery, .* main · 4 files not committed · last commit "Apply coupons to the total"/);
    const r = await s.run(plan, cctx);
    assert.equal(r.ok, true);
    assert.equal(opened[0].kind, 'vscode');
    // A named project that is not there: said, nothing opened.
    const nope = await s.plan({ project: 'packlight' }, cctx);
    assert.match(nope.summary, /couldn't find a project called "packlight"/);
    await fs.rm(root, { recursive: true, force: true });
});
