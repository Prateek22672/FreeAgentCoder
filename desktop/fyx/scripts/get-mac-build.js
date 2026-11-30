'use strict';

/**
 * Puts the newest Mac build GitHub made into a folder, ready for publish-update.js --mac. It signs in the way git does on
 * this computer, so nothing else needs installing, and it never prints the sign-in.
 *
 *   node scripts/get-mac-build.js <folder to put the .dmg files in>
 *
 * It prefers the release the build attaches its .dmg to, which downloads from a fast CDN. If that is not there (an older
 * build), it falls back to the Actions artifact, which is one big zip and much slower. The files stream to disk with a
 * running count, so a slow download never looks stuck.
 *
 * Exit 0: the .dmg files are in the folder. Exit 2: there is no build to fetch yet, and it says why.
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const REPO = 'Prateek22672/FreeAgentCoder';
// --linux fetches the Linux AppImage the same way (30 Nov 2026).
const LINUX = process.argv.includes('--linux');
const RELEASE_TAG = LINUX ? 'fyx-linux-appimage' : 'fyx-mac-dmg';
const ARTIFACT = LINUX ? 'fyx-linux' : 'fyx-mac';
const EXT = LINUX ? '.AppImage' : '.dmg';
const WHAT = LINUX ? 'Linux' : 'Mac';
const API = `https://api.github.com/repos/${REPO}`;

function token() {
    const out = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
    const found = /^password=(.+)$/m.exec(out)?.[1];
    if (!found) {
        throw new Error('No GitHub sign-in on this computer.');
    }
    return found.trim();
}

const mb = (n) => (n / 1048576).toFixed(0);

/** Streams one download to disk, showing how far it has got. */
async function download(url, headers, save, label) {
    const res = await fetch(url, { headers, redirect: 'follow' });
    if (!res.ok || !res.body) {
        throw new Error(`GitHub said ${res.status} downloading ${label}.`);
    }
    const total = Number(res.headers.get('content-length')) || 0;
    let got = 0;
    let shown = 0;
    const count = new Transform({
        transform(chunk, _enc, cb) {
            got += chunk.length;
            if (got - shown >= 12 * 1048576) {
                shown = got;
                process.stdout.write(`\r  ${label}: ${mb(got)}${total ? ` of ${mb(total)}` : ''} MB`);
            }
            cb(null, chunk);
        },
    });
    await pipeline(Readable.fromWeb(res.body), count, fs.createWriteStream(save));
    process.stdout.write(`\r  ${label}: ${mb(got)} MB, done.          \n`);
}

async function fromRelease(headers, folder) {
    const res = await fetch(`${API}/releases/tags/${RELEASE_TAG}`, { headers });
    if (res.status === 404) {
        return false;
    }
    if (!res.ok) {
        throw new Error(`GitHub said ${res.status} asking for the ${WHAT} release.`);
    }
    const all = ((await res.json()).assets || []).filter((a) => a.name.endsWith(EXT));
    // The release keeps every build's files: only the newest version's are fetched (30 Nov 2026: 0.8.65 came down too).
    const versionOf = (name) => (/(\d+)\.(\d+)\.(\d+)/.exec(name) || []).slice(1).map(Number);
    const newer = (a, b) => {
        for (let i = 0; i < 3; i++) {
            if (a[i] !== b[i]) {
                return a[i] > b[i];
            }
        }
        return false;
    };
    const top = all.map((a) => versionOf(a.name)).reduce((best, v) => (v.length && (!best.length || newer(v, best)) ? v : best), []);
    const dmgs = top.length ? all.filter((a) => versionOf(a.name).join('.') === top.join('.')) : all;
    if (!dmgs.length) {
        return false;
    }
    if (top.length) {
        console.log(`Newest version in the release: ${top.join('.')}.`);
    }
    console.log(`Found the ${WHAT} build (${dmgs.length} file${dmgs.length === 1 ? '' : 's'}, from the release). Downloading…`);
    for (const asset of dmgs) {
        await download(asset.url, { ...headers, Accept: 'application/octet-stream' }, path.join(folder, asset.name), asset.name);
    }
    return true;
}

async function fromArtifact(headers, folder) {
    const res = await fetch(`${API}/actions/artifacts?name=${ARTIFACT}&per_page=5`, { headers });
    if (!res.ok) {
        throw new Error(`GitHub said ${res.status} asking for the ${WHAT} build.`);
    }
    const newest = (await res.json()).artifacts?.find((a) => !a.expired);
    if (!newest) {
        return false;
    }
    console.log(`Found the ${WHAT} build from ${String(newest.created_at).slice(0, 10)} (${mb(newest.size_in_bytes)} MB, as one zip — this is the slow way and can take many minutes).`);
    const zip = path.join(folder, `${ARTIFACT}.zip`);
    await download(newest.archive_download_url, headers, zip, `${ARTIFACT}.zip`);
    // Unzip the .dmg files out with Node, so nothing else is needed.
    const AdmZip = tryAdmZip();
    if (AdmZip) {
        new AdmZip(zip).getEntries().filter((e) => e.entryName.endsWith(EXT)).forEach((e) => fs.writeFileSync(path.join(folder, path.basename(e.entryName)), e.getData()));
        fs.rmSync(zip, { force: true });
    } else {
        // No unzip here: leave the zip for PowerShell's Expand-Archive (publish-mac.ps1 handles it).
        console.log('  (left as a zip; publish-mac.ps1 will unpack it)');
    }
    return true;
}

function tryAdmZip() {
    try {
        return require('adm-zip');
    } catch {
        return null;
    }
}

async function main() {
    const folder = process.argv.slice(2).find((a) => !a.startsWith('--'));
    if (!folder) {
        throw new Error(`Say which folder to put the ${EXT} files in.`);
    }
    fs.mkdirSync(folder, { recursive: true });
    const headers = { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (await fromRelease(headers, folder)) {
        console.log(`Got the ${WHAT} build.`);
        return;
    }
    if (await fromArtifact(headers, folder)) {
        console.log(`Got the ${WHAT} build.`);
        return;
    }
    console.log(`There is no ${WHAT} build to publish yet. It is made on GitHub after a fyx-build-* tag is pushed, and takes about 10 minutes.`);
    process.exit(2);
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
