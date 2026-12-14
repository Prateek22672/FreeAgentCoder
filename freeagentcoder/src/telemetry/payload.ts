/**
 * What an anonymous report contains, built as plain data so it can be shown to
 * the user in full and checked by tests.
 *
 * The rule this file exists to enforce: counts only. No code, no prompts, no
 * file or project names, no keys, no machine identifiers. Provider names are
 * kept because "most people only have a Gemini key" is the whole point of
 * asking; which key, and its value, never leave the machine.
 */

/** Raised when the shape changes, so old reports can be told apart. */
export const REPORT_VERSION = 1;

export interface Counters {
    /** Tasks started, and how they ended. */
    tasks: number;
    tasksDone: number;
    tasksStopped: number;
    tasksFailed: number;
    /** Why tasks failed, by cause: "gemini:daily-limit", "network", "no-keys". */
    failures: Record<string, number>;
    /** Images read on this computer, and images sent to a vision model. */
    readLocally: number;
    readByModel: number;
    /** Tasks and failures by specialist ("fix", "build"…), to see which kind of work struggles. */
    bySpecialist: Record<string, { tasks: number; failed: number }>;
    /**
     * For the quality score, as plain counts: tasks the user then corrected,
     * tasks that changed code, those whose change was followed by a passing
     * command, and the model requests and tokens the tasks used.
     */
    quality: { corrected: number; codeTasks: number; verified: number; requests: number; tokens: number };
    /**
     * Whether learning pays off, as counts: lessons and Fyx shortcuts learned,
     * chores Fyx did with no model (and how many were learned shortcuts), and
     * the tokens those saved. Never what was learned.
     */
    learning: { lessons: number; shortcuts: number; fyxTasks: number; shortcutRuns: number; tokensSaved: number };
    /**
     * Tasks by kind of request ("build", "fix", "question", "quick", "change"…), and how they ended: what people really
     * ask, which no count said before (the quality plan, 7 Dec 2026). A kind, never the words.
     */
    byKind?: Record<string, { tasks: number; done: number; failed: number }>;
    /**
     * The first task this install ever ran, sent once: did a new person's first task finish? Only for an install that
     * never counted a task or sent a report before (see Telemetry), so an update does not call someone's hundredth task
     * their first.
     */
    firstTask?: { kind: string; outcome: 'done' | 'stopped' | 'failed'; cause?: string; requests: number; tokens: number };
    /** Tasks by the tokens they used, to see the spread and not only the total. */
    tokenBands?: Partial<Record<TokenBand, number>>;
}

export type TokenBand = 'under-100k' | '100k-300k' | '300k-600k' | '600k-1m' | 'over-1m';

export function tokenBand(tokens: number): TokenBand {
    return tokens < 100_000 ? 'under-100k' : tokens < 300_000 ? '100k-300k' : tokens < 600_000 ? '300k-600k' : tokens < 1_000_000 ? '600k-1m' : 'over-1m';
}

/**
 * What a failed task is counted under. The agent's own stop names it (the same error again, a repeated call…); a
 * provider stop is named by the provider error that ended it ("gemini:daily-limit"), which only the controller knows.
 * "unknown" is left only for a stop nothing named.
 */
export function failureCause(reason: string, agentCause: string | undefined, lastProviderFailure: string | undefined): string {
    if (reason === 'max_steps') {
        return 'max-steps';
    }
    if (agentCause && !agentCause.startsWith('provider')) {
        return agentCause;
    }
    return lastProviderFailure ?? agentCause ?? 'unknown';
}

/** Counts a finished task's kind and its token band, and keeps it as the first task when `first` says it is. */
export function addTaskShape(
    counters: Counters,
    task: { kind?: string; outcome: 'done' | 'stopped' | 'failed'; cause?: string; requests: number; tokens: number; first?: boolean },
): void {
    const isFirst = task.first === true;
    const kind = task.kind && /^[a-z]{2,20}(?::[a-z0-9-]{1,30})?$/.test(task.kind) ? task.kind : 'other';
    const row = ((counters.byKind ??= {})[kind] ??= { tasks: 0, done: 0, failed: 0 });
    if (row.tasks === 0 && Object.keys(counters.byKind).length > MAX_KINDS) {
        delete counters.byKind[kind];
    } else {
        row.tasks += 1;
        row.done += task.outcome === 'done' ? 1 : 0;
        row.failed += task.outcome === 'failed' ? 1 : 0;
    }
    const tokens = Math.max(0, Math.round(task.tokens));
    const band = tokenBand(tokens);
    (counters.tokenBands ??= {})[band] = (counters.tokenBands[band] ?? 0) + 1;
    if (isFirst && !counters.firstTask) {
        const cause = task.outcome !== 'done' && task.cause && KIND.test(task.cause) ? task.cause.slice(0, 40) : undefined;
        counters.firstTask = { kind, outcome: task.outcome, ...(cause ? { cause } : {}), requests: Math.max(0, Math.round(task.requests)), tokens };
    }
}

const MAX_KINDS = 20;

/**
 * Fyx on the desktop, as counts: whether FreeAgentCoder offered it and the person took it, then whether it runs and
 * is used. Read from the file Fyx keeps on the computer (~/.freeagentcoder/fyx-usage.json); Fyx itself sends nothing.
 * No words, no to-dos, no window titles: days and counts.
 */
export interface FyxReport {
    offered: boolean;
    /** Opened Fyx's card: from the "New" on the new-chat page, or the icon. */
    opened: boolean;
    clicked: boolean;
    /** Fyx is on this computer. */
    installed: boolean;
    version: string;
    /** Days since Fyx first ran. */
    days: number;
    /** Days in the last seven it was running, and days it was used (asked, shown, tapped). */
    ranDays7: number;
    usedDays7: number;
    /** Days since it last ran: 0 today. */
    lastSeenDays: number;
    /** The widget kept on the desktop. */
    widget: boolean;
    /** The floating button kept on, and how often its menu was opened. */
    float: boolean;
    floatOpens: number;
    /** All-time counts on this computer. */
    asks: number;
    voice: number;
    showIt: number;
    doIt: number;
    /** The agent's card while the person was in another app: shown, used (an answer, Stop, See it…), closed unused. */
    cardShown: number;
    cardUsed: number;
    cardClosed: number;
}

export interface Report {
    v: number;
    /** Random, made on this install. Not the machine id, not an account. */
    install: string;
    extension: string;
    editor: string;
    platform: string;
    /** Days the install has been counting for, so a report can be weighted. */
    days: number;
    keys: {
        count: number;
        /** Provider names only, sorted, each one once. */
        providers: string[];
    };
    counters: Counters;
    /** 1: this version sends the install id above with its free-trial requests while counts are shared, so one person is counted once. */
    trialLink: 1;
    /** Only when Fyx was offered here or has run here. */
    fyx?: FyxReport;
}

export function emptyCounters(): Counters {
    return { tasks: 0, tasksDone: 0, tasksStopped: 0, tasksFailed: 0, failures: {}, readLocally: 0, readByModel: 0, bySpecialist: {}, quality: { corrected: 0, codeTasks: 0, verified: 0, requests: 0, tokens: 0 }, learning: emptyLearning() };
}

export function emptyLearning(): Counters['learning'] {
    return { lessons: 0, shortcuts: 0, fyxTasks: 0, shortcutRuns: 0, tokensSaved: 0 };
}

const MAX_FAILURE_KINDS = 20;
/** A cause is a short slug; anything else is dropped rather than sent. */
const KIND = /^[a-z0-9]+(?:[-:][a-z0-9]+)*$/;

export function addFailure(counters: Counters, kind: string): void {
    const slug = kind.trim().toLowerCase().slice(0, 40);
    if (!KIND.test(slug) || (Object.keys(counters.failures).length >= MAX_FAILURE_KINDS && !(slug in counters.failures))) {
        return;
    }
    counters.failures[slug] = (counters.failures[slug] ?? 0) + 1;
}

export function addSpecialistOutcome(counters: Counters, specialist: string, failed: boolean): void {
    if (!/^[a-z]{2,20}$/.test(specialist)) {
        return;
    }
    const row = (counters.bySpecialist[specialist] ??= { tasks: 0, failed: 0 });
    row.tasks += 1;
    if (failed) {
        row.failed += 1;
    }
}

export interface ReportInput {
    install: string;
    extension: string;
    editor: string;
    platform: string;
    since: number;
    now: number;
    providers: string[];
    keyCount: number;
    counters: Counters;
    fyx?: FyxReport;
}

/** A local date, as Fyx writes it: 2026-11-01. */
export function localDay(ms: number): string {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const whole = (value: unknown, max: number) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

/**
 * Fyx's usage file, held to counts: anything else in it is dropped. Undefined when there is nothing to say (never
 * offered, never run).
 */
export function fyxReport(raw: unknown, offer: { offered: boolean; clicked: boolean; opened?: boolean }, now: number): FyxReport | undefined {
    const u = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : undefined;
    if (!u && !offer.offered && !offer.clicked && !offer.opened) {
        return undefined;
    }
    const week = new Set(Array.from({ length: 7 }, (_, i) => localDay(now - i * 86_400_000)));
    const daysIn = (list: unknown) => new Set((Array.isArray(list) ? list : []).filter((d): d is string => typeof d === 'string' && week.has(d))).size;
    const since = whole(u?.since, now);
    const seen = whole(u?.seen, now);
    return {
        offered: offer.offered,
        opened: offer.opened === true,
        clicked: offer.clicked,
        installed: !!u,
        version: typeof u?.version === 'string' && /^\d+\.\d+\.\d+$/.test(u.version) ? u.version : '',
        days: since ? Math.min(400, Math.floor((now - since) / 86_400_000)) : 0,
        ranDays7: daysIn(u?.ran),
        usedDays7: daysIn(u?.used),
        lastSeenDays: seen ? Math.min(400, Math.floor((now - seen) / 86_400_000)) : 400,
        widget: u?.widget === true,
        float: u?.float === true,
        floatOpens: whole(u?.floatOpens, 100_000),
        asks: whole(u?.asks, 100_000),
        voice: whole(u?.voice, 100_000),
        showIt: whole(u?.showIt, 100_000),
        doIt: whole(u?.doIt, 100_000),
        cardShown: whole(u?.agentShown, 100_000),
        cardUsed: whole(u?.agentUsed, 100_000),
        cardClosed: whole(u?.agentClosed, 100_000),
    };
}

export function buildReport(input: ReportInput): Report {
    return {
        v: REPORT_VERSION,
        install: input.install,
        extension: input.extension,
        editor: input.editor,
        platform: input.platform,
        days: Math.max(1, Math.round((input.now - input.since) / 86_400_000)),
        keys: {
            count: Math.max(0, Math.round(input.keyCount)),
            providers: [...new Set(input.providers.map((p) => p.toLowerCase()))].filter((p) => KIND.test(p)).sort(),
        },
        counters: input.counters,
        trialLink: 1,
        ...(input.fyx ? { fyx: input.fyx } : {}),
    };
}

/** The report as the user is shown it, before deciding whether to send any. */
export function describeReport(report: Report): string {
    return JSON.stringify(report, null, 2);
}
