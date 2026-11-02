import 'server-only';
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

/**
 * Fyx on the desktop, as the extension reports it (from 0.6.8): offered and taken in FreeAgentCoder, then whether it
 * runs and is used. Days and counts only.
 */
export interface FyxState {
    offered: boolean;
    clicked: boolean;
    installed: boolean;
    version: string;
    days: number;
    ranDays7: number;
    usedDays7: number;
    lastSeenDays: number;
    opened: boolean;
    widget: boolean;
    float: boolean;
    floatOpens: number;
    asks: number;
    voice: number;
    showIt: number;
    doIt: number;
    cardShown: number;
    cardUsed: number;
    cardClosed: number;
}

export interface Report {
    install: string;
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
    };
    fyx?: FyxState;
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
        },
        ...fyxPart(raw.fyx),
    };
}

/** Sent from extension 0.6.8, only where Fyx was offered or has run; anything else in it is dropped. */
function fyxPart(raw: unknown): { fyx?: FyxState } {
    if (!raw || typeof raw !== 'object') return {};
    const f = raw as Record<string, unknown>;
    const seen = Math.round(Number(f.lastSeenDays));
    return {
        fyx: {
            offered: f.offered === true,
            clicked: f.clicked === true,
            installed: f.installed === true,
            opened: f.opened === true,
            version: text(f.version, VERSION, 20) ?? '',
            days: count(f.days, 400),
            ranDays7: count(f.ranDays7, 7),
            usedDays7: count(f.usedDays7, 7),
            lastSeenDays: Number.isFinite(seen) && seen >= 0 ? Math.min(seen, 400) : 400,
            widget: f.widget === true,
            float: f.float === true,
            floatOpens: count(f.floatOpens),
            asks: count(f.asks),
            voice: count(f.voice),
            showIt: count(f.showIt),
            doIt: count(f.doIt),
            cardShown: count(f.cardShown),
            cardUsed: count(f.cardUsed),
            cardClosed: count(f.cardClosed),
        },
    };
}

export interface FyxSummary {
    /** Installs where FreeAgentCoder offered Fyx, where its card was opened, where it was clicked, and where Fyx has run. */
    offered: number;
    opened: number;
    clicked: number;
    installed: number;
    /** Running on some day of the last week, used (asked, shown, tapped) on some day of it, and kept a week or more. */
    running7: number;
    used7: number;
    kept7: number;
    /** Of those running this week, how many keep the widget on the desktop, and the floating button on. */
    widget: number;
    float: number;
    /** How often the floating button's menu was opened. */
    floatOpens: number;
    asks: number;
    voice: number;
    showIt: number;
    doIt: number;
    /** The agent's card while away: shown, used, closed unused (the measure of whether it helps or annoys). */
    cardShown: number;
    cardUsed: number;
    cardClosed: number;
}

/**
 * The Fyx path across installs, from each one's latest report: offered → clicked → installed → running → kept. "Kept"
 * is installed a week or more and still running in the last two days, counted from when the report was sent.
 */
export function fyxSummary(snapshots: { fyx?: FyxState; seen?: number }[], now = Date.now()): FyxSummary {
    const out: FyxSummary = { offered: 0, opened: 0, clicked: 0, installed: 0, running7: 0, used7: 0, kept7: 0, widget: 0, float: 0, floatOpens: 0, asks: 0, voice: 0, showIt: 0, doIt: 0, cardShown: 0, cardUsed: 0, cardClosed: 0 };
    for (const { fyx: f, seen } of snapshots) {
        if (!f) continue;
        out.offered += f.offered ? 1 : 0;
        out.opened += f.opened ? 1 : 0;
        out.clicked += f.clicked ? 1 : 0;
        if (!f.installed) continue;
        out.installed += 1;
        const since = seen ? Math.max(0, Math.floor((now - seen) / 86_400_000)) : 0;
        const running = f.ranDays7 > 0 && f.lastSeenDays + since <= 7;
        out.running7 += running ? 1 : 0;
        out.used7 += f.usedDays7 > 0 && f.lastSeenDays + since <= 7 ? 1 : 0;
        out.kept7 += f.days >= 7 && f.lastSeenDays + since <= 2 ? 1 : 0;
        out.widget += running && f.widget ? 1 : 0;
        out.float += running && f.float ? 1 : 0;
        out.floatOpens += f.floatOpens ?? 0;
        out.asks += f.asks;
        out.voice += f.voice;
        out.showIt += f.showIt;
        out.doIt += f.doIt;
        out.cardShown += f.cardShown ?? 0;
        out.cardUsed += f.cardUsed ?? 0;
        out.cardClosed += f.cardClosed ?? 0;
    }
    return out;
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

export async function recordReport(report: Report): Promise<void> {
    const day = today();
    const { counters } = report;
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
                ...(report.fyx ? { fyx: report.fyx } : {}),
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
    fyx?: FyxState;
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
    /** Fyx on the desktop: offered, taken, kept. */
    fyx: FyxSummary;
    durable: boolean;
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

/**
 * The Marketplace's install count day by day, kept the first time the admin is opened each day, as Microsoft only gives
 * today's figure and a drop could not be seen. Null until a week has been kept.
 */
export async function marketTrend(installs: number): Promise<{ week: number | null }> {
    const [now, before] = await store.getMany([`pb:market:${today()}`, `pb:market:${today(7)}`]);
    if (!now) {
        await store.put(`pb:market:${today()}`, String(installs), DAY_TTL);
    }
    return { week: before ? installs - Number(before) : null };
}

export async function readStats(days = 30): Promise<Stats> {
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
        fyx: fyxSummary(snapshots),
        durable: kvConfigured,
    };
}
