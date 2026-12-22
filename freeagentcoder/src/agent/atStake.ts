import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { deletedFolders } from '@agentic/core';

/**
 * What a command would lose, said before the person is asked to allow it. On 22 Dec "revert to original" ran
 * `rm -rf` on a backend folder that had never been committed: the question said only "deletes files", the person
 * pressed Allow, and their backend was gone.
 */

/** Deletes files or folders, or throws away changes: a copy of the project is saved before asking. */
export function canLoseWork(command: string): boolean {
    return (
        /\brm\s+(?:-\w+\s+)*-\w*[rRf]/.test(command) ||
        /\b(?:rd|rmdir)\b.*\/s\b|\bdel\b.*\/[sq]\b|\bRemove-Item\b/i.test(command) ||
        /\bgit\s+(?:reset\s+--hard|clean|stash\s+(?:drop|clear))\b|\bgit\s+(?:checkout|restore)\s+(?:--\s+)?\.(?:\s|$|;|&)/.test(command)
    );
}

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__', 'venv', '.venv']);
const MOST = 2000;

async function countFiles(folder: string, found = { n: 0 }): Promise<number> {
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
        if (found.n >= MOST) {
            break;
        }
        if (entry.isDirectory()) {
            if (!SKIP.has(entry.name)) {
                await countFiles(path.join(folder, entry.name), found);
            }
        } else {
            found.n++;
        }
    }
    return found.n;
}

const git = (cwd: string, args: string[]) =>
    new Promise<string | undefined>((resolve) =>
        execFile('git', ['-c', 'core.quotepath=false', ...args], { cwd, timeout: 10_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, out) => resolve(error ? undefined : out)),
    );

const many = (n: number) => `${n >= MOST ? `over ${MOST}` : n} file${n === 1 ? '' : 's'}`;

/** The copy taken before asking: how many files of a folder it really holds. */
export interface Copy {
    holds(folder: string): Promise<number>;
}

const RESTORE = '"FreeAgentCoder: Restore a checkpoint" brings it back.';

/** What the command would lose and whether it can be got back, said in the question. */
export async function whatIsAtStake(command: string, root: string, copy?: Copy): Promise<string> {
    const lines: string[] = [];
    let kept = false;
    let lost = false;
    // Targets there is nothing to say about: not there, or made again by an install or a build.
    let nothing = 0;
    // `cd somewhere && rm -rf x` deletes under "somewhere".
    let cwd = root;
    for (const part of command.split(/&&|\|\||;|\|/)) {
        const moved = /^\s*cd\s+(["']?)(.+?)\1\s*$/.exec(part);
        if (moved) {
            cwd = path.resolve(cwd, moved[2]!);
            continue;
        }
        for (const target of deletedFolders(part)) {
            const full = path.resolve(cwd, target);
            const info = await stat(full).catch(() => undefined);
            if (!info || (info.isDirectory() && SKIP.has(path.basename(full)) && path.basename(full) !== '.git')) {
                nothing++;
                continue;
            }
            if (!info.isDirectory()) {
                continue;
            }
            const files = await countFiles(full);
            if (!files) {
                nothing++;
                continue;
            }
            const rel = path.relative(root, full) || path.basename(full);
            const tracked = await git(full, ['ls-files', '--', '.']);
            const inGit = tracked ? tracked.split('\n').filter(Boolean).length : 0;
            const gitSays = inGit >= files ? ' Git has a copy of them.' : inGit === 0 ? ' Git has no copy of any of them.' : ` Git has no copy of ${many(files - inGit)}.`;
            const held = copy ? await copy.holds(full) : 0;
            let ours = '';
            if (held >= files) {
                kept = true;
                ours = ' A copy was saved just now.';
            } else if (held > 0) {
                kept = true;
                ours = ` A copy of ${many(held)} was saved just now; the other ${many(files - held)} are not in it (.env and other files .gitignore hides).`;
            } else if (inGit < files) {
                lost = true;
                ours = ' No copy of it could be saved, so this cannot be undone.';
            }
            lines.push(`This deletes the folder "${rel}" (${many(files)}).${gitSays}${ours}`);
        }
    }
    if (/\bgit\s+(?:reset\s+--hard|clean|checkout\s+(?:--\s+)?\.|restore\s+(?:--\s+)?\.)/.test(command)) {
        const status = await git(cwd, ['status', '--porcelain']);
        const changed = status?.split('\n').filter(Boolean).length ?? 0;
        if (changed) {
            kept ||= !!copy;
            lost ||= !copy;
            const after = copy ? ' A copy was saved just now.' : ' No copy could be saved, so this cannot be undone.';
            lines.push(`This throws away work that is not committed (${changed} item${changed === 1 ? '' : 's'}), including anything you changed yourself.${after}`);
        }
    }
    if (kept) {
        lines.push(RESTORE);
    } else if (!lines.length && !lost && !nothing) {
        lines.push(copy ? `A copy of the project was saved first: ${RESTORE} Files .gitignore hides, such as .env, are not in it.` : 'No copy of the project could be saved first.');
    }
    return lines.join(' ');
}
