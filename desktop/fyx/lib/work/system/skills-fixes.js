'use strict';

/**
 * Fixing small breakdowns (category 9): a full disk, a slow laptop, an app that will not open, failed downloads.
 * Fyx never deletes: a full disk gets Windows' own Storage Sense and moving what the person picks to another drive.
 */

const nodePath = require('path');
const { scoreRules, size, ago } = require('./words');
const { processes, stopVerdict, stopProcess, asArray } = require('./probes');
const { ps } = require('./commands');

const now = (ctx) => (ctx.now ? ctx.now() : Date.now());
const envOf = (ctx) => ctx.env || process.env;

// ---------------------------------------------------------------------------------------------------------------

/**
 * Sizes of the folders inside `root` (two levels deep), walking within a time limit. Links and junctions are never
 * followed (OneDrive, AppData junctions, WSL), so nothing is counted twice and no loop is possible.
 * @returns {Promise<{ folders: Map<string, number>, files: { path, size, at }[], total: number, partial: boolean, scanned: number, denied: number }>}
 */
async function walkSizes(ctx, root, { maxMs = 8000, bigFile = 500 * 1024 * 1024, concurrency = 24 } = {}) {
    const started = now(ctx);
    const folders = new Map();
    const files = [];
    let total = 0;
    let scanned = 0;
    let denied = 0;
    let partial = false;
    const queue = [{ dir: root, buckets: [] }];
    const bucketOf = (rel) => {
        const parts = rel.split(/[\\/]/);
        return parts.length >= 2 ? [parts[0], `${parts[0]}\\${parts[1]}`] : [parts[0]];
    };
    async function visit({ dir, buckets }) {
        let entries;
        try {
            entries = await ctx.fs.readdir(dir, { withFileTypes: true });
        } catch {
            denied++;
            return;
        }
        for (const e of entries) {
            if (now(ctx) - started > maxMs) {
                partial = true;
                return;
            }
            const full = nodePath.join(dir, e.name);
            if (e.isSymbolicLink && e.isSymbolicLink()) {
                continue;
            }
            if (e.isDirectory()) {
                const rel = nodePath.relative(root, full);
                queue.push({ dir: full, buckets: buckets.length >= 2 ? buckets : bucketOf(rel) });
                continue;
            }
            if (!e.isFile()) {
                continue;
            }
            let st;
            try {
                st = await ctx.fs.lstat(full);
            } catch {
                denied++;
                continue;
            }
            if (st.isSymbolicLink()) {
                continue;
            }
            scanned++;
            total += st.size;
            for (const b of buckets) {
                folders.set(b, (folders.get(b) || 0) + st.size);
            }
            if (st.size >= bigFile) {
                files.push({ path: full, size: st.size, at: st.mtimeMs });
            }
        }
    }
    while (queue.length) {
        if (now(ctx) - started > maxMs) {
            partial = true;
            break;
        }
        const batch = queue.splice(0, concurrency);
        await Promise.all(batch.map(visit));
    }
    return { folders, files: files.sort((a, b) => b.size - a.size), total, partial, scanned, denied };
}

/** Bytes in a folder's files older than `olderThan` (for %TEMP%), budgeted like walkSizes. */
async function oldFilesSize(ctx, dir, olderThan, { maxMs = 2500 } = {}) {
    const started = now(ctx);
    let total = 0;
    let count = 0;
    const queue = [dir];
    while (queue.length && now(ctx) - started < maxMs) {
        const d = queue.shift();
        let entries;
        try {
            entries = await ctx.fs.readdir(d, { withFileTypes: true });
        } catch {
            continue;
        }
        for (const e of entries) {
            const full = nodePath.join(d, e.name);
            if (e.isSymbolicLink && e.isSymbolicLink()) {
                continue;
            }
            if (e.isDirectory()) {
                queue.push(full);
            } else if (e.isFile()) {
                try {
                    const st = await ctx.fs.lstat(full);
                    if (st.mtimeMs < olderThan) {
                        total += st.size;
                        count++;
                    }
                } catch {
                    // In use.
                }
            }
        }
    }
    return { total, count };
}

async function freeSpace(ctx, drive) {
    try {
        const s = await ctx.fs.statfs(drive);
        return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
    } catch {
        return undefined;
    }
}

/** Other fixed drives with room, for moving big things: [{ drive, free }]. */
async function otherDrives(ctx, homeDrive) {
    const letters = ctx.driveLetters || 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const out = [];
    for (const l of letters) {
        const drive = `${l}:\\`;
        if (drive.toLowerCase() === String(homeDrive).toLowerCase()) {
            continue;
        }
        const s = await freeSpace(ctx, drive);
        if (s && s.free > 1024 ** 3) {
            out.push({ drive, free: s.free });
        }
    }
    return out;
}

const INSTALLER = /\.(?:exe|msi|msix|msixbundle|appx|appxbundle|iso|dmg)$/i;

const diskFull = {
    id: 'disk-full',
    category: 9,
    title: 'Make room on a full disk',
    examples: ['my disk is full', 'free up space', "what's taking up space?", 'C drive is almost full', 'laptop mein jagah nahi hai'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\b(?:disk|drive|storage|space|c drive|c:|ssd|hard ?disk|memory card)\b/, /\b(?:full|low|nearly full|almost full|running out|no space|out of space|not enough)\b/], not: [/\bram\b/], score: 0.95 },
            { all: [/\b(?:free up|free|clear|clean ?up|make|need more|get more)\b/, /\b(?:space|storage|disk|room)\b/], not: [/\bram\b|\bmemory\b/], score: 0.9 },
            { all: [/\bwhats? (?:taking|using|eating) (?:up )?(?:all )?(?:my )?(?:space|storage|disk)\b|\bwhat is taking (?:up )?(?:my )?(?:space|storage)\b/], score: 0.92 },
            { all: [/\b(?:biggest|largest|large|huge) (?:files|folders)\b/], score: 0.85 },
            { all: [/\bspace\b/, /\bnot\b/], not: [/\bram\b/], score: 0.8 },
        ]);
        return score ? { score, params: {} } : null;
    },
    async plan(params, ctx) {
        const env = envOf(ctx);
        const home = ctx.home || env.USERPROFILE;
        if (!home) {
            return { summary: "I don't know where your files are", needsOk: false };
        }
        const drive = `${nodePath.win32.parse(home).root || 'C:\\'}`;
        const space = await freeSpace(ctx, drive);
        const walk = await walkSizes(ctx, home, { maxMs: ctx.walkMs || 8000 });
        const t = now(ctx);
        // Caches that grow back by themselves: named so the person knows, cleared only by their own tools. Only ones
        // worth naming (50 MB; installers 100 MB) are listed.
        const minCache = typeof ctx.cacheMinBytes === 'number' ? ctx.cacheMinBytes : 50 * 1024 * 1024;
        const caches = [];
        const local = env.LOCALAPPDATA || nodePath.join(home, 'AppData', 'Local');
        const roaming = env.APPDATA || nodePath.join(home, 'AppData', 'Roaming');
        for (const [label, dir, how] of [
            ['npm cache', nodePath.join(local, 'npm-cache'), 'npm cache clean --force'],
            ['npm cache', nodePath.join(roaming, 'npm-cache'), 'npm cache clean --force'],
            ['pip cache', nodePath.join(local, 'pip', 'Cache'), 'pip cache purge'],
            ['Yarn cache', nodePath.join(local, 'Yarn', 'Cache'), 'yarn cache clean'],
        ]) {
            const rel = nodePath.relative(home, dir);
            const known = walk.folders.get(rel.split(/[\\/]/).slice(0, 2).join('\\'));
            const s = rel.split(/[\\/]/).length <= 2 && known !== undefined ? { total: known } : await oldFilesSize(ctx, dir, Infinity, { maxMs: 1500 });
            if (s.total > minCache && !caches.some((c) => c.dir === dir)) {
                caches.push({ label, dir, size: s.total, how });
            }
        }
        const temp = env.TEMP || nodePath.join(local, 'Temp');
        const oldTemp = await oldFilesSize(ctx, temp, t - 7 * 86_400_000);
        if (oldTemp.total > minCache) {
            caches.push({ label: 'Temporary files older than 7 days', dir: temp, size: oldTemp.total, how: 'Storage Sense clears these' });
        }
        const downloads = (ctx.dirs && ctx.dirs.downloads) || nodePath.join(home, 'Downloads');
        let installers = [];
        try {
            const names = await ctx.fs.readdir(downloads);
            for (const n of names.filter((x) => INSTALLER.test(x))) {
                try {
                    const st = await ctx.fs.lstat(nodePath.join(downloads, n));
                    if (st.isFile()) {
                        installers.push({ path: nodePath.join(downloads, n), size: st.size, at: st.mtimeMs });
                    }
                } catch {
                    // Gone.
                }
            }
        } catch {
            installers = [];
        }
        const installerBytes = installers.reduce((s, f) => s + f.size, 0);
        if (installerBytes > minCache * 2) {
            caches.push({ label: `${installers.length} installers in Downloads (already used?)`, dir: downloads, size: installerBytes, how: 'set aside the ones you have installed' });
        }
        const top = [...walk.folders.entries()].filter(([k]) => k.includes('\\')).sort((a, b) => b[1] - a[1]).slice(0, 10);
        const drives = await otherDrives(ctx, drive);
        const details = [];
        if (space) {
            details.push(`${drive.replace(/\\$/, '')} has ${size(space.free)} free of ${size(space.total)}`);
        }
        details.push(...top.slice(0, 4).map(([k, v]) => `${k}: ${size(v)}`));
        details.push(...caches.slice(0, 3).map((c) => `${c.label}: ${size(c.size)} (${c.how})`));
        if (walk.partial) {
            details.push(`I looked for ${Math.round((ctx.walkMs || 8000) / 1000)} s and stopped: sizes are at least these`);
        }
        const moveable = [...top.map(([k, v]) => ({ path: nodePath.join(home, k), size: v })), ...walk.files.slice(0, 10)].filter((x) => !/\\AppData(?:\\|$)/i.test(x.path));
        // A drive with plenty of room is said to be fine first (12 Dec 2026: "free up space" with 182 GB free was answered as
        // if it were full). The biggest folders and Storage Sense stay one yes away for whoever wants to tidy anyway.
        const roomy = space && space.total > 0 && space.free / space.total >= 0.2 && space.free >= 30 * 1024 ** 3;
        const name = drive.replace(/\\$/, '');
        return {
            summary: roomy
                ? `${name} has plenty of room: ${size(space.free)} free of ${size(space.total)}, nothing needs clearing. Want to tidy anyway? Yes opens Storage Sense.`
                : `${space ? `${name} has ${size(space.free)} free. ` : ''}Open Windows' Storage Sense to clear temporary files and the Recycle Bin safely?`,
            details: [...details.slice(0, 7), 'Fyx deletes nothing itself; big folders can be moved to another drive instead'],
            changes: [],
            // The yes opens Storage Sense (nothing changes until the person uses it there).
            needsOk: true,
            offers: [
                { kind: 'open', target: { kind: 'uri', uri: 'ms-settings:storagesense' }, label: "Open Windows' Storage Sense (clears temp files and the Recycle Bin safely)" },
                ...(drives.length ? [{ kind: 'move', label: `Move big folders you pick to ${drives.map((d) => `${d.drive} (${size(d.free)} free)`).join(', ')}`, drives, items: moveable }] : []),
            ],
            caches,
            partial: walk.partial,
            output: { kind: 'table', columns: ['Folder', 'Size'], rows: top.map(([k, v]) => [k, size(v)]) },
        };
    },
    /** Opens Storage Sense; or, when the person picked folders and a drive (plan.picked, plan.moveTo), moves them. */
    async run(plan, ctx) {
        if (Array.isArray(plan.picked) && plan.picked.length && plan.moveTo) {
            const offer = (plan.offers || []).find((o) => o.kind === 'move');
            const allowed = new Set(((offer && offer.items) || []).map((i) => i.path.toLowerCase()));
            const drives = new Set(((offer && offer.drives) || []).map((d) => d.drive.toLowerCase()));
            const target = String(plan.moveTo);
            if (!drives.has(nodePath.win32.parse(target).root.toLowerCase())) {
                return { ok: false, summary: `${target} is not one of the drives with room` };
            }
            const home = ctx.home || envOf(ctx).USERPROFILE;
            const changes = plan.picked.filter((p) => allowed.has(String(p).toLowerCase())).map((p) => ({ op: 'move', from: p, to: nodePath.join(target, 'Moved by Fyx', nodePath.relative(home, p)) }));
            if (!changes.length) {
                return { ok: false, summary: 'None of the picked items can be moved' };
            }
            const r = await ctx.apply(changes);
            return { ok: r.failed.length === 0, summary: r.failed.length ? `Moved ${r.done.length}; ${r.failed.length} could not be moved: ${r.failed[0].error}` : `Moved ${r.done.length} to ${target}`, done: r.done.length, failed: r.failed, undo: r.undo };
        }
        if (typeof ctx.open !== 'function') {
            return { ok: false, summary: 'Opening Settings is not available here' };
        }
        const r = (await ctx.open({ kind: 'uri', uri: 'ms-settings:storagesense' })) || {};
        return r.ok === false ? { ok: false, summary: `Couldn't open Storage Sense: ${r.error || ''}`.trim() } : { ok: true, summary: 'Opened Storage Sense in Settings', done: 1 };
    },
};

// ---------------------------------------------------------------------------------------------------------------

/** Many processes of one app are one app to a person: Chrome's 30 become "chrome". */
function byApp(rows, key) {
    const m = new Map();
    for (const r of rows) {
        const name = String(r.name || '').replace(/\.exe$/i, '');
        const had = m.get(name.toLowerCase()) || { name, value: 0, count: 0 };
        had.value += r[key] || 0;
        had.count++;
        m.set(name.toLowerCase(), had);
    }
    return [...m.values()].filter((x) => !/^(?:idle|system idle process|_total)$/i.test(x.name)).sort((a, b) => b.value - a.value);
}

const slowLaptop = {
    id: 'slow-laptop',
    category: 9,
    title: 'Why your laptop is slow',
    examples: ['my laptop is slow', 'computer is lagging', 'laptop slow ho gaya', "what's using my CPU?", 'pc hang ho raha hai'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\b(?:laptop|computer|system|windows|machine|device)\b/, /\b(?:slow|lag|lags|lagging|laggy|hang|hangs|hanging|freez(?:e|es|ing)|sluggish|heating|hot|stuck)\b/], score: 0.95 },
            { all: [/\bwhats? (?:using|eating|hogging) (?:my |all )?(?:the )?(?:cpu|ram|memory|processor)\b|\bwhat is (?:using|eating) (?:my )?(?:cpu|ram|memory)\b/], score: 0.92 },
            { all: [/\b(?:high|100%?|full) (?:cpu|ram|memory|disk usage)\b|\b(?:cpu|ram|memory) (?:is )?(?:high|full|100)\b/], score: 0.9 },
            { all: [/\bspeed up\b|\bmake (?:it|my laptop|my computer|my pc) faster\b|\brunning slow\b|\bvery slow\b/], score: 0.85 },
        ]);
        return score ? { score, params: {} } : null;
    },
    async plan(params, ctx) {
        const os = ctx.os || require('os');
        const sample = await ps(ctx, 'sample', { timeoutMs: 30_000 });
        let cpu = [];
        let ram = [];
        let startup;
        let note = '';
        const cores = (os.cpus && os.cpus().length) || 1;
        if (sample.ok && sample.data) {
            const procs = asArray(sample.data.procs);
            const secs = (Number(sample.data.ms) || 1000) / 1000;
            cpu = byApp(procs.filter((p) => typeof p.Cpu === 'number' && typeof p.Before === 'number').map((p) => ({ name: p.Name, pct: Math.max(0, ((p.Cpu - p.Before) / secs / cores) * 100) })), 'pct');
            ram = byApp(procs.map((p) => ({ name: p.Name, mem: Number(p.Ws) || 0 })), 'mem');
            startup = typeof sample.data.startup === 'number' ? sample.data.startup : undefined;
        } else {
            const pr = await processes(ctx);
            ram = byApp((pr.list || []).map((p) => ({ name: p.name, mem: p.memory || 0 })), 'mem');
            note = 'I could not measure the processor this time, only memory';
        }
        const total = os.totalmem();
        const free = os.freemem();
        const home = ctx.home || envOf(ctx).USERPROFILE || 'C:\\';
        const drive = nodePath.win32.parse(home).root || 'C:\\';
        const disk = await freeSpace(ctx, drive);
        // What slows it down NOW leads, heaviest first (12 Dec 2026, the owner's laptop: memory 85% used with Chrome at 5.9 GB,
        // and the answer led with "15 apps start with Windows", which only slows the start). Startup apps are a tip after.
        const TASK_MANAGER = { kind: 'app', name: 'task manager' };
        const causes = [];
        const busy = cpu.filter((c) => c.value >= 25);
        if (busy.length) {
            causes.push({ weight: 50 + busy[0].value, open: TASK_MANAGER, text: `${busy[0].name} is using ${Math.round(busy[0].value)}% of the processor. If you don't need it now, close it.` });
        }
        const used = total ? 1 - free / total : 0;
        const usedPct = Math.round(used * 100);
        if (usedPct >= 80) {
            const heavy = ram[0];
            causes.push({
                weight: used * 100,
                open: TASK_MANAGER,
                text: `Memory is ${usedPct >= 85 ? 'nearly full' : 'running low'}: ${usedPct}% used, ${size(free)} free of ${size(total)}.${heavy ? ` ${heavy.name} alone uses ${size(heavy.value)}${heavy.count > 3 ? ` across ${heavy.count} windows and tabs` : ''}; closing some of it helps most.` : ''}`,
            });
        }
        if (disk && disk.free / disk.total < 0.1) {
            causes.push({ weight: 90, open: { kind: 'uri', uri: 'ms-settings:storagesense' }, text: `${drive.replace(/\\$/, '')} is nearly full (${size(disk.free)} free); Windows slows down when it has no room. Ask me "free up space".` });
        }
        causes.sort((a, b) => b.weight - a.weight);
        const tips = causes.map((c) => c.text);
        const manyStartup = startup !== undefined && startup > 8;
        if (manyStartup) {
            tips.push(`${startup} apps start with Windows. Turning off the ones you don't need makes start-up faster (Settings > Apps > Startup).`);
        }
        if (!tips.length) {
            tips.push(busy.length || cpu.length ? 'Nothing stands out right now: the processor and memory have room. If it was slow a moment ago, it may have been an update or a scan that has finished.' : 'Memory has room. If it is slow, a restart often clears it.');
        }
        const details = [
            ...(cpu.length ? [`Processor now: ${cpu.slice(0, 3).map((c) => `${c.name} ${Math.round(c.value)}%`).join(', ')}`] : []),
            ...(ram.length ? [`Memory: ${ram.slice(0, 3).map((r) => `${r.name} ${size(r.value)}`).join(', ')}`] : []),
            `Free memory: ${size(free)} of ${size(total)}`,
            ...(disk ? [`Free disk: ${size(disk.free)} of ${size(disk.total)}`] : []),
            ...(startup !== undefined ? [`Apps starting with Windows: ${startup}`] : []),
            ...(note ? [note] : []),
        ];
        // The yes opens the place to fix the cause that leads: Task Manager to close the heavy app, Storage Sense for a full
        // drive, the Startup apps page when only startup is the problem. Fyx itself closes nothing.
        const lead = causes[0];
        const open = lead ? lead.open : manyStartup ? { kind: 'uri', uri: 'ms-settings:startupapps' } : TASK_MANAGER;
        const offer = !lead && !manyStartup ? '' : open === TASK_MANAGER ? 'Yes opens Task Manager, where you can close it' : open.uri === 'ms-settings:storagesense' ? 'Yes opens Storage Sense in Settings' : 'Yes opens Startup apps in Settings, where you can turn them off';
        return {
            summary: tips[0],
            details: [...tips.slice(1), ...details].slice(0, offer ? 7 : 8).concat(offer ? [offer] : []),
            changes: [],
            // Only an offer worth a yes: a real cause to go and fix.
            needsOk: !!offer,
            open,
            output: { kind: 'table', columns: ['App', 'Processor', 'Memory'], rows: ram.slice(0, 8).map((r) => [r.name, (() => { const c = cpu.find((x) => x.name.toLowerCase() === r.name.toLowerCase()); return c ? `${Math.round(c.value)}%` : ''; })(), size(r.value)]) },
        };
    },
    async run(plan, ctx) {
        if (typeof ctx.open !== 'function' || !plan.open) {
            return { ok: false, summary: 'Opening Settings is not available here' };
        }
        const r = (await ctx.open(plan.open)) || {};
        const opened = plan.open.kind !== 'uri' ? 'Opened Task Manager' : plan.open.uri === 'ms-settings:storagesense' ? 'Opened Storage Sense in Settings' : 'Opened Startup apps in Settings';
        return r.ok === false ? { ok: false, summary: `Couldn't open it: ${r.error || ''}`.trim() } : { ok: true, summary: opened, done: 1 };
    },
};

// ---------------------------------------------------------------------------------------------------------------

/** What people call an app → how its program is named. */
const APP_NAMES = [
    [/^(?:google )?chrome$/, /^chrome$/i],
    [/^(?:microsoft )?edge$/, /^msedge$/i],
    [/^(?:vs ?code|vscode|visual studio code|code)$/, /^code$/i],
    [/^(?:ms |microsoft )?word$/, /^winword$/i],
    [/^(?:ms |microsoft )?excel$/, /^excel$/i],
    [/^(?:ms |microsoft )?(?:powerpoint|ppt)$/, /^powerpnt$/i],
    [/^(?:ms |microsoft )?outlook$/, /^(?:outlook|olk)$/i],
    [/^(?:ms |microsoft )?teams$/, /^(?:ms-teams|teams)$/i],
    [/^(?:file explorer|explorer|this pc)$/, /^explorer$/i],
    [/^whatsapp$/, /^whatsapp(?:\.root)?$/i],
    [/^zoom$/, /^zoom$/i],
    [/^spotify$/, /^spotify$/i],
    [/^discord$/, /^discord$/i],
    [/^slack$/, /^slack$/i],
    [/^(?:photoshop|ps)$/, /^photoshop$/i],
    [/^firefox$/, /^firefox$/i],
    [/^notepad$/, /^notepad$/i],
    [/^steam$/, /^steam$/i],
    [/^obs$/, /^obs64$/i],
];

/** The app named in "chrome is not opening", "excel hang ho gaya", "can't open vs code". */
function appFrom(text) {
    const t = String(text || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9+ .-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const after = /\b(?:open|opening|start|starting|launch|launching|restart|reopen)\s+(?:my |the )?([a-z0-9+ .-]{2,30}?)(?:\s+(?:app|again|please|anymore|at all))?$/.exec(t);
    if (after && !/^(?:it|this|that|nahi|not)\b/.test(after[1])) {
        return after[1].trim();
    }
    const before = /^(?:why |my |the |is |does |hey fyx |fyx )*([a-z0-9+ .-]{2,30}?)\s+(?:app\s+)?(?:is |isnt |is not |wont |won t |doesnt |does not |not |keeps |has |hai |kyu |nahi |hang|freez|froze|stuck|crash|frozen|not responding|khul|band|atak|open nahi)/.exec(t);
    return before ? before[1].replace(/\s+app$/, '').trim() : '';
}

const NOT_AN_APP = /\b(?:formulas?|functions?|macros?|mic|mike|microphone|camera|webcam|cam|printer|scanner|speakers?|headphones?|earphones?|headset|earbuds|charger|charging|battery|touchpad|trackpad|hotspot|otp|upi|payment|link|links|website|site|page|video|videos|audio|volume|brightness|keys?|button|shortcut|copy|paste|login|sign ?in|password|update|updates|search|filter|cell|sheet|tab|extension|plugin|font|share|screen ?share|notifications?|sync|backup)\b/;

const SYSTEM_WORDS = /^(?:laptop|computer|pc|system|windows|machine|internet|wifi|server|dev server|port|download|downloads|project|my project|it|this|that|screen|mouse|keyboard|sound|audio|bluetooth)$/i;

const appNotOpening = {
    id: 'app-not-opening',
    category: 9,
    title: "An app that won't open or is frozen",
    examples: ['chrome is not opening', 'excel is not responding', 'vs code froze', 'teams hang ho gaya', 'whatsapp khul nahi raha'],
    match(text) {
        const app = appFrom(text);
        if (!app || SYSTEM_WORDS.test(app) || /\b(?:server|port|download|downloads|project|laptop|computer|pc|system|wifi|internet|disk|drive)\b/.test(app)) {
            return null;
        }
        // A part of the computer, a thing inside an app, or a website is not an app to restart (12 Dec audit, finding 15:
        // "excel formula not working", "mic is not working in zoom", "printer not working", "youtube is not loading").
        if (NOT_AN_APP.test(app) || /\b(?:in|on|with|during)\s+\w/.test(app) || (!APP_NAMES.some(([said]) => said.test(app)) && require('../../sites').siteFor(`open ${app}`))) {
            return null;
        }
        const score = scoreRules(text, [
            { all: [/\b(?:not|wont|won t|doesnt|cant|can t|isnt)\b/, /\b(?:open|opening|start|starting|launch|launching|respond|responding|load|loading|work|working)\b/], score: 0.88 },
            { all: [/\b(?:frozen|froze|freezing|freezes|stuck|hung|hang|hanging|not responding|crashed|crashing|crashes)\b/], score: 0.88 },
            { all: [/\bopen\b/, /\bnot\b/], score: 0.85 },
            { all: [/\bclosed\b|\bstuck\b/], score: 0.8 },
        ]);
        return score ? { score, params: { app } } : null;
    },
    async plan(params, ctx) {
        const app = String(params.app || '').toLowerCase();
        const known = APP_NAMES.find(([said]) => said.test(app));
        const r = await ps(ctx, 'windows');
        let rows;
        let responding = true;
        if (r.ok) {
            rows = asArray(r.data).map((p) => ({ pid: p.Id, name: `${p.ProcessName}.exe`, base: p.ProcessName, responding: p.Responding, window: Number(p.Window) || 0, title: p.MainWindowTitle || '', exe: p.Path || null, sessionId: p.SessionId, started: p.Started ? Date.parse(p.Started) : undefined }));
        } else {
            const pr = await processes(ctx);
            rows = (pr.list || []).map((p) => ({ ...p, base: p.name.replace(/\.exe$/i, ''), responding: undefined, window: 0, title: '' }));
            responding = false;
        }
        const words = app.replace(/[^a-z0-9]+/g, '');
        const mine = rows.filter((p) => (known ? known[1].test(p.base) : p.base.toLowerCase().replace(/[^a-z0-9]+/g, '') === words || (words.length >= 4 && p.base.toLowerCase().replace(/[^a-z0-9]+/g, '').startsWith(words))));
        const label = known ? params.app : params.app;
        const all = (await processes(ctx)).list || rows;
        if (!mine.length) {
            return {
                summary: `${label} isn't running. Open it?`,
                details: ['If it closes again as soon as it opens, it may need an update or a repair (Settings > Apps > Installed apps > ... > Modify)'],
                changes: [],
                needsOk: true,
                open: { kind: 'app', name: params.app },
            };
        }
        const verdicts = mine.map((p) => ({ p, v: stopVerdict({ ...p, name: p.name, denied: false }, all.length ? all : rows, ctx) }));
        const blocked = verdicts.find((x) => !x.v.ok);
        if (blocked) {
            return { summary: `${label} is part of Windows or another account, so I won't restart it`, details: [blocked.v.why, 'Task Manager (Ctrl+Shift+Esc) can restart Windows Explorer if the taskbar is stuck'], needsOk: false, changes: [] };
        }
        const hung = mine.filter((p) => p.window && p.responding === false);
        const windows = mine.filter((p) => p.window);
        const exe = (mine.find((p) => p.exe) || {}).exe;
        let summary;
        let details;
        if (hung.length) {
            summary = `${label} is not responding${hung[0].title ? ` ("${hung[0].title.slice(0, 60)}")` : ''}. Restart it?`;
            details = ['Anything not saved in it may be lost', 'Windows sometimes recovers on its own: waiting a minute is fine too'];
        } else if (!windows.length && responding) {
            summary = `${label} is running in the background with no window (often stuck while starting). Restart it?`;
            details = [`${mine.length} ${label} process${mine.length === 1 ? '' : 'es'} with no window`];
        } else if (responding) {
            summary = `${label} is running and answering${windows[0] && windows[0].title ? ` ("${windows[0].title.slice(0, 60)}")` : ''}. It may be open behind other windows or on another desktop. Restart it anyway?`;
            details = ['Press Alt+Tab to look for its window first'];
        } else {
            summary = `${label} is running (I couldn't tell if it is frozen). Restart it?`;
            details = [];
        }
        if (!exe) {
            details.push("I can stop it, but I couldn't see its program to start it again: open it yourself after");
        }
        return {
            summary,
            details,
            changes: [{ op: 'restart', pids: mine.map((p) => p.pid), base: mine[0].base, exe, app: params.app, started: Object.fromEntries(mine.map((p) => [p.pid, p.started])) }],
            needsOk: true,
        };
    },
    async run(plan, ctx) {
        if (plan.open && !(plan.changes || []).length) {
            if (typeof ctx.open !== 'function') {
                return { ok: false, summary: 'Opening apps is not available here' };
            }
            const r = (await ctx.open(plan.open)) || {};
            return r.ok === false ? { ok: false, summary: `I couldn't open ${plan.open.name}: ${r.error || 'not found'}` } : { ok: true, summary: `Opened ${plan.open.name}`, done: 1 };
        }
        const c = (plan.changes || []).find((x) => x.op === 'restart');
        if (!c) {
            return { ok: false, summary: plan.summary };
        }
        const pr = await processes(ctx);
        const list = pr.list || [];
        let stopped = 0;
        const failed = [];
        for (const pid of c.pids) {
            const p = list.find((x) => x.pid === pid);
            if (!p || p.name.replace(/\.exe$/i, '').toLowerCase() !== String(c.base).toLowerCase()) {
                continue;
            }
            const v = stopVerdict(p, list, ctx);
            if (!v.ok) {
                failed.push({ change: c, error: v.why });
                continue;
            }
            const r = await stopProcess(ctx, pid);
            if (r.ok) {
                stopped++;
            } else {
                failed.push({ change: c, error: r.error });
            }
        }
        if (failed.length) {
            return { ok: false, summary: `I couldn't stop ${c.app}: ${failed[0].error}`, done: stopped, failed };
        }
        if (ctx.wait) {
            await ctx.wait(1500);
        }
        if (typeof ctx.open !== 'function') {
            return { ok: true, summary: `Stopped ${c.app}; open it again yourself`, done: stopped };
        }
        const r = (await ctx.open(c.exe ? { kind: 'exe', path: c.exe } : { kind: 'app', name: c.app })) || {};
        return r.ok === false ? { ok: false, summary: `Stopped ${c.app}, but it didn't start again: ${r.error || ''}`.trim(), done: stopped } : { ok: true, summary: `Restarted ${c.app}`, done: stopped + 1 };
    },
};

// ---------------------------------------------------------------------------------------------------------------

const PARTIAL = /\.(?:crdownload|part|partial|download|opdownload)$/i;

const failedDownloads = {
    id: 'failed-downloads',
    category: 9,
    title: 'Clear failed downloads',
    examples: ['clean up failed downloads', 'my download got stuck', 'remove .crdownload files', 'incomplete downloads', 'download atak gaya'],
    match(text) {
        const score = scoreRules(text, [
            { all: [/\b(?:failed|broken|incomplete|half|partial|unfinished|interrupted|stuck|corrupt|corrupted)\b/, /\bdownloads?\b|\bdownloaded\b/], score: 0.93 },
            { all: [/\bdownloads?\b/, /\b(?:failed|stuck|not finish|didnt finish|didn t finish|never finished|stopped)\b/], score: 0.92 },
            { all: [/\bcrdownload\b|\.part\b|\bpart files?\b/], score: 0.95 },
        ]);
        return score ? { score, params: {} } : null;
    },
    async plan(params, ctx) {
        const dir = (ctx.dirs && ctx.dirs.downloads) || (ctx.home && nodePath.join(ctx.home, 'Downloads'));
        if (!dir) {
            return { summary: "I don't know where your Downloads folder is", needsOk: false };
        }
        const t = now(ctx);
        const found = [];
        const recent = [];
        const look = async (folder, depth) => {
            let entries;
            try {
                entries = await ctx.fs.readdir(folder, { withFileTypes: true });
            } catch {
                return;
            }
            for (const e of entries) {
                const full = nodePath.join(folder, e.name);
                if (e.isDirectory() && depth < 1 && !(e.isSymbolicLink && e.isSymbolicLink())) {
                    await look(full, depth + 1);
                } else if (e.isFile() && PARTIAL.test(e.name)) {
                    try {
                        const st = await ctx.fs.stat(full);
                        (t - st.mtimeMs < 5 * 60_000 ? recent : found).push({ path: full, size: st.size, at: st.mtimeMs });
                    } catch {
                        // Gone (the download just finished).
                    }
                }
            }
        };
        await look(dir, 0);
        if (!found.length) {
            return { summary: recent.length ? `${recent.length} download${recent.length === 1 ? ' is' : 's are'} still going, so I left ${recent.length === 1 ? 'it' : 'them'} alone` : 'No failed downloads in Downloads', details: recent.map((f) => nodePath.win32.basename(f.path)), needsOk: false, changes: [] };
        }
        const total = found.reduce((s, f) => s + f.size, 0);
        return {
            summary: `Set aside ${found.length} failed download${found.length === 1 ? '' : 's'} (${size(total)})`,
            details: [
                ...found.slice(0, 6).map((f) => `${nodePath.win32.basename(f.path)}, ${size(f.size)}, ${ago(f.at, t)}`),
                ...(recent.length ? [`Left alone, still downloading: ${recent.length}`] : []),
                "To try again, open your browser's downloads (Ctrl+J) and press Retry",
            ].slice(0, 8),
            changes: found.map((f) => ({ op: 'aside', from: f.path })),
            needsOk: true,
            output: { kind: 'files', items: found.map((f) => ({ path: f.path, why: `unfinished download, ${size(f.size)}` })) },
        };
    },
    async run(plan, ctx) {
        const r = await ctx.apply(plan.changes || []);
        return { ok: r.failed.length === 0, summary: r.failed.length ? `Set aside ${r.done.length}; ${r.failed.length} could not be moved (${r.failed[0].error})` : `Set aside ${r.done.length} failed download${r.done.length === 1 ? '' : 's'}`, done: r.done.length, failed: r.failed, undo: r.undo };
    },
};

module.exports = { skills: [diskFull, slowLaptop, appNotOpening, failedDownloads], walkSizes, appFrom, byApp, freeSpace };
