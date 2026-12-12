'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const { textOf, sniff } = require('../lib/work/files/text');
const { pdfText, parseCMap } = require('../lib/work/files/pdf');
const fx = require('../lib/work/files/fixtures');

const WIN = process.platform === 'win32';
const LINES = ['TAX INVOICE', 'Invoice No: INV-2026-0042', 'Date: 14/11/2026', 'Grand Total Rs. 1,23,456.00'];

test('pdf: text from every way a digital PDF stores it', () => {
    const cases = {
        flate: fx.makePdf([LINES]),
        plain: fx.makePdf([LINES], { compress: false }),
        'TJ arrays with kerning': fx.makePdf([LINES], { tj: true }),
        'object streams (PDF 1.5)': fx.makePdf([LINES], { objectStream: true }),
        'Type0 font + ToUnicode map': fx.makePdf([LINES], { unicode: true }),
    };
    let pass = 0;
    for (const [name, bytes] of Object.entries(cases)) {
        const r = pdfText(bytes);
        assert.equal(r.text, LINES.join('\n'), name);
        pass++;
    }
    // Hindi, ₹ and accents through a ToUnicode map; two pages kept apart.
    const hindi = pdfText(fx.makePdf([['परीक्षा परिणाम — कुल ₹1,299', 'Résumé of Ananya'], ['Page 2']], { unicode: true }));
    assert.equal(hindi.text, 'परीक्षा परिणाम — कुल ₹1,299\nRésumé of Ananya\n\nPage 2');
    assert.equal(hindi.pages, 2);
    // Words placed apart on one line get a space; a lower line is a new line.
    const placed = pdfText(fx.makePdf([[{ x: 72, y: 700, text: 'Grand Total' }, { x: 400, y: 700, text: '1,299.00' }, { x: 72, y: 680, text: 'Thank you' }]]));
    assert.equal(placed.text, 'Grand Total 1,299.00\nThank you');
    // Brackets and backslashes inside strings.
    const odd = pdfText(fx.makePdf([['a (bracketed) word and C:\\Users\\x']]));
    assert.equal(odd.text, 'a (bracketed) word and C:\\Users\\x');
    pass += 3;
    assert.equal(pass, 8);
});

test('pdf: encrypted, picture-only and damaged files are said plainly, never thrown', () => {
    const enc = pdfText(fx.makePdf([LINES], { encrypt: true }));
    assert.equal(enc.encrypted, true);
    assert.equal(enc.text, '');
    const scan = pdfText(fx.makeImagePdf(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 100, 100));
    assert.equal(scan.scanned, true);
    // Cut off halfway: whatever can be read is read, nothing throws.
    const full = fx.makePdf([LINES, ['second page text here']]);
    const cut = pdfText(full.subarray(0, Math.floor(full.length * 0.6)));
    assert.equal(typeof cut.text, 'string');
    assert.throws(() => pdfText(Buffer.from('hello')), /not a PDF/);
    // A CMap with a range and an array range.
    const cmap = parseCMap('1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfrange <41> <43> <0061> <44> <45> [<0078> <0079>] endbfrange');
    assert.equal(cmap.codeLen, 1);
    assert.equal([0x41, 0x42, 0x43, 0x44, 0x45].map((c) => cmap.map.get(c)).join(''), 'abcxy');
});

test('textOf: Word, Excel, HTML, UTF-16 text, a PDF saved as .txt, empty and junk files', async () => {
    const box = await fx.sandbox();
    try {
        const files = await fx.put(box.home, {
            'Documents/Résumé Ananya 😀.docx': fx.makeDocx(['Ananya Sharma', 'Skills: Excel & SQL', 'परीक्षा']),
            'Documents/expenses.xlsx': fx.makeXlsx([['Date', 'Vendor', 'Amount'], ['2026-11-14', 'Amazon', 1299], ['2026-11-20', 'स्विगी', 450.5]]),
            'Downloads/page.html': '<html><head><style>x{}</style></head><body><h1>Offer Letter</h1><p>CTC &amp; joining &#8377;12,00,000</p></body></html>',
            'Downloads/utf16.txt': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Hello परीक्षा', 'utf16le')]),
            'Downloads/actually-a-pdf.txt': fx.makePdf([['I am a PDF in disguise']]),
            'Downloads/empty.pdf': Buffer.alloc(0),
            'Downloads/junk.bin': Buffer.from([0, 1, 2, 3, 0, 0, 0, 9, 8]),
        });
        const [docx, xlsx, html, utf16, disguised, empty, junk] = await Promise.all(files.map((f) => textOf(f, box.ctx)));
        assert.equal(docx.text, 'Ananya Sharma\nSkills: Excel & SQL\nपरीक्षा');
        assert.equal(xlsx.text, 'Date\tVendor\tAmount\n2026-11-14\tAmazon\t1299\n2026-11-20\tस्विगी\t450.5');
        assert.match(html.text, /Offer Letter\nCTC & joining ₹12,00,000/);
        assert.equal(utf16.text, 'Hello परीक्षा');
        assert.equal(disguised.kind, 'pdf');
        assert.equal(disguised.text, 'I am a PDF in disguise');
        assert.equal(empty.kind, 'empty');
        assert.match(empty.error, /empty/);
        assert.match(junk.error, /not a document/);
        assert.equal(sniff(Buffer.from('%PDF-1.7')), 'pdf');
        const missing = await textOf(path.join(box.home, 'nope.pdf'), box.ctx);
        assert.match(missing.error, /not there/);
    } finally {
        await box.cleanup();
    }
});

test('textOf: very long paths, read-only files, and a file another app holds open', { skip: !WIN && 'Windows only' }, async () => {
    const box = await fx.sandbox();
    try {
        // A path well past the old 260-character limit.
        let deep = box.dirs.documents;
        while (deep.length < 300) {
            deep = path.join(deep, 'a very long folder name for testing');
        }
        const [longFile] = await fx.put(box.home, { [path.relative(box.home, path.join(deep, 'Invoice 12.pdf'))]: fx.makePdf([['Long path text']]) });
        assert.ok(longFile.length > 300);
        assert.equal((await textOf(longFile, box.ctx)).text, 'Long path text');
        // Read-only.
        const [ro] = await fx.put(box.home, { 'Documents/readonly.txt': 'read me' });
        await fs.chmod(ro, 0o444);
        assert.equal((await textOf(ro, box.ctx)).text, 'read me');
        await fs.chmod(ro, 0o666);
        // Held open with no sharing by another process.
        const [held] = await fx.put(box.home, { 'Documents/held.txt': 'locked text' });
        const lock = await fx.lockFile(held);
        try {
            const r = await textOf(held, box.ctx);
            assert.equal(r.text, '');
            assert.match(r.error, /another app has it open/);
        } finally {
            await lock.release();
        }
    } finally {
        await box.cleanup();
    }
});

test('textOf: scanned PDF and a photo of a bill are read by Windows OCR', { skip: !WIN && 'Windows only', timeout: 180000 }, async (t) => {
    const box = await fx.sandbox();
    try {
        const lines = ['TAX INVOICE', 'Invoice No 4471', 'Grand Total 2,350.00'];
        const png = await fx.textPicture(lines, { format: 'png' });
        const jpg = await fx.textPicture(lines, { format: 'jpeg', width: 1700, height: 2200 });
        const [pngFile, scanFile] = await fx.put(box.home, {
            'Downloads/bill photo.png': png,
            'Downloads/scanned bill.pdf': fx.makeImagePdf(jpg, 1700, 2200),
        });
        const noOcr = await textOf(scanFile, box.ctx);
        assert.equal(noOcr.scanned, true);
        assert.match(noOcr.error, /scan/);
        const started = Date.now();
        const image = await textOf(pngFile, box.ctx, { ocr: true });
        const scan = await textOf(scanFile, box.ctx, { ocr: true });
        t.diagnostic(`ocr: picture ${image.method}, scan ${scan.method}, ${Date.now() - started} ms for both`);
        for (const r of [image, scan]) {
            assert.equal(r.method, 'ocr', r.error);
            assert.match(r.text, /TAX INVOICE/i);
            assert.match(r.text, /4471/);
            assert.match(r.text, /2[,.]?350/);
        }
    } finally {
        await box.cleanup();
    }
});

test('textOf: a FlateDecode stream cut short still gives what it has', () => {
    const content = Buffer.from('BT /F1 12 Tf 72 700 Td (Partial words survive) Tj ET\n'.repeat(3), 'latin1');
    const packed = zlib.deflateSync(content);
    const cut = packed.subarray(0, packed.length - 6);
    const pdf = fx.assemble([
        { dict: '<< /Type /Catalog /Pages 2 0 R >>' },
        { dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
        { dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>' },
        { dict: `<< /Length ${cut.length} /Filter /FlateDecode >>`, stream: cut },
        { dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' },
    ]);
    assert.match(pdfText(pdf).text, /Partial words survive/);
});
