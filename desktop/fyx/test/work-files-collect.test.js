'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const path = require('path');
const fx = require('../lib/work/files/fixtures');
const compare = require('../lib/work/files/compare-docs');
const prepare = require('../lib/work/files/prepare-folder');
const { applyChanges } = require('../lib/work/changes');

const DAY = 86400000;
const exists = (p) => fs.access(p).then(() => true, () => false);

test('compare-docs: a Word draft against its PDF: added, removed and changed lines', { timeout: 60000 }, async (t) => {
    const box = await fx.sandbox();
    try {
        const v1 = ['Ananya Sharma', 'Career Objective', 'To work as a data analyst.', 'Skills', 'SQL, Excel', 'Projects', 'Sales dashboard in Power BI', 'Hobbies: chess'];
        const v2 = ['Ananya Sharma', 'Career Objective', 'To work as a senior data analyst.', 'Skills', 'SQL, Excel, Python', 'Projects', 'Sales dashboard in Power BI', 'Churn model in scikit-learn'];
        await fx.put(box.home, {
            'Documents/resume_v1.docx': fx.makeDocx(v1),
            'Downloads/resume_v2.pdf': fx.makePdf([v2]),
            'Documents/same_a.txt': 'one\ntwo\nthree',
            'Desktop/same_b.txt': 'one\r\n  two  \nthree\n',
            'Documents/dup.txt': 'x',
            'Desktop/dup.txt': 'y',
        });
        const hit = compare.match('compare resume_v1.docx and resume_v2.pdf');
        assert.deepEqual(hit.params.files, ['resume_v1.docx', 'resume_v2.pdf']);
        const p = await compare.plan(hit.params, box.ctx);
        t.diagnostic(`compare: ${p.summary}`);
        assert.deepEqual(p.counts, { added: 1, removed: 1, changed: 2 });
        const rows = p.output.rows.map((r) => r.join(' | '));
        assert.ok(rows.includes('Changed | To work as a data analyst. | To work as a senior data analyst.'));
        assert.ok(rows.includes('Changed | SQL, Excel | SQL, Excel, Python'));
        assert.ok(rows.includes('Added |  | Churn model in scikit-learn'));
        assert.ok(rows.includes('Removed | Hobbies: chess | '));
        assert.equal(p.needsOk, false);
        // Same words, different spacing and line ends: the same.
        const same = await compare.plan({ files: ['same_a.txt', 'same_b.txt'] }, box.ctx);
        assert.match(same.summary, /say the same thing/);
        // Two files with one name: asks which.
        const which = await compare.plan({ files: ['dup.txt', 'same_a.txt'] }, box.ctx);
        assert.match(which.summary, /more than one "dup.txt"/);
        const none = await compare.plan({ files: ['nope.pdf', 'same_a.txt'] }, box.ctx);
        assert.match(none.summary, /could not find "nope.pdf"/);
        // Full paths work too.
        const full = await compare.plan({ text: `compare "${path.join(box.dirs.documents, 'same_a.txt')}" and "${path.join(box.dirs.desktop, 'same_b.txt')}"` }, box.ctx);
        assert.match(full.summary, /say the same thing/);
    } finally {
        await box.cleanup();
    }
});

test('prepare-folder: everything for the Cognizant interview is COPIED into one folder with an index', { timeout: 120000 }, async (t) => {
    const box = await fx.sandbox();
    try {
        const now = box.ctx.now();
        const files = await fx.put(box.home, {
            'Downloads/Cognizant_Offer_Letter.pdf': fx.makePdf([['Cognizant Technology Solutions', 'Offer Letter', 'We are pleased to offer you the position.', 'CTC Rs. 4,50,000', 'Date of joining 10 January 2027']]),
            'Downloads/letter.pdf': fx.makePdf([['Dear Ananya,', 'Cognizant invites you to the technical interview on 15 December.']]),
            'Documents/Interview/cognizant prep.txt': 'Cognizant: revise SQL joins and OOP',
            'Documents/Ananya Sharma.docx': fx.makeDocx(['Ananya Sharma', 'Career Objective', 'Education', 'Skills', 'Projects', 'Work Experience']),
            'Downloads/Resume_2023_old.pdf': fx.makePdf([['Ananya Sharma', 'Resume', 'Education', 'Skills', 'Projects']]),
            'Downloads/TCS_offer.pdf': fx.makePdf([['Tata Consultancy Services', 'Offer Letter', 'We are pleased to offer you the role.']]),
            'Downloads/recipes.pdf': fx.makePdf([['Paneer butter masala']]),
        });
        await fx.setTimes([{ path: files[3], ms: now - 2 * DAY }, { path: files[4], ms: new Date(2023, 3, 1).getTime() }]);
        const hit = prepare.match('prepare everything for my Cognizant interview');
        assert.ok(hit && hit.score >= 0.9);
        const p = await prepare.plan(hit.params, box.ctx);
        const picked = p.output.items.map((i) => path.basename(i.path)).sort();
        t.diagnostic(`prepare: ${p.summary}`);
        assert.deepEqual(picked, ['Ananya Sharma.docx', 'Cognizant_Offer_Letter.pdf', 'cognizant prep.txt', 'letter.pdf']);
        assert.ok(p.changes.every((c) => c.op !== 'move'), 'never moves');
        const target = path.join(box.dirs.documents, 'Fyx', 'Cognizant Interview');
        assert.equal(p.folder, target);
        const r = await prepare.run(p, box.ctx);
        assert.equal(r.ok, true, JSON.stringify(r.failed));
        assert.match(r.summary, /^Copied 4 files and wrote index\.md/);
        const index = await fs.readFile(path.join(target, 'index.md'), 'utf8');
        assert.match(index, /\| Ananya Sharma\.docx \| resume \| your latest resume/);
        assert.match(index, /\| Cognizant_Offer_Letter\.pdf \| offer letter \|/);
        assert.ok(await exists(path.join(box.dirs.downloads, 'Cognizant_Offer_Letter.pdf')), 'the original stays');
        // Run again: the folder's own copies are not picked up as new finds.
        const again = await prepare.plan(hit.params, box.ctx);
        assert.ok(again.output.items.every((i) => !i.path.startsWith(target)));
        // Undo sets the copies aside; the originals are untouched.
        const back = await applyChanges(r.undo, box.ctx);
        assert.equal(back.failed.length, 0);
        assert.ok(await exists(path.join(box.dirs.downloads, 'letter.pdf')));
        // Hinglish, and a company nothing mentions.
        assert.equal(prepare._topicName('Infosys interview ke liye sab ek folder mein rakh do'), 'Infosys Interview');
        const nothing = await prepare.plan({ text: 'prepare everything for my Zoho interview' }, box.ctx);
        assert.match(nothing.details.join('\n'), /Nothing mentions "zoho"/);
    } finally {
        await box.cleanup();
    }
});
