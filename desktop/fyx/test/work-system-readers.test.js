'use strict';

// Readers for what Windows and VS Code keep: a read-only SQLite reader, .lnk shortcuts, VS Code's recent lists.
// Titles start with [condition] so REPORT.md can count passes per condition.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { readItemTable, readTable, varint, SqliteError } = require('../lib/work/system/sqlite');
const { parseLnk, recentFiles } = require('../lib/work/system/lnk');
const { recentWorkspaces, recentEditorFiles, uriToPath } = require('../lib/work/system/vscode');

let DatabaseSync;
try {
    ({ DatabaseSync } = require('node:sqlite'));
} catch {
    DatabaseSync = undefined;
}

async function tmp() {
    return fs.mkdtemp(path.join(os.tmpdir(), 'fyx-sys-'));
}

/** A VS Code-shaped state DB written by real SQLite. */
function makeDb(file, rows) {
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
    const put = db.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)');
    db.exec('BEGIN');
    for (const [k, v] of rows) {
        put.run(k, v);
    }
    db.exec('COMMIT');
    db.close();
}

/** file:///c%3A/My%20Projects/caf%C3%A9 the way VS Code writes it. */
function toUri(p) {
    const m = /^([A-Za-z]):\\(.*)$/.exec(p);
    return `file:///${m[1].toLowerCase()}%3A/${m[2].split('\\').map(encodeURIComponent).join('/')}`;
}

test('[sqlite] reads ItemTable through interior pages, overflow chains, BLOB values and unicode', { skip: !DatabaseSync && 'node:sqlite missing' }, async () => {
    const dir = await tmp();
    const file = path.join(dir, 'state.vscdb');
    const big = JSON.stringify({ entries: Array.from({ length: 900 }, (_, i) => ({ folderUri: `file:///c%3A/p/${i}-परियोजना` })) });
    const rows = [['history.recentlyOpenedPathsList', big], ['blob.key', Buffer.from('bytes ✓', 'utf8')], ['emoji ☕ key', 'ok']];
    for (let i = 0; i < 3000; i++) {
        rows.push([`k${i}`, `v${i}`.repeat(i % 7)]);
    }
    makeDb(file, rows);
    const buf = await fs.readFile(file);
    const all = readItemTable(buf);
    assert.equal(all.size, 3003);
    assert.equal(all.get('history.recentlyOpenedPathsList'), big);
    assert.equal(all.get('blob.key'), 'bytes ✓');
    assert.equal(all.get('emoji ☕ key'), 'ok');
    const some = readItemTable(buf, ['k2999']);
    assert.deepEqual([...some.entries()], [['k2999', 'v2999'.repeat(2999 % 7)]]);
    assert.equal(readTable(buf, 'ItemTable').length, 3003);
    await fs.rm(dir, { recursive: true, force: true });
});

test('[sqlite] a file that is not SQLite, cut short, or looping says so instead of guessing', () => {
    assert.throws(() => readItemTable(Buffer.from('hello')), SqliteError);
    assert.throws(() => readItemTable(Buffer.alloc(4096)), /not an SQLite file/);
    assert.deepEqual(varint(Buffer.from([0x81, 0x00]), 0), [128, 2]);
    assert.throws(() => varint(Buffer.from([0x81]), 0), /past the page/);
});

test('[sqlite] a torn copy (file cut mid-write) fails cleanly', { skip: !DatabaseSync && 'node:sqlite missing' }, async () => {
    const dir = await tmp();
    const file = path.join(dir, 'state.vscdb');
    makeDb(file, Array.from({ length: 2000 }, (_, i) => [`key${i}`, 'x'.repeat(200)]));
    const buf = await fs.readFile(file);
    assert.throws(() => readItemTable(buf.subarray(0, Math.floor(buf.length / 2))), SqliteError);
    await fs.rm(dir, { recursive: true, force: true });
});

// --- .lnk -------------------------------------------------------------------------------------------------------

const CLSID = Buffer.from('0114020000000000c000000000000046', 'hex');

function header(flags, writeMs = Date.UTC(2026, 11, 9, 8, 0)) {
    const h = Buffer.alloc(0x4c);
    h.writeUInt32LE(0x4c, 0);
    CLSID.copy(h, 4);
    h.writeUInt32LE(flags, 0x14);
    h.writeBigUInt64LE(BigInt(writeMs + 11644473600000) * 10000n, 0x2c);
    h.writeUInt32LE(1234, 0x34);
    return h;
}

const z = (s, enc) => Buffer.concat([Buffer.from(s, enc), Buffer.alloc(enc === 'utf16le' ? 2 : 1)]);

/** LinkInfo with a local path (ANSI and, when `unicode`, UTF-16 too). */
function linkInfoLocal(target, unicode = true) {
    const vol = Buffer.alloc(0x11);
    vol.writeUInt32LE(0x11, 0);
    vol.writeUInt32LE(3, 4);
    vol.writeUInt32LE(0x10, 12);
    const ansi = z(target.replace(/[^\x20-\x7e]/g, '?'), 'latin1');
    const suffix = z('', 'latin1');
    const headerSize = unicode ? 0x24 : 0x1c;
    const parts = [vol, ansi, suffix];
    let uniBase = 0;
    let uniSuffix = 0;
    if (unicode) {
        uniBase = headerSize + vol.length + ansi.length + suffix.length;
        const ub = z(target, 'utf16le');
        uniSuffix = uniBase + ub.length;
        parts.push(ub, z('', 'utf16le'));
    }
    const body = Buffer.concat(parts);
    const h = Buffer.alloc(headerSize);
    h.writeUInt32LE(headerSize + body.length, 0);
    h.writeUInt32LE(headerSize, 4);
    h.writeUInt32LE(1, 8);
    h.writeUInt32LE(headerSize, 12);
    h.writeUInt32LE(headerSize + vol.length, 16);
    h.writeUInt32LE(0, 20);
    h.writeUInt32LE(headerSize + vol.length + ansi.length, 24);
    if (unicode) {
        h.writeUInt32LE(uniBase, 28);
        h.writeUInt32LE(uniSuffix, 32);
    }
    return Buffer.concat([h, body]);
}

function linkInfoNetwork(share, suffix) {
    const net = Buffer.concat([Buffer.alloc(0x14), z(share, 'latin1')]);
    net.writeUInt32LE(net.length, 0);
    net.writeUInt32LE(0x14, 8);
    const suf = z(suffix, 'latin1');
    const headerSize = 0x1c;
    const h = Buffer.alloc(headerSize);
    h.writeUInt32LE(headerSize + net.length + suf.length, 0);
    h.writeUInt32LE(headerSize, 4);
    h.writeUInt32LE(2, 8);
    h.writeUInt32LE(headerSize + 0, 20);
    h.writeUInt32LE(headerSize, 20);
    h.writeUInt32LE(headerSize + net.length, 24);
    return Buffer.concat([h, net, suf]);
}

/** A shell item list: My Computer, C:\, then folders/files with long names in a v9 0xBEEF0004 block. */
function idList(drive, names) {
    const items = [];
    const root = Buffer.alloc(0x14);
    root.writeUInt16LE(0x14, 0);
    root[2] = 0x1f;
    items.push(root);
    const vol = Buffer.alloc(0x19);
    vol.writeUInt16LE(0x19, 0);
    vol[2] = 0x2f;
    vol.write(`${drive}\\`, 3, 'latin1');
    items.push(vol);
    names.forEach((name, i) => {
        const short = Buffer.concat([z(`SHORT${i}~1`, 'latin1')]);
        const pad = (14 + short.length) % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
        const longName = z(name, 'utf16le');
        const ext = Buffer.alloc(46 + longName.length + 2);
        ext.writeUInt16LE(ext.length, 0);
        ext.writeUInt16LE(9, 2);
        ext.writeUInt32LE(0xbeef0004, 4);
        longName.copy(ext, 46);
        const head = Buffer.alloc(14);
        head[2] = i === names.length - 1 ? 0x32 : 0x31;
        const item = Buffer.concat([head, short, pad, ext]);
        item.writeUInt16LE(item.length, 0);
        items.push(item);
    });
    const list = Buffer.concat([...items, Buffer.alloc(2)]);
    const size = Buffer.alloc(2);
    size.writeUInt16LE(list.length, 0);
    return Buffer.concat([size, list]);
}

test('[lnk] local, unicode and spaced paths, a network share, an item-list-only shortcut and a URI shortcut', () => {
    const uni = 'C:\\My Projects\\café ☕\\परियोजना notes.md';
    const a = parseLnk(Buffer.concat([header(0x2 | 0x80), linkInfoLocal(uni)]));
    assert.equal(a.target, uni);
    assert.equal(a.size, 1234);
    assert.equal(new Date(a.written).toISOString(), '2026-12-09T08:00:00.000Z');
    // An old ANSI-only LinkInfo still gives the path (non-ASCII letters were lost when Windows wrote it).
    assert.equal(parseLnk(Buffer.concat([header(0x2), linkInfoLocal('C:\\Work\\plan.txt', false)])).target, 'C:\\Work\\plan.txt');
    assert.equal(parseLnk(Buffer.concat([header(0x2), linkInfoNetwork('\\\\nas\\team', 'docs\\Q4 plan.xlsx')])).target, '\\\\nas\\team\\docs\\Q4 plan.xlsx');
    const ids = parseLnk(Buffer.concat([header(0x1 | 0x80), idList('D:', ['Client work', 'Résumé 2026.docx'])]));
    assert.equal(ids.target, 'D:\\Client work\\Résumé 2026.docx');
    // A screen-clip or Settings shortcut: only a URI item, no file.
    const uriItem = Buffer.alloc(0x20);
    uriItem.writeUInt16LE(0x20, 0);
    uriItem[2] = 0x61;
    const list = Buffer.concat([uriItem, Buffer.alloc(2)]);
    const sz = Buffer.alloc(2);
    sz.writeUInt16LE(list.length, 0);
    assert.equal(parseLnk(Buffer.concat([header(0x1), sz, list])).target, undefined);
    // Not a shortcut, and a damaged one.
    assert.equal(parseLnk(Buffer.from('not a shortcut at all, but long enough to have a header of 76 bytes in it......')), undefined);
    const damaged = parseLnk(Buffer.concat([header(0x2), Buffer.from([0xff, 0xff, 0, 0])]));
    assert.equal(damaged.target, undefined);
    assert.equal(damaged.size, 1234);
});

test('[lnk] the Recent folder: newest first, only the newest N read, odd files skipped', async () => {
    const dir = await tmp();
    for (let i = 0; i < 5; i++) {
        const f = path.join(dir, `file${i}.txt.lnk`);
        await fs.writeFile(f, Buffer.concat([header(0x2 | 0x80), linkInfoLocal(`C:\\P\\file${i}.txt`)]));
        await fs.utimes(f, new Date(2026, 11, 1 + i), new Date(2026, 11, 1 + i));
    }
    await fs.writeFile(path.join(dir, 'broken.lnk'), 'garbage');
    await fs.writeFile(path.join(dir, 'desktop.ini'), '[x]');
    // The newest shortcut is damaged: it is skipped and still three files come back.
    const r = await recentFiles({ fs, path }, dir, { limit: 3 });
    assert.deepEqual(r.map((x) => x.path), ['C:\\P\\file4.txt', 'C:\\P\\file3.txt', 'C:\\P\\file2.txt']);
    // Reading stops at maxRead shortcuts, however few of them were files.
    assert.deepEqual((await recentFiles({ fs, path }, dir, { limit: 3, maxRead: 2 })).map((x) => x.path), ['C:\\P\\file4.txt']);
    assert.deepEqual(await recentFiles({ fs, path }, path.join(dir, 'missing')), []);
    await fs.rm(dir, { recursive: true, force: true });
});

// --- VS Code ----------------------------------------------------------------------------------------------------

test('[vscode-uri] URIs with spaces, unicode, shares and remotes', () => {
    assert.equal(uriToPath('file:///c%3A/My%20Projects/caf%C3%A9'), 'C:\\My Projects\\café');
    assert.equal(uriToPath('file:///d:/work/app/'), 'D:\\work\\app');
    assert.equal(uriToPath('file://nas/team/app'), '\\\\nas\\team\\app');
    assert.equal(uriToPath('vscode-remote://wsl%2Bubuntu/home/me/app'), undefined);
    assert.equal(uriToPath('file:///c%3A/bad%E0%A4'), undefined);
});

/** A pretend %APPDATA% with one VS Code flavour's data. */
async function vscodeHome(appData, flavour, { recent = [], workspaces = [], storage } = {}) {
    const user = path.join(appData, flavour, 'User');
    await fs.mkdir(path.join(user, 'globalStorage'), { recursive: true });
    if (recent) {
        makeDb(path.join(user, 'globalStorage', 'state.vscdb'), [['history.recentlyOpenedPathsList', JSON.stringify({ entries: recent })], ['other', 'x']]);
    }
    if (storage) {
        await fs.writeFile(path.join(user, 'globalStorage', 'storage.json'), JSON.stringify(storage));
    }
    for (const w of workspaces) {
        const d = path.join(user, 'workspaceStorage', w.id);
        await fs.mkdir(d, { recursive: true });
        await fs.writeFile(path.join(d, 'workspace.json'), JSON.stringify({ folder: toUri(w.folder) }));
        makeDb(path.join(d, 'state.vscdb'), [['history.entries', JSON.stringify((w.files || []).map((f) => ({ editor: { resource: toUri(f) } })))]]);
        await fs.utimes(path.join(d, 'state.vscdb'), new Date(w.at), new Date(w.at));
    }
    return user;
}

test('[vscode] recent folders from the list, open windows and workspace storage; unicode paths; gone folders left out', { skip: !DatabaseSync && 'node:sqlite missing' }, async () => {
    const root = await tmp();
    const appData = path.join(root, 'Roaming');
    const shop = path.join(root, 'My Projects', 'bakery shop ☕');
    const api = path.join(root, 'My Projects', 'परियोजना-api');
    const gone = path.join(root, 'My Projects', 'deleted-run');
    await fs.mkdir(path.join(shop, 'src'), { recursive: true });
    await fs.mkdir(api, { recursive: true });
    for (const f of ['src/cart.ts', 'src/total.ts', 'README.md', 'logo.png']) {
        await fs.writeFile(path.join(shop, f), 'x');
    }
    await vscodeHome(appData, 'Code', {
        recent: [{ folderUri: toUri(api) }, { folderUri: toUri(gone) }, { fileUri: toUri(path.join(shop, 'README.md')) }, { folderUri: 'vscode-remote://wsl%2Bubuntu/home/x' }],
        workspaces: [{ id: 'aaa', folder: shop, at: Date.UTC(2026, 11, 9, 9), files: [path.join(shop, 'logo.png'), path.join(shop, 'src', 'cart.ts'), path.join(os.tmpdir(), 'elsewhere.txt'), path.join(shop, 'src', 'gone.ts'), path.join(shop, 'src', 'total.ts'), path.join(shop, 'README.md')] }],
        storage: { windowsState: { lastActiveWindow: { folder: toUri(shop) } } },
    });
    const ctx = { fs, appData };
    const r = await recentWorkspaces(ctx);
    assert.deepEqual(r.installs, ['VS Code']);
    assert.deepEqual(r.list.map((w) => w.folder), [shop, api]);
    assert.equal(r.missing, 1);
    const files = await recentEditorFiles(ctx, r.list[0], { limit: 3 });
    assert.deepEqual(files, [path.join(shop, 'src', 'cart.ts'), path.join(shop, 'src', 'total.ts'), path.join(shop, 'README.md')]);
    await fs.rm(root, { recursive: true, force: true });
});

test('[vscode-insiders] Insiders only, with its recent list cleared: workspace storage still finds the projects', { skip: !DatabaseSync && 'node:sqlite missing' }, async () => {
    const root = await tmp();
    const appData = path.join(root, 'Roaming');
    const app = path.join(root, 'app');
    await fs.mkdir(app);
    await vscodeHome(appData, 'Code - Insiders', { recent: null, workspaces: [{ id: 'b1', folder: app, at: Date.UTC(2026, 11, 8) }] });
    const r = await recentWorkspaces({ fs, appData });
    assert.deepEqual(r.installs, ['VS Code Insiders']);
    assert.deepEqual(r.list.map((w) => [w.folder, w.app]), [[app, 'VS Code Insiders']]);
    assert.match(r.notes.join(' '), /no recent list/);
    await fs.rm(root, { recursive: true, force: true });
});

test('[no-vscode] no VS Code on this computer: an empty list and a plain note, never an error', async () => {
    const root = await tmp();
    const r = await recentWorkspaces({ fs, appData: path.join(root, 'Roaming') });
    assert.deepEqual(r, { list: [], installs: [], missing: 0, notes: [] });
    assert.deepEqual(await recentWorkspaces({ fs, env: {} }), { list: [], installs: [], missing: 0, notes: [] });
    await fs.rm(root, { recursive: true, force: true });
});

test('[vscode-torn] a state.vscdb torn mid-save falls back to state.vscdb.backup', { skip: !DatabaseSync && 'node:sqlite missing' }, async () => {
    const root = await tmp();
    const appData = path.join(root, 'Roaming');
    const app = path.join(root, 'proj');
    await fs.mkdir(app);
    const user = await vscodeHome(appData, 'Code', { recent: [{ folderUri: toUri(app) }] });
    const db = path.join(user, 'globalStorage', 'state.vscdb');
    await fs.copyFile(db, `${db}.backup`);
    await fs.writeFile(db, Buffer.from('SQLite format 3\0 torn'));
    const r = await recentWorkspaces({ fs, appData });
    assert.deepEqual(r.list.map((w) => w.folder), [app]);
    await fs.rm(root, { recursive: true, force: true });
});
