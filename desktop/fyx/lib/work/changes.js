'use strict';

/**
 * Changes to the person's files, carried out the one safe way every skill shares (lib/work/README.md): nothing is
 * deleted, nothing is overwritten, and every change done has its undo kept.
 *
 *   move    { op: 'move', from, to }      renames or moves; across drives it copies, checks the size, then removes the source
 *   copy    { op: 'copy', from, to }
 *   rename  { op: 'rename', from, to }    the same as move, said as a rename
 *   mkdir   { op: 'mkdir', path }
 *   write   { op: 'write', path, content } a new file only (text or Buffer)
 *   aside   { op: 'aside', from }          "remove": moved into the set-aside folder, kept for the person
 *
 * A target that is taken gets " (2)", " (3)" before its extension. The undo of a run is a list of changes in the same
 * form, so undoing is applying them; undoing a copy or a written file sets it aside rather than deleting it.
 */

const nodePath = require('path');

/** "report.pdf" taken → "report (2).pdf". `exists(path)` says whether a path is in use. */
async function freeName(target, exists, taken = new Set()) {
    const { dir, name, ext } = nodePath.parse(target);
    let candidate = target;
    for (let n = 2; (await exists(candidate)) || taken.has(candidate.toLowerCase()); n++) {
        candidate = nodePath.join(dir, `${name} (${n})${ext}`);
        if (n > 999) {
            throw new Error(`no free name for ${target}`);
        }
    }
    return candidate;
}

/**
 * Carries out changes in order. Returns { done, failed, undo }: `done` the changes as carried out (with the real target
 * names), `failed` [{ change, error }], `undo` the changes that put things back, newest first.
 * @param {object[]} changes
 * @param {{ fs: typeof import('fs/promises'), setAside?: string, now?: () => number }} ctx
 */
async function applyChanges(changes, ctx) {
    const fs = ctx.fs;
    const exists = (p) => fs.access(p).then(() => true, () => false);
    const done = [];
    const failed = [];
    const undo = [];
    // Names handed out in this run, so two files given the same new name in one plan do not collide.
    const taken = new Set();
    for (const change of changes) {
        try {
            switch (change.op) {
                case 'mkdir': {
                    const had = await exists(change.path);
                    await fs.mkdir(change.path, { recursive: true });
                    done.push(change);
                    if (!had) {
                        undo.unshift({ op: 'rmdir-empty', path: change.path });
                    }
                    break;
                }
                case 'move':
                case 'rename':
                case 'aside': {
                    const from = change.from;
                    const wanted = change.op === 'aside' ? nodePath.join(requireAside(ctx), stamp(ctx), nodePath.basename(from)) : change.to;
                    if (samePath(from, wanted)) {
                        done.push({ ...change, to: wanted, skipped: 'already there' });
                        break;
                    }
                    await fs.access(from);
                    await fs.mkdir(nodePath.dirname(wanted), { recursive: true });
                    const to = await freeName(wanted, exists, taken);
                    taken.add(to.toLowerCase());
                    await moveFile(fs, from, to);
                    done.push({ ...change, to });
                    undo.unshift({ op: 'move', from: to, to: from });
                    break;
                }
                case 'copy': {
                    await fs.access(change.from);
                    await fs.mkdir(nodePath.dirname(change.to), { recursive: true });
                    const to = await freeName(change.to, exists, taken);
                    taken.add(to.toLowerCase());
                    await fs.copyFile(change.from, to, 1 /* COPYFILE_EXCL */);
                    done.push({ ...change, to });
                    undo.unshift({ op: 'aside', from: to });
                    break;
                }
                case 'write': {
                    await fs.mkdir(nodePath.dirname(change.path), { recursive: true });
                    const to = await freeName(change.path, exists, taken);
                    taken.add(to.toLowerCase());
                    await fs.writeFile(to, change.content, { flag: 'wx' });
                    done.push({ ...change, path: to, content: undefined });
                    undo.unshift({ op: 'aside', from: to });
                    break;
                }
                case 'rmdir-empty': {
                    // Only a folder this run made, and only when it is empty again: never anything with files in it.
                    const left = await fs.readdir(change.path).catch(() => null);
                    if (left && left.length === 0) {
                        await fs.rmdir(change.path);
                    }
                    done.push(change);
                    break;
                }
                default:
                    throw new Error(`unknown change "${change.op}"`);
            }
        } catch (error) {
            failed.push({ change, error: plainError(error) });
        }
    }
    return { done, failed, undo };
}

function requireAside(ctx) {
    if (!ctx.setAside) {
        throw new Error('no set-aside folder');
    }
    return ctx.setAside;
}

/** One folder per run inside the set-aside folder: "2026-12-09 0812". */
function stamp(ctx) {
    const d = new Date(ctx.now ? ctx.now() : Date.now());
    const two = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`;
}

const samePath = (a, b) => nodePath.resolve(a).toLowerCase() === nodePath.resolve(b).toLowerCase();

/** Rename, or across drives copy + size check + remove the source (never a source removed before its copy is whole). */
async function moveFile(fs, from, to) {
    try {
        await fs.rename(from, to);
    } catch (error) {
        if (error.code !== 'EXDEV') {
            throw error;
        }
        await fs.copyFile(from, to, 1);
        const [a, b] = await Promise.all([fs.stat(from), fs.stat(to)]);
        if (a.size !== b.size) {
            throw new Error('the copy came out a different size, so the original was kept');
        }
        await fs.unlink(from);
    }
}

/** What went wrong, said plainly. */
function plainError(error) {
    const code = error && error.code;
    const known = {
        ENOENT: 'it is not there any more',
        EBUSY: 'another app has it open',
        EPERM: 'Windows did not allow it (open in another app, or protected)',
        EACCES: 'Windows did not allow it (no permission)',
        ENOSPC: 'the disk is full',
        ENAMETOOLONG: 'the path is too long',
        EEXIST: 'something with that name is already there',
    };
    return known[code] || String((error && error.message) || error);
}

module.exports = { applyChanges, freeName, plainError };
