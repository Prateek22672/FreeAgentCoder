import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { commandFolder } from './servers';
import { gb } from './zip';

/**
 * Git commands that cannot work on GitHub, caught before they run.
 *
 * 4 Dec: "push the aws-ml folder" ran `git add .` over 51 GB of data whose files were 1-1.8 GB each. GitHub refuses any
 * file over 100 MB, so the push could never have worked; the add ran past the command time limit, was stopped, left
 * .git/index.lock behind and an 8.3 GB .git, and every later git command failed on the lock.
 */

/** GitHub refuses any file over this. */
export const GITHUB_FILE_LIMIT = 100 * 1024 ** 2;
/** GitHub refuses a single push over this. */
export const GITHUB_PUSH_LIMIT = 2 * 1024 ** 3;

const ADD_ALL = /\bgit\s+(?:-C\s+\S+\s+)?add\s+(?:[^;&|\n]*\s)?(?:-A|--all|\.|\*|:\/)(?:\s|$)/;
const PUSH = /\bgit\s+(?:-C\s+\S+\s+)?push\b/;

function git(dir: string, args: string[], input?: string): string | undefined {
  const r = spawnSync('git', args, { cwd: dir, input, encoding: 'utf8', timeout: 30_000, maxBuffer: 256 * 1024 ** 2, windowsHide: true });
  return r.status === 0 ? r.stdout : undefined;
}

/** The folder git works in: `cd X && git …`, or `git -C X …`. */
function gitFolder(command: string, cwd: string): string {
  const dir = commandFolder(command, cwd);
  const flag = /\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/.exec(command)?.[1]?.replace(/^["']|["']$/g, '');
  return flag ? path.resolve(dir, flag) : dir;
}

function list(files: { path: string; size: number }[]): string {
  const shown = files.slice(0, 12).map((f) => `- ${f.path} (${gb(f.size)})`);
  return [...shown, ...(files.length > 12 ? [`- and ${files.length - 12} more`] : [])].join('\n');
}

const CHOICES =
  'Ask the person which they want, recommending the first for data, models and builds:\n' +
  '1. Leave them out of git: add them to .gitignore (by name, or a pattern such as *.parquet or data/), then add again. Code and small files go to GitHub; the data is shared another way (a zip, a cloud drive, or a GitHub release, up to 2 GB a file).\n' +
  "2. Git LFS for files up to 2 GB each: needs git-lfs installed, and GitHub's free plan holds only 1 GB of LFS files in all.\n" +
  'GitHub also refuses a single push over 2 GB, so the repository itself should stay small.';

/** Files git would add that GitHub refuses, or a stale lock file; the note for the model, or undefined. */
export function gitMistake(command: string, cwd: string, request?: string): string | undefined {
  const adds = ADD_ALL.test(command);
  const pushes = PUSH.test(command);
  if (!adds && !pushes && !/\bgit\s+(?:-C\s+\S+\s+)?(?:commit|add)\b/.test(command)) return undefined;
  const dir = gitFolder(command, cwd);
  const top = git(dir, ['rev-parse', '--show-toplevel'])?.trim();
  if (!top) return undefined;
  // A lock from a stopped run blocks every add and commit ("Another git process seems to be running").
  const lock = path.join(top, '.git', 'index.lock');
  if (existsSync(lock) && !/index\.lock/.test(command)) {
    const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > 60_000) {
      return `git left a lock file from a run that was stopped (${path.relative(cwd, lock) || lock}, ${Math.round(age / 60_000)} min old), so this would fail with "Another git process seems to be running". Remove that one file first (rm -f with its path), then run the command again.`;
    }
  }
  const remotes = git(top, ['remote', '-v']) ?? '';
  const toGitHub = /github\.com/i.test(remotes) || /github\.com/i.test(command) || /\bgithub\b|\bpush/i.test(request ?? '');
  if (!toGitHub) return undefined;
  if (adds) {
    const untracked = (git(top, ['ls-files', '-z', '--others', '--exclude-standard']) ?? '').split('\0');
    const changed = (git(top, ['ls-files', '-z', '--modified']) ?? '').split('\0');
    const big: { path: string; size: number }[] = [];
    let total = 0;
    for (const rel of new Set([...untracked, ...changed])) {
      if (!rel) continue;
      const size = statSync(path.join(top, rel), { throwIfNoEntry: false })?.size ?? 0;
      total += size;
      if (size > GITHUB_FILE_LIMIT) big.push({ path: rel, size });
    }
    if (big.length) {
      big.sort((a, b) => b.size - a.size);
      return `Not run: GitHub refuses any file over 100 MB, and this would add ${big.length} of them (${gb(big.reduce((s, f) => s + f.size, 0))} in all), so the push would fail after a long upload:\n${list(big)}\n${CHOICES}`;
    }
    if (total > GITHUB_PUSH_LIMIT) {
      return `Not run: this would add ${gb(total)} of files, and GitHub refuses a single push over 2 GB. Leave the big folders out with .gitignore (data, builds, models), then add again. ${CHOICES.split('\n')[0]}`;
    }
  }
  if (pushes) {
    // Blobs in commits no remote has yet: what this push would upload.
    const objects = git(top, ['rev-list', '--objects', 'HEAD', '--not', '--remotes']);
    if (!objects) return undefined;
    const lines = objects.split('\n').filter(Boolean);
    const sizes = git(top, ['cat-file', '--batch-check=%(objecttype) %(objectsize) %(objectname)'], lines.map((l) => l.split(' ')[0]).join('\n') + '\n');
    if (!sizes) return undefined;
    const pathOf = new Map(lines.map((l) => [l.slice(0, l.indexOf(' ') < 0 ? l.length : l.indexOf(' ')), l.includes(' ') ? l.slice(l.indexOf(' ') + 1) : '']));
    const big: { path: string; size: number }[] = [];
    let total = 0;
    for (const line of sizes.split('\n')) {
      const [type, size, sha] = line.split(' ');
      if (type !== 'blob') continue;
      total += Number(size);
      if (Number(size) > GITHUB_FILE_LIMIT) big.push({ path: pathOf.get(sha!) || sha!, size: Number(size) });
    }
    if (big.length) {
      big.sort((a, b) => b.size - a.size);
      return `Not run: the commits to push hold ${big.length} file${big.length > 1 ? 's' : ''} over 100 MB, which GitHub refuses:\n${list(big)}\nThey are in the history now, so .gitignore alone is not enough: take them out of the commits first (git rm --cached each one, add them to .gitignore, and amend or squash the commit that added them). ${CHOICES}`;
    }
    if (total > GITHUB_PUSH_LIMIT) {
      return `Not run: this push would upload about ${gb(total)}, and GitHub refuses a single push over 2 GB. Push the commits in smaller parts, or take big data files out of the history first. ${CHOICES.split('\n')[0]}`;
    }
  }
  return undefined;
}
