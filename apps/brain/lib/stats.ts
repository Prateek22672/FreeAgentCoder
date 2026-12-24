import 'server-only';
import { adminDay } from './adminClock';
import { kvConfigured, store } from './kv';
import { recordQuality } from './score';

/**
 * The anonymous counts the extension sends, and what the admin page reads back.
 *
 * Reports are validated field by field and anything unexpected is dropped, so
 * an odd or hostile body can only ever become a few numbers. Nothing here can
 * identify a person or a project: a random install id, provider names, version
 * strings and counts.
 */

const DAY_TTL = 90 * 24 * 60 * 60;
const INSTALL_TTL = 60 * 24 * 60 * 60;
/** One report per install per hour is plenty; the extension sends every twelve. */
export const REPORT_EVERY_SECONDS = 55 * 60;
const MAX_INSTALLS_READ = 2_000;

const ID = /^[a-f0-9-]{8,64}$/i;
const SLUG = /^[a-z0-9]+(?:[-:.][a-z0-9]+)*$/;
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9a-z.-]+)?$/i;

export interface Report {
    install: string;
    /** This version sends its install id with free-trial requests while it shares counts, so the two can be joined. */
    trialLink: boolean;
    extension: string;
    editor: string;
    platform: string;
    days: number;
    keys: { count: number; providers: string[] };
    counters: {
        tasks: number;
        tasksDone: number;
        tasksStopped: number;
        tasksFailed: number;
        failures: Record<string, number>;
        readLocally: number;
        readByModel: number;
        bySpecialist: Record<string, { tasks: number; failed: number }>;
        quality: { corrected: number; codeTasks: number; verified: number; requests: number; tokens: number };
        learning: { lessons: number; shortcuts: number; fyxTasks: number; shortcutRuns: number; tokensSaved: number };
        /** From 0.7.1 (the quality plan, 7 Dec 2026): tasks by kind of request, and how they ended. */
        byKind: Record<string, { tasks: number; done: number; failed: number }>;
        /** From 0.7.1: a new install's very first task, sent once. */
        firstTask?: { kind: string; outcome: 'done' | 'stopped' | 'failed'; cause?: string; requests: number; tokens: number };
        /** From 0.7.1: tasks by the tokens they used. */
        tokenBands: Record<string, number>;
    };
}

/** Tokens a task used, in the bands the extension counts (telemetry/payload.ts tokenBand), smallest first. */
export const TOKEN_BANDS = ['under-100k', '100k-300k', '300k-600k', '600k-1m', 'over-1m'] as const;
const KIND_SLUG = /^[a-z]{2,20}(?::[a-z0-9-]{1,30})?$/;

function kindCounts(raw: unknown): Record<string, { tasks: number; done: number; failed: number }> {
    const out: Record<string, { tasks: number; done: number; failed: number }> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [kind, value] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
        if (!KIND_SLUG.test(kind) || !value || typeof value !== 'object') continue;
        const row = value as Record<string, unknown>;
        const tasks = count(row.tasks, 10_000);
        out[kind] = { tasks, done: Math.min(count(row.done, 10_000), tasks), failed: Math.min(count(row.failed, 10_000), tasks) };
    }
    return out;
}

function firstTaskOf(raw: unknown): Report['counters']['firstTask'] {
    if (!raw || typeof raw !== 'object') return undefined;
    const f = raw as Record<string, unknown>;
    const kind = typeof f.kind === 'string' && KIND_SLUG.test(f.kind) ? f.kind : undefined;
    const outcome = f.outcome === 'done' || f.outcome === 'stopped' || f.outcome === 'failed' ? f.outcome : undefined;
    if (!kind || !outcome) return undefined;
    const cause = text(f.cause, SLUG, 40);
    return { kind, outcome, ...(cause && outcome !== 'done' ? { cause } : {}), requests: count(f.requests, 10_000), tokens: count(f.tokens, 100_000_000) };
}

function bandCounts(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const band of TOKEN_BANDS) {
        const times = count((raw as Record<string, unknown>)[band], 10_000);
        if (times) out[band] = times;
    }
    return out;
}

function count(value: unknown, max = 100_000): number {
    const number = Math.round(Number(value));
    return Number.isFinite(number) && number > 0 ? Math.min(number, max) : 0;
}

function text(value: unknown, pattern: RegExp, max = 40): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim().slice(0, max);
    return pattern.test(trimmed) ? trimmed : undefined;
}

/** Returns the report only if every field is the shape it should be. */
export function parseReport(body: unknown): Report | undefined {
    if (!body || typeof body !== 'object') return undefined;
    const raw = body as Record<string, unknown>;
    const install = text(raw.install, ID, 64);
    if (!install || Number(raw.v) !== 1) return undefined;

    const keys = (raw.keys ?? {}) as Record<string, unknown>;
    const counters = (raw.counters ?? {}) as Record<string, unknown>;
    const failuresRaw = (counters.failures ?? {}) as Record<string, unknown>;
    const failures: Record<string, number> = {};
    for (const [cause, times] of Object.entries(failuresRaw).slice(0, 20)) {
        const slug = text(cause, SLUG, 40);
        if (slug) failures[slug] = count(times, 10_000);
    }

    return {
        install,
        trialLink: Number(raw.trialLink) === 1,
        extension: text(raw.extension, VERSION, 20) ?? 'unknown',
        editor: text(raw.editor, VERSION, 20) ?? 'unknown',
        platform: text(raw.platform, /^[a-z0-9]{3,12}$/i, 12) ?? 'unknown',
        days: Math.min(count(raw.days, 400) || 1, 400),
        keys: {
            count: count(keys.count, 100),
            providers: (Array.isArray(keys.providers) ? keys.providers : [])
                .slice(0, 12)
                .map((provider) => text(provider, SLUG, 20))
                .filter((provider): provider is string => !!provider),
        },
        counters: {
            tasks: count(counters.tasks),
            tasksDone: count(counters.tasksDone),
            tasksStopped: count(counters.tasksStopped),
            tasksFailed: count(counters.tasksFailed),
            failures,
            readLocally: count(counters.readLocally),
            readByModel: count(counters.readByModel),
            bySpecialist: specialistCounts(counters.bySpecialist),
            quality: qualityCounts(counters.quality),
            learning: learningCounts(counters.learning),
            byKind: kindCounts(counters.byKind),
            firstTask: firstTaskOf(counters.firstTask),
            tokenBands: bandCounts(counters.tokenBands),
        },
    };
}

/** Sent from extension 0.5.2; older reports have none, which reads as zero. */
function learningCounts(raw: unknown): Report['counters']['learning'] {
    const l = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
        lessons: count(l.lessons, 1_000),
        shortcuts: count(l.shortcuts, 1_000),
        fyxTasks: count(l.fyxTasks, 10_000),
        shortcutRuns: count(l.shortcutRuns, 10_000),
        tokensSaved: count(l.tokensSaved, 100_000_000),
    };
}

function qualityCounts(raw: unknown): { corrected: number; codeTasks: number; verified: number; requests: number; tokens: number } {
    const q = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
        corrected: count(q.corrected, 10_000),
        codeTasks: count(q.codeTasks, 10_000),
        verified: count(q.verified, 10_000),
        requests: count(q.requests, 1_000_000),
        tokens: count(q.tokens, 1_000_000_000),
    };
}

function specialistCounts(raw: unknown): Record<string, { tasks: number; failed: number }> {
    const out: Record<string, { tasks: number; failed: number }> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [id, value] of Object.entries(raw as Record<string, unknown>).slice(0, 12)) {
        if (!/^[a-z]{2,20}$/.test(id) || !value || typeof value !== 'object') continue;
        const row = value as Record<string, unknown>;
        out[id] = { tasks: count(row.tasks, 10_000), failed: count(row.failed, 10_000) };
    }
    return out;
}

function today(offset = 0): string {
    const date = new Date(Date.now() - offset * 86_400_000);
    return date.toISOString().slice(0, 10);
}

/**
 * For the admin's one count of people (lib/people.ts), on India-time days (lib/adminClock.ts): installs that ran a
 * task on their own keys that day; of those, the new ones and those that cannot be joined to the trial; and the day's
 * tasks from every install that shares counts.
 */
export const OWN_USERS = (istDay: string) => `pb:people:own:${istDay}`;
export const OWN_NEW = (istDay: string) => `pb:people:ownnew:${istDay}`;
export const OWN_OLD = (istDay: string) => `pb:people:ownold:${istDay}`;
export const PEOPLE_TASKS = (istDay: string) => `pb:people:tasks:${istDay}`;

/**
 * An own-key person for the admin's people counts (lib/people.ts): ran at least one task and has at least one key of
 * their own. New when this install never reported before (no snapshot in the last 60 days) and never ran on its own
 * keys before.
 */
async function recordPeopleDay(report: Report, istDay: string): Promise<void> {
    const { counters } = report;
    if (!counters.tasks) return;
    await store.addCounts(PEOPLE_TASKS(istDay), { tasks: counters.tasks, done: counters.tasksDone, failed: counters.tasksFailed }, DAY_TTL);
    if (!report.keys.count) return;
    const [snapshot] = await store.getMany([`pb:install:${report.install}`]);
    const firstOwn = await store.firstIn(`pb:ownseen:${report.install}`, 10 * 365 * 24 * 60 * 60);
    await Promise.all([
        store.addMember(OWN_USERS(istDay), report.install, DAY_TTL),
        report.trialLink ? Promise.resolve() : store.addMember(OWN_OLD(istDay), report.install, DAY_TTL),
        firstOwn && !snapshot ? store.addMember(OWN_NEW(istDay), report.install, DAY_TTL) : Promise.resolve(),
    ]);
}

export async function recordReport(report: Report): Promise<void> {
    const day = today();
    const { counters } = report;
    // Before the snapshot below is written: whether this install was seen before decides if it is new.
    await recordPeopleDay(report, adminDay()).catch(() => undefined);
    await Promise.all([
        store.addCounts(
            `pb:day:${day}`,
            {
                reports: 1,
                tasks: counters.tasks,
                done: counters.tasksDone,
                stopped: counters.tasksStopped,
                failed: counters.tasksFailed,
                readLocally: counters.readLocally,
                readByModel: counters.readByModel,
                learnLessons: counters.learning.lessons,
                learnShortcuts: counters.learning.shortcuts,
                fyxTasks: counters.learning.fyxTasks,
                shortcutRuns: counters.learning.shortcutRuns,
                fyxTokensSaved: counters.learning.tokensSaved,
            },
            DAY_TTL,
        ),
        Object.keys(counters.failures).length ? store.addCounts(`pb:fail:${day}`, counters.failures, DAY_TTL) : Promise.resolve(),
        Object.keys(counters.bySpecialist).length
            ? store.addCounts(
                  `pb:spec:${day}`,
                  Object.fromEntries(Object.entries(counters.bySpecialist).flatMap(([id, row]) => [[`${id}:tasks`, row.tasks], [`${id}:failed`, row.failed]])),
                  DAY_TTL,
              )
            : Promise.resolve(),
        Object.keys(counters.byKind).length
            ? store.addCounts(
                  `pb:kind:${day}`,
                  Object.fromEntries(Object.entries(counters.byKind).flatMap(([kind, row]) => [[`${kind}:tasks`, row.tasks], [`${kind}:done`, row.done], [`${kind}:failed`, row.failed]])),
                  DAY_TTL,
              )
            : Promise.resolve(),
        Object.keys(counters.tokenBands).length ? store.addCounts(`pb:bands:${day}`, counters.tokenBands, DAY_TTL) : Promise.resolve(),
        counters.firstTask
            ? store.addCounts(
                  `pb:first:${day}`,
                  {
                      tasks: 1,
                      [counters.firstTask.outcome]: 1,
                      [`kind:${counters.firstTask.kind}`]: 1,
                      ...(counters.firstTask.outcome === 'done' ? { [`donekind:${counters.firstTask.kind}`]: 1 } : {}),
                      ...(counters.firstTask.cause ? { [`cause:${counters.firstTask.cause}`]: 1 } : {}),
                      requests: counters.firstTask.requests,
                      tokens: counters.firstTask.tokens,
                  },
                  DAY_TTL,
              )
            : Promise.resolve(),
        store.addMember(`pb:active:${day}`, report.install, DAY_TTL),
        report.counters.tasks ? store.addMember(`pb:used:${day}`, report.install, DAY_TTL) : Promise.resolve(),
        report.counters.tasks
            ? recordQuality(report.install, {
                  tasks: counters.tasks,
                  done: counters.tasksDone,
                  failed: counters.tasksFailed,
                  ...counters.quality,
                  // A done task can never have more corrections than tasks.
                  corrected: Math.min(counters.quality.corrected, counters.tasks),
                  verified: Math.min(counters.quality.verified, counters.quality.codeTasks),
              })
            : Promise.resolve(),
        store.addMember('pb:installs', report.install, INSTALL_TTL),
        store.put(
            `pb:install:${report.install}`,
            JSON.stringify({
                extension: report.extension,
                editor: report.editor,
                platform: report.platform,
                keys: report.keys.count,
                providers: report.keys.providers,
                days: report.days,
                seen: Date.now(),
            }),
            INSTALL_TTL,
        ),
    ]);
}

export interface Snapshot {
    extension: string;
    editor: string;
    platform: string;
    keys: number;
    providers: string[];
    days: number;
    seen: number;
}

export interface Stats {
    /**
     * Installs that sent a report in the last 1, 7 and 30 days, each counted once however many days, windows or reports
     * it had. `lastWeek` is the 7 days before this week. Only installs that said yes to sharing counts.
     */
    active: { today: number; week: number; lastWeek: number; month: number };
    /** The same, for those that ran at least one task: opening VS Code is not using it. */
    used: { today: number; week: number; month: number };
    totals: Record<string, number>;
    daily: { day: string; tasks: number; done: number; failed: number; reports: number; people: number }[];
    failures: { cause: string; times: number }[];
    keyHistogram: { keys: number; installs: number }[];
    providers: { provider: string; installs: number }[];
    /** What the installs seen this week are on. The ones not seen since an old version are people who stopped, not an old version in use. */
    versions: { version: string; installs: number }[];
    platforms: { platform: string; installs: number }[];
    reportingInstalls: number;
    /** Tasks and failures by specialist over the period. */
    bySpecialist: Record<string, { tasks: number; failed: number }>;
    /** From 0.7.1: what people ask, by kind, and how it ended, most asked first. */
    byKind: { kind: string; tasks: number; done: number; failed: number }[];
    /** From 0.7.1: new installs' first tasks, how they ended and why the ones that failed stopped. */
    firstTasks: { tasks: number; done: number; stopped: number; failed: number; requests: number; tokens: number; causes: { cause: string; times: number }[]; kinds: { kind: string; tasks: number; done: number }[] };
    /** From 0.7.1: tasks by the tokens they used, smallest band first. */
    tokenBands: { band: string; tasks: number }[];
    durable: boolean;
}

/** The first-task counts of a period, summed day by day (`pb:first`), read into one summary. */
export function firstTaskSummary(totals: Record<string, number>): Stats['firstTasks'] {
    const causes: { cause: string; times: number }[] = [];
    const kinds = new Map<string, { tasks: number; done: number }>();
    for (const [field, value] of Object.entries(totals)) {
        if (field.startsWith('cause:')) causes.push({ cause: field.slice(6), times: value });
        else if (field.startsWith('kind:')) (kinds.get(field.slice(5)) ?? kinds.set(field.slice(5), { tasks: 0, done: 0 }).get(field.slice(5))!).tasks += value;
        else if (field.startsWith('donekind:')) (kinds.get(field.slice(9)) ?? kinds.set(field.slice(9), { tasks: 0, done: 0 }).get(field.slice(9))!).done += value;
    }
    return {
        tasks: totals.tasks ?? 0,
        done: totals.done ?? 0,
        stopped: totals.stopped ?? 0,
        failed: totals.failed ?? 0,
        requests: totals.requests ?? 0,
        tokens: totals.tokens ?? 0,
        causes: causes.sort((a, b) => b.times - a.times),
        kinds: [...kinds].map(([kind, row]) => ({ kind, ...row })).sort((a, b) => b.tasks - a.tasks),
    };
}

/** The kind counts of a period (`pb:kind`, fields "build:tasks"…), most asked first. */
export function kindRows(totals: Record<string, number>): Stats['byKind'] {
    const rows = new Map<string, { tasks: number; done: number; failed: number }>();
    for (const [field, value] of Object.entries(totals)) {
        const at = field.lastIndexOf(':');
        const kind = field.slice(0, at);
        const part = field.slice(at + 1);
        if (at <= 0 || (part !== 'tasks' && part !== 'done' && part !== 'failed')) continue;
        (rows.get(kind) ?? rows.set(kind, { tasks: 0, done: 0, failed: 0 }).get(kind)!)[part] += value;
    }
    return [...rows].map(([kind, row]) => ({ kind, ...row })).sort((a, b) => b.tasks - a.tasks);
}

async function sumDays(prefix: string, days: number): Promise<Record<string, number>> {
    const parts = await Promise.all(Array.from({ length: days }, (_, i) => store.counts(`${prefix}:${today(i)}`)));
    const total: Record<string, number> = {};
    for (const part of parts) {
        for (const [field, value] of Object.entries(part)) total[field] = (total[field] ?? 0) + value;
    }
    return total;
}

/** Everyone in these daily lists, each once. The busiest single day used to be shown here, which said 48 "this week" with far more than that. */
async function peopleOver(prefix: string, days: number, from = 0): Promise<number> {
    const lists = await Promise.all(Array.from({ length: days }, (_, i) => store.members(`${prefix}:${today(from + i)}`, MAX_INSTALLS_READ)));
    return new Set(lists.flat()).size;
}

export async function readStats(days = 30): Promise<Stats> {
    const [kindTotals, firstTotals, bandTotals] = await Promise.all([sumDays('pb:kind', days), sumDays('pb:first', days), sumDays('pb:bands', days)]);
    const [specTotals, totals, failureTotals, dailyRaw, activeToday, week, lastWeek, month, usedToday, usedWeek, usedMonth, ids] = await Promise.all([
        sumDays('pb:spec', days),
        sumDays('pb:day', days),
        sumDays('pb:fail', days),
        Promise.all(
            Array.from({ length: 14 }, async (_, i) => {
                const day = today(13 - i);
                const [counts, people] = await Promise.all([store.counts(`pb:day:${day}`), store.memberCount(`pb:active:${day}`)]);
                return { day, tasks: counts.tasks ?? 0, done: counts.done ?? 0, failed: counts.failed ?? 0, reports: counts.reports ?? 0, people };
            }),
        ),
        store.memberCount(`pb:active:${today()}`),
        peopleOver('pb:active', 7),
        peopleOver('pb:active', 7, 7),
        peopleOver('pb:active', 30),
        store.memberCount(`pb:used:${today()}`),
        peopleOver('pb:used', 7),
        peopleOver('pb:used', 30),
        store.members('pb:installs', MAX_INSTALLS_READ),
    ]);

    const raw = await store.getMany(ids.map((id) => `pb:install:${id}`));
    const snapshots = raw
        .map((entry) => {
            try {
                return entry ? (JSON.parse(entry) as Snapshot) : undefined;
            } catch {
                return undefined;
            }
        })
        .filter((entry): entry is Snapshot => !!entry);

    const tally = (values: string[]): Map<string, number> => {
        const map = new Map<string, number>();
        for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
        return map;
    };
    const sorted = (map: Map<string, number>) => [...map].sort((a, b) => b[1] - a[1]);

    const keyCounts = new Map<number, number>();
    for (const snapshot of snapshots) keyCounts.set(snapshot.keys, (keyCounts.get(snapshot.keys) ?? 0) + 1);

    return {
        active: { today: activeToday, week, lastWeek, month },
        used: { today: usedToday, week: usedWeek, month: usedMonth },
        totals,
        daily: dailyRaw,
        failures: sorted(new Map(Object.entries(failureTotals)))
            .slice(0, 12)
            .map(([cause, times]) => ({ cause, times })),
        keyHistogram: [...keyCounts].sort((a, b) => a[0] - b[0]).map(([keys, installs]) => ({ keys, installs })),
        providers: sorted(tally(snapshots.flatMap((snapshot) => [...new Set(snapshot.providers)]))).map(([provider, installs]) => ({ provider, installs })),
        versions: sorted(tally(snapshots.filter((snapshot) => Date.now() - snapshot.seen <= 7 * 24 * 60 * 60 * 1000).map((snapshot) => snapshot.extension)))
            .slice(0, 8)
            .map(([version, installs]) => ({ version, installs })),
        platforms: sorted(tally(snapshots.map((snapshot) => snapshot.platform))).map(([platform, installs]) => ({ platform, installs })),
        reportingInstalls: snapshots.length,
        bySpecialist: Object.entries(specTotals).reduce<Record<string, { tasks: number; failed: number }>>((acc, [field, value]) => {
            const [id, kind] = field.split(':');
            if (!id || (kind !== 'tasks' && kind !== 'failed')) return acc;
            (acc[id] ??= { tasks: 0, failed: 0 })[kind] += value;
            return acc;
        }, {}),
        byKind: kindRows(kindTotals),
        firstTasks: firstTaskSummary(firstTotals),
        tokenBands: TOKEN_BANDS.map((band) => ({ band, tasks: bandTotals[band] ?? 0 })),
        durable: kvConfigured,
    };
}
