'use strict';

/**
 * Puts a new version where testers and installed copies find it: the installer and the small update go up to the public
 * repository's releases, with a list signed by the key in ~/.freeagentcoder-release. builds.json is what the testers'
 * page reads, and the newest of each product is what it calls Latest.
 *
 *   node scripts/publish-update.js --built <folder with win-unpacked and the installer> [--notes "..."] [--channel beta] [--dry <folder>] [--base <url>]
 *   node scripts/publish-update.js --extension <file.vsix> --version 0.6.8 [--notes "..."] [--channel beta] [--dry <folder>]
 *   node scripts/publish-update.js --mac <folder with the .dmg files> --version 0.8.12 [--notes "..."] [--channel beta] [--dry <folder>]
 *
 * With --dry it only writes everything to that folder. It never prints the token.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const { partsPrint } = require('../lib/update');

const REPO = 'Prateek22672/FreeAgentCoder-Codeloft';
const API = `https://api.github.com/repos/${REPO}`;
const FEED_TAG = 'fyx-updates';
const KEY_FILE = path.join(os.homedir(), '.freeagentcoder-release', 'fyx-update-key.pem');
const download = (tag, name) => `${arg('base') || `https://github.com/${REPO}/releases/download/${tag}`}/${encodeURIComponent(name)}`;

function arg(name) {
    return process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : undefined;
}
const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function token() {
    const out = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
    const found = /^password=(.+)$/m.exec(out)?.[1];
    if (!found) {
        throw new Error('No GitHub sign-in on this computer.');
    }
    return found.trim();
}

const pause = (attempt) => new Promise((resolve) => setTimeout(resolve, [2000, 5000, 10000][attempt - 1] || 10000));

/**
 * One call to GitHub, tried again when the connection drops or GitHub has a moment (30 Nov 2026: a Mac publish stopped
 * at "fetch failed" after its first 135 MB file). A 4xx answer is a real "no" and is not retried.
 */
async function github(url, options = {}, tries = 4) {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...options.headers } });
            if (res.status >= 500 && attempt < tries) {
                console.log(`  (GitHub answered ${res.status}; trying again, ${attempt + 1} of ${tries})`);
                await pause(attempt);
                continue;
            }
            if (!res.ok && res.status !== 404) {
                throw new Error(`GitHub said ${res.status} for ${url.replace(/\?.*/, '')}`);
            }
            return res;
        } catch (error) {
            if (attempt >= tries || /^GitHub said 4/.test(error.message)) {
                throw error;
            }
            console.log(`  (the connection dropped; trying again, ${attempt + 1} of ${tries})`);
            await pause(attempt);
        }
    }
}

/** A release, made if it is not there. */
async function release(tag, name, body) {
    const seen = await github(`${API}/releases/tags/${tag}`);
    if (seen.status !== 404) {
        return seen.json();
    }
    const made = await github(`${API}/releases`, { method: 'POST', body: JSON.stringify({ tag_name: tag, name, body, prerelease: true, make_latest: 'false' }) });
    return made.json();
}

/** A file on a release, replacing one of the same name. */
async function upload(rel, name, data, type = 'application/octet-stream') {
    const url = rel.upload_url.replace(/\{.*$/, `?name=${encodeURIComponent(name)}`);
    // The new copy goes up under a passing name, and only once it is all there does it take the old one's place (30 Nov
    // 2026: deleting first and then losing the connection lost the testers' whole build list).
    // Big files take minutes: say what is going up, so a quiet terminal is not taken for a stuck one (30 Nov).
    if (data.length > 5 * 1048576) {
        console.log(`sending ${name} (${(data.length / 1048576).toFixed(1)} MB), this can take a few minutes...`);
    }
    const next = `${name}.next`;
    const nextUrl = rel.upload_url.replace(/\{.*$/, `?name=${encodeURIComponent(next)}`);
    for (let attempt = 1; ; attempt++) {
        const now = await (await github(`${API}/releases/${rel.id}`)).json();
        const stale = (now.assets || []).find((a) => a.name === next);
        if (stale) {
            await github(`${API}/releases/assets/${stale.id}`, { method: 'DELETE' });
        }
        const old = (now.assets || []).find((a) => a.name === name);
        try {
            if (!old) {
                await github(url, { method: 'POST', headers: { 'Content-Type': type, 'Content-Length': String(data.length) }, body: data, duplex: 'half' }, 1);
                break;
            }
            const made = await (await github(nextUrl, { method: 'POST', headers: { 'Content-Type': type, 'Content-Length': String(data.length) }, body: data, duplex: 'half' }, 1)).json();
            await github(`${API}/releases/assets/${old.id}`, { method: 'DELETE' });
            await github(`${API}/releases/assets/${made.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
            break;
        } catch (error) {
            if (attempt >= 3 || /^GitHub said 4/.test(error.message)) {
                throw error;
            }
            console.log(`  (${name} did not finish uploading; trying again, ${attempt + 1} of 3)`);
            await pause(attempt);
        }
    }
    console.log(`up: ${name} (${(data.length / 1048576).toFixed(1)} MB)`);
}

function sign(payload) {
    const key = fs.readFileSync(KEY_FILE);
    return JSON.stringify({ payload, signature: crypto.sign(null, Buffer.from(payload), key).toString('base64') }, null, 2);
}

/** The small update and the installer for a version of Fyx, with the signed list that names them. */
function fyxFiles(built, notes) {
    const setupFile = fs.readdirSync(built).find((name) => /^Fyx-Setup-[\d.]+\.exe$/.test(name));
    if (!setupFile) {
        throw new Error(`No installer in ${built}. Run electron-builder first.`);
    }
    const pkg = { version: /^Fyx-Setup-([\d.]+)\.exe$/.exec(setupFile)[1] };
    const tag = `fyx-${pkg.version}`;
    const resources = path.join(built, 'win-unpacked', 'resources');
    const asar = fs.readFileSync(path.join(resources, 'app.asar'));
    const packed = zlib.brotliCompressSync(asar, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: asar.length } });
    const setupName = `Fyx-Setup-${pkg.version}.exe`;
    const setup = fs.readFileSync(path.join(built, setupName));
    const patchName = `fyx-${pkg.version}.asar.br`;
    const electron = require(path.join(__dirname, '..', 'node_modules', 'electron', 'package.json')).version;
    const manifest = {
        version: pkg.version,
        notes: notes || '',
        at: new Date().toISOString(),
        patch: { url: download(tag, patchName), size: packed.length, sha256: sha(packed), unpackedSha256: sha(asar), electron, parts: partsPrint(path.join(resources, 'app.asar.unpacked')) },
        full: { url: download(tag, setupName), size: setup.length, sha256: sha(setup) },
    };
    return { tag, version: pkg.version, setupName, setup, patchName, packed, feed: sign(JSON.stringify(manifest)), manifest };
}

/** One download line's key: a Mac or Linux build of a version is its own line, apart from Windows's (30 Nov 2026). */
const lineKey = (b) => [b.product, b.platform || '', b.arch || '', b.version].join(' ');

async function addToList(known, entry, dry) {
    let rel = known;
    let list = [];
    if (!dry) {
        // From the release itself: the public address is cached, and an older copy would lose the last line added.
        rel = await (await github(`${API}/releases/tags/${FEED_TAG}`)).json();
        const asset = (rel.assets || []).find((a) => a.name === 'builds.json');
        if (asset) {
            const res = await github(`${API}/releases/assets/${asset.id}`, { headers: { Accept: 'application/octet-stream' } });
            // A list that is there but cannot be read is never written over with this one line (30 Nov: the whole list
            // was lost that way). Run --rebuild-list if it is truly broken.
            if (!res.ok) {
                throw new Error(`The build list could not be read (${res.status}); nothing was changed. Try again, or run --rebuild-list.`);
            }
            list = await res.json();
        }
    }
    // Only the same product, platform, kind of chip and version is replaced: a Mac build no longer takes Windows's line.
    const next = [entry, ...list.filter((b) => lineKey(b) !== lineKey(entry))];
    const body = Buffer.from(JSON.stringify(next, null, 2));
    if (dry) {
        fs.writeFileSync(path.join(dry, 'builds.json'), body);
        return;
    }
    await upload(rel, 'builds.json', body, 'application/json');
}

/**
 * The testers' build list made again from the releases themselves (30 Nov 2026, after an upload that failed half-way left
 * it with one line): each Windows, Mac and Linux Fyx and each extension, the newest of each version, newest first.
 */
async function rebuildList(feedRel, dry) {
    const releases = await (await github(`${API}/releases?per_page=100`)).json();
    const rows = [];
    for (const r of releases) {
        const tag = r.tag_name;
        const stamp = (t) => Number(t) || Date.parse(r.published_at || r.created_at) || 0;
        const asset = (test) => (r.assets || []).find((a) => test.test(a.name));
        let m;
        if ((m = /^fyx-(\d+\.\d+\.\d+)$/.exec(tag))) {
            const a = asset(/^Fyx-Setup-[\d.]+\.exe$/);
            if (a) rows.push({ product: 'fyx', version: m[1], channel: 'beta', note: r.body || '', at: stamp(), bytes: a.size, url: download(tag, a.name), id: tag });
        } else if ((m = /^fyx-(mac|linux)-(\d+\.\d+\.\d+)-(arm64|x64)-(\d+)$/.exec(tag))) {
            const a = asset(m[1] === 'mac' ? /\.dmg$/ : /\.AppImage$/);
            if (a) rows.push({ product: 'fyx', platform: m[1], arch: m[3], version: m[2], channel: 'beta', note: r.body || '', at: stamp(m[4]), bytes: a.size, url: download(tag, a.name), id: tag });
        } else if ((m = /^extension-(\d+\.\d+\.\d+)-(\d+)$/.exec(tag))) {
            const a = asset(/\.vsix$/);
            if (a) rows.push({ product: 'extension', version: m[1], channel: 'beta', note: r.body || '', at: stamp(m[2]), bytes: a.size, url: download(tag, a.name), id: tag });
        }
    }
    rows.sort((x, y) => y.at - x.at);
    const seen = new Set();
    const list = rows.filter((b) => !seen.has(lineKey(b)) && seen.add(lineKey(b)));
    const body = Buffer.from(JSON.stringify(list, null, 2));
    for (const b of list) {
        console.log(`  ${b.product}${b.platform ? ` ${b.platform} ${b.arch}` : ''} ${b.version}`);
    }
    if (dry) {
        fs.writeFileSync(path.join(dry, 'builds.json'), body);
    } else {
        await upload(feedRel, 'builds.json', body, 'application/json');
    }
    console.log(`the list has ${list.length} builds`);
}

async function main() {
    const dry = arg('dry');
    const notes = arg('notes') || '';
    const channel = arg('channel') === 'alpha' ? 'alpha' : 'beta';
    const at = Date.now();
    if (dry) {
        fs.mkdirSync(dry, { recursive: true });
    }
    const feedRel = dry ? null : await release(FEED_TAG, 'Fyx updates and test builds', 'The list installed copies and testers read. The files themselves are on each version\'s own release.');
    if (process.argv.includes('--rebuild-list')) {
        await rebuildList(feedRel, dry);
        return;
    }
    if (arg('mac')) {
        const folder = arg('mac');
        const version = arg('version');
        if (!version) {
            throw new Error('Say which version with --version.');
        }
        const dmgs = fs.readdirSync(folder).filter((name) => name.endsWith('.dmg'));
        if (!dmgs.length) {
            throw new Error(`There is no .dmg in ${folder}.`);
        }
        for (const name of dmgs) {
            const data = fs.readFileSync(path.join(folder, name));
            const arch = /arm64/.test(name) ? 'arm64' : 'x64';
            const tag = `fyx-mac-${version}-${arch}-${at}`;
            if (dry) {
                fs.writeFileSync(path.join(dry, name), data);
            } else {
                const rel = await release(tag, `Fyx ${version} for Mac (${arch === 'arm64' ? 'Apple chip' : 'Intel'}), for testers`, notes);
                await upload(rel, name, data);
            }
            await addToList(feedRel, { product: 'fyx', platform: 'mac', arch, version, channel, note: notes, at, bytes: data.length, sha256: sha(data), url: download(tag, name), id: tag }, dry);
            // Under a name that never changes, for FreeAgentCoder's Get Fyx on a Mac (30 Nov).
            if (!dry) {
                await upload(feedRel, `Fyx-mac-${arch}.dmg`, data);
            }
        }
    } else if (arg('linux')) {
        // Fyx for Linux (30 Nov 2026): the AppImage from GitHub's Linux build (get-mac-build.js --linux).
        const folder = arg('linux');
        const version = arg('version') || /Fyx-([\d.]+)-linux/.exec(fs.readdirSync(folder).join(' '))?.[1];
        if (!version) {
            throw new Error('Say which version with --version.');
        }
        const images = fs.readdirSync(folder).filter((name) => name.endsWith('.AppImage'));
        if (!images.length) {
            throw new Error(`There is no .AppImage in ${folder}.`);
        }
        for (const name of images) {
            const data = fs.readFileSync(path.join(folder, name));
            const arch = /arm64|aarch64/.test(name) ? 'arm64' : 'x64';
            const tag = `fyx-linux-${version}-${arch}-${at}`;
            if (dry) {
                fs.writeFileSync(path.join(dry, name), data);
            } else {
                const rel = await release(tag, `Fyx ${version} for Linux (${arch}), for testers`, notes);
                await upload(rel, name, data);
                await upload(feedRel, `Fyx-linux-${arch}.AppImage`, data);
            }
            await addToList(feedRel, { product: 'fyx', platform: 'linux', arch, version, channel, note: notes, at, bytes: data.length, sha256: sha(data), url: download(tag, name), id: tag }, dry);
        }
    } else if (arg('extension')) {
        const file = arg('extension');
        const version = arg('version');
        if (!version) {
            throw new Error('Say which version with --version.');
        }
        const data = fs.readFileSync(file);
        const tag = `extension-${version}-${at}`;
        const name = path.basename(file);
        if (dry) {
            fs.writeFileSync(path.join(dry, name), data);
        } else {
            const rel = await release(tag, `FreeAgentCoder ${version} for testers`, notes);
            await upload(rel, name, data);
        }
        await addToList(feedRel, { product: 'extension', version, channel, note: notes, at, bytes: data.length, sha256: sha(data), url: download(tag, name), id: tag }, dry);
    } else {
        const built = arg('built');
        if (!built) {
            throw new Error('Say which build with --built.');
        }
        const out = fyxFiles(built, notes);
        if (dry) {
            fs.writeFileSync(path.join(dry, out.setupName), out.setup);
            fs.writeFileSync(path.join(dry, out.patchName), out.packed);
            fs.writeFileSync(path.join(dry, 'fyx-latest.json'), out.feed);
        } else {
            const rel = await release(out.tag, `Fyx ${out.version}`, notes);
            await upload(rel, out.patchName, out.packed);
            await upload(rel, out.setupName, out.setup);
            await upload(feedRel, 'fyx-latest.json', Buffer.from(out.feed), 'application/json');
            // Under names that never change, for links that must always work: FreeAgentCoder's Get Fyx and Try it
            // beside VS Code (0.7.0 points at these; with no file there, Get Fyx said "not out yet", 28 Nov).
            await upload(feedRel, 'Fyx-Setup.exe', out.setup);
            const portable = fs.readdirSync(built).find((name) => /^Fyx-Companion(?:-[\d.]+)?\.exe$/.test(name));
            if (portable) {
                await upload(feedRel, 'Fyx-Companion.exe', fs.readFileSync(path.join(built, portable)));
            } else {
                console.log('no portable Fyx-Companion.exe in the build, so Try it beside VS Code keeps the last one published');
            }
        }
        console.log(`small update ${(out.packed.length / 1048576).toFixed(1)} MB, installer ${(out.setup.length / 1048576).toFixed(1)} MB`);
        await addToList(feedRel, { product: 'fyx', version: out.version, channel, note: notes, at, bytes: out.setup.length, sha256: out.manifest.full.sha256, url: out.manifest.full.url, id: out.tag }, dry);
    }
    console.log(dry ? `written to ${dry}` : 'done: testers and installed copies can see it now');
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
