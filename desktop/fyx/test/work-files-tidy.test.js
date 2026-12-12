'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const path = require('path');
const fx = require('../lib/work/files/fixtures');
const organize = require('../lib/work/files/organize-folder');
const duplicates = require('../lib/work/files/find-duplicates');
const rename = require('../lib/work/files/rename-by-content');
const { applyChanges } = require('../lib/work/changes');

const WIN = process.platform === 'win32';
const exists = (p) => fs.access(p).then(() => true, () => false);

test('organize-folder: a messy Downloads is sorted by type and by what files say; the unsafe ones stay; undo puts it back', { skip: !WIN && 'Windows only (locked file)', timeout: 120000 }, async (t) => {
    const box = await fx.sandbox();
    const d = box.dirs.downloads;
    const longName = `${'Quarterly planning notes for the regional team '.repeat(4).trim()}.txt`;
    try {
        await fx.put(box.home, {
            'Downloads/Invoice_4471.pdf': fx.makePdf([['Tax Invoice', 'Invoice No: 4471', 'Date: 03/11/2026', 'Grand Total Rs. 2,350.00']]),
            'Downloads/scan0001.pdf': fx.makePdf([['TAX INVOICE', 'Croma', 'Invoice No: CR-88', 'Invoice Date: 02/11/2026', 'GSTIN 27AAPFU0939F1ZV', 'Grand Total ₹ 9,999.00']]),
            'Downloads/Ananya Sharma.docx': fx.makeDocx(['Ananya Sharma', 'Career Objective', 'Education', 'Skills', 'Projects', 'Work Experience']),
            'Downloads/certificate (1).pdf': fx.makePdf([['Certificate of Completion', 'This is to certify that Ananya completed the course Python Basics']]),
            'Downloads/actually-a-pdf.txt': fx.makePdf([['Minutes of the meeting held on Monday']]),
            'Downloads/IMG_20231114_101010.jpg': fx.makeJpeg('2023:11:14 10:10:10'),
            'Downloads/स्क्रीनशॉट 😀.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            'Downloads/clip.mp4': Buffer.alloc(64, 1),
            'Downloads/song.mp3': Buffer.alloc(64, 2),
            'Downloads/project.zip': Buffer.from('PK\u0005\u0006'.padEnd(22, '\u0000'), 'latin1'),
            'Downloads/VSCodeSetup.exe': Buffer.from('MZ fake'),
            'Downloads/script.py': 'print("hi")',
            'Downloads/budget.xlsx': fx.makeXlsx([['Item', 'Cost'], ['Rent', 15000]]),
            'Downloads/deck.pptx': Buffer.from('PK not really a deck'),
            'Downloads/mystery.xyz': 'what am I',
            'Downloads/empty.txt': '',
            [`Downloads/${longName}`]: 'notes',
            'Downloads/readonly.pdf': fx.makePdf([['Read only document']]),
            // Must stay where they are:
            'Downloads/big-movie.mkv.crdownload': 'partial',
            'Downloads/setup.exe.part': 'partial',
            'Downloads/~$draft.docx': 'office lock file',
            'Downloads/desktop.ini': '[.ShellClassInfo]',
            'Downloads/Zoom.lnk': 'shortcut',
            'Downloads/just-saved.pdf': fx.makePdf([['Fresh file']]),
            'Downloads/held-open.pdf': fx.makePdf([['Open in a viewer']]),
            'Downloads/Old stuff/keep.txt': 'a folder is never moved',
        });
        await fs.chmod(path.join(d, 'readonly.pdf'), 0o444);
        // "Changed a minute ago" by the sandbox clock.
        const recent = (box.ctx.now() - 60 * 1000) / 1000;
        await fs.utimes(path.join(d, 'just-saved.pdf'), recent, recent);
        // Another process holds this one open. Starting PowerShell is now and then refused on the test machine: then
        // the condition is reported as not run, rather than the whole test failing.
        const lock = await fx.lockFile(path.join(d, 'held-open.pdf')).catch((error) => {
            t.diagnostic(`locked-file condition NOT RUN: could not start the lock helper (${error.code || error.message})`);
            return null;
        });
        let p;
        try {
            p = await organize.plan(organize.match('organise my Downloads').params, box.ctx);
        } finally {
            if (lock) {
                await lock.release();
            }
        }
        if (!lock) {
            // Without the lock the file is sorted like any PDF; drop it from both sides of the check.
            p.output.rows = p.output.rows.filter((r) => r[0] !== 'held-open.pdf');
            p.changes = p.changes.filter((c) => !c.from || path.basename(c.from) !== 'held-open.pdf');
        }
        const where = Object.fromEntries(p.output.rows.map(([file, folder]) => [file, folder]));
        const want = {
            'Invoice_4471.pdf': 'Invoices',
            'scan0001.pdf': 'Invoices',
            'Ananya Sharma.docx': 'Resumes',
            'certificate (1).pdf': 'Certificates',
            'actually-a-pdf.txt': 'Documents',
            'IMG_20231114_101010.jpg': 'Images',
            'स्क्रीनशॉट 😀.png': 'Images',
            'clip.mp4': 'Videos',
            'song.mp3': 'Music',
            'project.zip': 'Archives',
            'VSCodeSetup.exe': 'Installers',
            'script.py': 'Code',
            'budget.xlsx': 'Spreadsheets',
            'deck.pptx': 'Presentations',
            'mystery.xyz': 'Other',
            'empty.txt': 'Documents',
            [longName]: 'Documents',
            'readonly.pdf': 'Documents',
        };
        let right = 0;
        for (const [file, folder] of Object.entries(want)) {
            if (where[file] === folder) {
                right++;
            }
        }
        t.diagnostic(`organize: ${right}/${Object.keys(want).length} files sorted right; left alone: ${p.details.find((x) => x.startsWith('Left alone'))}`);
        assert.deepEqual(where, want);
        for (const stay of ['big-movie.mkv.crdownload', 'setup.exe.part', '~$draft.docx', 'desktop.ini', 'Zoom.lnk', 'just-saved.pdf', 'held-open.pdf']) {
            assert.ok(!(stay in where), `${stay} should be left alone`);
        }
        if (lock) {
            assert.match(p.details.join('\n'), /1 open in another app/);
            assert.match(p.summary, /^Move 18 files in Downloads into 13 folders$/);
        }
        assert.match(p.details.join('\n'), /2 still downloading/);
        assert.equal(p.needsOk, true);

        const r = await organize.run(p, box.ctx);
        assert.equal(r.ok, true, JSON.stringify(r.failed));
        assert.equal(r.done, 18);
        assert.ok(await exists(path.join(d, 'Invoices', 'scan0001.pdf')));
        assert.ok(await exists(path.join(d, 'Images', 'स्क्रीनशॉट 😀.png')));
        assert.ok(await exists(path.join(d, 'Old stuff', 'keep.txt')));
        assert.ok(await exists(path.join(d, 'big-movie.mkv.crdownload')));
        // Undo: everything back, the new folders gone because they are empty again.
        const back = await applyChanges(r.undo, box.ctx);
        assert.equal(back.failed.length, 0);
        assert.ok(await exists(path.join(d, 'scan0001.pdf')));
        assert.ok(!(await exists(path.join(d, 'Invoices'))));
        await fs.chmod(path.join(d, 'readonly.pdf'), 0o666);
    } finally {
        await box.cleanup();
    }
});

test('organize-folder: a folder by name, an unknown folder, and a folder with nothing loose', async () => {
    const box = await fx.sandbox();
    try {
        await fx.put(box.home, { 'Documents/College Stuff/notes.pdf': fx.makePdf([['notes']]), 'Desktop/Projects/a.txt': 'x' });
        const named = await organize.plan({ text: 'organise my college stuff folder' }, box.ctx);
        assert.match(named.summary, /^Move 1 file in College Stuff into 1 folder$/);
        const unknown = await organize.plan({ text: 'organise my taxes folder' }, box.ctx);
        assert.match(unknown.summary, /could not find a folder called "taxes"/);
        const empty = await organize.plan({ text: 'clean up my desktop' }, box.ctx);
        assert.match(empty.summary, /no loose files/);
        assert.equal(empty.needsOk, false);
    } finally {
        await box.cleanup();
    }
});

test('find-duplicates: only byte-for-byte copies; the best-named newest stays; extras set aside; undo', { timeout: 60000 }, async (t) => {
    const box = await fx.sandbox();
    const d = box.dirs.downloads;
    try {
        const big = Buffer.alloc(200 * 1024, 7);
        const bigTwin = Buffer.from(big);
        bigTwin[bigTwin.length - 1] = 8; // same size, same first 64 KB, different end
        const files = await fx.put(box.home, {
            'Downloads/report.pdf': fx.makePdf([['Annual report']]),
            'Downloads/report (1).pdf': fx.makePdf([['Annual report']]),
            'Downloads/Copy of report.pdf': fx.makePdf([['Annual report']]),
            'Downloads/old/report - Copy.pdf': fx.makePdf([['Annual report']]),
            'Downloads/photo.jpg': big,
            'Downloads/photo-edited.jpg': bigTwin,
            'Downloads/empty1.txt': '',
            'Downloads/empty2.txt': '',
            'Downloads/same-size-a.txt': 'abcd',
            'Downloads/same-size-b.txt': 'wxyz',
            'Downloads/रिपोर्ट.pdf': fx.makePdf([['Hindi named copy']]),
            'Downloads/रिपोर्ट (2).pdf': fx.makePdf([['Hindi named copy']]),
            'Downloads/movie.mp4.crdownload': 'partial',
            'Downloads/movie (1).mp4.crdownload': 'partial',
        });
        await fx.setTimes([{ path: files[0], ms: box.ctx.now() - 5 * 86400000 }, { path: files[1], ms: box.ctx.now() - 86400000 }]);
        const p = await duplicates.plan(duplicates.match('find duplicate files in my downloads').params, box.ctx);
        const aside = p.changes.map((c) => path.relative(d, c.from)).sort();
        t.diagnostic(`duplicates: ${p.sets} sets, ${p.changes.length} copies set aside`);
        assert.deepEqual(aside, ['Copy of report.pdf', path.join('old', 'report - Copy.pdf'), 'report (1).pdf', 'रिपोर्ट (2).pdf'].sort());
        assert.equal(p.sets, 2);
        assert.match(p.summary, /^Set aside 4 duplicate copies/);
        const r = await duplicates.run(p, box.ctx);
        assert.equal(r.ok, true);
        assert.ok(await exists(path.join(d, 'report.pdf')));
        assert.ok(!(await exists(path.join(d, 'report (1).pdf'))));
        assert.ok(await exists(path.join(d, 'photo-edited.jpg')), 'a near-copy is not a copy');
        const back = await applyChanges(r.undo, box.ctx);
        assert.equal(back.failed.length, 0);
        assert.ok(await exists(path.join(d, 'report (1).pdf')));
    } finally {
        await box.cleanup();
    }
    assert.equal(duplicates._nameCost('report.pdf') < duplicates._nameCost('report (1).pdf'), true);
    assert.equal(duplicates._nameCost('report.pdf') < duplicates._nameCost('Copy of report.pdf'), true);
});

test('rename-by-content: invoices, resumes, marksheets and certificates renamed only when sure', { timeout: 60000 }, async (t) => {
    const box = await fx.sandbox();
    const d = box.dirs.downloads;
    try {
        await fx.put(box.home, {
            'Downloads/download (3).pdf': fx.makePdf([['Tax Invoice', 'Amazon.in', 'Invoice Number: KA-123', 'Invoice Date: 14.11.2026', 'Grand Total ₹1,299.00']], { unicode: true }),
            'Downloads/cv_final_final.pdf': fx.makePdf([['ANANYA SHARMA', 'ananya@example.com', 'Career Objective', 'Education', 'Skills', 'Projects']]),
            'Downloads/scan_memo.pdf': fx.makePdf([['JNTU Hyderabad', 'GRADE CARD', 'Semester IV examination held in May 2023', 'Roll No 19A31', 'SGPA 8.4']]),
            'Downloads/cert.pdf': fx.makePdf([['Coursera', 'Certificate of Completion', 'This is to certify that Ananya has successfully completed Machine Learning Specialization', '12 March 2025']]),
            'Downloads/receipt-unsure.pdf': fx.makePdf([['Receipt', 'Total 500.00']]),
            'Downloads/notes.pdf': fx.makePdf([['Meeting notes about the launch plan']]),
            'Downloads/2026-11-01 Zomato 77 ₹250.pdf': fx.makePdf([['Tax Invoice', 'Zomato', 'Invoice No: 77', 'Date: 01/11/2026', 'Grand Total Rs 250.00']]),
        });
        const p = await rename.plan(rename.match('give the files in my downloads sensible names').params, box.ctx);
        const to = Object.fromEntries(p.changes.map((c) => [path.basename(c.from), path.basename(c.to)]));
        t.diagnostic(`rename: ${p.changes.length} renamed, kept: ${p.output.rows.filter((r) => r[1] === '(kept)').length}`);
        const cvMonth = new Date((await fs.stat(path.join(d, 'cv_final_final.pdf'))).mtimeMs);
        assert.deepEqual(to, {
            'download (3).pdf': '2026-11-14 Amazon KA-123 ₹1,299.pdf',
            'cv_final_final.pdf': `Resume - Ananya Sharma (${cvMonth.getFullYear()}-${String(cvMonth.getMonth() + 1).padStart(2, '0')}).pdf`,
            'scan_memo.pdf': 'Marksheet - Semester 4 (2023).pdf',
            'cert.pdf': 'Certificate - Machine Learning Specialization - Coursera (2025-03).pdf',
        });
        const kept = p.output.rows.filter((r) => r[1] === '(kept)').map((r) => r[0]);
        assert.ok(kept.includes('receipt-unsure.pdf'));
        assert.ok(kept.includes('notes.pdf'));
        const r = await rename.run(p, box.ctx);
        assert.equal(r.done, 4);
        assert.ok(await exists(path.join(d, '2026-11-14 Amazon KA-123 ₹1,299.pdf')));
        const back = await applyChanges(r.undo, box.ctx);
        assert.equal(back.failed.length, 0);
        assert.ok(await exists(path.join(d, 'download (3).pdf')));
        // Only invoices when the person says so.
        const onlyInv = await rename.plan({ text: 'rename my invoices properly' }, box.ctx);
        assert.deepEqual(onlyInv.changes.map((c) => path.basename(c.from)), ['download (3).pdf']);
    } finally {
        await box.cleanup();
    }
});
