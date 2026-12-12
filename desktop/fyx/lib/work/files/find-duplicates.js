'use strict';

/**
 * "find duplicate files in my Downloads", "same file kitni baar hai", "remove duplicates from desktop". Files with the
 * same size are compared by a hash of their first 64 KB, then of the whole file; only byte-for-byte copies count. Of
 * each set, the copy with the best name (no " (1)", "- Copy", "Copy of") stays, the newest when names tie; the extras
 * are set aside (never deleted) after the person says yes. Empty files, partial downloads and open files are skipped.
 */

const crypto = require('crypto');
const nodePath = require('path');
const { base, words, hasWord, walk, isPartial, isSystemName, isShortcut, plural, isLocked } = require('./common');
const { resolveFolder, runPlan, onlineOnly } = require('./apply');

function match(text) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    const dup = hasWord(ws, ['duplicate', 'duplicates', 'dupes', 'dupe', 'duplicated', 'duplicte', 'dublicate']) || /\b(same files?|identical files?|repeated files?|double files?|copies of the same|same file twice|ek jaisi|do baar|kitni baar)\b/.test(joined);
    if (!dup) {
        return null;
    }
    if (/\b(whenever|automatically|rename|backup|back up)\b/.test(joined)) {
        return null;
    }
    return { score: 0.9, params: { text: String(text) } };
}

async function hashOf(file, ctx, limit) {
    const handle = await ctx.fs.open(file, 'r');
    try {
        const h = crypto.createHash('sha256');
        const chunk = Buffer.alloc(1024 * 1024);
        let pos = 0;
        for (;;) {
            const want = limit ? Math.min(chunk.length, limit - pos) : chunk.length;
            if (want <= 0) {
                break;
            }
            const { bytesRead } = await handle.read(chunk, 0, want, pos);
            if (!bytesRead) {
                break;
            }
            h.update(chunk.subarray(0, bytesRead));
            pos += bytesRead;
        }
        return h.digest('hex');
    } finally {
        await handle.close();
    }
}

/** Lower is a better name: copy marks cost the most, then length. */
function nameCost(name) {
    const stem = name.replace(/\.[^.]+$/, '');
    let cost = 0;
    if (/\s\(\d+\)$|\(\d+\)$/.test(stem)) {
        cost += 10;
    }
    if (/[\s_-]+copy(\s*\(\d+\))?$|^copy of\b|\bcopy\s*\d*$/i.test(stem)) {
        cost += 10;
    }
    if (/[_-]\d{1,2}$/.test(stem)) {
        cost += 2;
    }
    return cost + stem.length / 1000;
}

async function plan(params, ctx) {
    const c = base(ctx);
    const where = await resolveFolder(params.text || '', c, { fallback: 'downloads' });
    if (where.ask || !where.path) {
        return { summary: where.ask ? 'Which folder do you mean?' : `I could not find a folder called "${where.missing}".`, details: where.ask || [], changes: [], needsOk: false };
    }
    const started = Date.now();
    const r = await walk(where.path, c, { maxDepth: 6, maxFiles: 50000, deadline: started + 20000 });
    const notes = [];
    if (r.stopped) {
        notes.push(`Looked at the first ${r.files.length} files only (the folder is very large).`);
    }
    const bySize = new Map();
    let skipped = 0;
    for (const f of r.files) {
        if (!f.size || isPartial(f.name) || isSystemName(f.name) || isShortcut(f.name)) {
            skipped++;
            continue;
        }
        if (!bySize.has(f.size)) {
            bySize.set(f.size, []);
        }
        bySize.get(f.size).push(f);
    }
    const sameSize = [...bySize.values()].filter((g) => g.length > 1);
    const online = await onlineOnly(sameSize.flat().map((f) => f.path), c);
    const sets = [];
    let unreadable = 0;
    for (const group of sameSize) {
        const byHead = new Map();
        for (const f of group) {
            if (online.has(f.path.toLowerCase())) {
                continue;
            }
            try {
                const head = await hashOf(f.path, c, 64 * 1024);
                if (!byHead.has(head)) {
                    byHead.set(head, []);
                }
                byHead.get(head).push(f);
            } catch {
                unreadable++;
            }
        }
        for (const heads of byHead.values()) {
            if (heads.length < 2) {
                continue;
            }
            const byFull = new Map();
            for (const f of heads) {
                try {
                    const full = f.size <= 64 * 1024 ? 'small' : await hashOf(f.path, c);
                    if (!byFull.has(full)) {
                        byFull.set(full, []);
                    }
                    byFull.get(full).push(f);
                } catch {
                    unreadable++;
                }
            }
            for (const same of byFull.values()) {
                if (same.length > 1) {
                    sets.push(same);
                }
            }
        }
    }
    const changes = [];
    const rows = [];
    const details = [];
    let bytes = 0;
    let lockedExtras = 0;
    for (const set of sets) {
        set.sort((a, b) => nameCost(a.name) - nameCost(b.name) || b.mtimeMs - a.mtimeMs || a.depth - b.depth);
        const [keep, ...extras] = set;
        const movable = [];
        for (const x of extras) {
            if (await isLocked(x.path, c.fs)) {
                lockedExtras++;
            } else {
                movable.push(x);
            }
        }
        if (!movable.length) {
            continue;
        }
        movable.forEach((x) => changes.push({ op: 'aside', from: x.path }));
        bytes += movable.reduce((n, x) => n + x.size, 0);
        const rel = (p) => nodePath.relative(where.path, p);
        rows.push([rel(keep.path), movable.map((x) => rel(x.path)).join(', '), mb(keep.size)]);
        if (details.length < 6) {
            details.push(`Keep ${rel(keep.path)}; set aside ${movable.map((x) => rel(x.path)).join(', ')}`);
        }
    }
    if (unreadable) {
        notes.push(`${plural(unreadable, 'file')} could not be read (open in another app?), so they were not compared.`);
    }
    if (lockedExtras) {
        notes.push(`${plural(lockedExtras, 'copy', 'copies')} open in another app stay where they are.`);
    }
    if (online.size) {
        notes.push(`${plural(online.size, 'OneDrive file')} not on this computer were not compared (reading them would download them).`);
    }
    const n = changes.length;
    return {
        summary: n ? `Set aside ${plural(n, 'duplicate copy', 'duplicate copies')} (${mb(bytes)}) from ${where.label}; one copy of each stays` : `No duplicate files in ${where.label}.`,
        details: [...details, ...notes].slice(0, 8),
        changes,
        needsOk: n > 0,
        output: { kind: 'table', columns: ['Keeps', 'Set aside', 'Size each'], rows },
        sets: sets.length,
    };
}

const mb = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

async function run(planned, ctx) {
    const r = await runPlan(planned, ctx, { verb: 'Set aside', noun: 'copy' });
    r.summary = r.summary.replace(/copys/g, 'copies');
    return r;
}

module.exports = {
    id: 'find-duplicates',
    category: 2,
    title: 'Clear out duplicate files',
    examples: ['find duplicate files in my downloads', 'remove duplicates from my desktop', 'same files twice hai downloads mein'],
    match,
    plan,
    run,
    _nameCost: nameCost,
};
