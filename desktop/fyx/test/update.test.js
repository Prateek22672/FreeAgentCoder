'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { createUpdater, download, newer, partsPrint, pickDownload, readManifest, PUBLIC_KEY, SWAP_SCRIPT } = require('../lib/update');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pub = publicKey.export({ type: 'spki', format: 'pem' });
const signed = (manifest, key = privateKey) => {
    const payload = JSON.stringify(manifest);
    return JSON.stringify({ payload, signature: crypto.sign(null, Buffer.from(payload), key).toString('base64') });
};
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const folders = [];
const tmp = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-update-'));
    folders.push(dir);
    return dir;
};
test.after(() => folders.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

/** Answers like a web server, from a map of address to bytes. */
const server = (files) => async (url) => {
    const data = files[url];
    if (data === undefined) {
        return new Response('gone', { status: 404 });
    }
    return new Response(data, { status: 200 });
};

test('only what the publisher signed is believed', () => {
    const list = { version: '0.9.0' };
    assert.equal(readManifest(signed(list), pub).version, '0.9.0');
    const other = crypto.generateKeyPairSync('ed25519').privateKey;
    assert.throws(() => readManifest(signed(list, other), pub), /not signed/);
    const tampered = JSON.parse(signed(list));
    tampered.payload = tampered.payload.replace('0.9.0', '9.9.9');
    assert.throws(() => readManifest(JSON.stringify(tampered), pub), /not signed/);
    assert.throws(() => readManifest(JSON.stringify({ payload: JSON.stringify(list) }), pub), /not signed/);
});

test('the key in the app is a real one', () => {
    assert.equal(crypto.createPublicKey(PUBLIC_KEY).asymmetricKeyType, 'ed25519');
});

test('versions are compared as numbers', () => {
    assert.equal(newer('0.10.0', '0.9.9'), true);
    assert.equal(newer('0.8.0', '0.8.0'), false);
    assert.equal(newer('0.7.9', '0.8.0'), false);
});

test('the small update only when it fits this copy', () => {
    const list = { patch: { electron: '45.2.1', parts: 'abc', url: 'p' }, full: { url: 'f' } };
    assert.equal(pickDownload(list, { electron: '45.2.1', parts: 'abc' }).kind, 'patch');
    assert.equal(pickDownload(list, { electron: '46.0.0', parts: 'abc' }).kind, 'full');
    assert.equal(pickDownload(list, { electron: '45.2.1', parts: 'zzz' }).kind, 'full');
    assert.equal(pickDownload({ full: { url: 'f' } }, { electron: '45.2.1', parts: 'abc' }).kind, 'full');
});

test('what is unpacked is told apart by its files', () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 'a'));
    fs.writeFileSync(path.join(dir, 'a', 'one.node'), 'xx');
    const first = partsPrint(dir);
    assert.equal(partsPrint(dir), first);
    fs.writeFileSync(path.join(dir, 'a', 'two.node'), 'y');
    assert.notEqual(partsPrint(dir), first);
    assert.equal(typeof partsPrint(path.join(dir, 'nothing')), 'string');
});

test('a download that is not the named file is thrown away', async () => {
    const dir = tmp();
    const data = Buffer.from('the real file');
    const file = path.join(dir, 'x.bin');
    await download({ url: 'u', sha256: sha(data), size: data.length }, file, () => {}, server({ u: data }));
    assert.deepEqual(fs.readFileSync(file), data);
    const bad = path.join(dir, 'y.bin');
    await assert.rejects(download({ url: 'u', sha256: sha('something else'), size: 3 }, bad, () => {}, server({ u: data })), /not the right file/);
    assert.equal(fs.existsSync(bad), false);
});

/** A copy of Fyx on disk, and a server offering a version. */
function setup(version = '0.9.0', over = {}) {
    const resources = tmp();
    const folder = tmp();
    fs.writeFileSync(path.join(resources, 'app.asar'), 'old code');
    fs.mkdirSync(path.join(resources, 'app.asar.unpacked'));
    const code = Buffer.from('new code');
    const packed = zlib.brotliCompressSync(code);
    const installer = Buffer.from('an installer');
    const parts = partsPrint(path.join(resources, 'app.asar.unpacked'));
    const manifest = {
        version,
        notes: 'Better things',
        patch: { url: 'https://x/p.br', size: packed.length, sha256: sha(packed), unpackedSha256: sha(code), electron: '45.2.1', parts },
        full: { url: 'https://x/full.exe', size: installer.length, sha256: sha(installer) },
        ...over,
    };
    const fetcher = server({ 'https://x/feed.json': signed(manifest), 'https://x/p.br': packed, 'https://x/full.exe': installer });
    const started = [];
    const seen = [];
    const updater = createUpdater({
        how: 'installed', version: '0.8.0', electron: '45.2.1', resources, exe: 'C:\\Fyx\\Fyx.exe', folder, feed: 'https://x/feed.json', key: pub, fetcher,
        run: (cmd, args) => {
            started.push([cmd, ...args]);
            return { unref() {} };
        },
        onChange: (state) => seen.push(state.stage),
        onQuit: () => seen.push('quit'),
    });
    return { updater, resources, folder, started, seen, manifest };
}

test('nothing newer: it says so', async () => {
    const { updater } = setup('0.8.0');
    assert.equal((await updater.check()).stage, 'latest');
});

test('a new version is offered with what it costs, and is the small one when it fits', async () => {
    const { updater, manifest } = setup();
    const state = await updater.check();
    assert.equal(state.stage, 'available');
    assert.equal(state.to, '0.9.0');
    assert.equal(state.kind, 'patch');
    assert.equal(state.size, manifest.patch.size);
});

test('the small update is unpacked beside the code, and swapped only on restart', async () => {
    const { updater, resources, started, seen, folder } = setup();
    const state = await updater.install();
    assert.equal(state.stage, 'ready');
    assert.equal(fs.readFileSync(path.join(resources, 'app.asar'), 'utf8'), 'old code');
    assert.equal(fs.readFileSync(path.join(resources, 'app.asar.next'), 'utf8'), 'new code');
    updater.restart();
    assert.ok(seen.includes('quit'));
    assert.equal(started[0][0], 'C:\\Fyx\\Fyx.exe');
    assert.match(started[0][1], /swap\.js$/);
    assert.ok(fs.existsSync(path.join(folder, 'swap.js')));
    assert.equal(fs.existsSync(path.join(folder, 'ready.json')), false);
});

test('a broken small update never reaches the code', async () => {
    const { updater, resources, manifest } = setup();
    manifest.patch.unpackedSha256 = sha('not this');
    const broken = setup('0.9.0', { patch: manifest.patch });
    const state = await broken.updater.install();
    assert.equal(state.stage, 'error');
    assert.equal(fs.existsSync(path.join(broken.resources, 'app.asar.next')), false);
    void updater;
    void resources;
});

test('when the engine changed the whole installer is used, silently, and comes back by itself', async () => {
    const { updater, started, folder } = setup('0.9.0', { patch: { electron: '46.0.0', parts: 'x' } });
    const state = await updater.install();
    assert.equal(state.kind, 'full');
    assert.equal(state.stage, 'ready');
    updater.restart();
    assert.equal(started[0][0], path.join(folder, 'Fyx-Setup-0.9.0.exe'));
    assert.deepEqual(started[0].slice(1), ['/S', '--force-run']);
});

test('no server answer is said plainly, and quietly when it was not asked for', async () => {
    const dir = tmp();
    const failing = createUpdater({ how: 'installed', version: '0.8.0', electron: 'x', resources: dir, exe: 'x', folder: dir, feed: 'https://x/feed', key: pub, fetcher: async () => { throw new Error('offline'); } });
    assert.match((await failing.check()).problem, /connection/);
    const quiet = createUpdater({ how: 'installed', version: '0.8.0', electron: 'x', resources: dir, exe: 'x', folder: dir, feed: 'https://x/feed', key: pub, fetcher: async () => { throw new Error('offline'); } });
    assert.equal((await quiet.check({ quiet: true })).stage, 'idle');
});

test('a list with no signature is refused and said so', async () => {
    const dir = tmp();
    const u = createUpdater({ how: 'installed', version: '0.8.0', electron: 'x', resources: dir, exe: 'x', folder: dir, feed: 'https://x/feed', key: pub, fetcher: server({ 'https://x/feed': JSON.stringify({ payload: '{}', signature: 'AAAA' }) }) });
    assert.match((await u.check()).problem, /not signed/);
});

test('from the Store or from source it does nothing', async () => {
    const dir = tmp();
    for (const how of ['store', 'source']) {
        const u = createUpdater({ how, version: '0.8.0', electron: 'x', resources: dir, exe: 'x', folder: dir, key: pub, fetcher: async () => { throw new Error('must not be called'); } });
        assert.equal((await u.check()).stage, how);
        assert.equal((await u.install()).stage, how);
    }
});

test('a Store copy never starts a downloaded update, even one left on disk', () => {
    const dir = tmp();
    // As if an installed copy had fetched an update before: the Store copy must not run it (Store policy 10.2).
    fs.writeFileSync(path.join(dir, 'ready.json'), JSON.stringify({ version: '9.0.0', kind: 'full' }));
    let ran = false;
    let quit = false;
    const u = createUpdater({ how: 'store', version: '0.8.0', electron: 'x', resources: dir, exe: 'x', folder: dir, key: pub, run: () => ((ran = true), { unref() {} }), onQuit: () => (quit = true), fetcher: async () => { throw new Error('must not be called'); } });
    assert.equal(u.applyAtStart(), false);
    u.restart();
    u.started();
    assert.equal(ran, false);
    assert.equal(quit, false);
    assert.ok(!fs.existsSync(path.join(dir, 'started-ok')));
});

test('coming up tells the swap it worked', () => {
    const { updater, folder } = setup();
    updater.started();
    assert.equal(fs.readFileSync(path.join(folder, 'started-ok'), 'utf8'), '0.8.0');
});

/** The swap itself, really run, on a stand-in for Fyx that ends at once. */
function swapRun(patience, comesUp) {
    const dir = tmp();
    const resources = path.join(dir, 'res');
    fs.mkdirSync(resources);
    fs.writeFileSync(path.join(resources, 'app.asar'), 'old code');
    fs.writeFileSync(path.join(resources, 'app.asar.next'), 'new code');
    const script = path.join(dir, 'swap.js');
    fs.writeFileSync(script, SWAP_SCRIPT);
    const stamp = path.join(dir, 'started-ok');
    const child = spawn(process.execPath, [script, '999999', resources, process.execPath, stamp, String(patience)], { stdio: 'ignore' });
    if (comesUp) {
        setTimeout(() => fs.writeFileSync(stamp, 'up'), 300);
    }
    return new Promise((resolve) => child.on('exit', () => resolve({ resources, log: fs.readFileSync(path.join(dir, 'swap.log'), 'utf8') })));
}

test('the swap puts the new code in, and clears the old once it came up', async () => {
    const { resources, log } = await swapRun(5000, true);
    assert.equal(fs.readFileSync(path.join(resources, 'app.asar'), 'utf8'), 'new code');
    assert.equal(fs.existsSync(path.join(resources, 'app.asar.old')), false);
    assert.equal(fs.existsSync(path.join(resources, 'app.asar.next')), false);
    assert.match(log, /swapped[\s\S]*came up/);
});

test('if it does not come up, the old code goes back by itself', async () => {
    const { resources, log } = await swapRun(400, false);
    assert.equal(fs.readFileSync(path.join(resources, 'app.asar'), 'utf8'), 'old code');
    assert.equal(fs.existsSync(path.join(resources, 'app.asar.old')), false);
    assert.match(log, /did not come up[\s\S]*put back/);
});
