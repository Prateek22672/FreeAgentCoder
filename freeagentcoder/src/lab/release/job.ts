import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import type { LabTurn } from '../recorder';

/**
 * The hand-off between the release check (a Node script) and the window it
 * opens: the script writes one job here, the extension in the window whose
 * folder it names runs the job's prompts and writes what happened to
 * `resultFile`. Nothing is written into the project folder itself, so the
 * agent starts in the folder exactly as a person's would be.
 */

/** What the Continue button sends, and what a release check sends for it. */
export const CONTINUE_PROMPT = 'Continue where you left off.';
/**
 * "Wrap up now" on a paused task (master plan §5.2 #1): a clean end instead of carrying on or leaving it. It is the
 * same task, as Continue is: 68% of reported stops were tasks left paused at their token limit (10 Nov).
 */
export const WRAP_UP_PROMPT = 'Wrap up now: stop adding to the work. Make sure what is there runs (one quick check), then finish with what works, what is left, and how to carry on.';
/** How a turn ends when a person would press Continue: the token budget, the step limit. */
export const PAUSED = new Set(['budget', 'max_steps']);

export interface ReleaseJob {
    runId: string;
    scenario: string;
    /** Shown in the window, so a person who sees it open knows what it is. */
    title: string;
    folder: string;
    prompts: string[];
    /** Pauses (the token budget, the step limit) answered with Continue, as a person would. */
    continues: number;
    minutes: number;
    resultFile: string;
    /** "pool": the shared free-trial pool only, so the person's own keys stay out of it. */
    keys?: 'pool';
}

export interface ReleaseResult {
    runId: string;
    scenario: string;
    version: string;
    turns: LabTurn[];
    transcript: string;
    /** Questions the agent stopped to ask in auto mode; each was answered no. */
    approvals: string[];
    timedOut: boolean;
    error?: string;
}

export function jobFile(): string {
    return path.join(tmpdir(), 'freeagentcoder', 'release-job.json');
}

export function sameFolder(a: string, b: string): boolean {
    const norm = (p: string) => {
        const resolved = path.resolve(p).replace(/[\\/]+$/, '');
        return process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved;
    };
    return norm(a) === norm(b);
}

export async function writeJob(job: ReleaseJob): Promise<void> {
    await fs.mkdir(path.dirname(jobFile()), { recursive: true });
    await fs.writeFile(jobFile(), JSON.stringify(job, null, 2), 'utf8');
}

/**
 * The job for this window's folder, taken so a reload does not run it twice;
 * undefined when there is none or it is for another folder.
 */
export async function takeJob(folder: string): Promise<ReleaseJob | undefined> {
    const file = jobFile();
    const job = await fs
        .readFile(file, 'utf8')
        .then((text) => JSON.parse(text) as ReleaseJob)
        .catch(() => undefined);
    if (!job?.folder || !Array.isArray(job.prompts) || !sameFolder(job.folder, folder)) {
        return undefined;
    }
    await fs.rm(file, { force: true });
    return job;
}
