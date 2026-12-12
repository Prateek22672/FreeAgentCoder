'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fx = require('../lib/work/files/fixtures');
const findFile = require('../lib/work/files/find-file');
const { buildSql, askIndex, urlToPath } = require('../lib/work/files/search');
const { parseWhen } = require('../lib/work/files/ask');
const { base } = require('../lib/work/files/common');

const DAY = 86400000;
const WIN = process.platform === 'win32';

const resumeText = (name) => [name, `${name.toLowerCase().replace(' ', '.')}@example.com`, 'Career Objective', 'Education', 'B.Tech Computer Science', 'Skills', 'SQL, Python, Excel', 'Projects', 'Declaration: I hereby declare that the above is true.'];

/** A home with the mess people really have. */
async function messyHome() {
    const box = await fx.sandbox();
    const now = box.ctx.now();
    const files = {
        'Downloads/Resume_2023_old.pdf': [fx.makePdf([resumeText('Ananya Sharma')]), new Date(2023, 4, 2).getTime()],
        'Downloads/CV - Ananya.pdf': [fx.makePdf([resumeText('Ananya Sharma')]), new Date(2025, 1, 10).getTime()],
        'Documents/Ananya Sharma.docx': [fx.makeDocx(resumeText('Ananya Sharma')), now - 3 * DAY],
        'Downloads/Cognizant_Offer_Letter.pdf': [fx.makePdf([['Cognizant Technology Solutions', 'Offer Letter', 'We are pleased to offer you the position of Programmer Analyst.', 'CTC: Rs. 4,50,000 per annum', 'Date of joining: 10 January 2027']]), now - 20 * DAY],
        'Downloads/letter.pdf': [fx.makePdf([['Dear Ananya,', 'Cognizant is pleased to inform you about the next interview round.', 'Venue: Chennai campus']]), now - 15 * DAY],
        'Downloads/Cognizant interview notes.txt': ['Questions to prepare for Cognizant: OOP, SQL joins', now - 10 * DAY],
        'Downloads/TCS_offer.pdf': [fx.makePdf([['Tata Consultancy Services', 'Offer Letter', 'We are pleased to offer you the role of Assistant System Engineer.', 'Annual compensation Rs. 3,60,000', 'Date of joining 1 Feb 2027']]), now - 40 * DAY],
        'Downloads/Invoice_Nov_Amazon.pdf': [fx.makePdf([['Tax Invoice', 'Amazon.in', 'Invoice Number: KA-77', 'Invoice Date: 14.11.2026', 'Grand Total ₹1,299.00']], { unicode: true }), new Date(2026, 11, 2).getTime()],
        'Downloads/Swiggy receipt.pdf': [fx.makePdf([['Order Receipt', 'Swiggy', 'Order ID: 5551234', 'Date: 20/11/2026', 'Amount Paid Rs 455.50']]), new Date(2026, 10, 21).getTime()],
        'Downloads/bill_oct.pdf': [fx.makePdf([['Tax Invoice', 'Croma', 'Invoice No: CR-1', 'Invoice Date: 05/10/2026', 'Grand Total Rs. 9,999.00']]), new Date(2026, 9, 6).getTime()],
        'Downloads/Bill Gates biography.pdf': [fx.makePdf([['Bill Gates was born in Seattle in 1955.', 'He co-founded Microsoft.']]), now - 5 * DAY],
        'Downloads/Sem4 Grade Card.pdf': [fx.makePdf([['JNTU Hyderabad', 'GRADE CARD', 'Semester IV examination held in May 2023', 'Roll No 19A31A0501', 'SGPA 8.4', 'Result: Pass']]), new Date(2023, 6, 1).getTime()],
        'Documents/College/अंकपत्र 2021.pdf': [fx.makePdf([['CBSE', 'Marks Statement cum Certificate', 'Class XII Examination 2021', 'Roll No 1234567', 'Total marks 455', 'Result: Pass']]), new Date(2021, 7, 1).getTime()],
        'Downloads/report.pdf': [fx.makePdf([['Quarterly report draft']]), now - 1 * DAY],
        'Downloads/photo.jpg': [fx.makeJpeg('2026:12:08 10:00:00'), now - 1 * DAY],
        'Downloads/half.pdf.crdownload': ['partial', now - 1 * DAY],
        'Desktop/😀 resume tips.txt': ['How to write a cover letter: be short.', now - 2 * DAY],
    };
    const written = await fx.put(box.home, Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v[0]])));
    await fx.setTimes(written.map((p, i) => ({ path: p, ms: Object.values(files)[i][1] })));
    return box;
}

const names = (plan) => plan.output.items.map((i) => path.basename(i.path));

test('find-file: the asks people make, on a messy home (Windows Search off: folder walk + reading files)', { timeout: 120000 }, async (t) => {
    const box = await messyHome();
    const results = [];
    const check = async (ask, fn) => {
        const p = await findFile.plan(findFile.match(ask).params, box.ctx);
        try {
            fn(p);
            results.push([ask, 'pass']);
        } catch (error) {
            results.push([ask, `FAIL ${error.message.split('\n')[0]}`]);
        }
        return p;
    };
    try {
        await check('find my latest resume', (p) => {
            // The newest resume is a .docx whose name does not say "resume": found by what it says.
            assert.equal(names(p)[0], 'Ananya Sharma.docx');
            assert.match(p.output.items[0].why, /reads like a resume/);
            assert.ok(!names(p).includes('😀 resume tips.txt'));
        });
        await check('where is my offer letter', (p) => {
            assert.ok(names(p).includes('Cognizant_Offer_Letter.pdf'));
            assert.ok(names(p).includes('TCS_offer.pdf'));
            assert.ok(!names(p).includes('letter.pdf'), 'an interview letter is not an offer letter');
        });
        await check('find all PDFs related to Cognizant', (p) => {
            assert.deepEqual(names(p).sort(), ['Cognizant_Offer_Letter.pdf', 'letter.pdf']);
        });
        await check('the document I downloaded yesterday', (p) => {
            assert.deepEqual(names(p), ['report.pdf']);
        });
        await check('find all invoices from November', (p) => {
            // Amazon's invoice was downloaded in December but is dated 14 Nov: its own date counts.
            assert.deepEqual(names(p).sort(), ['Invoice_Nov_Amazon.pdf', 'Swiggy receipt.pdf']);
        });
        await check('find my college marksheet', (p) => {
            assert.ok(names(p).includes('Sem4 Grade Card.pdf'));
            assert.ok(names(p).includes('अंकपत्र 2021.pdf'));
        });
        await check('find my passport', (p) => {
            assert.equal(p.output.items.length, 0);
            assert.match(p.summary, /could not find/);
        });
        await check('meri marksheet kahan hai', (p) => {
            assert.ok(names(p).length >= 1);
            assert.ok(names(p).every((n) => /Grade Card|अंकपत्र/.test(n)));
        });
    } finally {
        await box.cleanup();
    }
    const passed = results.filter((r) => r[1] === 'pass').length;
    t.diagnostic(`find-file asks: ${passed}/${results.length} right`);
    for (const r of results) {
        t.diagnostic(`${r[1] === 'pass' ? 'ok  ' : 'FAIL'} ${r[0]}${r[1] === 'pass' ? '' : ` — ${r[1]}`}`);
    }
    assert.equal(passed, results.length);
});

test('find-file: date words', () => {
    const now = new Date(2026, 11, 9, 10).getTime(); // Wed 9 Dec 2026
    const day = (ms) => new Date(ms).toDateString();
    let w = parseWhen('the file I downloaded yesterday', now);
    assert.equal(day(w.from), 'Tue Dec 08 2026');
    w = parseWhen('invoices from November', now);
    assert.equal(day(w.from), 'Sun Nov 01 2026');
    assert.equal(day(w.to), 'Tue Dec 01 2026');
    w = parseWhen('bills from march', now);
    assert.equal(day(w.from), 'Sun Mar 01 2026');
    w = parseWhen('in December 2025', now);
    assert.equal(day(w.from), 'Mon Dec 01 2025');
    w = parseWhen('pichle hafte wali pdf', now);
    assert.equal(day(w.from), 'Mon Nov 30 2026');
    w = parseWhen('this month', now);
    assert.equal(day(w.from), 'Tue Dec 01 2026');
    w = parseWhen('last 3 days', now);
    assert.equal(day(w.from), 'Sun Dec 06 2026');
    assert.equal(parseWhen('my latest resume', now).latest, true);
    assert.equal(parseWhen('may I see my resume', now).from, undefined);
});

test('find-file: Windows Search queries are built safely', () => {
    const sql = buildSql({ roots: ["C:\\Users\\o'brien\\Downloads"], nameTerms: ["it's", '50%_off'], contentAll: ['cognizant'], contentAny: ['resume', 'curriculum vitae'], exts: new Set(['.pdf']) });
    assert.match(sql, /SCOPE='file:C:\/Users\/o''brien\/Downloads'/);
    assert.match(sql, /System\.FileName LIKE '%its%'/);
    // % and _ are dropped from search words, not escaped.
    assert.match(sql, /System\.FileName LIKE '%50off%'/);
    assert.match(sql, /CONTAINS\(\*, '\("resume" OR "curriculum vitae"\) AND "cognizant"'\)/);
    assert.match(sql, /System\.FileExtension = '\.pdf'/);
    assert.equal(urlToPath('file:C:/Users/x/My Files/a.pdf'), 'C:\\Users\\x\\My Files\\a.pdf');
    assert.equal(urlToPath('file://server/share/a.pdf'), '\\\\server\\share\\a.pdf');
});

test('find-file: the real Windows Search index answers (read-only probe)', { skip: !WIN && 'Windows only', timeout: 60000 }, async (t) => {
    const ctx = base({ run: fx.realRun });
    const roots = [ctx.dirs.downloads, ctx.dirs.documents].filter(Boolean);
    const started = Date.now();
    const r = await askIndex(ctx, { roots, queries: [buildSql({ roots, nameTerms: ['zzqx-no-such-file-name'], top: 5 })] });
    t.diagnostic(`index: ok=${r.ok} rows=${r.rows.length} covered=${r.covered.size}/${roots.length} in ${Date.now() - started} ms${r.ok ? '' : ` (${r.error})`}`);
    if (!r.ok) {
        t.skip('Windows Search is off on this computer');
        return;
    }
    assert.equal(r.rows.length, 0);
});
