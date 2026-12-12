'use strict';

/**
 * Small helpers the file skills share: the person's folders, reading a request's words (typos and a little Hinglish
 * forgiven), walking a folder safely, and telling which files must be left alone (still downloading, just changed,
 * open in another app, shortcuts, system files).
 */

const nodePath = require('path');
const nodeFs = require('fs/promises');
const os = require('os');

/* ---------- ctx ---------- */

/** The ctx with what tests and main.js may leave out filled in. Folders come only from ctx.dirs / ctx.home. */
function base(ctx = {}) {
    const home = ctx.home || os.homedir();
    const dirs = { ...(ctx.dirs || {}) };
    for (const [key, name] of [['downloads', 'Downloads'], ['desktop', 'Desktop'], ['documents', 'Documents'], ['pictures', 'Pictures']]) {
        if (!dirs[key]) {
            dirs[key] = nodePath.join(home, name);
        }
    }
    // OneDrive only when it sits in this person's home (a test home in a temp folder never reaches the real one).
    if (dirs.onedrive === undefined) {
        const env = process.env.OneDrive;
        dirs.onedrive = env && isInside(env, home) ? env : null;
    }
    return {
        ...ctx,
        fs: ctx.fs || nodeFs,
        path: ctx.path || nodePath,
        home,
        dirs,
        now: ctx.now || (() => Date.now()),
        log: ctx.log || (() => undefined),
    };
}

const isInside = (child, parent) => {
    const rel = nodePath.relative(nodePath.resolve(parent), nodePath.resolve(child));
    return rel === '' || (!!rel && !rel.startsWith('..') && !nodePath.isAbsolute(rel));
};

const samePath = (a, b) => nodePath.resolve(a).toLowerCase() === nodePath.resolve(b).toLowerCase();

/* ---------- words ---------- */

/** Lower-case words of a request: accents kept, punctuation gone. */
function words(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[’']/g, '')
        .split(/[^\p{L}\p{N}₹$#.\-]+/u)
        .map((w) => w.replace(/^[.\-]+|[.\-]+$/g, ''))
        .filter(Boolean);
}

/** Damerau-Levenshtein distance, capped (returns cap+1 once it is over). */
function distance(a, b, cap = 3) {
    if (a === b) {
        return 0;
    }
    if (Math.abs(a.length - b.length) > cap) {
        return cap + 1;
    }
    const d = [];
    for (let i = 0; i <= a.length; i++) {
        d[i] = [i];
    }
    for (let j = 0; j <= b.length; j++) {
        d[0][j] = j;
    }
    for (let i = 1; i <= a.length; i++) {
        let rowMin = Infinity;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
            rowMin = Math.min(rowMin, d[i][j]);
        }
        if (rowMin > cap) {
            return cap + 1;
        }
    }
    return d[a.length][b.length];
}

/** A word close enough to one of `targets`: exact up to 5 letters ("there" is not "where"), one slip from 6, two from 9. */
function near(word, targets) {
    for (const t of targets) {
        if (word === t) {
            return true;
        }
        const allowed = t.length >= 9 ? 2 : t.length >= 6 ? 1 : 0;
        if (allowed && distance(word, t, allowed) <= allowed) {
            return true;
        }
    }
    return false;
}

/** Whether any word of the request is near one of `targets` (phrases with spaces are matched on the joined text). */
function hasWord(ws, targets) {
    const joined = ` ${ws.join(' ')} `;
    for (const t of targets) {
        if (t.includes(' ')) {
            if (joined.includes(` ${t} `)) {
                return true;
            }
        } else if (ws.some((w) => near(w, [t]))) {
            return true;
        }
    }
    return false;
}

/* ---------- the person's folders named in a request ---------- */

const FOLDER_WORDS = {
    downloads: ['downloads', 'download', 'downlods', 'downlaods', 'dowloads', 'donwloads', 'downloadz'],
    desktop: ['desktop', 'desktp', 'dekstop', 'destop'],
    documents: ['documents', 'documnets', 'docs'],
    pictures: ['pictures', 'pics'],
};

/** Which of the person's folders a request names (first one said), or undefined. */
function folderWord(ws) {
    let best;
    ws.forEach((w, i) => {
        for (const [key, list] of Object.entries(FOLDER_WORDS)) {
            if (best === undefined && list.some((t) => (t.length >= 6 ? near(w, [t]) : w === t))) {
                // "downloaded yesterday" is a time, not a folder.
                if (key === 'downloads' && /^downloaded$/.test(w)) {
                    continue;
                }
                best = { key, at: i };
            }
        }
    });
    return best && best.key;
}

/** Windows paths written in a request: quoted ones first, else unquoted ones cut at " to ", " into ", " and ". */
function pathsIn(text) {
    const s = String(text || '');
    const out = [];
    for (const m of s.matchAll(/["“”']([A-Za-z]:[\\/][^"“”']*|\\\\[^"“”']+)["“”']/g)) {
        out.push(m[1].trim());
    }
    if (out.length) {
        return out;
    }
    const parts = s.split(/\s+(?:to|into|onto|and|with|vs\.?|versus|in|on)\s+/i);
    for (const part of parts) {
        const m = part.match(/([A-Za-z]:[\\/][^<>|?*\n]*|[A-Za-z]:(?=\s|$))/);
        if (m) {
            out.push(m[1].replace(/[\s.,;!]+$/, '') || m[1]);
        }
    }
    return out;
}

/* ---------- files to leave alone ---------- */

const PARTIAL_RE = /\.(crdownload|part|partial|download|opdownload|tmp|temp|!ut|aria2)$/i;
const SYSTEM_NAMES = new Set(['desktop.ini', 'thumbs.db', '.ds_store', 'ntuser.dat', 'iconcache.db']);
const SHORTCUT_RE = /\.(lnk|url|website|appref-ms)$/i;

function isPartial(name) {
    return PARTIAL_RE.test(name) || /^~\$/.test(name) || /^\.~lock\./.test(name);
}

function isSystemName(name) {
    return SYSTEM_NAMES.has(name.toLowerCase()) || name.startsWith('.');
}

const isShortcut = (name) => SHORTCUT_RE.test(name);

/** True when another app holds the file so it cannot even be read (opened without sharing). */
async function isLocked(file, fs = nodeFs) {
    let handle;
    try {
        handle = await fs.open(file, 'r');
        return false;
    } catch (error) {
        return error.code === 'EBUSY' || (error.code === 'EPERM' && !(await readOnly(file, fs)));
    } finally {
        if (handle) {
            await handle.close().catch(() => undefined);
        }
    }
}

async function readOnly(file, fs) {
    try {
        const st = await fs.stat(file);
        return (st.mode & 0o200) === 0;
    } catch {
        return false;
    }
}

/** Why a file should be left where it is, or '' when it can be handled. */
async function leaveAlone(file, st, ctx, { recentMs = 2 * 60 * 1000 } = {}) {
    const name = nodePath.basename(file);
    if (/^~\$|^\.~lock\./.test(name)) {
        return 'an Office temporary file';
    }
    if (isPartial(name)) {
        return 'still downloading';
    }
    if (isSystemName(name)) {
        return 'a system file';
    }
    if (isShortcut(name)) {
        return 'a shortcut';
    }
    if (ctx.now() - Math.max(st.mtimeMs, st.birthtimeMs || 0) < recentMs) {
        return 'changed in the last 2 minutes';
    }
    if (await isLocked(file, ctx.fs)) {
        return 'open in another app';
    }
    return '';
}

/* ---------- walking a folder ---------- */

const SKIP_DIRS = new Set([
    'node_modules', '.git', '.svn', '.hg', 'appdata', '$recycle.bin', 'system volume information', '__pycache__',
    '.venv', 'venv', '.next', '.gradle', '.idea', '.vs', '.vscode', '.cache', 'bower_components', '.nuget', 'fyx set aside',
]);

/**
 * Files under `root` (depth 0 = the folder itself), newest folders' files included, with stat. Stops at `maxFiles` or
 * `deadline` (ms timestamp) and says so in `stopped`. Never follows links; skips tool and system folders.
 */
async function walk(root, ctx, { maxDepth = 4, maxFiles = 20000, deadline = Infinity, skip = SKIP_DIRS, filesOnly = true } = {}) {
    const fs = ctx.fs || nodeFs;
    const out = [];
    let stopped = '';
    const queue = [{ dir: root, depth: 0 }];
    while (queue.length) {
        const { dir, depth } = queue.shift();
        let entries;
        try {
            entries = await fs.readdir(dir, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const entry of entries) {
            if (Date.now() > deadline) {
                stopped = 'time';
                return { files: out, stopped };
            }
            if (out.length >= maxFiles) {
                stopped = 'count';
                return { files: out, stopped };
            }
            const full = nodePath.join(dir, entry.name);
            if (entry.isSymbolicLink()) {
                continue;
            }
            if (entry.isDirectory()) {
                if (depth < maxDepth && !skip.has(entry.name.toLowerCase()) && !entry.name.startsWith('.')) {
                    queue.push({ dir: full, depth: depth + 1 });
                }
                if (!filesOnly) {
                    out.push({ path: full, name: entry.name, dir: true, depth });
                }
                continue;
            }
            if (!entry.isFile()) {
                continue;
            }
            try {
                const st = await fs.stat(full);
                out.push({ path: full, name: entry.name, size: st.size, mtimeMs: st.mtimeMs, birthtimeMs: st.birthtimeMs, time: fileTime(st), depth });
            } catch {
                // Gone or not allowed: left out.
            }
        }
    }
    return { files: out, stopped };
}

/** The time a person thinks of for a file: when it last changed or arrived, whichever is later. */
const fileTime = (st) => Math.max(st.mtimeMs || 0, st.birthtimeMs || 0);

/* ---------- names ---------- */

/** A file name made safe for Windows: no \ / : * ? " < > |, no trailing dots or spaces, not a reserved name. */
function safeName(name, max = 150) {
    let s = String(name)
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/, '');
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) {
        s = `_${s}`;
    }
    if (s.length > max) {
        const ext = nodePath.extname(s);
        s = s.slice(0, max - ext.length).trim() + ext;
    }
    return s || 'file';
}

/** Name words: "PrateekResume_2024-final(1).pdf" → "prateek resume 2024 final 1 pdf". */
function nameWords(name) {
    return String(name)
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/([A-Za-z])(\d)/g, '$1 $2')
        .replace(/(\d)([A-Za-z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);
}

const ymd = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "3 days ago", "today", "14 Nov 2026". */
function when(ms, now) {
    const day = 86400000;
    const startToday = new Date(now);
    startToday.setHours(0, 0, 0, 0);
    if (ms >= startToday.getTime()) {
        return 'today';
    }
    if (ms >= startToday.getTime() - day) {
        return 'yesterday';
    }
    const days = Math.floor((startToday.getTime() - ms) / day) + 1;
    if (days < 14) {
        return `${days} days ago`;
    }
    return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * PowerShell arguments for a fixed script (the same form as lib/sysctl.js). Not -EncodedCommand: security tools flag
 * it, and on the test machine starting PowerShell was refused (EPERM) in bursts. Anything a person typed or a file
 * name is never in the script text; it goes in as base64 JSON (psData), so quoting cannot break out.
 */
function psEncoded(script) {
    return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script];
}

/** Data handed to a PowerShell script: JSON as base64, so nothing a person typed can become script text. */
const psData = (value) => `([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(JSON.stringify(value), 'utf8').toString('base64')}')) | ConvertFrom-Json)`;

/** Runs a PowerShell script through ctx.run; resolves { ok, stdout, stderr, code } and never throws. */
async function powershell(ctx, script, { timeoutMs = 30000 } = {}) {
    if (typeof ctx.run !== 'function' || process.platform !== 'win32') {
        return { ok: false, stdout: '', stderr: 'PowerShell is not available here', code: -1 };
    }
    let last = '';
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const r = await ctx.run('powershell.exe', psEncoded(script), { timeoutMs });
            const out = { ok: r.code === 0, stdout: String(r.stdout || ''), stderr: String(r.stderr || ''), code: r.code };
            // Windows refusing to start the program at all is worth one more try; a script's own failure is not.
            if (out.ok || out.stdout || !/EPERM|EACCES|spawn/i.test(out.stderr)) {
                return out;
            }
            last = out.stderr;
        } catch (error) {
            last = String((error && error.message) || error);
            if (!/EPERM|EACCES|spawn/i.test(last)) {
                break;
            }
        }
        await new Promise((r) => setTimeout(r, 600));
    }
    return { ok: false, stdout: '', stderr: last, code: -1 };
}

/** The last JSON line a script printed, parsed, or undefined. */
function lastJson(stdout) {
    const lines = String(stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
        if (lines[i].startsWith('{') || lines[i].startsWith('[')) {
            try {
                return JSON.parse(lines[i]);
            } catch {
                // keep looking
            }
        }
    }
    return undefined;
}

module.exports = {
    base,
    isInside,
    samePath,
    words,
    distance,
    near,
    hasWord,
    folderWord,
    pathsIn,
    isPartial,
    isSystemName,
    isShortcut,
    isLocked,
    leaveAlone,
    walk,
    fileTime,
    safeName,
    nameWords,
    ymd,
    when,
    plural,
    psEncoded,
    psData,
    powershell,
    lastJson,
    SKIP_DIRS,
};
