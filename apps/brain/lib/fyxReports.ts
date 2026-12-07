import 'server-only';
import { randomUUID } from 'node:crypto';
import { today } from './extTrial';
import { store } from './kv';

/**
 * "Report this answer" in Fyx. The Microsoft Store (policy 11.16) asks apps that answer with AI to let people report an
 * answer. Fyx sends the question, the answer, a reason and an optional note, and nothing else: no account and no install
 * id. To stop one place flooding the list, the caller's address is hashed with the site's salt (the trial's own hash,
 * extTrial's addressFrom) and counted by day; the address itself is never stored. Reports are kept for the admin's
 * Testing page: the newest 500, for a year at most.
 */

export const REPORT_REASONS = ['wrong', 'harmful', 'offensive', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** The longest text kept, in characters. Longer text is cut, not refused, so a long answer can still be reported. */
export const REPORT_LIMITS = { question: 2_000, answer: 4_000, note: 1_000, version: 20 } as const;
/**
 * The largest request read, in bytes. A report cut to the limits above is about 7,000 characters, which is up to
 * ~21 KB in UTF-8 for Hindi or other non-Latin text, so the cap sits above that rather than at 16 KB.
 */
export const MAX_REPORT_BYTES = 32 * 1024;
/** Reports one address may send a day (UTC). Plenty for a person, too few to flood the list. */
export const REPORTS_PER_DAY = 10;
/** How many reports are kept; older ones are removed as new ones arrive. */
export const KEEP_REPORTS = 500;

const KEEP_SECONDS = 365 * 24 * 60 * 60;
const TWO_DAYS = 2 * 24 * 60 * 60;
/** How much of the hashed address is kept with a report: enough to see several came from one place, no more. */
const WHO_LENGTH = 12;

const INDEX = 'pb:fyxreport:index';
const row = (id: string) => `pb:fyxreport:${id}`;
const limitKey = (who: string) => `pb:fyxreport:limit:${today()}:${who}`;

export interface FyxReport {
    id: string;
    /** When it arrived, as an ISO time in UTC. */
    at: string;
    question: string;
    answer: string;
    reason: ReportReason;
    note: string;
    version: string;
    /** The first characters of the hashed address, never the address. */
    who: string;
}

export type ReportInput = Pick<FyxReport, 'question' | 'answer' | 'reason' | 'note' | 'version'>;
export type ParsedReport = { ok: true; report: ReportInput } | { ok: false; error: string };

export const isReportReason = (value: unknown): value is ReportReason => typeof value === 'string' && (REPORT_REASONS as readonly string[]).includes(value);

/** Text as it will be shown: control characters other than new lines and tabs would only garble the admin page. */
function cleanText(value: unknown, max: number): string {
    if (typeof value !== 'string') return '';
    const text = value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
        .trim();
    // Counted and cut by whole characters, so an emoji is never split in half.
    const chars = Array.from(text);
    return chars.length > max ? chars.slice(0, max).join('').trimEnd() : text;
}

/** Checks what Fyx sent. Only a missing question or answer, or an unknown reason, is refused; anything else is tidied. */
export function parseFyxReport(input: unknown): ParsedReport {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'The report must be a JSON object.' };
    const body = input as Record<string, unknown>;
    const question = cleanText(body.question, REPORT_LIMITS.question);
    if (!question) return { ok: false, error: 'The question is missing.' };
    const answer = cleanText(body.answer, REPORT_LIMITS.answer);
    if (!answer) return { ok: false, error: 'The answer is missing.' };
    if (!isReportReason(body.reason)) return { ok: false, error: 'The reason must be wrong, harmful, offensive or other.' };
    return {
        ok: true,
        report: {
            question,
            answer,
            reason: body.reason,
            note: cleanText(body.note, REPORT_LIMITS.note),
            version: cleanText(body.version, REPORT_LIMITS.version).replace(/\s+/g, ' '),
        },
    };
}

/**
 * Counts one report against the sender's day, then checks the count. Counting first means a burst sent all at once can
 * never get more than the limit through; a refused report still counts, which only matters to someone already over.
 */
export async function withinReportLimit(who: string): Promise<boolean> {
    await store.addCounts(limitKey(who), { reports: 1 }, TWO_DAYS);
    const counts = await store.counts(limitKey(who));
    return (counts.reports ?? 0) <= REPORTS_PER_DAY;
}

async function readIndex(): Promise<string[]> {
    const [raw] = await store.getMany([INDEX]);
    try {
        const ids: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
    } catch {
        return [];
    }
}

/**
 * The list is one row of ids, newest first, like the admin chats' index. Two reports arriving in the same instant could
 * each write it without the other's id, so the list is read again afterwards and the id put back if it went missing.
 */
async function addToIndex(id: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
        const ids = await readIndex();
        if (ids.includes(id)) return;
        const next = [id, ...ids];
        await store.put(INDEX, JSON.stringify(next.slice(0, KEEP_REPORTS)), KEEP_SECONDS);
        // Reports pushed off the end go a second later, so the store keeps no more than the list shows.
        await Promise.all(next.slice(KEEP_REPORTS).map((old) => store.put(row(old), '', 1)));
    }
}

/** Keeps a checked report. `address` is the hashed address; only its first few characters are kept with the report. */
export async function saveFyxReport(input: ReportInput, address: string, now = Date.now()): Promise<FyxReport> {
    const report: FyxReport = {
        id: randomUUID(),
        at: new Date(now).toISOString(),
        question: input.question,
        answer: input.answer,
        reason: input.reason,
        note: input.note,
        version: input.version,
        who: address.slice(0, WHO_LENGTH),
    };
    await store.put(row(report.id), JSON.stringify(report), KEEP_SECONDS);
    await addToIndex(report.id);
    return report;
}

/** The kept reports, newest first, for the admin's Testing page. */
export async function listFyxReports(): Promise<FyxReport[]> {
    const ids = await readIndex();
    if (!ids.length) return [];
    const reports: FyxReport[] = [];
    for (const raw of await store.getMany(ids.map(row))) {
        if (!raw) continue;
        try {
            const report = JSON.parse(raw) as FyxReport;
            if (typeof report.id === 'string' && typeof report.at === 'string') reports.push(report);
        } catch {
            // One unreadable report must not hide the rest.
        }
    }
    // ISO times in UTC sort as text.
    return reports.sort((a, b) => b.at.localeCompare(a.at));
}
