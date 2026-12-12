'use strict';

// The eleven data skills end to end (lib/work/data): the skill contract, which requests reach which skill (casual,
// typos, a little Hinglish, and look-alike requests that must not), and plan → run in a temp folder with a fake
// clipboard: plans change nothing, results are new files (never overwritten), undo puts things back, and what cannot
// be done is said plainly. The person's real clipboard and folders are never touched.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { applyChanges } = require('../lib/work/changes');
const { pickSkill, skillProblems } = require('../lib/work/skill');
const { loadSkills } = require('../lib/work');
const skills = require('../lib/work/data');
const { readXlsx, writeXlsx, checkXlsx } = require('../lib/work/data/xlsx');
const { parseCsv } = require('../lib/work/data/csv');
const { readVcf } = require('../lib/work/data/vcard');

const tallies = new Map();
function check(condition, label, fn) {
    const t = tallies.get(condition) || { pass: 0, total: 0, failed: [] };
    t.total++;
    try {
        fn();
        t.pass++;
    } catch (error) {
        t.failed.push(`${label}: ${error.message.split('\n')[0]}`);
    }
    tallies.set(condition, t);
}
async function checkAsync(condition, label, fn) {
    const t = tallies.get(condition) || { pass: 0, total: 0, failed: [] };
    t.total++;
    try {
        await fn();
        t.pass++;
    } catch (error) {
        t.failed.push(`${label}: ${error.message.split('\n')[0]}`);
    }
    tallies.set(condition, t);
}
function settle(condition) {
    const t = tallies.get(condition);
    assert.deepEqual(t.failed, [], `${condition}: ${t.failed.join(' | ')}`);
}

async function sandbox() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fyx-data-'));
    const dirs = {};
    for (const d of ['Documents', 'Downloads', 'Desktop', 'Pictures']) {
        dirs[d.toLowerCase()] = path.join(root, d);
        await fs.mkdir(dirs[d.toLowerCase()]);
    }
    let clip = { text: '', html: '' };
    const written = [];
    const ctx = {
        fs,
        path,
        home: root,
        dirs,
        eol: '\n',
        now: () => new Date(2026, 11, 9, 8, 12).getTime(),
        setAside: path.join(root, 'Set aside'),
        clipboard: {
            readText: () => clip.text,
            writeText: (t) => {
                written.push(t);
                clip = { text: t, html: '' };
            },
            readHTML: () => clip.html,
        },
        log: () => {},
    };
    ctx.apply = (changes) => applyChanges(changes, ctx);
    return { root, ctx, dirs, written, copy: (text, html = '') => (clip = { text, html }) };
}

/** Every file under a folder with a hash of its bytes: to prove a plan changed nothing and originals stayed. */
async function snapshot(dir) {
    const out = {};
    const walk = async (d) => {
        for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) {
                out[p] = 'dir';
                await walk(p);
            } else {
                out[p] = crypto.createHash('sha1').update(await fs.readFile(p)).digest('hex');
            }
        }
    };
    await walk(dir);
    return out;
}

const byId = Object.fromEntries(skills.map((s) => [s.id, s]));
const route = (text) => {
    const hit = pickSkill(text, skills, {});
    return hit ? hit.skill.id : undefined;
};

test('every data skill keeps the contract', () => {
    const C = 'Skill contract';
    check(C, 'eleven skills, unique ids', () => {
        assert.equal(skills.length, 11);
        assert.equal(new Set(skills.map((s) => s.id)).size, 11);
    });
    for (const s of skills) {
        check(C, s.id, () => {
            assert.deepEqual(skillProblems(s), []);
            assert.ok([4, 7].includes(s.category));
            assert.equal(typeof s.run, 'function');
            for (const ex of s.examples) {
                assert.equal(route(ex), s.id, `example "${ex}" goes to ${route(ex)}`);
            }
        });
    }
    settle(C);
});

test('requests reach the right skill (casual, typos, Hinglish) and look-alikes reach none', () => {
    const want = {
        'copied-to-table': ['turn what i copied into a table', 'make an exel sheet from the copied data', 'convert clipboard to csv', 'paste this into a spreadsheet', 'copied data ka json bana do', 'save what I copied as xlsx on my desktop', 'make a tabel out of what i copied'],
        'copied-extract': ['extract all emails from what I copied', 'pull out the phone numbers', 'get all the links from the copied text', 'isme se email ids nikaal do', 'grab every mobile number from the clipboard', 'list the dates in the selected text', 'extract the amounts and save to a file', 'pull out the emials'],
        'clean-text': ['clean up this text', 'remove extra spaces from what i copied', 'fix the line breaks', 'text saaf kar do', 'make it plain text without markdown', 'remove the bullets and smart quotes', 'cleanup the copied paragraph'],
        'copied-to-contacts': ['make contacts from this', 'save these as contacts', 'create a vcf', 'turn this into a vcard', 'in sab ko contacts mein save karo', 'add these numbers to my contacts'],
        'add-to-list': ['add this to my companies list', 'save this in my leads list', 'isko meri colleges list mein daal do', 'add to list: job openings', 'put what I copied in my reading list', 'add "Acme Corp" to my companies list'],
        'sheet-merge': ['merge jan.csv and feb.xlsx', 'combine these excel files into one', 'dono sheets ko ek kar do', 'merge the two candidate lists', 'join all these csv files', 'mrege the spreadsheets'],
        'sheet-dedupe': ['remove duplicates from candidates.xlsx', 'find duplicate entries in this sheet by email', 'duplicate entries hata do list se', 'remove dublicate rows', 'dedupe the merged list', 'remove repeated entries from the excel', 'delete duplicate rows in candidates.xlsx', 'please open candidates.xlsx and remove duplicates'],
        'sheet-compare': ['who is missing from the shortlist', 'compare applicants.xlsx with shortlist.csv', 'which names are in list A but not in list B', 'dono list compare karo', 'find the difference between these two sheets', 'cross check the attendance sheet against the register'],
        'sheet-missing': ['find rows with missing emails in candidates.xlsx', 'which entries have blank phone numbers', 'show incomplete rows in the sheet', 'find empty cells in the city column', 'kis kis ka email nahi hai is sheet mein'],
        'sheet-sort': ['sort candidates.xlsx by experience high to low', 'sort this sheet by name a to z', 'arrange the list by date newest first', 'city wise sort karo excel ko', 'sort marks.csv by marks then name'],
        'sheet-summary': ['total fees by city in students.xlsx', 'how many candidates per city in the sheet', 'sum of amount for each category in expenses.csv', 'city wise total nikaalo sheet se', 'give me totals of this spreadsheet'],
    };
    for (const [id, lines] of Object.entries(want)) {
        const C = `Routing: ${id}`;
        for (const line of lines) {
            check(C, line, () => assert.equal(route(line), id, `"${line}" went to ${route(line)}`));
        }
        settle(C);
    }
    const N = 'Routing: look-alikes reach no data skill';
    const none = [
        'summarise this mail', 'reply to the last mail', 'write an email to my boss asking for leave', 'find the email from rahul', 'what is the phone number of the bank',
        'clean up my desktop', 'clean my downloads folder', 'clear the clipboard', 'remove duplicate photos', 'find duplicate files in downloads', 'merge these pdfs',
        'sort my downloads by date', 'add milk to my shopping todo list', 'add a task to my to-do list', 'what is the total size of this folder', 'compare iphone and pixel',
        'how many calories in a banana', 'copy all emails on this page', 'save this table as excel from this page', 'tell me a joke', 'translate this text to hindi',
        'who is missing from the meeting', 'remind me to call mom at 6', 'list my files', 'open the excel file',
        'who is absent today', 'is the bank open on saturday', 'sort out my life', 'fix the merge conflict in git', 'remove duplicates in my photos folder',
        'add this song to my playlist', 'copy this text', 'what is the total of 245 and 380', 'how many emails did i get today', 'compare these two laptops',
        'make a list of things to pack for goa', 'extract the zip file', 'what is missing in my resume', 'make a table of contents for my report',
        'convert this word file to pdf', 'send the excel to rahul', 'open candidates.xlsx', 'who all are coming to the party', 'add a column for age in the sheet',
        'open the totals sheet', 'send the merged list to rahul', 'share the shortlist', 'where is the attendance sheet', 'find all excel files in downloads',
    ];
    for (const line of none) {
        check(N, line, () => assert.equal(route(line), undefined, `"${line}" went to ${route(line)}`));
    }
    settle(N);

    // With every Fyx skill loaded (files, web, system, forms...): these still reach the data skill, and no other
    // skill's own examples land on a data skill.
    const A = 'Routing: with every Fyx skill loaded';
    const all = loadSkills();
    const mine = new Set(skills.map((s) => s.id));
    for (const [id, lines] of Object.entries(want)) {
        for (const line of lines) {
            check(A, line, () => {
                const hit = pickSkill(line, all, {});
                assert.equal(hit && hit.skill.id, id, `"${line}" went to ${hit && hit.skill.id}`);
            });
        }
    }
    for (const s of all.filter((x) => !mine.has(x.id))) {
        for (const ex of s.examples || []) {
            check(A, `${s.id}: ${ex}`, () => {
                const hit = pickSkill(ex, all, {});
                assert.ok(!hit || !mine.has(hit.skill.id), `${s.id}'s "${ex}" went to ${hit && hit.skill.id}`);
            });
        }
    }
    settle(A);
});

const CHROME_HTML =
    'Version:0.9\r\nStartHTML:0000000105\r\nEndHTML:0000000999\r\n<html><body><!--StartFragment--><table><thead><tr><th>Name</th><th>Phone</th><th>Fees</th><th>Joined</th></tr></thead>' +
    '<tbody><tr><td><b>Rahul</b> Sharma</td><td>09876543210</td><td>12000</td><td>2026-12-09</td></tr><tr><td>प्रिया</td><td>+91 91234 56789</td><td>15,000</td><td>2026-11-30</td></tr></tbody></table><!--EndFragment--></body></html>';

test('copied data: table, extract, clean, contacts, list', async () => {
    const C = 'Copied data end to end';
    const box = await sandbox();
    const { ctx, dirs } = box;
    const fyx = path.join(dirs.documents, 'Fyx');

    await checkAsync(C, 'nothing copied is said plainly', async () => {
        box.copy('');
        const plan = await byId['copied-to-table'].plan({ format: 'xlsx' }, ctx);
        assert.equal(plan.nothing, true);
        assert.match(plan.summary, /Nothing is copied/);
    });
    let tablePath;
    await checkAsync(C, 'a Chrome table to Excel: plan changes nothing, run writes a valid typed workbook', async () => {
        box.copy('Name\tPhone\tFees\r\n...', CHROME_HTML);
        const before = await snapshot(box.root);
        const plan = await byId['copied-to-table'].plan({ format: 'xlsx' }, ctx);
        assert.deepEqual(await snapshot(box.root), before);
        assert.equal(plan.needsOk, true);
        assert.match(plan.summary, /Save 2 rows from what you copied as an Excel file in Documents/);
        const res = await byId['copied-to-table'].run(plan, ctx);
        assert.equal(res.ok, true, res.summary);
        tablePath = res.output.path;
        assert.equal(path.dirname(tablePath), fyx);
        const buf = await fs.readFile(tablePath);
        assert.deepEqual(checkXlsx(buf), []);
        const rows = readXlsx(buf).sheets[0].rows;
        assert.deepEqual(rows[0], ['Name', 'Phone', 'Fees', 'Joined']);
        assert.deepEqual(rows[1], ['Rahul Sharma', '09876543210', 12000, '2026-12-09']);
        assert.deepEqual(rows[2], ['प्रिया', '+91 91234 56789', 15000, '2026-11-30']);
    });
    await checkAsync(C, 'the same again gets " (2)", the first file untouched, undo sets it aside', async () => {
        const first = await fs.readFile(tablePath);
        const plan = await byId['copied-to-table'].plan({ format: 'xlsx' }, ctx);
        const res = await byId['copied-to-table'].run(plan, ctx);
        assert.match(path.basename(res.output.path), / \(2\)\.xlsx$/);
        assert.ok(first.equals(await fs.readFile(tablePath)));
        const back = await ctx.apply(res.undo);
        assert.deepEqual(back.failed, []);
        await assert.rejects(fs.access(res.output.path));
        const aside = await fs.readdir(path.join(ctx.setAside, '2026-12-09 0812'));
        assert.ok(aside.some((n) => / \(2\)\.xlsx$/.test(n)));
    });
    await checkAsync(C, 'Excel-copied cells to CSV on the desktop (BOM, Hindi kept)', async () => {
        box.copy('Name\tCity\r\nअमित कुमार\tपटना\r\nSneha\tPune\r\n');
        const m = byId['copied-to-table'].match('save what I copied as csv on my desktop');
        const plan = await byId['copied-to-table'].plan(m.params, ctx);
        const res = await byId['copied-to-table'].run(plan, ctx);
        assert.equal(path.dirname(res.output.path), dirs.desktop);
        const text = await fs.readFile(res.output.path, 'utf8');
        assert.ok(text.startsWith('﻿'));
        assert.deepEqual(parseCsv(text).rows[1], ['अमित कुमार', 'पटना']);
    });
    await checkAsync(C, 'Key: value lines to JSON', async () => {
        box.copy('Name: Rahul\nCity: Pune\n\nName: Priya\nCity: Delhi');
        const plan = await byId['copied-to-table'].plan({ format: 'json' }, ctx);
        const res = await byId['copied-to-table'].run(plan, ctx);
        assert.deepEqual(JSON.parse(await fs.readFile(res.output.path, 'utf8')), [{ Name: 'Rahul', City: 'Pune' }, { Name: 'Priya', City: 'Delhi' }]);
    });
    await checkAsync(C, 'extract emails and phones to the clipboard, the old clipboard handed back', async () => {
        const messy = 'Team:\nRahul <rahul@x.com>, RAHUL@X.COM\npriya [at] y [dot] in\nCall 98765 43210 or +91-98765-43210, Aadhaar 1234 5678 9012';
        box.copy(messy);
        const m = byId['copied-extract'].match('extract the emails and phone numbers from what I copied');
        const plan = await byId['copied-extract'].plan(m.params, ctx);
        assert.equal(plan.needsOk, false);
        assert.match(plan.summary, /2 emails, 1 phone number/);
        const res = await byId['copied-extract'].run(plan, ctx);
        assert.equal(box.written[box.written.length - 1], 'rahul@x.com\npriya@y.in\n+91 98765 43210');
        assert.equal(res.previousClipboard, messy);
    });
    await checkAsync(C, 'links from the HTML too (a link copies as its words)', async () => {
        box.copy('Apply here and read the terms', '<p><a href="https://acme.co.in/apply">Apply here</a> and read <a href="https://acme.co.in/terms">the terms</a></p>');
        const plan = await byId['copied-extract'].plan({ kinds: ['links'] }, ctx);
        assert.equal(plan.clipboardText, 'https://acme.co.in/apply\nhttps://acme.co.in/terms');
    });
    await checkAsync(C, 'extract to a file', async () => {
        box.copy('a@x.com b@y.com');
        const plan = await byId['copied-extract'].plan({ kinds: ['emails'], toFile: true }, ctx);
        assert.equal(plan.needsOk, true);
        const res = await byId['copied-extract'].run(plan, ctx);
        assert.deepEqual(parseCsv(await fs.readFile(res.output.path, 'utf8')).rows, [['Email'], ['a@x.com'], ['b@y.com']]);
    });
    await checkAsync(C, 'none found is said plainly', async () => {
        box.copy('no addresses here at all');
        const plan = await byId['copied-extract'].plan({ kinds: ['emails'] }, ctx);
        assert.match(plan.summary, /found no emails/);
    });
    await checkAsync(C, 'clean text to the clipboard', async () => {
        box.copy('“Hello”  world ,​ this  is fine.\n\n\n\n• one\n• two');
        const plan = await byId['clean-text'].plan({}, ctx);
        assert.match(plan.summary, /extra spaces/);
        await byId['clean-text'].run(plan, ctx);
        assert.equal(box.written[box.written.length - 1], '"Hello" world, this is fine.\n\n- one\n- two');
        const again = await byId['clean-text'].plan({}, ctx);
        assert.equal(again.nothing, true);
    });
    await checkAsync(C, 'contacts to a .vcf', async () => {
        box.copy('Rahul Sharma\n+91 98765 43210\nrahul@x.com\n\nPriya Iyer - 91234 56789\n\nJust a note');
        const plan = await byId['copied-to-contacts'].plan({}, ctx);
        assert.match(plan.summary, /Make 2 contacts/);
        const res = await byId['copied-to-contacts'].run(plan, ctx);
        assert.match(res.output.path, /Contacts 2026-12-09 0812\.vcf$/);
        assert.deepEqual(readVcf(await fs.readFile(res.output.path, 'utf8')).map((c) => c.fn), ['Rahul Sharma', 'Priya Iyer']);
    });
    await checkAsync(C, 'no contacts is said plainly', async () => {
        box.copy('Meeting moved to Friday');
        assert.equal((await byId['copied-to-contacts'].plan({}, ctx)).nothing, true);
    });
    await fs.rm(box.root, { recursive: true, force: true });
    settle(C);
});

test('a running list: create, add, skip what is there, undo, and a list open in Excel', async () => {
    const C = 'Running list';
    const box = await sandbox();
    const { ctx, dirs } = box;
    const skill = byId['add-to-list'];
    const listPath = path.join(dirs.documents, 'Fyx', 'Lists', 'Companies list.csv');
    let second;
    await checkAsync(C, 'first add makes the list', async () => {
        box.copy('Acme Technologies Pvt Ltd\nPune\nhr@acme.in\n+91 20 1234 5678');
        const plan = await skill.plan(skill.match('add this to my companies list').params, ctx);
        assert.match(plan.summary, /a new companies list/);
        const res = await skill.run(plan, ctx);
        assert.equal(res.output.path, listPath);
        assert.deepEqual(parseCsv(await fs.readFile(listPath, 'utf8')).rows, [
            ['Item', 'Notes', 'Email', 'Phone', 'Added on'],
            ['Acme Technologies Pvt Ltd', 'Pune', 'hr@acme.in', '+91 20 12345678', '2026-12-09'],
        ]);
    });
    await checkAsync(C, 'second add keeps the old copy aside and adds a row', async () => {
        box.copy('Zenith Labs\nhttps://zenithlabs.io');
        const plan = await skill.plan(skill.match('save this in my Companies list').params, ctx);
        second = await skill.run(plan, ctx);
        assert.equal(second.ok, true, second.summary);
        const rows = parseCsv(await fs.readFile(listPath, 'utf8')).rows;
        assert.deepEqual(rows[0], ['Item', 'Notes', 'Email', 'Phone', 'Added on', 'Link']);
        assert.deepEqual(rows[2], ['Zenith Labs', '', '', '', '2026-12-09', 'https://zenithlabs.io']);
        const aside = await fs.readdir(path.join(ctx.setAside, '2026-12-09 0812'));
        assert.deepEqual(aside, ['Companies list.csv']);
    });
    await checkAsync(C, 'something already on the list is not added twice', async () => {
        box.copy('acme technologies pvt ltd');
        const plan = await skill.plan({ list: 'companies' }, ctx);
        assert.equal(plan.nothing, true);
        assert.match(plan.summary, /already on your companies list/);
    });
    await checkAsync(C, 'undo puts the one-row list back', async () => {
        const back = await ctx.apply(second.undo);
        assert.deepEqual(back.failed, []);
        assert.equal(parseCsv(await fs.readFile(listPath, 'utf8')).rows.length, 2);
    });
    await checkAsync(C, 'a copied table adds rows under matching headings', async () => {
        box.copy('Company\tE-mail\r\nBeta Corp\tjobs@beta.com\r\nGamma Inc\tinfo@gamma.com\r\n');
        const plan = await skill.plan({ list: 'companies' }, ctx);
        const res = await skill.run(plan, ctx);
        const rows = parseCsv(await fs.readFile(res.output.path, 'utf8')).rows;
        assert.equal(rows.length, 4);
        assert.deepEqual(rows[0], ['Item', 'Notes', 'Email', 'Phone', 'Added on', 'Company']);
        assert.equal(rows[3][2], 'info@gamma.com');
    });
    await checkAsync(C, 'list open in Excel: nothing changes and it says why', async () => {
        box.copy('Delta Ltd');
        const plan = await skill.plan({ list: 'companies' }, ctx);
        const before = await fs.readFile(listPath);
        const locked = { ...ctx, apply: (changes) => (changes.some((c) => c.op === 'aside') ? { done: [], failed: [{ change: changes[0], error: 'another app has it open' }], undo: [] } : ctx.apply(changes)) };
        const res = await skill.run(plan, locked);
        assert.equal(res.ok, false);
        assert.match(res.summary, /Close it in Excel/);
        assert.ok(before.equals(await fs.readFile(listPath)));
    });
    await fs.rm(box.root, { recursive: true, force: true });
    settle(C);
});

const APPLICANTS_CSV =
    '﻿Name,E-mail ID,Mobile No.,City,Experience (yrs),Expected CTC\r\n' +
    'Rahul Sharma,rahul.sharma@gmail.com,98765 43210,Pune,3,"6,50,000"\r\n' +
    'Priya Singh,priya.singh@yahoo.com,+91 91234 56789,Delhi,5,"9,00,000"\r\n' +
    'Shaikh Abdul Rahman,,9812345678,Mumbai,7,"14,00,000"\r\n' +
    'R K Verma,rk.verma@gmail.com,,Indore,10,"20,00,000"\r\n' +
    'Amit Kumar,amitkumar@gmail.com,9123123123,Patna,2,"4,00,000"\r\n' +
    'rahul  sharma,RAHUL.SHARMA@GMAIL.COM,+91 98765 43210,pune,3,"6,50,000"\r\n';

test('spreadsheets end to end: new files beside the originals, never overwritten', async () => {
    const C = 'Spreadsheets end to end';
    const box = await sandbox();
    const { ctx, dirs } = box;
    const applicants = path.join(dirs.downloads, 'Applicants.csv');
    const shortlist = path.join(dirs.desktop, 'Shortlist.xlsx');
    await fs.writeFile(applicants, APPLICANTS_CSV);
    await fs.writeFile(
        shortlist,
        writeXlsx([{ name: 'Final', columns: ['Candidate name', 'Mail id', 'Contact no.', 'Location'], rows: [['Singh Priya', '', '', 'Delhi'], ['Sk Abdul Rahman', '', '', 'Mumbai'], ['Sumit Kumar', '', '', 'Patna'], ['Karan Malhotra', 'karan@x.com', '', 'Gurgaon']] }]),
    );
    const originals = { [applicants]: await fs.readFile(applicants), [shortlist]: await fs.readFile(shortlist) };
    const go = async (request, extra = {}) => {
        const id = route(request);
        const m = byId[id].match(request);
        const before = await snapshot(box.root);
        const plan = await byId[id].plan({ ...m.params, ...extra }, ctx);
        assert.deepEqual(await snapshot(box.root), before, 'the plan changed something');
        const res = plan.nothing ? null : await byId[id].run(plan, ctx);
        return { id, plan, res };
    };

    await checkAsync(C, 'merge a CSV in Downloads with an XLSX on the Desktop', async () => {
        const { plan, res } = await go('merge Applicants.csv and Shortlist.xlsx');
        assert.match(plan.summary, /Merge 2 files into one with 10 rows/);
        assert.ok(plan.details.some((d) => /"Candidate name" in Shortlist\.xlsx lined up with "Name"/.test(d)));
        assert.ok(plan.details.some((d) => /1 row looks like repeats/.test(d)));
        assert.equal(res.output.path, path.join(dirs.downloads, 'Applicants - merged.xlsx'));
        const buf = await fs.readFile(res.output.path);
        assert.deepEqual(checkXlsx(buf), []);
        assert.equal(readXlsx(buf).sheets[0].rows.length, 11);
    });
    await checkAsync(C, 'remove duplicates: what goes is shown, the rest written', async () => {
        const { plan, res } = await go('remove duplicates from Applicants.csv');
        assert.match(plan.summary, /Drop 1 duplicate row .*the same row again.*5 rows left/);
        assert.match(plan.details[0], /Drop row 7 \(rahul sharma · RAHUL\.SHARMA@GMAIL\.COM\)/);
        assert.equal(res.output.path, path.join(dirs.downloads, 'Applicants - no duplicates.csv'));
        assert.equal(parseCsv(await fs.readFile(res.output.path, 'utf8')).rows.length, 6);
    });
    await checkAsync(C, 'who is missing from the shortlist (files picked in either order)', async () => {
        const { plan, res } = await go('who is missing from the shortlist', { files: [shortlist, applicants] });
        assert.match(plan.summary, /^4 from Applicants are missing in Shortlist, 2 in Shortlist not in Applicants/);
        const book = readXlsx(await fs.readFile(res.output.path));
        assert.deepEqual(book.sheets.map((s) => s.name), ['Not in Shortlist', 'Not in Applicants', 'Different details', 'Maybe the same', 'In both']);
        assert.deepEqual(book.sheets[0].rows.slice(1).map((r) => r[0]), ['Rahul Sharma', 'R K Verma', 'Amit Kumar', 'rahul sharma']);
        assert.deepEqual(book.sheets[1].rows.slice(1).map((r) => r[0]), ['Sumit Kumar', 'Karan Malhotra']);
        assert.equal(path.basename(res.output.path), 'Applicants - compared with Shortlist.xlsx');
    });
    await checkAsync(C, 'missing entries in a named column', async () => {
        const { plan, res } = await go('find rows with missing email in Applicants.csv');
        assert.match(plan.summary, /^1 row has something missing in Applicants\.csv \(E-mail ID 1\)/);
        assert.deepEqual(parseCsv(await fs.readFile(res.output.path, 'utf8')).rows[1].slice(0, 3), ['E-mail ID empty', '4', 'Shaikh Abdul Rahman']);
    });
    await checkAsync(C, 'sort by a column said in other words, high to low', async () => {
        const { plan, res } = await go('sort Applicants.csv by expected ctc high to low');
        assert.match(plan.summary, /by Expected CTC high to low/);
        const rows = parseCsv(await fs.readFile(res.output.path, 'utf8')).rows;
        assert.deepEqual(rows.slice(1, 3).map((r) => r[0]), ['R K Verma', 'Shaikh Abdul Rahman']);
        assert.equal(path.basename(res.output.path), 'Applicants - sorted by Expected CTC.csv');
    });
    await checkAsync(C, 'the same sort again is a new file " (2)"', async () => {
        const { res } = await go('sort Applicants.csv by expected ctc high to low');
        assert.equal(path.basename(res.output.path), 'Applicants - sorted by Expected CTC (2).csv');
    });
    await checkAsync(C, 'Hinglish sort', async () => {
        const { plan } = await go('city wise sort karo Applicants.csv');
        assert.match(plan.summary, /by City A to Z/);
    });
    await checkAsync(C, 'totals by group', async () => {
        const { plan, res } = await go('total expected ctc by city in Applicants.csv');
        assert.match(plan.summary, /City group/);
        const rows = parseCsv(await fs.readFile(res.output.path, 'utf8')).rows;
        assert.deepEqual(rows[0], ['City', 'Count', 'Total Expected CTC']);
        assert.deepEqual(rows[1], ['Indore', '1', '2000000']);
        assert.deepEqual(rows[rows.length - 1], ['Total', '6', '6000000']);
    });
    await checkAsync(C, 'a file that is not there: asks, changes nothing', async () => {
        const { plan } = await go('remove duplicates from Nowhere.csv');
        assert.equal(plan.nothing, true);
        assert.deepEqual(plan.ask, { files: 1, types: ['csv', 'xlsx'] });
        assert.match(plan.details[0], /could not find "Nowhere\.csv"/);
    });
    await checkAsync(C, 'an old .xls is refused plainly', async () => {
        await fs.writeFile(path.join(dirs.downloads, 'Old.xls'), Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
        const { plan } = await go('sort Old.xls by name');
        assert.ok(plan.details.some((d) => /old Excel 97-2003 file; open it in Excel and save it as \.xlsx/.test(d)));
    });
    await checkAsync(C, 'an unknown column: asks which, listing them', async () => {
        const { plan } = await go('sort Applicants.csv by salary grade');
        assert.equal(plan.nothing, true);
        assert.match(plan.summary, /by which column\? It has: Name, E-mail ID/);
    });
    await checkAsync(C, 'from the clipboard: results go to Documents\\Fyx', async () => {
        box.copy('Name\tEmail\r\nA\ta@x.com\r\nA\ta@x.com\r\nB\tb@x.com\r\n');
        const { res } = await go('remove duplicates from what I copied');
        assert.equal(path.dirname(res.output.path), path.join(dirs.documents, 'Fyx'));
        const book = readXlsx(await fs.readFile(res.output.path));
        assert.equal(book.sheets[0].rows.length, 3);
        assert.equal(book.sheets[1].name, 'Removed');
    });
    await checkAsync(C, 'the originals were never changed', async () => {
        for (const [p, bytes] of Object.entries(originals)) {
            assert.ok(bytes.equals(await fs.readFile(p)), p);
        }
    });
    await fs.rm(box.root, { recursive: true, force: true });
    settle(C);
});

test('tally (skills)', (t) => {
    for (const [c, v] of tallies) {
        t.diagnostic(`${c}: ${v.pass}/${v.total}`);
    }
});
