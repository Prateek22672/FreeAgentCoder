'use strict';

/**
 * "whenever I download an invoice, organise it": a watcher on a folder (Downloads by default). When a new file arrives
 * and has finished downloading (partial names ignored, size steady, nothing holding it), it is read; if it is an
 * invoice or receipt it is renamed ("2026-11-14 Amazon INV-123 ₹1,299.pdf"), moved into Invoices/YYYY/MM, and a line
 * is added to expenses.csv. Anything not clearly an invoice is left where it is. Every move keeps its undo.
 *
 * createWatcher(config, ctx) → { start, stop, check(name), idle(), handled }. main.js starts it; the skill below only
 * plans and asks.
 */

const fsSync = require('fs');
const nodePath = require('path');
const { base, words, hasWord, isPartial, isSystemName, isShortcut, isLocked, ymd } = require('./common');
const { textOf } = require('./text');
const { readInvoice, invoiceName, formatAmount, SYMBOL } = require('./invoice');
const { applyVia } = require('./apply');

/* ---------- the expenses ledger ---------- */

const HEADER = ['Date', 'Vendor', 'Invoice no', 'Amount', 'Currency', 'GSTIN', 'File', 'Original name', 'Filed on'];
const csvCell = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    // A leading = + - @ would run as a formula in Excel.
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

function ledgerRow(info, filePath, originalName, now) {
    return [
        info.date ? ymd(info.date.getTime()) : '',
        info.vendor || '',
        info.number || '',
        info.total !== undefined ? info.total.toFixed(2) : '',
        info.currency || '',
        info.gstin || '',
        filePath,
        originalName,
        ymd(now),
    ];
}

/**
 * Adds rows to the expenses CSV. A new ledger is written as a new file (through ctx.apply, so it can be undone); an
 * existing one, which Fyx made, gets the rows appended. Returns { file, created, rows }.
 */
async function addToLedger(csvPath, rows, ctx) {
    const c = base(ctx);
    const lines = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    let exists = true;
    try {
        await c.fs.access(csvPath);
    } catch {
        exists = false;
    }
    if (!exists) {
        // A byte-order mark so Excel shows ₹ and Hindi names correctly.
        const content = `﻿${HEADER.join(',')}\r\n${lines}\r\n`;
        const r = await applyVia(c, [{ op: 'write', path: csvPath, content }]);
        return { file: r.done[0] ? r.done[0].path : csvPath, created: true, rows: rows.length, undo: r.undo, failed: r.failed };
    }
    const current = await c.fs.readFile(csvPath, 'utf8');
    const sep = current.endsWith('\n') || !current.length ? '' : '\r\n';
    await c.fs.appendFile(csvPath, `${sep}${lines}\r\n`, 'utf8');
    return { file: csvPath, created: false, rows: rows.length, undo: [], failed: [] };
}

/* ---------- filing one invoice ---------- */

/**
 * Reads one file and, when it is an invoice, files it. Returns { filed: bool, why, to?, info?, undo? }.
 * @param {{ invoicesRoot: string, csv: string, ocr?: boolean }} config
 */
async function fileInvoice(file, config, ctx) {
    const c = base(ctx);
    const name = nodePath.basename(file);
    const t = await textOf(file, c, { ocr: !!config.ocr });
    if (!t.text.trim()) {
        return { filed: false, why: t.error || 'nothing to read inside' };
    }
    const info = readInvoice(t.text, name);
    if (!info.invoice) {
        return { filed: false, why: 'not an invoice' };
    }
    const when = info.date || new Date(c.now());
    const dir = nodePath.join(config.invoicesRoot, String(when.getFullYear()), String(when.getMonth() + 1).padStart(2, '0'));
    const ext = nodePath.extname(name).toLowerCase() || '.pdf';
    const newName = invoiceName(info, ext) || name;
    const r = await applyVia(c, [
        { op: 'mkdir', path: dir },
        { op: 'move', from: file, to: nodePath.join(dir, newName) },
    ]);
    const moved = r.done.find((d) => d.op === 'move');
    if (!moved) {
        return { filed: false, why: r.failed.length ? r.failed[0].error : 'could not move it', info };
    }
    const ledger = await addToLedger(config.csv, [ledgerRow(info, moved.to, name, c.now())], c).catch((error) => ({ error: String(error.message || error) }));
    const money = info.total !== undefined ? `${SYMBOL[info.currency] || ''}${formatAmount(info.total, info.currency || 'INR')}` : '';
    return { filed: true, to: moved.to, info, undo: [...((ledger && ledger.undo) || []), ...r.undo], why: `${info.vendor || 'invoice'} ${money}`.trim(), ledger };
}

/* ---------- the watcher ---------- */

/**
 * @param {{ folder?: string, invoicesRoot?: string, csv?: string, debounceMs?: number, stableMs?: number,
 *   maxWaitMs?: number, ocr?: boolean, onEvent?: (e: object) => void }} config
 */
function createWatcher(config = {}, ctx = {}) {
    const c = base(ctx);
    const folder = config.folder || c.dirs.downloads;
    const invoicesRoot = config.invoicesRoot || nodePath.join(c.dirs.documents, 'Invoices');
    const settings = {
        folder,
        invoicesRoot,
        csv: config.csv || nodePath.join(invoicesRoot, 'expenses.csv'),
        debounceMs: config.debounceMs !== undefined ? config.debounceMs : 1500,
        stableMs: config.stableMs !== undefined ? config.stableMs : 1000,
        maxWaitMs: config.maxWaitMs !== undefined ? config.maxWaitMs : 10 * 60 * 1000,
        ocr: !!config.ocr,
    };
    const timers = new Map();
    const busy = new Set();
    const pending = new Set();
    const handled = [];
    let watcher = null;
    const emit = (e) => {
        try {
            if (config.onEvent) {
                config.onEvent(e);
            }
        } catch {
            // a listener's error never stops the watcher
        }
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    /** Waits until the file has stopped growing and nothing holds it; false when it went away or never settled. */
    async function settled(file) {
        const until = Date.now() + settings.maxWaitMs;
        let last = -1;
        while (Date.now() < until && watcher !== 'stopped') {
            let st;
            try {
                st = await c.fs.stat(file);
            } catch {
                return false;
            }
            if (!st.isFile()) {
                return false;
            }
            if (st.size > 0 && st.size === last && !(await isLocked(file, c.fs))) {
                return true;
            }
            last = st.size;
            await sleep(settings.stableMs);
        }
        return false;
    }

    async function check(name) {
        if (!name || isPartial(name) || isSystemName(name) || isShortcut(name)) {
            return { skipped: 'partial or system file' };
        }
        const file = nodePath.join(folder, name);
        const key = file.toLowerCase();
        if (busy.has(key)) {
            return { skipped: 'already looking at it' };
        }
        busy.add(key);
        try {
            if (!(await settled(file))) {
                return { skipped: 'gone or still changing' };
            }
            const r = await fileInvoice(file, settings, c);
            const entry = { name, at: c.now(), ...r };
            handled.push(entry);
            emit({ type: r.filed ? 'filed' : 'skipped', ...entry });
            return r;
        } catch (error) {
            const entry = { name, filed: false, why: String((error && error.message) || error) };
            handled.push(entry);
            emit({ type: 'error', ...entry });
            return entry;
        } finally {
            busy.delete(key);
        }
    }

    function schedule(name) {
        if (!name || isPartial(name)) {
            return;
        }
        clearTimeout(timers.get(name));
        pending.add(name);
        timers.set(
            name,
            setTimeout(() => {
                timers.delete(name);
                check(name).finally(() => pending.delete(name));
            }, settings.debounceMs),
        );
    }

    return {
        settings,
        handled,
        check,
        async start() {
            if (watcher && watcher !== 'stopped') {
                return;
            }
            await c.fs.mkdir(folder, { recursive: true }).catch(() => undefined);
            watcher = fsSync.watch(folder, { persistent: false }, (event, name) => schedule(name ? String(name) : ''));
            watcher.on('error', (error) => emit({ type: 'error', why: String(error.message || error) }));
            emit({ type: 'started', folder });
        },
        stop() {
            if (watcher && watcher !== 'stopped') {
                watcher.close();
            }
            watcher = 'stopped';
            for (const t of timers.values()) {
                clearTimeout(t);
            }
            timers.clear();
        },
        /** Resolves once nothing is waiting or being read (tests). */
        async idle(timeoutMs = 30000) {
            const until = Date.now() + timeoutMs;
            while ((pending.size || busy.size || timers.size) && Date.now() < until) {
                await sleep(50);
            }
            return !(pending.size || busy.size || timers.size);
        },
    };
}

/* ---------- the skill ---------- */

function match(text) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    const auto = /\b(whenever|when ever|every time|everytime|each time|automatically|auto|from now on|jab bhi|hamesha|keep watching|watch)\b/.test(joined);
    const inv = hasWord(ws, ['invoice', 'invoices', 'receipt', 'receipts', 'bill', 'bills', 'invoce', 'reciept']);
    if (!auto || !inv) {
        return null;
    }
    return { score: 0.92, params: { text: String(text) } };
}

async function plan(params, ctx) {
    const c = base(ctx);
    const folder = c.dirs.downloads;
    const invoicesRoot = nodePath.join(c.dirs.documents, 'Invoices');
    return {
        summary: 'Watch Downloads: when an invoice or receipt arrives, give it a clear name and file it in Documents › Invoices › year › month, with a line in expenses.csv',
        details: [
            `Watches: ${folder}`,
            `Files into: ${invoicesRoot}\\YYYY\\MM`,
            `Keeps a list in: ${nodePath.join(invoicesRoot, 'expenses.csv')}`,
            'Only files that clearly are invoices or receipts are touched; partial downloads are ignored.',
            'Each move can be undone.',
        ],
        changes: [],
        needsOk: true,
        watch: { id: 'invoice-watch', config: { folder, invoicesRoot } },
    };
}

async function run(planned, ctx) {
    const config = (planned.watch && planned.watch.config) || {};
    if (typeof ctx.startWatcher === 'function') {
        await ctx.startWatcher('invoice-watch', config);
        return { ok: true, summary: 'Watching Downloads for invoices.', done: 0, failed: [], undo: [] };
    }
    const watcher = createWatcher(config, ctx);
    await watcher.start();
    return { ok: true, summary: 'Watching Downloads for invoices.', done: 0, failed: [], undo: [], watcher };
}

module.exports = {
    skill: {
        id: 'invoice-watch',
        category: 2,
        title: 'File invoices as they download',
        examples: ['whenever I download an invoice, organise it', 'automatically file my bills from downloads', 'jab bhi invoice download ho, usse sahi folder mein rakh do'],
        match,
        plan,
        run,
    },
    createWatcher,
    fileInvoice,
    addToLedger,
    ledgerRow,
    HEADER,
};
