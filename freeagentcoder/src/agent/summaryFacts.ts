import type { CommandRun } from './playbooks';

/**
 * A finished task's summary, checked against what the task really did. The release-check audit (9 Nov) found
 * summaries that listed files that do not exist, and "✓" checks that never ran. Only two things are checked, so an
 * honest summary is never sent back: a file under "Changes" that is nowhere on disk, and a command marked ✓ under
 * "Verification" that did not run in this task, or whose last run failed.
 */

/** The lines under a "### Changes" or "### Verification" heading (any level), up to the next heading. */
export function sectionLines(reply: string, name: 'Changes' | 'Verification'): string[] {
    const lines = reply.split('\n');
    const start = lines.findIndex((line) => new RegExp(`^#{1,4}\\s*${name}\\b`, 'i').test(line.trim()) || new RegExp(`^\\*\\*${name}\\*\\*:?$`, 'i').test(line.trim()));
    if (start < 0) {
        return [];
    }
    const out: string[] = [];
    for (const line of lines.slice(start + 1)) {
        if (/^#{1,4}\s|^\*\*[A-Z][^*]*\*\*:?$/.test(line.trim())) {
            break;
        }
        if (!line.trim()) {
            continue;
        }
        // The list ends at the first plain paragraph after it ("Want me to add a monthly total?").
        if (!/^\s*(?:[-*•+]|\d+[.)]|✓|✗|✅|❌|✔)/.test(line)) {
            if (out.length) {
                break;
            }
            continue;
        }
        out.push(line);
    }
    return out;
}

const firstCode = (line: string) => /`([^`]+)`/.exec(line)?.[1]?.trim();

/** A command as written, for comparing: no "npx", no "cd folder &&", one space between words. */
const plain = (command: string) =>
    command
        .replace(/^\s*cd\s+\S+\s*&&\s*/i, '')
        .replace(/\bnpx\s+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

/** Whether a run is the command the summary names. */
function sameCommand(run: string, claimed: string): boolean {
    const a = plain(run);
    const b = plain(claimed);
    return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
}

/** What a summary says that the task did not do; empty when it matches. */
export async function summaryMismatches(reply: string, runs: CommandRun[], exists: (file: string) => Promise<boolean>): Promise<string[]> {
    const wrong: string[] = [];
    for (const line of sectionLines(reply, 'Changes')) {
        const file = firstCode(line);
        // A path, not a command or a name: a slash or an extension, and no spaces.
        if (!file || /\s/.test(file) || !/[\\/]|\.[a-z0-9]{1,6}$/i.test(file) || /\b(?:removed|deleted|renamed|moved)\b/i.test(line)) {
            continue;
        }
        if (!(await exists(file))) {
            wrong.push(`It lists \`${file}\` under Changes, but there is no such file in the project.`);
        }
    }
    for (const line of sectionLines(reply, 'Verification')) {
        if (!/^[\s*-]*(?:✓|✅|✔)/.test(line)) {
            continue;
        }
        const claimed = firstCode(line);
        if (!claimed || claimed.length < 3) {
            continue;
        }
        const matching = runs.filter((run) => !run.background && sameCommand(run.command, claimed));
        const last = matching.at(-1);
        if (!last) {
            wrong.push(`It marks \`${claimed}\` ✓, but that did not run in this task.`);
        } else if (last.exitCode !== 0) {
            wrong.push(`It marks \`${claimed}\` ✓, but its last run failed (exit ${last.exitCode ?? 'unknown'}).`);
        }
    }
    return wrong;
}

export function summaryFeedback(wrong: string[]): string {
    return [
        'Your summary does not match what happened in this task:',
        ...wrong.map((line) => `- ${line}`),
        'Run what you meant to check now, or correct the summary so it states only what really happened (say plainly what was not checked).',
    ].join('\n');
}
