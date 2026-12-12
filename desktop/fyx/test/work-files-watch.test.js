'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const path = require('path');
const fx = require('../lib/work/files/fixtures');
const { createWatcher, skill } = require('../lib/work/files/invoice-watch');
const { applyChanges } = require('../lib/work/changes');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => fs.access(p).then(() => true, () => false);

/** A browser-style download: bytes arrive in pieces into name.crdownload, then it is renamed. */
async function download(folder, name, bytes, { pieces = 4, gapMs = 120 } = {}) {
    const partial = path.join(folder, `${name}.crdownload`);
    const step = Math.ceil(bytes.length / pieces);
    await fs.writeFile(partial, Buffer.alloc(0));
    for (let i = 0; i < bytes.length; i += step) {
        await fs.appendFile(partial, bytes.subarray(i, i + step));
        await sleep(gapMs);
    }
    await fs.rename(partial, path.join(folder, name));
}

test('invoice-watch: downloads that are invoices are renamed, filed by month and listed; others are left; undo works', { timeout: 120000 }, async (t) => {
    const box = await fx.sandbox();
    const events = [];
    const watcher = createWatcher({ debounceMs: 300, stableMs: 250, onEvent: (e) => events.push(e) }, box.ctx);
    const d = box.dirs.downloads;
    const root = path.join(box.dirs.documents, 'Invoices');
    try {
        await watcher.start();
        await download(d, 'invoice_8812.pdf', fx.makePdf([['Tax Invoice', 'Amazon.in', 'Invoice Number: KA-8812', 'Invoice Date: 14.11.2026', 'GSTIN: 27AAPFU0939F1ZV', 'Grand Total ₹1,299.00']], { unicode: true }));
        await download(d, 'holiday-photo.pdf', fx.makePdf([['Pictures from the beach, no money here']]));
        await download(d, 'Order Receipt (1).pdf', fx.makePdf([['Order Receipt', 'Swiggy', 'Order ID: 5551234', 'Date: 20/11/2026', 'Amount Paid Rs 455.50']]));
        // A file that starts empty and is filled a moment later (some apps save like this).
        const slow = path.join(d, 'bill-from-shop.pdf');
        await fs.writeFile(slow, Buffer.alloc(0));
        await sleep(400);
        await fs.writeFile(slow, fx.makePdf([['TAX INVOICE', 'Sharma Electronics Pvt. Ltd.', 'Bill No.: SE/2026/0891', 'Date: 05/10/26', 'Total Amount Payable 1,23,456.00 INR']]));
        await sleep(1500);
        assert.ok(await watcher.idle(60000), 'the watcher settles');

        const filed = watcher.handled.filter((h) => h.filed).map((h) => path.relative(root, h.to)).sort();
        const skipped = watcher.handled.filter((h) => !h.filed).map((h) => h.name);
        t.diagnostic(`watch: filed ${filed.length}, left ${skipped.length}, events ${events.length}`);
        assert.deepEqual(filed, [
            path.join('2026', '10', '2026-10-05 Sharma Electronics SE-2026-0891 ₹1,23,456.pdf'),
            path.join('2026', '11', '2026-11-14 Amazon KA-8812 ₹1,299.pdf'),
            path.join('2026', '11', '2026-11-20 Swiggy 5551234 ₹455.50.pdf'),
        ]);
        assert.ok(skipped.includes('holiday-photo.pdf'));
        assert.ok(await exists(path.join(d, 'holiday-photo.pdf')));
        assert.ok(!watcher.handled.some((h) => /crdownload/.test(h.name)), 'partial names are never handled');

        const csv = await fs.readFile(path.join(root, 'expenses.csv'), 'utf8');
        const lines = csv.replace(/^﻿/, '').trim().split(/\r?\n/);
        assert.equal(lines[0], 'Date,Vendor,Invoice no,Amount,Currency,GSTIN,File,Original name,Filed on');
        assert.equal(lines.length, 4, 'one header and three rows: created once, then appended');
        assert.ok(lines.some((l) => l.startsWith('2026-11-14,Amazon,KA-8812,1299.00,INR,27AAPFU0939F1ZV,')));

        // Undo one filing: the file goes back to Downloads.
        const amazon = watcher.handled.find((h) => h.filed && /Amazon/.test(h.to));
        const back = await applyChanges(amazon.undo.filter((u) => u.op !== 'aside'), box.ctx);
        assert.equal(back.failed.length, 0);
        assert.ok(await exists(path.join(d, 'invoice_8812.pdf')));
    } finally {
        watcher.stop();
        await box.cleanup();
    }
});

test('invoice-watch: the skill plans and asks first; it starts the watcher only when run', async () => {
    const box = await fx.sandbox();
    try {
        const hit = skill.match('whenever I download an invoice, organise it');
        assert.ok(hit && hit.score > 0.9);
        const p = await skill.plan(hit.params, box.ctx);
        assert.equal(p.needsOk, true);
        assert.equal(p.changes.length, 0);
        assert.match(p.summary, /Watch Downloads/);
        let started = null;
        const r = await skill.run(p, { ...box.ctx, startWatcher: async (id, config) => (started = { id, config }) });
        assert.equal(r.ok, true);
        assert.equal(started.id, 'invoice-watch');
        assert.equal(started.config.folder, box.dirs.downloads);
    } finally {
        await box.cleanup();
    }
});
