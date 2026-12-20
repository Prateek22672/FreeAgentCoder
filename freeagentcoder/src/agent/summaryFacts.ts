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

/**
 * The files a short form names: `assets/icon-16/32/48/128.png` is icon-16.png to icon-128.png, and `src/{a,b}.js` is two
 * files. Read as one path, an honest summary was sent back for it (16 Dec, browser extension) and the model re-read
 * five whole files, about 150K tokens, to find nothing wrong.
 */
export function namedFiles(file: string): string[] {
    const brace = /\{([^{}]+)\}/.exec(file);
    if (brace) {
        return brace[1]!.split(',').flatMap((part) => namedFiles(file.replace(brace[0], part.trim())));
    }
    const sizes = /^(.*?)(\d+)((?:\/\d+)+)(\.[a-z0-9]{1,6})$/i.exec(file);
    if (sizes) {
        const [, head, first, rest, ext] = sizes;
        return [first!, ...rest!.split('/').filter(Boolean)].map((n) => `${head}${n}${ext}`);
    }
    return [file];
}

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

/** A ✓ in plain words about the page itself ("loads with no errors", "nothing broke", "UI renders"). */
const ABOUT_THE_PAGE = /\b(?:page|pages|site|screen|ui|layout|console|errors?|loads?|loading|renders?|rendered|blank|visual(?:ly)?|looks?|works|broke|breaks|broken|responsive)\b/i;

/**
 * What a summary says that the task did not do; empty when it matches. `pageFailed`: the latest look at the page in
 * this task found errors, so a ✓ for the page is not true yet (20 Dec: a restyle's report ticked checks its last page
 * check had failed).
 */
export async function summaryMismatches(reply: string, runs: CommandRun[], exists: (file: string) => Promise<boolean>, used: ReadonlySet<string> = new Set(), pageFailed = false): Promise<string[]> {
    const wrong: string[] = [];
    for (const line of sectionLines(reply, 'Changes')) {
        const file = firstCode(line);
        // A path, not a command or a name: a slash or an extension, and no spaces.
        // A pattern (`src/*.js`) names no one file, so it is not looked for.
        if (!file || /\s|\*/.test(file) || !/[\\/]|\.[a-z0-9]{1,6}$/i.test(file) || /\b(?:removed|deleted|renamed|moved)\b/i.test(line)) {
            continue;
        }
        if (await exists(file)) {
            continue;
        }
        const named = namedFiles(file);
        if (named.length < 2 || !(await Promise.all(named.map(exists))).every(Boolean)) {
            wrong.push(`It lists \`${file}\` under Changes, but there is no such file in the project.`);
        }
    }
    for (const line of sectionLines(reply, 'Verification')) {
        if (!/^[\s*-]*(?:✓|✅|✔)/.test(line)) {
            continue;
        }
        const claimed = firstCode(line);
        if (pageFailed && (claimed ? /^check_page\b/.test(claimed) : ABOUT_THE_PAGE.test(line))) {
            const said = line.replace(/^[\s*-]*(?:✓|✅|✔)\s*/, '').trim().slice(0, 90);
            wrong.push(`It marks "${said}" ✓, but the last check of the page in this task found errors.`);
            continue;
        }
        if (!claimed || claimed.length < 3) {
            continue;
        }
        // One of the agent's own tools (check_page, test_app) is not a command: it counts when it ran in this task. Both
        // 16 Dec runs were sent back for "✓ check_page", which had run, and spent about five more steps on it.
        if (used.has(claimed.replace(/[\s(].*$/, ''))) {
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
        'Run what you meant to check now, or correct the summary so it states only what really happened (say plainly what was not checked). Only these lines are in question: the rest of the summary stands, so do not re-read files to confirm it.',
    ].join('\n');
}
