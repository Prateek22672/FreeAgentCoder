'use strict';

/**
 * Fetches the newest Mac build GitHub made, ready for publish-update.js --mac. It signs in the way git does on this computer,
 * so nothing else needs installing, and it never prints the sign-in.
 *
 *   node scripts/get-mac-build.js <where to save the zip>
 *
 * Exit 0: saved. Exit 2: there is no build to fetch yet, and it says why.
 */

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const REPO = 'Prateek22672/FreeAgentCoder';
const ARTIFACT = 'fyx-mac';

function token() {
    const out = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8' });
    const found = /^password=(.+)$/m.exec(out)?.[1];
    if (!found) {
        throw new Error('No GitHub sign-in on this computer.');
    }
    return found.trim();
}

async function main() {
    const save = process.argv[2];
    if (!save) {
        throw new Error('Say where to save it.');
    }
    const headers = { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/artifacts?name=${ARTIFACT}&per_page=5`, { headers });
    if (!res.ok) {
        throw new Error(`GitHub said ${res.status} when asked for the Mac build.`);
    }
    const newest = (await res.json()).artifacts?.find((a) => !a.expired);
    if (!newest) {
        console.log('There is no Mac build to publish yet. It is made on GitHub after the work is pushed, and takes about 10 minutes.');
        process.exit(2);
    }
    const file = await fetch(newest.archive_download_url, { headers, redirect: 'follow' });
    if (!file.ok) {
        throw new Error(`GitHub said ${file.status} when downloading the Mac build.`);
    }
    fs.writeFileSync(save, Buffer.from(await file.arrayBuffer()));
    console.log(`Got the Mac build from ${String(newest.created_at).slice(0, 10)}.`);
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
