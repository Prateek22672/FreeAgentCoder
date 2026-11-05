/**
 * The rules of a tester's upload and answers. Plain functions with no server
 * parts, because the upload form checks the same rules in the browser before
 * sending anything. The server checks them again: the browser's word is never
 * enough (lib/testing.ts).
 */

/**
 * The biggest zip. Supabase's free plan takes files up to 50 MB; the bucket is
 * created with this same limit, so a signed link cannot go past it either.
 */
export const MAX_ZIP_BYTES = 50 * 1024 * 1024;
export const MAX_ZIP_LABEL = '50 MB';
/** Zips one tester can start in a day. */
export const MAX_UPLOADS_A_DAY = 30;
/**
 * The free plan holds 1 GB in all. New zips stop just short of it, so testing
 * can never push the project (which also holds the key pool) over its plan.
 */
export const STORAGE_LIMIT_BYTES = 900 * 1024 * 1024;

/** The versions offered first; a tester can type any other. */
export const SUGGESTED_VERSIONS = ['0.6.7', '0.6.8'];

export type PromptKind = 'clear' | 'messy' | 'unclear';
export type WorkedAnswer = 'yes' | 'partly' | 'no';
export type EvaluationResult = 'passed' | 'partly' | 'failed';

/** The computers a run can be on. */
export type Computer = 'windows' | 'mac' | 'linux';
export const COMPUTER_NAMES: Record<Computer, string> = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };

/** How many runs were on each computer, so it shows when one of them is not being tested at all. */
export function computerCounts(runs: { computer?: Computer }[]): string {
    const count = (c: Computer) => runs.filter((r) => r.computer === c).length;
    const notSaid = runs.filter((r) => !r.computer).length;
    return [`Windows ${count('windows')}`, `Mac ${count('mac')}`, ...(count('linux') ? [`Linux ${count('linux')}`] : []), ...(notSaid ? [`not said ${notSaid}`] : [])].join(' · ');
}

export interface Answers {
    /** Runs from before this was asked have none. */
    computer?: Computer;
    prompt: PromptKind;
    worked: WorkedAnswer;
    /** 1 to 5. */
    output: number;
    /** 1 to 5: did it understand, did it ask when it needed to, was the reply clear. */
    clarity: number;
    /** 1 to 5. */
    speed: number;
    minutes: number;
    /** From the chat's end line; null when the tester could not see one. */
    tokens: number | null;
    notes: string;
}

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,4}(?:-[a-z0-9.]{1,12})?$/i;

/** A version as a safe folder name, or undefined. "v0.6.8" reads as 0.6.8. */
export function cleanVersion(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const version = raw.trim().replace(/^v/i, '');
    return VERSION.test(version) ? version : undefined;
}

export const isZipName = (name: string) => /\.zip$/i.test(name.trim());

/** Why this upload cannot start, in words a tester can act on; undefined when it can. */
export function uploadRefusal(input: { fileName: string; bytes: number; usedToday: number; storedBytes: number }): string | undefined {
    if (!isZipName(input.fileName)) return 'Only .zip files can be uploaded. Type "zip this project" to FreeAgentCoder and upload that file.';
    if (!Number.isFinite(input.bytes) || input.bytes <= 0) return 'That zip is empty. Type "zip this project" to FreeAgentCoder and upload that file.';
    if (input.bytes > MAX_ZIP_BYTES) {
        return `That zip is over ${MAX_ZIP_LABEL}, the limit of our free Supabase plan. Let FreeAgentCoder make the zip (type "zip this project"): it leaves node_modules and .env out, which is nearly always enough.`;
    }
    if (input.usedToday >= MAX_UPLOADS_A_DAY) return `That is ${MAX_UPLOADS_A_DAY} uploads today, the most for one day. Thank you! Please carry on tomorrow.`;
    if (input.storedBytes + input.bytes > STORAGE_LIMIT_BYTES) return 'Testing storage is full for now. Please tell the owner, and try again once it has been cleared.';
    return undefined;
}

/** Where a zip is stored. Every part is checked before it gets here: never anything a person typed freely. */
/** A build for testers: the extension's .vsix, which is a zip, in the same private bucket as their results. */
export const BUILD_CHANNELS = ['alpha', 'beta'] as const;
export type BuildChannel = (typeof BUILD_CHANNELS)[number];
export const CHANNEL_NAME: Record<BuildChannel, string> = { alpha: 'Alpha', beta: 'Beta' };
export const isBuildChannel = (value: unknown): value is BuildChannel => BUILD_CHANNELS.includes(value as BuildChannel);
export const MAX_BUILD_NOTE = 500;
export const buildPath = (id: string) => `builds/${id}.vsix`;
/** "freeagentcoder-0.6.8.vsix" says its own version. */
export const versionFromBuildName = (name: string) => /(\d+\.\d+\.\d+)/.exec(name)?.[1];

/** Why this file cannot be a build for testers, or undefined. Checked in the browser and again on the server. */
export function buildRefusal(input: { fileName: string; bytes: number }): string | undefined {
    if (!/\.vsix$/i.test(input.fileName.trim())) return 'Choose the extension\'s .vsix file.';
    // Built for one computer: it names an installer on that computer's disk, so it must never reach anyone else.
    if (/-fyx\b/i.test(input.fileName)) return 'That is the Fyx test build. Upload the normal one, like freeagentcoder-0.6.8.vsix.';
    if (!Number.isFinite(input.bytes) || input.bytes <= 0) return 'That file is empty.';
    if (input.bytes > MAX_ZIP_BYTES) return `That file is over ${MAX_ZIP_LABEL}, the limit of our free Supabase plan.`;
    return undefined;
}

export const objectPath = (version: string, taskId: string, id: string) => `${version}/${taskId}/${id}.zip`;

/**
 * A count as the chat shows it ("41K tokens") or as anyone would type it.
 * Blank is null: not known. Anything else that is not a count is undefined.
 */
export function parseTokens(raw: unknown): number | null | undefined {
    const text = String(raw ?? '').trim().toLowerCase().replace(/tokens?$/, '').replace(/[,\s]/g, '');
    if (!text) return null;
    const match = /^(\d+(?:\.\d+)?)([km]?)$/.exec(text);
    if (!match) return undefined;
    const value = Number(match[1]) * (match[2] === 'm' ? 1_000_000 : match[2] === 'k' ? 1_000 : 1);
    return value <= 1_000_000_000 ? Math.round(value) : undefined;
}

/** Text from a person: kept as written, without control characters, and capped. Rendered as text, never as HTML. */
export function cleanText(raw: unknown, max: number): string {
    return typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ').trim().slice(0, max) : '';
}

const rating = (value: unknown): number | undefined => {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
};

export const MAX_NOTES = 4_000;

/** Every answer on the form, checked, or the first thing to put right. */
export function parseAnswers(raw: Record<string, unknown>): { answers: Answers } | { error: string } {
    const computer = raw.computer;
    if (computer !== 'windows' && computer !== 'mac' && computer !== 'linux') return { error: 'Say which computer you tested on.' };
    const prompt = raw.prompt;
    if (prompt !== 'clear' && prompt !== 'messy' && prompt !== 'unclear') return { error: 'Say which prompt you used.' };
    const worked = raw.worked;
    if (worked !== 'yes' && worked !== 'partly' && worked !== 'no') return { error: 'Say whether it worked: yes, partly or no.' };
    const output = rating(raw.output);
    const clarity = rating(raw.clarity);
    const speed = rating(raw.speed);
    if (!output || !clarity || !speed) return { error: 'Please rate Output, Clarity and Speed, each from 1 to 5.' };
    const minutes = Number(String(raw.minutes ?? '').trim() || NaN);
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1_440) return { error: 'Say about how many minutes it took.' };
    const tokens = parseTokens(raw.tokens);
    if (tokens === undefined) return { error: 'Tokens should be a number like 41K, from the line at the end of the chat. Leave it empty if there is none.' };
    return { answers: { computer, prompt, worked, output, clarity, speed, minutes: Math.round(minutes * 10) / 10, tokens, notes: cleanText(raw.notes, MAX_NOTES) } };
}

const EVALUATION_RESULTS: readonly string[] = ['passed', 'partly', 'failed'];
export const isEvaluationResult = (value: unknown): value is EvaluationResult => typeof value === 'string' && EVALUATION_RESULTS.includes(value);

/**
 * Results handed back as JSON after a batch was evaluated: a list of
 * { id, result, note }, or { evaluations: [...] }. What cannot be read is
 * counted, so a wrong paste is seen and not lost.
 */
export function parseEvaluations(text: string): { items: { id: string; result: EvaluationResult; note: string }[]; skipped: number } | { error: string } {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return { error: 'That is not valid JSON.' };
    }
    const list = Array.isArray(parsed) ? parsed : (parsed as { evaluations?: unknown } | null)?.evaluations;
    if (!Array.isArray(list)) return { error: 'Paste a list of { "id", "result", "note" }.' };
    const items: { id: string; result: EvaluationResult; note: string }[] = [];
    let skipped = 0;
    for (const entry of list as Record<string, unknown>[]) {
        if (entry && typeof entry.id === 'string' && isEvaluationResult(entry.result)) items.push({ id: entry.id, result: entry.result, note: cleanText(entry.note, MAX_NOTES) });
        else skipped++;
    }
    return { items, skipped };
}

const DAY = 86_400_000;
export const EVALUATE_AFTER_DAYS = 7;

/**
 * When the waiting batch is evaluated: the day the owner chose, or a week after
 * the oldest zip that is waiting.
 */
export function evaluationDay(input: { oldestWaiting?: number; chosen?: string; now: number }): { day?: string; chosen: boolean; due: boolean } {
    if (input.oldestWaiting === undefined) return { day: input.chosen, chosen: !!input.chosen, due: false };
    const day = input.chosen ?? new Date(input.oldestWaiting + EVALUATE_AFTER_DAYS * DAY).toISOString().slice(0, 10);
    return { day, chosen: !!input.chosen, due: day <= new Date(input.now).toISOString().slice(0, 10) };
}

export const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
