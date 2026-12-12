'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const path = require('path');
const fx = require('../lib/work/files/fixtures');
const { skills, tripWindow } = require('../lib/work/files/life-admin');
const { jpegDate, nameDate } = require('../lib/work/files/exif');
const { applyChanges } = require('../lib/work/changes');

const byId = Object.fromEntries(skills.map((s) => [s.id, s]));
const DAY = 86400000;
const exists = (p) => fs.access(p).then(() => true, () => false);
const ls = async (dir) => (await fs.readdir(dir, { recursive: true })).map((x) => x.split(path.sep).join('/')).sort();

test('file-receipts: bills lying around go to Invoices/YYYY/MM with clear names and an expenses list', { timeout: 60000 }, async (t) => {
    const box = await fx.sandbox();
    const s = byId['file-receipts'];
    try {
        await fx.put(box.home, {
            'Downloads/download.pdf': fx.makePdf([['Tax Invoice', 'Flipkart Internet Private Limited', 'Invoice No: FAG2X3', 'Invoice Date: 02-Nov-2026', 'Grand Total', '₹ 2,499.00']]),
            'Desktop/receipt.pdf': fx.makePdf([['Receipt from GitHub, Inc.', 'Receipt #2026-1103-9981', 'Date paid Nov 3, 2026', 'Total $10.00']]),
            'Documents/Bills/electricity bill dec.pdf': fx.makePdf([['BESCOM', 'Electricity Bill', 'Bill No: 7700123456', 'Bill Date: 01/12/2026', 'Net Amount Payable Rs. 1,834.00']]),
            'Downloads/bill_photo_unreadable.jpg': fx.makeJpeg('2026:11:01 10:00:00'),
            'Downloads/novel.pdf': fx.makePdf([['Chapter one. It was a dark night.']]),
            'Documents/Invoices/2026/10/already filed.pdf': fx.makePdf([['Tax Invoice', 'Zomato', 'Invoice No: 1', 'Date: 01/10/2026', 'Grand Total Rs 100']]),
        });
        const hit = s.match('organise my invoices');
        const p = await s.plan(hit.params, box.ctx);
        t.diagnostic(`receipts: ${p.summary}`);
        assert.equal(p.ledger.items.length, 3);
        const r = await s.run(p, box.ctx);
        assert.equal(r.ok, true, JSON.stringify(r.failed));
        const tree = await ls(path.join(box.dirs.documents, 'Invoices'));
        assert.ok(tree.includes('2026/11/2026-11-02 Flipkart FAG2X3 ₹2,499.pdf'));
        assert.ok(tree.includes('2026/11/2026-11-03 GitHub 2026-1103-9981 $10.pdf'));
        assert.ok(tree.includes('2026/12/electricity bill dec.pdf'), 'no vendor found: filed, name kept');
        assert.ok(tree.includes('2026/10/already filed.pdf'), 'already filed: untouched');
        assert.ok(await exists(path.join(box.dirs.downloads, 'novel.pdf')));
        const csv = (await fs.readFile(path.join(box.dirs.documents, 'Invoices', 'expenses.csv'), 'utf8')).trim().split(/\r?\n/);
        assert.equal(csv.length, 4);
        const back = await applyChanges(r.undo, box.ctx);
        assert.equal(back.failed.length, 0);
        assert.ok(await exists(path.join(box.dirs.downloads, 'download.pdf')));
    } finally {
        await box.cleanup();
    }
});

test('file-certificates: loose certificates move in (renamed when sure); ones already in Documents stay', { timeout: 60000 }, async () => {
    const box = await fx.sandbox();
    const s = byId['file-certificates'];
    try {
        await fx.put(box.home, {
            'Downloads/download (7).pdf': fx.makePdf([['Coursera', 'Certificate of Completion', 'This is to certify that Ananya has successfully completed Machine Learning Specialization', '12 March 2025']]),
            'Desktop/hackathon certificate.pdf': fx.makePdf([['Certificate of Participation', 'This is to certify that Ananya participated']]),
            'Documents/College/NPTEL cert.pdf': fx.makePdf([['NPTEL', 'Certificate', 'This is to certify that Ananya successfully completed the course Data Structures', 'Jan 2024']]),
            'Downloads/menu.pdf': fx.makePdf([['Lunch menu: dal, rice']]),
        });
        const p = await s.plan(s.match('put all my certificates in one folder').params, box.ctx);
        const rows = Object.fromEntries(p.output.rows.map((r) => [r[0], r[1]]));
        assert.deepEqual(rows, {
            'download (7).pdf': 'Certificate - Machine Learning Specialization - Coursera (2025-03).pdf',
            'hackathon certificate.pdf': 'hackathon certificate.pdf',
        });
        assert.match(p.details.join('\n'), /1 certificate already in Documents stay/);
        const r = await s.run(p, box.ctx);
        assert.equal(r.done, 2);
        assert.ok(await exists(path.join(box.dirs.documents, 'College', 'NPTEL cert.pdf')));
    } finally {
        await box.cleanup();
    }
});

test('travel-folder: tickets and bookings for the trip dates are copied together; other trips are not', { timeout: 60000 }, async () => {
    const box = await fx.sandbox();
    const s = byId['travel-folder'];
    try {
        const now = new Date(box.ctx.now());
        const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + 7);
        const nextWeek = new Date(monday.getTime() + 2 * DAY);
        const later = new Date(now.getTime() + 60 * DAY);
        await fx.put(box.home, {
            'Downloads/eticket.pdf': fx.makePdf([['IndiGo', 'E-Ticket / Itinerary', 'PNR: X7K2LQ', 'Passenger: Ananya Sharma', `Departure: Bengaluru to Goa, ${fmt(nextWeek)} 06:10`, 'Seat 12A']]),
            'Downloads/hotel voucher.pdf': fx.makePdf([['Hotel Voucher', 'Booking ID 99812', 'Goa Beach Resort', `Check-in: ${fmt(nextWeek)}`, 'Guests: 2, Nights: 3']]),
            'Downloads/irctc-ticket.pdf': fx.makePdf([['IRCTC Electronic Reservation Slip', 'PNR 4521', 'Train 12627', `Date of Journey: ${fmt(later)}`, 'Passenger: Ananya', 'Coach S4 Berth 22', 'Departure 21:00 Arrival 06:30']]),
            'Downloads/goa-blog.pdf': fx.makePdf([['Ten beaches to see in Goa']]),
        });
        const p = await s.plan(s.match('collect my travel documents for next week').params, box.ctx);
        const picked = p.output.items.map((i) => path.basename(i.path)).sort();
        assert.deepEqual(picked, ['eticket.pdf', 'hotel voucher.pdf']);
        assert.ok(p.changes.every((c) => c.op !== 'move'));
        const goa = await s.plan({ text: 'put my tickets for the Goa trip in one folder' }, box.ctx);
        assert.deepEqual(goa.output.items.map((i) => path.basename(i.path)).sort(), ['eticket.pdf', 'hotel voucher.pdf']);
        const r = await s.run(p, box.ctx);
        assert.equal(r.ok, true);
        assert.ok(await exists(path.join(p.folder, 'index.md')));
        const w = tripWindow('my trip in march', new Date(2026, 11, 9).getTime());
        assert.equal(new Date(w.from).toDateString(), 'Mon Mar 01 2027');
    } finally {
        await box.cleanup();
    }
});

test('photos-by-date: camera date (EXIF, both byte orders), then the name, then the file time', { timeout: 60000 }, async (t) => {
    const box = await fx.sandbox();
    const s = byId['photos-by-date'];
    try {
        const files = await fx.put(box.home, {
            'Pictures/DSC0001.jpg': fx.makeJpeg('2019:06:21 08:30:00'),
            'Pictures/DSC0002.JPG': fx.makeJpeg('2022:01:05 23:59:59', { bigEndian: true }),
            'Pictures/IMG_20231114_101010.jpg': fx.makeJpeg('0000:00:00 00:00:00'),
            'Pictures/WhatsApp Image 2024-02-29 at 10.11.12.jpeg': Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
            'Pictures/Screenshot 2025-07-04 101010.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
            'Pictures/holi 😀 होली.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]),
            'Pictures/notes.txt': 'not a photo',
            'Pictures/Camera Roll/old.jpg': fx.makeJpeg('2010:01:01 00:00:00'),
        });
        await fx.setTimes([{ path: files[5], ms: new Date(2021, 2, 29, 12).getTime() }]);
        const p = await s.plan(s.match('sort my photos by date').params, box.ctx);
        const rows = Object.fromEntries(p.output.rows.map((r) => [r[0], `${r[1].split(path.sep).join('/')} (${r[2]})`]));
        t.diagnostic(`photos: ${p.details[0]}`);
        assert.deepEqual(rows, {
            'DSC0001.jpg': '2019/2019-06 (camera)',
            'DSC0002.JPG': '2022/2022-01 (camera)',
            'IMG_20231114_101010.jpg': '2023/2023-11 (name)',
            'WhatsApp Image 2024-02-29 at 10.11.12.jpeg': '2024/2024-02 (name)',
            'Screenshot 2025-07-04 101010.png': '2025/2025-07 (name)',
            'holi 😀 होली.png': '2021/2021-03 (file)',
        });
        const r = await s.run(p, box.ctx);
        assert.equal(r.done, 6);
        assert.ok(await exists(path.join(box.dirs.pictures, '2019', '2019-06', 'DSC0001.jpg')));
        assert.ok(await exists(path.join(box.dirs.pictures, 'Camera Roll', 'old.jpg')), 'folders are not emptied');
    } finally {
        await box.cleanup();
    }
    assert.equal(jpegDate(Buffer.from('not a jpeg')), null);
    assert.equal(nameDate('IMG_20991301_000000.jpg'), null);
});

test('backup-folder: copies only; unchanged skipped next time; changed keeps the older backup; nothing deleted', { timeout: 60000 }, async (t) => {
    const box = await fx.sandbox();
    const s = byId['backup-folder'];
    const dest = path.join(box.root, 'Drive E');
    try {
        await fx.put(box.home, {
            'Documents/College/notes.txt': 'week 1',
            'Documents/College/Sem 4/marks.pdf': fx.makePdf([['marks']]),
            'Documents/College/प्रोजेक्ट 😀.docx': fx.makeDocx(['project']),
            'Documents/College/big.bin': Buffer.alloc(300 * 1024, 3),
            'Documents/College/movie.mp4.crdownload': 'partial',
        });
        const ask = `back up my College folder to "${dest}"`;
        const first = await s.plan(s.match(ask).params, box.ctx);
        assert.deepEqual(first.counts, { fresh: 4, changed: 0, same: 0, skipped: 1 });
        const r1 = await s.run(first, box.ctx);
        assert.equal(r1.ok, true, JSON.stringify(r1.failed));
        const backup = path.join(dest, 'College');
        assert.deepEqual(await ls(backup), ['Sem 4', 'Sem 4/marks.pdf', 'big.bin', 'notes.txt', 'प्रोजेक्ट 😀.docx']);
        // Second time: nothing to do (copies keep their change times).
        const second = await s.plan({ text: ask }, box.ctx);
        assert.deepEqual(second.counts, { fresh: 0, changed: 0, same: 4, skipped: 1 });
        assert.match(second.summary, /already up to date/);
        // A file changes and one is removed from the folder.
        await fs.writeFile(path.join(box.dirs.documents, 'College', 'notes.txt'), 'week 1 and week 2');
        await fs.rm(path.join(box.dirs.documents, 'College', 'big.bin'));
        const third = await s.plan({ text: ask }, box.ctx);
        assert.deepEqual(third.counts, { fresh: 0, changed: 1, same: 2, skipped: 1 });
        await s.run(third, box.ctx);
        const after = await ls(backup);
        t.diagnostic(`backup after a change: ${after.join(', ')}`);
        assert.ok(after.includes('big.bin'), 'removed from the folder, kept in the backup');
        assert.equal(await fs.readFile(path.join(backup, 'notes.txt'), 'utf8'), 'week 1 and week 2');
        assert.ok(after.some((f) => /^notes \(backup \d{4}-\d{2}-\d{2} \d{4}\)\.txt$/.test(f)), 'the older backup is kept beside it');
        // Into itself: refused. No place said: asks.
        const inside = await s.plan({ text: `back up my College folder to "${path.join(box.dirs.documents, 'College', 'Backup')}"` }, box.ctx);
        assert.match(inside.summary, /cannot go inside/);
        const where = await s.plan({ text: 'backup my college folder' }, box.ctx);
        assert.match(where.summary, /Where should the backup/);
    } finally {
        await box.cleanup();
    }
});
