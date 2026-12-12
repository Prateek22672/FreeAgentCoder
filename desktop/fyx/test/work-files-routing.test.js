'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pickSkill, skillProblems } = require('../lib/work/skill');
const skills = require('../lib/work/files');

test('files: every skill meets the contract, ids are unique, categories are 2, 6 or 10', () => {
    const problems = skills.flatMap(skillProblems);
    assert.deepEqual(problems, []);
    const ids = skills.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const s of skills) {
        assert.ok([2, 6, 10].includes(s.category), s.id);
        // Every example routes to its own skill.
        for (const ex of s.examples) {
            const hit = pickSkill(ex, skills);
            assert.equal(hit && hit.skill.id, s.id, `example "${ex}" went to ${hit && hit.skill.id}`);
        }
    }
});

// [request, skill id or null]
const ROUTES = [
    // find-file
    ['find my latest resume', 'find-file'],
    ['find my latest resum', 'find-file'],
    ['where is my offer letter', 'find-file'],
    ["where's my CV", 'find-file'],
    ['find all PDFs related to Cognizant', 'find-file'],
    ['the document I downloaded yesterday', 'find-file'],
    ['find all invoices from November', 'find-file'],
    ['find my college marksheet', 'find-file'],
    ['meri marksheet kahan hai', 'find-file'],
    ['resume dhundo', 'find-file'],
    ['serach for my grade card', 'find-file'],
    ['show me the bills from last month', 'find-file'],
    ['locate the Infosys certificate', 'find-file'],
    ['my latest resume', 'find-file'],
    // organize-folder
    ['organise my Downloads', 'organize-folder'],
    ['organize my downloads folder', 'organize-folder'],
    ['clean up my Desktop', 'organize-folder'],
    ['orgnaise my downlaods', 'organize-folder'],
    ['downloads saaf karo', 'organize-folder'],
    ['desktop ki safai kar do', 'organize-folder'],
    ['tidy up the desktop please', 'organize-folder'],
    ['sort out my downloads', 'organize-folder'],
    // find-duplicates
    ['find duplicate files in my downloads', 'find-duplicates'],
    ['remove duplicates from desktop', 'find-duplicates'],
    ['are there dupes in my documents', 'find-duplicates'],
    ['same file do baar hai downloads mein', 'find-duplicates'],
    // rename-by-content
    ['rename my invoices properly', 'rename-by-content'],
    ['give the files in my downloads sensible names', 'rename-by-content'],
    ['naam theek karo downloads ke', 'rename-by-content'],
    // invoice-watch
    ['whenever I download an invoice, organise it', 'invoice-watch'],
    ['every time a bill lands in downloads file it automatically', 'invoice-watch'],
    ['jab bhi invoice download ho usse sahi folder mein rakh do', 'invoice-watch'],
    // compare-docs
    ['compare resume_v1.docx and resume_v2.pdf', 'compare-docs'],
    ['what changed between offer_old.pdf and offer_new.pdf', 'compare-docs'],
    ['diff "C:\\Docs\\a.txt" and "C:\\Docs\\b.txt"', 'compare-docs'],
    ['dono files mein kya farak hai', 'compare-docs'],
    // prepare-folder
    ['prepare everything for my Cognizant interview', 'prepare-folder'],
    ['collect my documents for the TCS application', 'prepare-folder'],
    ['Infosys interview ke liye sab ek folder mein rakh do', 'prepare-folder'],
    ['get ready the files for my Wipro interview', 'prepare-folder'],
    // life admin
    ['organise my invoices', 'file-receipts'],
    ['file my bills and receipts', 'file-receipts'],
    ['organise my certificates', 'file-certificates'],
    ['put all my certificates in one folder', 'file-certificates'],
    ['put my tickets for the Goa trip in one folder', 'travel-folder'],
    ['collect my travel documents for next week', 'travel-folder'],
    ['prepare everything for my Goa trip', 'travel-folder'],
    ['sort my photos by date', 'photos-by-date'],
    ['organise my pictures month wise', 'photos-by-date'],
    ['photos ko date ke hisaab se rakho', 'photos-by-date'],
    ['back up my Documents to D:', 'backup-folder'],
    ['backup my college folder to my pendrive', 'backup-folder'],
    // not ours
    ['what is the weather today', null],
    ['delete my downloads', null],
    ['play some music', null],
    ['send this file to Rahul on WhatsApp', null],
    ['open youtube', null],
    ['remind me to pay the electricity bill tomorrow', null],
    ['any offer on shoes', null],
    ['what are the search results for cognizant', null],
];

test('files: requests reach the right skill (phrasings, typos, Hinglish) and others are left alone', (t) => {
    const wrong = [];
    for (const [text, want] of ROUTES) {
        const hit = pickSkill(text, skills);
        const got = hit ? hit.skill.id : null;
        if (got !== want) {
            wrong.push(`"${text}" → ${got} (wanted ${want})`);
        }
    }
    t.diagnostic(`routing: ${ROUTES.length - wrong.length}/${ROUTES.length} right`);
    assert.deepEqual(wrong, []);
});
