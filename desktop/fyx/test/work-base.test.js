'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { applyChanges } = require('../lib/work/changes');
const { listZip, readZipEntry, writeZip, crc32 } = require('../lib/work/zip');

async function sandbox() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fyx-work-'));
    return { root, ctx: { fs, setAside: path.join(root, 'Set aside'), now: () => new Date(2026, 11, 9, 8, 12).getTime() } };
}

test('changes: moves never overwrite, copies and writes are new files, and undo puts everything back', async () => {
    const { root, ctx } = await sandbox();
    await fs.writeFile(path.join(root, 'a.pdf'), 'A');
    await fs.writeFile(path.join(root, 'b.pdf'), 'B');
    await fs.mkdir(path.join(root, 'Docs'));
    await fs.writeFile(path.join(root, 'Docs', 'a.pdf'), 'already here');
    const run = await applyChanges(
        [
            { op: 'mkdir', path: path.join(root, 'Docs', 'New') },
            { op: 'move', from: path.join(root, 'a.pdf'), to: path.join(root, 'Docs', 'a.pdf') },
            // Two files given the same new name in one plan.
            { op: 'copy', from: path.join(root, 'b.pdf'), to: path.join(root, 'Docs', 'New', 'x.pdf') },
            { op: 'copy', from: path.join(root, 'b.pdf'), to: path.join(root, 'Docs', 'New', 'x.pdf') },
            { op: 'write', path: path.join(root, 'Docs', 'New', 'index.md'), content: '# Index' },
            { op: 'move', from: path.join(root, 'gone.pdf'), to: path.join(root, 'Docs', 'gone.pdf') },
        ],
        ctx,
    );
    assert.equal(await fs.readFile(path.join(root, 'Docs', 'a.pdf'), 'utf8'), 'already here');
    assert.equal(await fs.readFile(path.join(root, 'Docs', 'a (2).pdf'), 'utf8'), 'A');
    assert.deepEqual((await fs.readdir(path.join(root, 'Docs', 'New'))).sort(), ['index.md', 'x (2).pdf', 'x.pdf']);
    assert.equal(run.failed.length, 1);
    assert.match(run.failed[0].error, /not there any more/);
    const back = await applyChanges(run.undo, ctx);
    assert.equal(back.failed.length, 0);
    assert.equal(await fs.readFile(path.join(root, 'a.pdf'), 'utf8'), 'A');
    // Undoing a copy or a written file sets it aside: nothing is deleted.
    const aside = await fs.readdir(path.join(root, 'Set aside', '2026-12-09 0812'));
    assert.deepEqual(aside.sort(), ['index.md', 'x (2).pdf', 'x.pdf']);
    // The folder the run made is gone again only because it is empty.
    await assert.rejects(fs.access(path.join(root, 'Docs', 'New')));
    await fs.rm(root, { recursive: true, force: true });
});

test('changes: "remove" sets the file aside, and a folder with files in it is never removed', async () => {
    const { root, ctx } = await sandbox();
    await fs.writeFile(path.join(root, 'old.zip'), 'Z');
    const run = await applyChanges([{ op: 'aside', from: path.join(root, 'old.zip') }, { op: 'rmdir-empty', path: root }], ctx);
    assert.equal(run.failed.length, 0);
    assert.equal(await fs.readFile(path.join(root, 'Set aside', '2026-12-09 0812', 'old.zip'), 'utf8'), 'Z');
    await fs.access(root);
    await fs.rm(root, { recursive: true, force: true });
});

test('zip: what is written reads back, names in any script, and a damaged file is said plainly', () => {
    const files = [
        { name: 'word/document.xml', data: '<w:t>Résumé — परीक्षा</w:t>' },
        { name: 'xl/sharedStrings.xml', data: Buffer.from('x'.repeat(5000)) },
    ];
    const zip = writeZip(files);
    const entries = listZip(zip);
    assert.deepEqual(entries.map((e) => e.name), ['word/document.xml', 'xl/sharedStrings.xml']);
    assert.equal(readZipEntry(zip, 'WORD\\document.xml').toString('utf8'), '<w:t>Résumé — परीक्षा</w:t>');
    assert.equal(readZipEntry(zip, 'xl/sharedStrings.xml').length, 5000);
    assert.equal(readZipEntry(zip, 'missing.xml'), undefined);
    assert.throws(() => listZip(Buffer.from('not a zip at all, just text that is long enough')), /not a zip/);
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});
