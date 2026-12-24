import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

/**
 * Checkpoints of the whole project, kept in a private git history outside it: a snapshot when a task starts and when
 * it ends, so any of them can be restored. The undo the agent had only reversed its own file edits of the last turn;
 * it could not undo what a command changed (a scaffold, an install, a code generator), and it was gone after a
 * restart. Lovable, v0, Replit and Bolt all restore a whole earlier state for free; this is the same.
 *
 * The person's own repository is never touched: this history has its own git folder in ~/.freeagentcoder/checkpoints,
 * and only reads their files. The project's .gitignore is respected, and dependencies and build output are left out.
 * A restore first takes a snapshot of the present, so a restore can itself be undone.
 */

const EXCLUDE = [
  'node_modules/', 'dist/', 'build/', '.next/', 'out/', 'coverage/', '.venv/', 'venv/', '__pycache__/', '.turbo/', '.cache/', '.parcel-cache/', '*.log', '*.zip', '.freeagentcoder/', '.DS_Store',
  // Data and binaries a task never edits by hand, often gigabytes each (4 Dec: parquet caches made a 59 GB folder).
  '*.parquet', '*.feather', '*.arrow', '*.orc', '*.avro', '*.h5', '*.hdf5', '*.npy', '*.npz', '*.pt', '*.pth', '*.ckpt', '*.safetensors', '*.onnx', '*.gguf', '*.bin',
  '*.7z', '*.rar', '*.tar', '*.gz', '*.tgz', '*.xz', '*.partial', '*.iso', '*.dmg', '*.msi', '*.mp4', '*.mov', '*.mkv', '*.webm', '*.avi',
];
/** The first snapshot of a project much bigger than this is too slow to take before every task: checkpoints turn off. */
const FIRST_SNAPSHOT_MS = 45_000;
/** A project too big for checkpoints is tried again after this long (it may have been cleaned up since). */
const OFF_FOR_MS = 7 * 24 * 60 * 60 * 1000;
/** Folders holding this many separate repositories of their own are a folder of projects, not one project. */
const REPOS_IN_A_PROJECTS_FOLDER = 3;

/**
 * A folder that holds several projects, each its own repository (C:\My Projects, ~/code): a snapshot of it is every
 * project at once. On 4 Dec 2026 that ran past the time limit on every task, and the half-written snapshots, never
 * cleaned up, filled 11.8 GB without one finished checkpoint.
 */
async function holdsSeveralRepos(root: string): Promise<boolean> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  let repos = 0;
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
    if (existsSync(path.join(root, e.name, '.git')) && ++repos >= REPOS_IN_A_PROJECTS_FOLDER) return true;
  }
  return false;
}

/** A checkpoint history that never finished a snapshot: nothing in it can be restored. */
async function neverFinished(gitDir: string): Promise<boolean> {
  if (!existsSync(gitDir)) return false;
  if (existsSync(path.join(gitDir, 'packed-refs'))) return false;
  const heads = await readdir(path.join(gitDir, 'refs', 'heads')).catch(() => []);
  return heads.length === 0;
}

export interface Checkpoint {
  sha: string;
  /** Milliseconds since 1970. */
  at: number;
  label: string;
}

export class ShadowCheckpoints {
  readonly gitDir: string;
  private ready?: Promise<boolean>;
  private off = false;
  private queue: Promise<unknown> = Promise.resolve();

  /** Beside the history: this project was too big, and when that was found (so later sessions do not try again). */
  private readonly offMarker: string;
  private readonly firstSnapshotMs: number;

  constructor(
    readonly root: string,
    home = path.join(os.homedir(), '.freeagentcoder', 'checkpoints'),
    opts: { firstSnapshotMs?: number } = {},
  ) {
    const key = createHash('sha1').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 16);
    this.gitDir = path.join(home, key);
    this.offMarker = `${this.gitDir}.off`;
    this.firstSnapshotMs = opts.firstSnapshotMs ?? FIRST_SNAPSHOT_MS;
  }

  /**
   * Gives up on this project: removes what a first snapshot half-wrote (it holds nothing restorable, and git's own
   * clean-up is off) and notes why, so the next session does not start the same slow snapshot again.
   */
  private async giveUp(reason: string): Promise<void> {
    this.off = true;
    if (await neverFinished(this.gitDir)) await rm(this.gitDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
    await mkdir(path.dirname(this.offMarker), { recursive: true }).catch(() => undefined);
    await writeFile(this.offMarker, JSON.stringify({ reason, at: Date.now(), root: this.root }), 'utf8').catch(() => undefined);
  }

  /** Too big when last tried, and not long enough ago to try again. */
  private async markedOff(): Promise<boolean> {
    const text = await readFile(this.offMarker, 'utf8').catch(() => undefined);
    if (!text) return false;
    const at = Number((JSON.parse(text) as { at?: unknown }).at);
    return Number.isFinite(at) && Date.now() - at < OFF_FOR_MS;
  }

  /** Whether checkpoints work here (git present, the project not too big). */
  get available(): boolean {
    return !this.off;
  }

  private git(args: string[], timeout = 30_000): Promise<{ code: number; out: string }> {
    return new Promise((resolve) => {
      execFile(
        'git',
        ['--git-dir', this.gitDir, '--work-tree', this.root, '-c', 'core.autocrlf=false', '-c', 'core.quotepath=false', '-c', 'core.longpaths=true', ...args],
        { cwd: this.root, timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
        (error, stdout, stderr) => {
          const code = error ? (typeof (error as { code?: unknown }).code === 'number' ? ((error as { code: number }).code) : 1) : 0;
          resolve({ code, out: `${stdout}${stderr}`.trim() });
        },
      );
    });
  }

  private init(): Promise<boolean> {
    this.ready ??= (async () => {
      // A drive root or the home folder is not a project.
      const resolved = path.resolve(this.root);
      if (resolved === path.parse(resolved).root || resolved === path.resolve(os.homedir())) return false;
      // Nor is a folder of projects; and one found too big lately is not tried again yet.
      if (await holdsSeveralRepos(resolved)) {
        await this.giveUp('a folder of several projects');
        return false;
      }
      if (await this.markedOff()) return false;
      await mkdir(this.gitDir, { recursive: true });
      const made = await this.git(['init', '-q']);
      if (made.code !== 0) return false;
      await this.git(['config', 'user.name', 'FreeAgentCoder checkpoint']);
      await this.git(['config', 'user.email', 'checkpoints@freeagentcoder.local']);
      await this.git(['config', 'gc.auto', '0']);
      await mkdir(path.join(this.gitDir, 'info'), { recursive: true });
      await writeFile(path.join(this.gitDir, 'info', 'exclude'), `${EXCLUDE.join('\n')}\n`, 'utf8');
      return true;
    })().catch(() => false);
    return this.ready;
  }

  /** One at a time: a snapshot and a restore must never interleave. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Records the project as it is now. Returns the checkpoint, or undefined when nothing changed or checkpoints are off. */
  snapshot(label: string): Promise<string | undefined> {
    return this.serial(async () => {
      if (this.off || !(await this.init())) {
        this.off = true;
        return undefined;
      }
      const first = (await this.git(['rev-parse', '-q', '--verify', 'HEAD'])).code !== 0;
      const added = await this.git(['add', '-A', '--', '.'], first ? this.firstSnapshotMs : 30_000);
      if (added.code !== 0) {
        // Too big or unreadable: better no checkpoints than a slow start to every task, or gigabytes left behind.
        if (first) await this.giveUp(`the first snapshot did not finish: ${added.out.slice(0, 200) || 'timed out'}`);
        return undefined;
      }
      const made = await this.git(['commit', '-q', '--no-verify', '-m', label.replace(/\s+/g, ' ').slice(0, 200)]);
      if (made.code !== 0) return undefined;
      return (await this.git(['rev-parse', 'HEAD'])).out || undefined;
    });
  }

  /**
   * Records the project before something that can lose work, and returns the checkpoint that holds it as it is now
   * (the last one when nothing has changed since); undefined when no copy could be made.
   */
  async save(label: string): Promise<string | undefined> {
    const made = await this.snapshot(label);
    if (made) return made;
    return this.serial(async () => {
      if (this.off) return undefined;
      // Nothing new to record only when the last checkpoint already is the project as it is.
      const added = await this.git(['add', '-A', '--', '.']);
      if (added.code !== 0 || (await this.git(['diff', '--cached', '--quiet', 'HEAD'])).code !== 0) return undefined;
      return (await this.git(['rev-parse', 'HEAD'])).out || undefined;
    });
  }

  /**
   * How many files of a folder a checkpoint really holds. A folder with a git repository of its own is only noted
   * there, not copied, and ignored files are never in it: a promise of a copy is checked against this.
   */
  files(sha: string, folder: string): Promise<number> {
    return this.serial(async () => {
      const rel = path.relative(this.root, path.resolve(this.root, folder)).replace(/\\/g, '/');
      if (!/^[0-9a-f]{7,40}$/.test(sha) || rel.startsWith('..') || path.isAbsolute(rel)) return 0;
      const listed = await this.git(['ls-tree', '-r', sha, '--', rel || '.']);
      return listed.code === 0 ? listed.out.split('\n').filter((line) => / blob /.test(line)).length : 0;
    });
  }

  /** The newest checkpoints first. */
  async list(limit = 40): Promise<Checkpoint[]> {
    if (this.off || !(await this.init())) return [];
    const log = await this.git(['log', `-n${limit}`, '--format=%H%x09%ct%x09%s']);
    if (log.code !== 0) return [];
    return log.out
      .split('\n')
      .map((line) => line.split('\t'))
      .filter((parts) => parts.length >= 3 && /^[0-9a-f]{40}$/.test(parts[0]!))
      .map(([sha, at, ...label]) => ({ sha: sha!, at: Number(at) * 1000, label: label.join('\t') }));
  }

  /**
   * What a restore would change, as git names it: "M server/app.ts", "A client/new.tsx" (A: added since, so removed by
   * the restore). Shown before restoring (Cline's and Roo's Compare), at most `limit` lines.
   */
  changes(sha: string, limit = 12): Promise<string[]> {
    return this.serial(async () => {
      if (!/^[0-9a-f]{7,40}$/.test(sha) || this.off || !(await this.init())) return [];
      await this.git(['add', '-A', '--', '.']);
      const diff = await this.git(['diff', '--cached', '--name-status', '--no-renames', sha]);
      return diff.code === 0 ? diff.out.split('\n').filter(Boolean).slice(0, limit).map((line) => line.replace(/\t/, ' ')) : [];
    });
  }

  /**
   * Puts the project back as it was at a checkpoint: changed files as they were, files added since removed (only those
   * the checkpoints knew about; ignored and excluded files are left alone). The present is recorded first.
   */
  restore(sha: string, label = sha.slice(0, 8)): Promise<{ restored: boolean; removed: string[] }> {
    return this.serial(async () => {
      if (!/^[0-9a-f]{7,40}$/.test(sha) || this.off || !(await this.init())) return { restored: false, removed: [] };
      // The present, so this restore can be undone.
      await this.git(['add', '-A', '--', '.']);
      await this.git(['commit', '-q', '--no-verify', '-m', `Before restoring to ${label}`.slice(0, 200)]);
      const added = await this.git(['diff', '--name-only', '--diff-filter=A', '-z', sha, 'HEAD']);
      const removed = added.code === 0 ? added.out.split('\0').filter(Boolean) : [];
      for (const rel of removed) await rm(path.join(this.root, rel), { force: true });
      const back = await this.git(['checkout', sha, '--', '.']);
      if (back.code !== 0) return { restored: false, removed };
      await this.git(['add', '-A', '--', '.']);
      await this.git(['commit', '-q', '--no-verify', '-m', `Restored to ${label}`.slice(0, 200)]);
      return { restored: true, removed };
    });
  }
}
