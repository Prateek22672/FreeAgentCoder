'use strict';

/**
 * Life admin (category 10), built on the same pieces as the file skills:
 *   file-receipts       invoices and receipts lying in Downloads/Desktop/Documents → Documents/Invoices/YYYY/MM + expenses.csv
 *   file-certificates   certificates lying in Downloads/Desktop → Documents/Certificates (clear names when sure)
 *   travel-folder       tickets, boarding passes and hotel bookings for a trip → COPIED into Documents/Fyx/Travel - <when>
 *   photos-by-date      loose photos → Pictures/YYYY/YYYY-MM, by the camera's own date (EXIF), else the name, else the file
 *   backup-folder       a folder copied to another place; unchanged files skipped, changed ones keep the older backup
 *                       beside them; nothing in the backup is ever deleted (no mirroring)
 */

const nodePath = require('path');
const { base, words, hasWord, leaveAlone, walk, plural, isInside, samePath, safeName, ymd, fileTime, powershell, lastJson, pathsIn, isPartial, isSystemName, isShortcut } = require('./common');
const { nameIs, guessKind, textIs, KINDS } = require('./kinds');
const { textOf } = require('./text');
const { readInvoice, invoiceName, datesIn } = require('./invoice');
const { nameFor } = require('./names');
const { photoDate } = require('./exif');
const { topicWords, startOfDay, DAY } = require('./ask');
const { resolveFolder, runPlan, applyVia, onlineOnly } = require('./apply');
const { addToLedger, ledgerRow } = require('./invoice-watch');

const DOCS = new Set(['.pdf', '.docx', '.txt', '.rtf']);
const PICS = new Set(['.jpg', '.jpeg', '.png', '.heic', '.webp']);

/** Loose files to look at: Downloads and Desktop (top level), Documents one level down, minus `exclude` folders. */
async function looseFiles(c, { documentsDepth = 1, exclude = [] } = {}) {
    const out = [];
    const spots = [
        [c.dirs.downloads, 0, 'Downloads'],
        [c.dirs.desktop, 0, 'Desktop'],
        [c.dirs.documents, documentsDepth, 'Documents'],
    ];
    for (const [root, depth, label] of spots) {
        const r = await walk(root, c, { maxDepth: depth, maxFiles: 5000, deadline: Date.now() + 5000 });
        for (const f of r.files) {
            if (exclude.some((x) => isInside(f.path, x))) {
                continue;
            }
            out.push({ ...f, from: label });
        }
    }
    return out;
}

/* ---------- file-receipts ---------- */

const ORGANISE = ['organise', 'organize', 'file', 'sort', 'arrange', 'put away', 'tidy', 'clean up', 'manage', 'track', 'collect', 'gather', 'saaf', 'set kar', 'record', 'log'];

const receipts = {
    id: 'file-receipts',
    category: 10,
    title: 'File your bills and receipts',
    examples: ['organise my invoices', 'file my bills and receipts', 'track my expenses from receipts', 'invoices ko sort karo'],
    match(text) {
        const ws = words(text);
        const joined = ` ${ws.join(' ')} `;
        if (!hasWord(ws, ['invoice', 'invoices', 'bills', 'receipt', 'receipts', 'expenses', 'invoce', 'reciepts']) && !/\bbill\b/.test(joined)) {
            return null;
        }
        if (/\b(whenever|every time|automatically|jab bhi|from now on)\b/.test(joined) || /^\s*(find|where|search|show)\b/i.test(text) || /\b(rename|duplicates?)\b/.test(joined)) {
            return null;
        }
        return hasWord(ws, ORGANISE) ? { score: 0.9, params: { text: String(text) } } : null;
    },
    async plan(params, ctx) {
        const c = base(ctx);
        const root = nodePath.join(c.dirs.documents, 'Invoices');
        const files = (await looseFiles(c, { exclude: [root] })).filter((f) => DOCS.has(nodePath.extname(f.name).toLowerCase()) || (PICS.has(nodePath.extname(f.name).toLowerCase()) && nameIs('invoice', f.name)));
        const online = await onlineOnly(files.map((f) => f.path), c);
        const budget = Date.now() + 25000;
        const found = [];
        const left = [];
        for (const f of files) {
            if (online.has(f.path.toLowerCase()) || Date.now() > budget) {
                continue;
            }
            const st = { mtimeMs: f.mtimeMs, birthtimeMs: f.birthtimeMs };
            const skip = await leaveAlone(f.path, st, c);
            const byName = nameIs('invoice', f.name);
            if (skip) {
                if (byName) {
                    left.push(`${f.name}: ${skip}`);
                }
                continue;
            }
            const t = await textOf(f.path, c, { ocr: !!params.ocr });
            const info = t.text ? readInvoice(t.text, f.name) : null;
            if (info && info.invoice) {
                found.push({ f, info });
            } else if (byName) {
                left.push(`${f.name}: ${t.text ? 'named like a bill but does not read like one' : t.error || 'could not read it'}`);
            }
        }
        const changes = [];
        const dirs = new Set();
        const rows = [];
        for (const { f, info } of found) {
            const d = info.date || new Date(fileTime(f));
            const dir = nodePath.join(root, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'));
            if (!dirs.has(dir)) {
                dirs.add(dir);
                changes.push({ op: 'mkdir', path: dir });
            }
            const name = invoiceName(info, nodePath.extname(f.name).toLowerCase()) || f.name;
            changes.push({ op: 'move', from: f.path, to: nodePath.join(dir, safeName(name)) });
            rows.push([f.name, nodePath.relative(c.dirs.documents, nodePath.join(dir, safeName(name))), info.confident ? 'renamed' : 'kept its name (not sure of all details)']);
        }
        return {
            summary: found.length ? `File ${plural(found.length, 'bill or receipt', 'bills and receipts')} into Documents › Invoices by month, and list them in expenses.csv` : 'No bills or receipts lying around in Downloads, Desktop or Documents.',
            details: [...rows.slice(0, 6).map((r) => `${r[0]} → ${r[1]}`), ...(left.length ? [`Left alone: ${left.slice(0, 2).join('; ')}`] : [])].slice(0, 8),
            changes,
            needsOk: found.length > 0,
            output: { kind: 'table', columns: ['File', 'Goes to', 'Name'], rows },
            ledger: { csv: nodePath.join(root, 'expenses.csv'), items: found.map(({ f, info }) => ({ from: f.path, name: f.name, info })) },
        };
    },
    async run(planned, ctx) {
        const c = base(ctx);
        const r = await applyVia(c, planned.changes || []);
        const moved = r.done.filter((d) => d.op === 'move');
        const rows = [];
        for (const m of moved) {
            const item = planned.ledger.items.find((i) => samePath(i.from, m.from));
            if (item) {
                rows.push(ledgerRow(item.info, m.to, item.name, c.now()));
            }
        }
        let ledger = null;
        if (rows.length) {
            ledger = await addToLedger(planned.ledger.csv, rows, c);
        }
        const undo = [...((ledger && ledger.undo) || []), ...r.undo];
        const failed = r.failed || [];
        return {
            ok: failed.length === 0,
            summary: `Filed ${plural(moved.length, 'bill')}${ledger ? ` and ${ledger.created ? 'started' : 'updated'} expenses.csv` : ''}.${failed.length ? ` ${plural(failed.length, 'file')} could not be moved (${failed[0].error}).` : ''}`,
            done: moved.length,
            failed,
            undo,
            output: ledger ? { kind: 'file', path: ledger.file } : undefined,
        };
    },
};

/* ---------- file-certificates ---------- */

const certificates = {
    id: 'file-certificates',
    category: 10,
    title: 'Keep certificates together',
    examples: ['organise my certificates', 'put all my certificates in one folder', 'certificates ek jagah rakh do'],
    match(text) {
        const ws = words(text);
        const joined = ` ${ws.join(' ')} `;
        if (!hasWord(ws, ['certificate', 'certificates', 'certifcates', 'certificats', 'certs'])) {
            return null;
        }
        if (/^\s*(find|where|search|show)\b/i.test(text) || /\b(prepare|interview|application|rename|duplicates?)\b/.test(joined)) {
            return null;
        }
        return hasWord(ws, [...ORGANISE, 'put', 'keep', 'one folder', 'together', 'ek jagah', 'rakh']) ? { score: 0.9, params: { text: String(text) } } : null;
    },
    async plan(params, ctx) {
        const c = base(ctx);
        const target = nodePath.join(c.dirs.documents, 'Certificates');
        const files = (await looseFiles(c, { documentsDepth: 2, exclude: [target] })).filter((f) => DOCS.has(nodePath.extname(f.name).toLowerCase()) || PICS.has(nodePath.extname(f.name).toLowerCase()));
        const online = await onlineOnly(files.map((f) => f.path), c);
        const budget = Date.now() + 25000;
        const moves = [];
        const stay = [];
        for (const f of files) {
            const ext = nodePath.extname(f.name).toLowerCase();
            const skip = await leaveAlone(f.path, { mtimeMs: f.mtimeMs, birthtimeMs: f.birthtimeMs }, c);
            if (skip) {
                continue;
            }
            let text = '';
            if (DOCS.has(ext) && !online.has(f.path.toLowerCase()) && Date.now() < budget) {
                text = (await textOf(f.path, c)).text;
            }
            const isCert = text ? guessKind(f.name, text) === 'certificate' : nameIs('certificate', f.name);
            if (!isCert) {
                continue;
            }
            if (f.from === 'Documents') {
                stay.push(f);
                continue;
            }
            const better = text ? nameFor('certificate', text, { ext, fileName: f.name }) : {};
            moves.push({ f, name: better.name || f.name, renamed: !!better.name });
        }
        const changes = moves.length ? [{ op: 'mkdir', path: target }, ...moves.map((m) => ({ op: 'move', from: m.f.path, to: nodePath.join(target, m.name) }))] : [];
        const details = moves.slice(0, 6).map((m) => `${m.f.name}${m.renamed ? ` → ${m.name}` : ''}`);
        if (stay.length) {
            details.push(`${plural(stay.length, 'certificate')} already in Documents stay where they are.`);
        }
        return {
            summary: moves.length ? `Move ${plural(moves.length, 'certificate')} from Downloads/Desktop into Documents › Certificates` : 'No loose certificates in Downloads or Desktop.',
            details: details.slice(0, 8),
            changes,
            needsOk: moves.length > 0,
            output: { kind: 'table', columns: ['File', 'New name', 'From'], rows: moves.map((m) => [m.f.name, m.name, m.f.from]) },
        };
    },
    async run(planned, ctx) {
        return runPlan(planned, ctx, { verb: 'Moved', noun: 'certificate' });
    },
};

/* ---------- travel-folder ---------- */

const TRAVEL_WORDS = ['trip', 'travel', 'travelling', 'traveling', 'journey', 'flight', 'flights', 'train', 'tickets', 'ticket', 'boarding', 'hotel', 'vacation', 'holiday', 'yatra', 'itinerary', 'bookings'];
const MONTHS_FULL = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The dates a trip request means, looking forward: { from, to, label, said }. */
function tripWindow(text, now) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    const today = startOfDay(now);
    const monday = today - ((new Date(today).getDay() + 6) % 7) * DAY;
    if (/\b(tomorrow|kal)\b/.test(joined)) {
        return { from: today + DAY, to: today + 2 * DAY, label: 'tomorrow', said: true };
    }
    if (/\bthis weekend\b/.test(joined)) {
        return { from: monday + 4 * DAY, to: monday + 7 * DAY, label: 'this weekend', said: true };
    }
    if (/\bnext week\b|\bagle hafte\b/.test(joined)) {
        return { from: monday + 7 * DAY, to: monday + 14 * DAY, label: 'next week', said: true };
    }
    if (/\bthis week\b/.test(joined)) {
        return { from: today, to: monday + 7 * DAY, label: 'this week', said: true };
    }
    if (/\bnext month\b|\bagle mahine\b/.test(joined)) {
        const d = new Date(now);
        return { from: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(), to: new Date(d.getFullYear(), d.getMonth() + 2, 1).getTime(), label: 'next month', said: true };
    }
    const dated = datesIn(text);
    if (dated.length) {
        const d = startOfDay(dated[0].date.getTime());
        return { from: d - 2 * DAY, to: d + 5 * DAY, label: ymd(d), said: true };
    }
    for (let i = 0; i < ws.length; i++) {
        const idx = MONTHS_FULL.findIndex((m) => m === ws[i] || (ws[i].length >= 3 && m.startsWith(ws[i]) && ws[i] !== 'may' && ws[i] !== 'mar'));
        if (idx >= 0) {
            const d = new Date(now);
            const y = idx < d.getMonth() ? d.getFullYear() + 1 : d.getFullYear();
            return { from: new Date(y, idx, 1).getTime(), to: new Date(y, idx + 1, 1).getTime(), label: new Date(y, idx, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), said: true };
        }
    }
    return { from: today - 7 * DAY, to: today + 180 * DAY, label: 'upcoming', said: false };
}

const travel = {
    id: 'travel-folder',
    category: 10,
    title: 'Gather your travel documents',
    examples: ['put my tickets for the Goa trip in one folder', 'collect my travel documents for next week', 'flight aur hotel booking ek folder mein rakh do'],
    match(text) {
        const ws = words(text);
        const joined = ` ${ws.join(' ')} `;
        if (!hasWord(ws, TRAVEL_WORDS) && !/\bboarding pass(es)?\b/.test(joined)) {
            return null;
        }
        if (/^\s*(find|where|search|show)\b/i.test(text) && !/\bfolder\b/.test(joined)) {
            return null;
        }
        const verb = hasWord(ws, ['prepare', 'collect', 'gather', 'put', 'keep', 'organise', 'organize', 'folder', 'together', 'ready', 'ek jagah', 'rakh', 'bundle', 'documents']);
        return verb ? { score: 0.9, params: { text: String(text) } } : null;
    },
    async plan(params, ctx) {
        const c = base(ctx);
        const text = params.text || '';
        const win = tripWindow(text, c.now());
        const topic = topicWords(text, { extraUsed: [...TRAVEL_WORDS, 'pass', 'passes', 'next', 'tomorrow', 'weekend', 'agle', 'hafte', 'mahine', 'aur', ...MONTHS_FULL] });
        const places = topic.terms.filter((t) => !/^\d+$/.test(t));
        const files = (await looseFiles(c, { documentsDepth: 3, exclude: [nodePath.join(c.dirs.documents, 'Fyx')] })).filter((f) => DOCS.has(nodePath.extname(f.name).toLowerCase()) || PICS.has(nodePath.extname(f.name).toLowerCase()));
        const online = await onlineOnly(files.map((f) => f.path), c);
        const budget = Date.now() + 25000;
        const picked = [];
        const maybe = [];
        for (const f of files.sort((a, b) => b.time - a.time)) {
            if (Date.now() > budget || isPartial(f.name)) {
                break;
            }
            const ext = nodePath.extname(f.name).toLowerCase();
            let text = '';
            if (DOCS.has(ext) && !online.has(f.path.toLowerCase())) {
                text = (await textOf(f.path, c)).text;
            }
            const isTicket = (text && textIs('ticket', text).yes) || (!text && nameIs('ticket', f.name));
            if (!isTicket) {
                continue;
            }
            const lower = `${text} ${f.name}`.toLowerCase();
            if (places.length && !places.every((p) => lower.includes(p))) {
                continue;
            }
            const inside = datesIn(text).map((d) => d.date.getTime()).filter((t) => t >= win.from && t < win.to);
            if (inside.length) {
                picked.push({ f, why: `${KINDS.ticket.label} for ${ymd(Math.min(...inside))}${places.length ? `, mentions ${places.join(', ')}` : ''}` });
            } else if (!win.said && !datesIn(text).length && c.now() - f.time < 60 * DAY) {
                maybe.push({ f, why: 'a booking saved lately (no date found inside)' });
            }
        }
        const all = [...picked, ...maybe];
        const label = safeName(`Travel - ${places.length ? `${places.map((p) => p[0].toUpperCase() + p.slice(1)).join(' ')} ` : ''}${win.label}`, 60);
        const target = nodePath.join(c.dirs.documents, 'Fyx', label);
        if (!all.length) {
            return { summary: `No tickets or bookings found for ${places.length ? `${places.join(', ')} ` : ''}${win.label}.`, details: ['Looked in Downloads, Desktop and Documents.'], changes: [], needsOk: false };
        }
        const index = [`# ${label}`, '', `Copies put together by Fyx on ${ymd(c.now())}; the originals are where they were.`, '', ...all.map((x) => `- **${x.f.name}**: ${x.why} (from ${x.f.path})`), ''].join('\n');
        return {
            summary: `Copy ${plural(all.length, 'ticket or booking', 'tickets and bookings')} into Documents › Fyx › ${label}`,
            details: all.slice(0, 8).map((x) => `${x.f.name}: ${x.why}`),
            changes: [{ op: 'mkdir', path: target }, ...all.map((x) => ({ op: 'copy', from: x.f.path, to: nodePath.join(target, x.f.name) })), { op: 'write', path: nodePath.join(target, 'index.md'), content: index }],
            needsOk: true,
            output: { kind: 'files', items: all.map((x) => ({ path: x.f.path, why: x.why })) },
            folder: target,
        };
    },
    async run(planned, ctx) {
        const r = await runPlan(planned, ctx, { verb: 'Copied', noun: 'file' });
        r.output = { kind: 'file', path: planned.folder };
        return r;
    },
};

/* ---------- photos-by-date ---------- */

const PHOTO_EXTS = new Set(['.jpg', '.jpeg', '.jfif', '.png', '.heic', '.heif', '.webp', '.dng', '.cr2', '.nef', '.arw', '.gif', '.bmp', '.tif', '.tiff']);

const photos = {
    id: 'photos-by-date',
    category: 10,
    title: 'Sort photos by date',
    examples: ['sort my photos by date', 'organise my pictures month wise', 'photos ko date ke hisaab se rakho'],
    match(text) {
        const ws = words(text);
        const joined = ` ${ws.join(' ')} `;
        if (!hasWord(ws, ['photos', 'photo', 'pictures', 'pics', 'images', 'photographs', 'tasveer', 'tasveeren', 'photu'])) {
            return null;
        }
        const byDate = /\b(by|according to|as per|ke hisaab se|ke hisab se) (the )?(date|dates|month|months|year|years|day)\b|\b(date|month|year|day) ?wise\b|\b(datewise|monthwise|yearwise)\b/.test(joined);
        const verb = hasWord(ws, ['sort', 'organise', 'organize', 'arrange', 'group', 'file', 'tidy', 'rakho', 'saaf']);
        if (byDate && verb) {
            return { score: 0.93, params: { text: String(text) } };
        }
        if (verb && /\b(my )?(photos|pictures|pics)\b/.test(joined) && !/\b(downloads?|desktop)\b/.test(joined)) {
            return { score: 0.8, params: { text: String(text) } };
        }
        return null;
    },
    async plan(params, ctx) {
        const c = base(ctx);
        const where = await resolveFolder(params.text || '', c, { fallback: 'pictures' });
        if (!where.path) {
            return { summary: where.ask ? 'Which folder do you mean?' : `I could not find a folder called "${where.missing}".`, details: where.ask || [], changes: [], needsOk: false };
        }
        // From Pictures, Downloads or Desktop the photos go to Pictures; a folder the person named is sorted in place.
        const into = where.key ? c.dirs.pictures : where.path;
        let entries = [];
        try {
            entries = (await c.fs.readdir(where.path, { withFileTypes: true })).filter((e) => e.isFile() && PHOTO_EXTS.has(nodePath.extname(e.name).toLowerCase()));
        } catch {
            return { summary: `I could not open ${where.label}.`, details: [], changes: [], needsOk: false };
        }
        const moves = [];
        const how = { camera: 0, name: 0, file: 0 };
        const skipped = new Map();
        for (const e of entries) {
            const file = nodePath.join(where.path, e.name);
            let st;
            try {
                st = await c.fs.stat(file);
            } catch {
                continue;
            }
            const skip = await leaveAlone(file, st, c);
            if (skip) {
                skipped.set(skip, (skipped.get(skip) || 0) + 1);
                continue;
            }
            const d = await photoDate(file, st, c);
            how[d.how]++;
            const y = String(d.date.getFullYear());
            const ym = `${y}-${String(d.date.getMonth() + 1).padStart(2, '0')}`;
            moves.push({ file, dir: nodePath.join(into, y, ym), how: d.how, ym });
        }
        const dirs = [...new Set(moves.map((m) => m.dir))].sort();
        const months = [...new Set(moves.map((m) => m.ym))].sort();
        const details = [
            `By the camera's date: ${how.camera}, by the file name: ${how.name}, by when the file was saved: ${how.file}`,
            `Months: ${months.slice(0, 6).join(', ')}${months.length > 6 ? ` and ${months.length - 6} more` : ''}`,
        ];
        if (skipped.size) {
            details.push(`Left alone: ${[...skipped].map(([w, n]) => `${n} ${w}`).join(', ')}`);
        }
        return {
            summary: moves.length ? `Move ${plural(moves.length, 'photo')} from ${where.label} into ${plural(months.length, 'month folder')} (${nodePath.basename(into)} › year › month)` : `No loose photos in ${where.label}.`,
            details,
            changes: moves.length ? [...dirs.map((d) => ({ op: 'mkdir', path: d })), ...moves.map((m) => ({ op: 'move', from: m.file, to: nodePath.join(m.dir, nodePath.basename(m.file)) }))] : [],
            needsOk: moves.length > 0,
            output: { kind: 'table', columns: ['Photo', 'Goes to', 'Date from'], rows: moves.map((m) => [nodePath.basename(m.file), nodePath.relative(into, m.dir), m.how]) },
        };
    },
    async run(planned, ctx) {
        return runPlan(planned, ctx, { verb: 'Moved', noun: 'photo' });
    },
};

/* ---------- backup-folder ---------- */

/** Removable drives (pen drives): ["E:"]. */
async function removableDrives(c) {
    const r = await powershell(c, "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\nConvertTo-Json -Compress @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' | ForEach-Object { [string]$_.DeviceID })", { timeoutMs: 10000 });
    const list = lastJson(r.stdout);
    return Array.isArray(list) ? list.filter(Boolean) : [];
}

const stampOf = (ms) => {
    const d = new Date(ms);
    const two = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`;
};

const backup = {
    id: 'backup-folder',
    category: 10,
    title: 'Back up a folder',
    examples: ['back up my Documents to D:', 'backup my college folder to my pendrive', 'copy my Desktop to E:\\Backup as a backup'],
    match(text) {
        const ws = words(text);
        const joined = ` ${ws.join(' ')} `;
        const verb = hasWord(ws, ['backup', 'backups', 'back-up', 'bakup', 'backp']) || /\bback (it |this |them )?up\b|\bsafe copy\b|\bcopy of (my|the) .* (to|on|onto)\b/.test(joined);
        if (!verb) {
            return null;
        }
        return { score: 0.9, params: { text: String(text) } };
    },
    async plan(params, ctx) {
        const c = base(ctx);
        const text = params.text || '';
        // Source: the part before " to ", destination: after it.
        const [before, after = ''] = String(text).split(/\s+(?:to|onto|on|into|in)\s+(?=(?:my |the |a |an )?(?:[A-Za-z]:|["“]|pen ?drive|usb|external|hard ?disk|d drive|e drive|f drive|[a-z] drive))/i);
        const src = await resolveFolder(before, c);
        if (src.ask || !src.path) {
            return { summary: src.ask ? 'Which folder should I back up?' : src.missing ? `I could not find a folder called "${src.missing}".` : 'Which folder should I back up?', details: src.ask || [], changes: [], needsOk: false };
        }
        let destRoot = '';
        const destPaths = pathsIn(after);
        const drive = after.match(/\b([a-z])\s*drive\b/i) || after.match(/^\s*(?:my |the )?([A-Za-z]):\\?\s*$/);
        if (destPaths.length && /[\\/]./.test(destPaths[0])) {
            destRoot = destPaths[0];
        } else if (destPaths.length || drive) {
            const letter = (destPaths[0] || drive[1]).slice(0, 1).toUpperCase();
            destRoot = `${letter}:\\Fyx Backup`;
        } else if (/\b(pen ?drive|usb|external|hard ?disk|flash ?drive)\b/i.test(after)) {
            const drives = await removableDrives(c);
            if (drives.length !== 1) {
                return { summary: drives.length ? `More than one pen drive is plugged in (${drives.join(', ')}). Which one?` : 'I cannot see a pen drive. Plug it in, or say a drive letter like E:.', details: [], changes: [], needsOk: false };
            }
            destRoot = `${drives[0]}\\Fyx Backup`;
        } else {
            return { summary: `Where should the backup of ${src.label} go? Say a drive like D: or a folder.`, details: ['A backup on the same disk does not survive the disk failing.'], changes: [], needsOk: false };
        }
        const dest = nodePath.join(destRoot, safeName(nodePath.basename(src.path) || 'Backup'));
        if (isInside(dest, src.path) || isInside(src.path, dest)) {
            return { summary: 'The backup cannot go inside the folder it backs up (or the other way round).', details: [], changes: [], needsOk: false };
        }
        const r = await walk(src.path, c, { maxDepth: 40, maxFiles: 200000, deadline: Date.now() + 60000, skip: new Set(['$recycle.bin', 'system volume information', 'node_modules', '.git']) });
        if (r.stopped) {
            return { summary: `${src.label} is too large to plan in one go (${r.files.length}+ files). Pick a smaller folder.`, details: [], changes: [], needsOk: false };
        }
        const changes = [];
        let fresh = 0;
        let changed = 0;
        let same = 0;
        let skipped = 0;
        let bytes = 0;
        const stamp = stampOf(c.now());
        for (const f of r.files) {
            if (isPartial(f.name) || isSystemName(f.name) || isShortcut(f.name)) {
                skipped++;
                continue;
            }
            const to = nodePath.join(dest, nodePath.relative(src.path, f.path));
            let had = null;
            try {
                had = await c.fs.stat(to);
            } catch {
                had = null;
            }
            if (!had) {
                changes.push({ op: 'copy', from: f.path, to });
                fresh++;
                bytes += f.size;
            } else if (had.size === f.size && Math.abs(had.mtimeMs - f.mtimeMs) < 2000) {
                same++;
            } else {
                // Keep the older backup beside it, then copy the new one in its place.
                const { dir, name, ext } = nodePath.parse(to);
                changes.push({ op: 'move', from: to, to: nodePath.join(dir, `${name} (backup ${stamp})${ext}`) });
                changes.push({ op: 'copy', from: f.path, to });
                changed++;
                bytes += f.size;
            }
        }
        const gb = bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
        return {
            summary: fresh + changed ? `Back up ${src.label} to ${dest}: ${fresh} new, ${changed} changed (${gb}); ${same} unchanged are skipped` : `The backup in ${dest} is already up to date (${same} files).`,
            details: [
                'Copies only: nothing is deleted from the backup, even files you removed from the folder.',
                ...(changed ? ['Changed files keep their older backup beside them, named "(backup <date>)".'] : []),
                ...(skipped ? [`${plural(skipped, 'file')} skipped (partial downloads, shortcuts, system files).`] : []),
            ],
            changes,
            needsOk: changes.length > 0,
            counts: { fresh, changed, same, skipped },
            output: { kind: 'text', text: dest },
        };
    },
    async run(planned, ctx) {
        const r = await runPlan(planned, ctx, { verb: 'Backed up', noun: 'file' });
        // Each changed file counts twice in the changes (older one kept aside + new copy).
        r.done = r.changed ? r.changed.filter((d) => d.op === 'copy').length : r.done;
        r.summary = r.summary.replace(/^Backed up \d+ files?/, `Backed up ${plural(r.done, 'file')}`);
        return r;
    },
};

module.exports = { skills: [receipts, certificates, travel, photos, backup], tripWindow, removableDrives };
