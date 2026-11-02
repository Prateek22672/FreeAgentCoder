// Builds the testers' starter projects: every folder in test-starters/ becomes
// public/testing/<id>.zip, with one wrapper folder named after the project.
//
//     node apps/brain/scripts/make-test-starters.mjs
//
// The same sources give the same zips, so re-running leaves git quiet. A file
// that should never be handed out (modules, secrets, build output) stops the
// build instead of being skipped quietly.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const here = path.dirname(fileURLToPath(import.meta.url));
const sources = path.join(here, '..', 'test-starters');
const output = path.join(here, '..', 'public', 'testing');

const REFUSED_FOLDERS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', '.venv', 'venv']);
const REFUSED_FILE = /^\.env($|\.)|\.pem$|\.key$|\.zip$/i;
// A fixed date, so a zip only changes when its files do.
const MTIME = new Date('2026-01-01T00:00:00Z');

// Every starter file is text, and git on Windows can turn its line endings into CRLF on checkout.
const lf = (bytes) => Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));

function collect(dir, into, prefix) {
    for (const name of readdirSync(dir).sort()) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) {
            if (REFUSED_FOLDERS.has(name)) throw new Error(`${full}: this folder must not be in a starter`);
            collect(full, into, `${prefix}/${name}`);
        } else {
            if (REFUSED_FILE.test(name)) throw new Error(`${full}: this file must not be in a starter`);
            into[`${prefix}/${name}`] = [lf(readFileSync(full)), { mtime: MTIME }];
        }
    }
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

const ids = readdirSync(sources).filter((name) => statSync(path.join(sources, name)).isDirectory());
for (const id of ids) {
    const files = {};
    collect(path.join(sources, id), files, id);
    const zip = zipSync(files, { level: 9 });
    writeFileSync(path.join(output, `${id}.zip`), zip);
    console.log(`${id}.zip: ${Object.keys(files).length} files, ${(zip.length / 1024).toFixed(1)} KB`);
}
console.log(`${ids.length} starters in public/testing`);
