'use strict';

/**
 * Carrying out an approved plan (always through ctx.apply, so undo is kept), finding which folder a request means, and
 * telling which OneDrive files are online-only (reading those would download them).
 */

const nodePath = require('path');
const { applyChanges } = require('../changes');
const { base, words, folderWord, pathsIn, isInside, powershell, psData, lastJson, plural, nameWords } = require('./common');

/** ctx.apply when main.js gave one, else the shared changes.js (tests). */
async function applyVia(ctx, changes) {
    if (typeof ctx.apply === 'function') {
        return ctx.apply(changes);
    }
    return applyChanges(changes, ctx);
}

/**
 * Runs a plan's changes and says what happened in one line. `verb` says what a change did ("Moved", "Copied").
 * @returns {Promise<import('../skill').Result>}
 */
async function runPlan(plan, ctx, { verb = 'Moved', noun = 'file' } = {}) {
    const c = base(ctx);
    const changes = plan.changes || [];
    if (!changes.length) {
        return { ok: true, summary: 'Nothing to change.', done: 0, failed: [], undo: [] };
    }
    const r = await applyVia(c, changes);
    const did = r.done.filter((d) => d.op !== 'mkdir' && d.op !== 'rmdir-empty' && !d.skipped).length;
    const failed = r.failed || [];
    let summary = `${verb} ${plural(did, noun)}.`;
    if (failed.length) {
        const reasons = [...new Set(failed.map((f) => f.error))].slice(0, 2).join('; ');
        summary += ` ${plural(failed.length, noun)} could not be done (${reasons}).`;
    }
    return { ok: failed.length === 0, summary, done: did, failed, undo: r.undo, changed: r.done };
}

/**
 * The folder a request is about: one of the person's folders by name, a path written in it, or a folder found by its
 * name under Documents/Desktop/Downloads ("my college folder"). Returns { path, label } or { ask: [choices] } or {}.
 */
async function resolveFolder(text, ctx, { fallback } = {}) {
    const c = base(ctx);
    const paths = pathsIn(text);
    for (const p of paths) {
        try {
            const st = await c.fs.stat(p);
            if (st.isDirectory()) {
                return { path: p, label: nodePath.basename(p) || p };
            }
        } catch {
            // not a folder that exists
        }
    }
    const ws = words(text);
    const key = folderWord(ws);
    if (key && c.dirs[key]) {
        return { path: c.dirs[key], label: key[0].toUpperCase() + key.slice(1), key };
    }
    // "my college folder", "the folder called Taxes 2025"
    const named = String(text).match(/\b(?:my|the|meri|mera)\s+([\p{L}\p{N} _.\-]{2,40}?)\s+(?:folder|directory|dir)\b|\bfolder (?:called|named)\s+["“]?([\p{L}\p{N} _.\-]{2,40})["”]?/iu);
    const want = named && (named[1] || named[2]).trim().toLowerCase();
    if (want && !/^(downloads?|desktop|documents|pictures)$/.test(want)) {
        const hits = [];
        for (const rootKey of ['documents', 'desktop', 'downloads', 'pictures']) {
            const root = c.dirs[rootKey];
            await collectFolders(c, root, 2, (dir) => {
                if (nodePath.basename(dir).toLowerCase() === want || nameWords(nodePath.basename(dir)).join(' ') === want) {
                    hits.push(dir);
                }
            });
        }
        if (hits.length === 1) {
            return { path: hits[0], label: nodePath.basename(hits[0]) };
        }
        if (hits.length > 1) {
            return { ask: hits.slice(0, 6) };
        }
        return { missing: want };
    }
    return fallback ? { path: c.dirs[fallback], label: fallback[0].toUpperCase() + fallback.slice(1), key: fallback } : {};
}

async function collectFolders(ctx, dir, depth, visit) {
    if (depth < 0 || !dir) {
        return;
    }
    let entries;
    try {
        entries = await ctx.fs.readdir(dir, { withFileTypes: true });
    } catch {
        return;
    }
    for (const e of entries) {
        if (e.isDirectory() && !e.name.startsWith('.') && !/^(node_modules|appdata)$/i.test(e.name)) {
            const full = nodePath.join(dir, e.name);
            visit(full);
            await collectFolders(ctx, full, depth - 1, visit);
        }
    }
}

/** Paths among `files` that are OneDrive online-only (not on this computer). Only asks Windows for files under OneDrive. */
async function onlineOnly(files, ctx) {
    const c = base(ctx);
    const cloudRoots = [c.dirs.onedrive, ...Object.values(c.dirs)].filter((d) => d && /onedrive/i.test(d));
    const all = files.filter((f) => cloudRoots.some((r) => isInside(f, r)));
    const out = new Set();
    // Batches of 40 keep each script well under Windows' 32K command-line limit.
    for (let i = 0; i < all.length; i += 40) {
        for (const f of await onlineBatch(all.slice(i, i + 40), c)) {
            out.add(f);
        }
    }
    return out;
}

async function onlineBatch(ask, c) {
    const out = new Set();
    const script = `$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$req = ${psData(ask)}
$res = @()
foreach ($p in @($req)) { $a = 0; try { $a = [int64][IO.File]::GetAttributes([string]$p) } catch { $a = -1 }; $res += $a }
ConvertTo-Json -Compress @($res)`;
    const r = await powershell(c, script, { timeoutMs: 20000 });
    const attrs = lastJson(r.stdout);
    if (!Array.isArray(attrs)) {
        // Unknown: treat every OneDrive file as online-only rather than risk downloading it.
        ask.forEach((f) => out.add(f.toLowerCase()));
        return out;
    }
    ask.forEach((f, i) => {
        const a = Number(attrs[i]);
        if (a < 0 || (a & 0x400000) || (a & 0x40000) || (a & 0x1000)) {
            out.add(f.toLowerCase());
        }
    });
    return out;
}

module.exports = { applyVia, runPlan, resolveFolder, onlineOnly };
