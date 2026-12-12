'use strict';

/**
 * Fyx updating itself, nothing removed and nothing to download by hand. What is new is checked against a signature made
 * with a key only the publisher holds, so whoever controls where the files sit still cannot put anything on this
 * computer, and an older version can never be offered as new.
 *
 * Most updates change only Fyx's own code, a few MB, swapped in on restart. If the swap does not come up, the version
 * that worked is put back by itself. When the engine underneath changed, the whole installer is used instead, and
 * everything the person has stays as it is either way. From the Microsoft Store, the Store does all of this.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');

const FEED = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft/releases/download/fyx-updates/fyx-latest.json';
const PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEATGrtw89StZmA7A5BxFgbA8NcoeHcFar0/e5/PctCHpg=\n-----END PUBLIC KEY-----';
const CHECK_EVERY = 6 * 60 * 60 * 1000;
const FIRST_CHECK = 30 * 1000;

/** The feed, only if the publisher signed it. */
function readManifest(raw, key = PUBLIC_KEY) {
    const { payload, signature } = JSON.parse(raw);
    if (typeof payload !== 'string' || typeof signature !== 'string' || !crypto.verify(null, Buffer.from(payload), key, Buffer.from(signature, 'base64'))) {
        throw new Error('The update is not signed by Fyx.');
    }
    return JSON.parse(payload);
}

/** Whether a is newer than b: 0.10.0 is newer than 0.9.9. */
function newer(a, b) {
    const parts = (v) => String(v).split('.').map(Number);
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < 3; i++) {
        if ((x[i] || 0) !== (y[i] || 0)) {
            return (x[i] || 0) > (y[i] || 0);
        }
    }
    return false;
}

/** What is unpacked beside the code (the voice engine and so on): the small update fits only if these are the same. */
function partsPrint(dir) {
    const rows = [];
    const walk = (at) => {
        for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
            const file = path.join(at, entry.name);
            if (entry.isDirectory()) {
                walk(file);
            } else {
                rows.push(`${path.relative(dir, file).split(path.sep).join('/')}:${fs.statSync(file).size}`);
            }
        }
    };
    if (fs.existsSync(dir)) {
        walk(dir);
    }
    return crypto.createHash('sha256').update(rows.sort().join('\n')).digest('hex');
}

/** The small update when it fits this copy, else the whole installer. */
function pickDownload(manifest, here) {
    const { patch, full } = manifest;
    return patch && patch.electron === here.electron && patch.parts === here.parts ? { kind: 'patch', ...patch } : { kind: 'full', ...full };
}

const sha256 = async (file) => {
    const hash = crypto.createHash('sha256');
    await pipeline(fs.createReadStream(file), hash);
    return hash.digest('hex');
};

/** Saves a file, and keeps it only if it is exactly the one the signed list names. */
async function download(item, file, onProgress = () => {}, fetcher = fetch) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const res = await fetcher(item.url, { redirect: 'follow' });
    if (!res.ok || !res.body) {
        throw new Error(`The download did not start (${res.status}).`);
    }
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(file);
    let got = 0;
    try {
        for await (const chunk of res.body) {
            hash.update(chunk);
            got += chunk.length;
            if (!out.write(chunk)) {
                await new Promise((resolve) => out.once('drain', resolve));
            }
            onProgress(item.size ? Math.min(99, Math.round((got / item.size) * 100)) : 0);
        }
    } finally {
        await new Promise((resolve) => out.end(resolve));
    }
    if (hash.digest('hex') !== item.sha256) {
        fs.rmSync(file, { force: true });
        throw new Error('The download was not the right file, so it was thrown away.');
    }
    return file;
}

/**
 * Runs after Fyx has closed: swaps the code in one step, starts the new Fyx, and if it does not come up in time, puts the
 * old one back and starts that. It runs on Fyx's own program, so it needs nothing else on the computer. PowerShell cannot
 * do this: started with no console, as it has to be here, it never runs at all.
 */
const SWAP_SCRIPT = `'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const [pid, resources, exe, stamp, patience] = process.argv.slice(2);
const log = path.join(path.dirname(stamp), 'swap.log');
const note = (text) => { try { fs.appendFileSync(log, new Date().toISOString() + ' ' + text + '\\n'); } catch {} };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const asar = path.join(resources, 'app.asar');
const next = asar + '.next';
const old = asar + '.old';
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_NO_ASAR;
// Quietly: an update coming back up does not open the dashboard (main.js, --restarted).
const start = () => { const child = spawn(exe, ['--restarted'], { detached: true, stdio: 'ignore', env }); child.unref(); return child; };
const alive = (id) => { try { process.kill(Number(id), 0); return true; } catch { return false; } };
// Fyx's helper processes can hold the file for a moment after it closes.
async function attempt(what, work) {
    for (let i = 0; i < 40; i++) {
        try { work(); return true; } catch { await sleep(250); }
    }
    note('could not ' + what);
    return false;
}
(async () => {
    for (let i = 0; i < 120 && alive(pid); i++) { await sleep(250); }
    if (!fs.existsSync(next)) { start(); return; }
    fs.rmSync(stamp, { force: true });
    // The copy comes first and the rename replaces in one step, so there is never a moment with no code at all.
    const swapped = await attempt('put the new code in', () => { fs.copyFileSync(asar, old); fs.renameSync(next, asar); });
    if (!swapped) { fs.rmSync(next, { force: true }); start(); process.exit(1); }
    note('swapped');
    const running = start();
    const until = Date.now() + Number(patience || 25000);
    while (Date.now() < until) {
        await sleep(250);
        if (fs.existsSync(stamp)) { fs.rmSync(old, { force: true }); note('came up'); return; }
    }
    note('did not come up: putting the old code back');
    try { execFileSync('taskkill', ['/PID', String(running.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
    if (await attempt('put the old code back', () => fs.renameSync(old, asar))) { note('put back'); }
    start();
})();
`;

/**
 * The one updater. Everything it does is reported through onChange, and what it is doing now is in .now().
 * how: 'installed', or 'store' and 'source' where it has nothing to do.
 */
function createUpdater({ how, version, electron, resources, exe, folder, feed = FEED, key = PUBLIC_KEY, onChange = () => {}, onQuit = () => {}, fetcher = (...args) => fetch(...args), run = spawn, firstCheck = FIRST_CHECK }) {
    let now = { stage: how === 'installed' ? 'idle' : how, version };
    let timer;
    let busy = false;
    const stamp = path.join(folder, 'started-ok');
    const readyFile = path.join(folder, 'ready.json');
    const set = (next) => {
        now = { version, checkedAt: now.checkedAt, ...next };
        onChange(now);
    };

    async function check({ quiet = false, install = false } = {}) {
        if (how !== 'installed' || busy) {
            return now;
        }
        busy = true;
        if (!quiet) {
            set({ stage: 'checking' });
        }
        try {
            const res = await fetcher(feed, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
            if (res.status === 404) {
                set({ stage: 'latest', checkedAt: Date.now() });
                return now;
            }
            if (!res.ok) {
                throw new Error('no answer');
            }
            const manifest = readManifest(await res.text(), key);
            const checkedAt = Date.now();
            if (!newer(manifest.version, version)) {
                set({ stage: 'latest', checkedAt });
                return now;
            }
            const item = pickDownload(manifest, { electron, parts: partsPrint(path.join(resources, 'app.asar.unpacked')) });
            set({ stage: 'available', checkedAt, to: manifest.version, notes: manifest.notes || '', kind: item.kind, size: item.size });
            if (install) {
                busy = false;
                return await fetchIt(manifest, item);
            }
            return now;
        } catch (error) {
            if (!quiet) {
                set({ stage: 'error', why: error.message, problem: /signed/.test(error.message) ? error.message : 'Could not reach the update server. Check your connection and try again.' });
            }
            return now;
        } finally {
            busy = false;
        }
    }

    async function fetchIt(manifest, item) {
        busy = true;
        try {
            set({ stage: 'downloading', to: manifest.version, kind: item.kind, size: item.size, percent: 0 });
            const report = (percent) => percent !== now.percent && set({ stage: 'downloading', to: manifest.version, kind: item.kind, size: item.size, percent });
            if (item.kind === 'patch') {
                const packed = await download(item, path.join(folder, `fyx-${manifest.version}.asar.br`), report, fetcher);
                const next = path.join(resources, 'app.asar.next');
                await pipeline(fs.createReadStream(packed), zlib.createBrotliDecompress(), fs.createWriteStream(next));
                if ((await sha256(next)) !== item.unpackedSha256) {
                    fs.rmSync(next, { force: true });
                    throw new Error('The update did not unpack correctly.');
                }
                fs.rmSync(packed, { force: true });
            } else {
                await download(item, path.join(folder, `Fyx-Setup-${manifest.version}.exe`), report, fetcher);
            }
            fs.writeFileSync(readyFile, JSON.stringify({ version: manifest.version, kind: item.kind }));
            set({ stage: 'ready', to: manifest.version, kind: item.kind });
        } catch (error) {
            set({ stage: 'error', problem: error.message || 'The update stopped. Try again.' });
        } finally {
            busy = false;
        }
        return now;
    }

    /** What the list offers now, downloaded. */
    async function install() {
        if (how !== 'installed' || busy) {
            return now;
        }
        return check({ install: true });
    }

    /** Closes Fyx and brings it back as the new version. */
    function restart() {
        // Only the installed copy ever starts downloaded code: a Store copy is updated by the Store alone (policy 10.2).
        const ready = how === 'installed' ? readReady() : null;
        if (!ready) {
            return now;
        }
        if (ready.kind === 'patch') {
            const script = path.join(folder, 'swap.js');
            fs.writeFileSync(script, SWAP_SCRIPT);
            run(exe, [script, String(process.pid), resources, exe, stamp], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ASAR: '1' } }).unref();
        } else {
            run(path.join(folder, `Fyx-Setup-${ready.version}.exe`), ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
        }
        fs.rmSync(readyFile, { force: true });
        onQuit();
        return now;
    }

    function readReady() {
        try {
            const ready = JSON.parse(fs.readFileSync(readyFile, 'utf8'));
            return newer(ready.version, version) ? ready : null;
        } catch {
            return null;
        }
    }

    /** A small update fetched earlier goes in now, as Fyx starts: nothing is open yet to interrupt. */
    function applyAtStart() {
        if (how !== 'installed' || readReady()?.kind !== 'patch') {
            return false;
        }
        restart();
        return true;
    }

    /** Called once Fyx has really come up: this is what tells the swap it worked, and it clears what the last one left. */
    function started() {
        if (how !== 'installed') {
            return;
        }
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(stamp, version);
        for (const name of fs.readdirSync(folder)) {
            if (/^Fyx-Setup-.*\.exe$/.test(name) && !name.includes(readReady()?.version ?? '\0')) {
                fs.rmSync(path.join(folder, name), { force: true });
            }
        }
        const ready = readReady();
        if (ready) {
            set({ stage: 'ready', to: ready.version, kind: ready.kind });
        }
    }

    /** Looks by itself now and then, and fetches a small update quietly so it is there at the next restart. */
    function watch(auto) {
        clearTimeout(timer);
        clearInterval(timer);
        if (how !== 'installed') {
            return;
        }
        const look = async () => {
            if (now.stage === 'ready' || now.stage === 'downloading') {
                return;
            }
            const seen = await check({ quiet: true });
            if (auto() && seen.stage === 'available' && seen.kind === 'patch') {
                await install();
            }
        };
        timer = setTimeout(() => {
            void look();
            timer = setInterval(() => void look(), CHECK_EVERY);
        }, firstCheck);
    }

    return { now: () => now, check, install, restart, started, watch, applyAtStart };
}

module.exports = { createUpdater, readManifest, newer, partsPrint, pickDownload, download, SWAP_SCRIPT, FEED, PUBLIC_KEY };
