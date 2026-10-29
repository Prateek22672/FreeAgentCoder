import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

/**
 * Deleting, undoably. A user asked to delete a zip in their project, and had to approve `rm -f packlight.zip` and
 * wait a minute; Undo could not have brought it back, since undo only knew files the agent had edited as text. A
 * plain delete of named files or folders in the project is now done by moving them into a trash folder outside the
 * project (so a zip of the project never takes it along), and Undo moves them back: binary files and whole folders
 * too. Anything else that deletes (wildcards, parent folders, .git, several commands at once) is left to the shell
 * and its approval as before.
 */

/** Characters that make a command more than a plain delete: chaining, pipes, redirects, variables, wildcards. */
const NOT_PLAIN = /[;&|<>`$(){}*?[\]~!\r\n]/;

function words(command: string): string[] | undefined {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let m = re.exec(command); m; m = re.exec(command)) out.push(m[1] ?? m[2] ?? m[3]!);
  return out.length ? out : undefined;
}

/** A path a plain delete may take: relative, inside the folder it runs in, and not the folder itself or git's. */
function safeTarget(target: string): boolean {
  const p = target.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!p || p === '.' || /^[a-z]:/i.test(p) || p.startsWith('/')) return false;
  const parts = p.split('/');
  return !parts.some((part) => part === '..' || part === '.git');
}

/**
 * The paths a command deletes when it is a plain delete of named files or folders (rm, del, rmdir, Remove-Item),
 * relative to the folder it runs in; undefined for anything else.
 */
export function plainDelete(command: string): string[] | undefined {
  const text = command.trim();
  if (!text || NOT_PLAIN.test(text)) return undefined;
  const [first, ...rest] = words(text) ?? [];
  const verb = first?.toLowerCase();
  let flag: RegExp;
  if (verb === 'rm') flag = /^(?:-[rRfdv]+|--(?:force|recursive|dir|verbose))$/;
  else if (verb === 'del' || verb === 'erase') flag = /^\/[fqsa]$/i;
  else if (verb === 'rmdir' || verb === 'rd') flag = /^\/[sq]$/i;
  else if (verb === 'remove-item' || verb === 'ri') flag = /^-(?:recurse|force|path|literalpath)$/i;
  else return undefined;
  const targets = rest.filter((word) => !flag.test(word));
  if (!targets.length || targets.some((t) => t.startsWith('-') || (t.startsWith('/') && verb !== 'rm') || !safeTarget(t))) return undefined;
  return targets;
}

const TRASH = path.join(tmpdir(), 'freeagentcoder-trash');
/** Trash older than this is emptied: Undo only ever reaches the latest task. */
const KEEP_MS = 3 * 24 * 3_600_000;

/** Moves a file or folder, also across drives (a rename cannot). */
async function move(from: string, to: string): Promise<void> {
  await fs.mkdir(path.dirname(to), { recursive: true });
  try {
    await fs.rename(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
    await fs.cp(from, to, { recursive: true });
    await fs.rm(from, { recursive: true, force: true });
  }
}

async function emptyOldTrash(): Promise<void> {
  const now = Date.now();
  for (const project of await fs.readdir(TRASH).catch(() => [] as string[])) {
    for (const batch of await fs.readdir(path.join(TRASH, project)).catch(() => [] as string[])) {
      const at = Number(batch.split('-')[0]);
      if (Number.isFinite(at) && now - at > KEEP_MS) {
        await fs.rm(path.join(TRASH, project, batch), { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }
}

/**
 * Moves the file or folder at `abs` (inside `root`) into the trash, and gives back how to put it there again; a
 * file made at the same place since is replaced on the way back. Undefined when there was nothing to delete.
 */
export async function moveToTrash(abs: string, root: string): Promise<{ restore: () => Promise<void> } | undefined> {
  if (!(await fs.lstat(abs).catch(() => undefined))) return undefined;
  void emptyOldTrash();
  const project = createHash('sha1').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 12);
  const kept = path.join(TRASH, project, `${Date.now()}-${randomUUID().slice(0, 8)}`, path.relative(root, abs));
  await move(abs, kept);
  return {
    restore: async () => {
      await fs.rm(abs, { recursive: true, force: true });
      await move(kept, abs);
    },
  };
}
