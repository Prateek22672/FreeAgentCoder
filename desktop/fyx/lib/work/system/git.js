'use strict';

/**
 * A project's git state, read only. Every call has --no-optional-locks (so even `git status` never writes the index or
 * takes index.lock) and core.quotepath=false (so names in any script come back as they are). Fyx never commits,
 * pushes, checks out or resets: those subcommands are not on the list in commands.js.
 */

const nodePath = require('path');
const { exec, firstLine } = require('./commands');

const base = (folder) => ['-c', 'core.quotepath=false', '--no-optional-locks', '-C', folder];
const git = (ctx, folder, args, opts) => exec(ctx, 'git', [...base(folder), ...args], opts);

/** Where the repository's own folder is: `.git`, or the folder a `.git` file points to (worktrees, submodules). */
async function gitDir(ctx, folder) {
    const dot = nodePath.join(folder, '.git');
    let st;
    try {
        st = await ctx.fs.stat(dot);
    } catch {
        return undefined;
    }
    if (st.isDirectory()) {
        return { dir: dot };
    }
    try {
        const text = await ctx.fs.readFile(dot, 'utf8');
        const m = /^gitdir:\s*(.+)$/m.exec(text);
        if (!m) {
            return { dir: dot, broken: 'its .git file does not say where the repository is' };
        }
        const dir = nodePath.resolve(folder, m[1].trim());
        try {
            await ctx.fs.access(dir);
            return { dir };
        } catch {
            return { dir, broken: `its .git file points to ${dir}, which is not there` };
        }
    } catch {
        return { dir: dot, broken: 'its .git could not be read' };
    }
}

/** `git status --porcelain=v2 --branch -z` → { branch, detached, noCommits, ahead, behind, files: [{ path, x, y, kind, from? }] }. */
function parseStatus(out) {
    const parts = String(out || '').split('\0');
    const st = { branch: '', detached: false, noCommits: false, ahead: 0, behind: 0, upstream: '', files: [] };
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (!p) {
            continue;
        }
        if (p.startsWith('# branch.oid ')) {
            st.noCommits = p.slice(13).trim() === '(initial)';
        } else if (p.startsWith('# branch.head ')) {
            const head = p.slice(14).trim();
            st.detached = head === '(detached)';
            st.branch = st.detached ? '' : head;
        } else if (p.startsWith('# branch.upstream ')) {
            st.upstream = p.slice(18).trim();
        } else if (p.startsWith('# branch.ab ')) {
            const m = /\+(\d+) -(\d+)/.exec(p);
            if (m) {
                st.ahead = Number(m[1]);
                st.behind = Number(m[2]);
            }
        } else if (p.startsWith('1 ')) {
            const f = p.split(' ');
            st.files.push({ x: f[1][0], y: f[1][1], path: f.slice(8).join(' '), kind: kindOf(f[1]) });
        } else if (p.startsWith('2 ')) {
            const f = p.split(' ');
            st.files.push({ x: f[1][0], y: f[1][1], path: f.slice(9).join(' '), from: parts[i + 1], kind: 'renamed' });
            i++;
        } else if (p.startsWith('u ')) {
            const f = p.split(' ');
            st.files.push({ x: 'U', y: 'U', path: f.slice(10).join(' '), kind: 'conflict' });
        } else if (p.startsWith('? ')) {
            st.files.push({ x: '?', y: '?', path: p.slice(2), kind: 'new' });
        }
    }
    return st;
}

function kindOf(xy) {
    if (xy.includes('D')) {
        return 'deleted';
    }
    if (xy.includes('A')) {
        return 'new';
    }
    return 'changed';
}

/**
 * Everything about one folder's repository that a person would want to know.
 * @returns {Promise<{ repo: boolean, broken?: string, gitMissing?: boolean, branch?: string, detached?: boolean,
 *   noCommits?: boolean, ahead?: number, behind?: number, files?: object[], last?: { hash, subject, author, at },
 *   lock?: { path: string, age: number } }>}
 */
async function gitState(ctx, folder) {
    const where = await gitDir(ctx, folder);
    if (!where) {
        return { repo: false };
    }
    if (where.broken) {
        return { repo: true, broken: where.broken };
    }
    const out = { repo: true };
    try {
        const st = await ctx.fs.stat(nodePath.join(where.dir, 'index.lock'));
        out.lock = { path: nodePath.join(where.dir, 'index.lock'), age: (ctx.now ? ctx.now() : Date.now()) - st.mtimeMs };
    } catch {
        // No lock: the usual case.
    }
    const r = await git(ctx, folder, ['status', '--porcelain=v2', '--branch', '-z']);
    if (r.missing) {
        return { ...out, gitMissing: true };
    }
    if (r.code !== 0) {
        return { ...out, broken: firstLine(r.stderr) || `git status failed (${r.code})` };
    }
    Object.assign(out, parseStatus(r.stdout));
    if (!out.noCommits) {
        const log = await git(ctx, folder, ['log', '-1', '--format=%h%x1f%s%x1f%an%x1f%aI']);
        if (log.code === 0 && log.stdout.trim()) {
            const [hash, subject, author, at] = log.stdout.trim().split('\x1f');
            out.last = { hash, subject, author, at: Date.parse(at) || undefined };
        } else if (log.code !== 0) {
            out.broken = firstLine(log.stderr) || 'git log failed';
        }
    }
    return out;
}

/**
 * Lines added and removed per file, for what is not committed yet (staged and not), new files counted by their lines.
 * @returns {Promise<{ files: { path: string, added: number, removed: number, binary?: boolean, kind: string }[], error?: string }>}
 */
async function diffStats(ctx, folder, state) {
    const st = state || (await gitState(ctx, folder));
    if (!st.repo || st.broken || st.gitMissing) {
        return { files: [], error: st.broken || (st.gitMissing ? 'git is not installed' : 'not a git project') };
    }
    const r = await git(ctx, folder, st.noCommits ? ['diff', '--numstat', '-z', '--cached'] : ['diff', '--numstat', '-z', 'HEAD']);
    const files = [];
    if (r.code === 0) {
        const parts = r.stdout.split('\0');
        for (let i = 0; i < parts.length; i++) {
            const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(parts[i]);
            if (!m) {
                continue;
            }
            let path = m[3];
            if (path === '') {
                // A rename: old and new names follow.
                path = parts[i + 2];
                i += 2;
            }
            const binary = m[1] === '-';
            const known = (st.files || []).find((f) => f.path === path);
            files.push({ path, added: binary ? 0 : Number(m[1]), removed: binary ? 0 : Number(m[2]), binary, kind: known ? known.kind : 'changed' });
        }
    }
    for (const f of (st.files || []).filter((x) => x.kind === 'new' && x.x === '?')) {
        if (files.some((x) => x.path === f.path)) {
            continue;
        }
        let added = 0;
        let binary = false;
        try {
            const full = nodePath.join(folder, f.path);
            const s = await ctx.fs.stat(full);
            if (s.isFile() && s.size < 1_000_000) {
                const buf = await ctx.fs.readFile(full);
                binary = buf.subarray(0, 8000).includes(0);
                added = binary ? 0 : buf.toString('utf8').split(/\r?\n/).filter((l, i, a) => i < a.length - 1 || l).length;
            } else if (s.isFile()) {
                binary = true;
            }
        } catch {
            // Gone since status, or a folder of untracked files (git lists the folder).
        }
        files.push({ path: f.path, added, removed: 0, binary, kind: 'new' });
    }
    return { files, error: r.code !== 0 ? firstLine(r.stderr) : undefined };
}

/** Commits since a time: [{ hash, author, at, subject, files: [] }], newest first. */
async function commitsSince(ctx, folder, since, { limit = 200 } = {}) {
    const iso = new Date(since).toISOString();
    const r = await git(ctx, folder, ['log', `--since=${iso}`, `--max-count=${limit}`, '--format=%x1e%h%x1f%an%x1f%aI%x1f%s', '--name-only']);
    if (r.code !== 0) {
        return { commits: [], error: /does not have any commits/i.test(r.stderr) ? undefined : firstLine(r.stderr) || 'git log failed' };
    }
    const commits = [];
    for (const block of r.stdout.split('\x1e')) {
        const lines = block.split(/\r?\n/);
        const head = lines.shift();
        if (!head || !head.includes('\x1f')) {
            continue;
        }
        const [hash, author, at, subject] = head.split('\x1f');
        commits.push({ hash, author, at: Date.parse(at) || undefined, subject, files: lines.map((l) => l.trim()).filter(Boolean) });
    }
    return { commits };
}

module.exports = { gitState, gitDir, diffStats, commitsSince, parseStatus };
