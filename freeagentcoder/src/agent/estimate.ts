import { documentIsTheThing } from './playbooks';
import { MANY_ASKED, asAskedNow, askedItems, frontEndOnly } from './ruledOut';

/**
 * How long a task will take, said when it starts, so the person can plan
 * around it ("about 10 to 20 minutes") instead of watching. From their own
 * finished tasks of the same kind once there are three, otherwise typical
 * times. Quick answers get no estimate.
 */

export interface PastTask {
    kind: string;
    /** From the request to done, over every Continue in between. */
    ms: number;
    at: number;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Typical minutes, low and high, for each kind of task that takes long enough to say. */
const TYPICAL: Record<string, [number, number]> = {
    'build-fullstack': [10, 20],
    // A long brief (the owner's jewellery desk, about 4,900 characters): 14 to 18 minutes measured on 15 and 21 Nov.
    'build-large': [12, 25],
    build: [5, 12],
    fix: [3, 10],
    correction: [3, 8],
    design: [4, 10],
    change: [3, 8],
    refactor: [4, 10],
    setup: [2, 6],
    documents: [3, 6],
    test: [2, 6],
    data: [3, 8],
    run: [1, 3],
};

const FULL_STACK = /\bfull[\s-]?stack\b|\bmern\b|\bbackend\b|\bdatabase\b|\b(?:sign[\s-]?(?:in|up)|log[\s-]?in|auth\w*|accounts?)\b|\bapi\b/i;

/** A brief this long describes a whole app: its build takes longer than a one-line request's. */
const LONG_BRIEF = 1_500;

/**
 * The kind an estimate is kept under: a full-stack build takes longer than a page, and a long brief longer than a
 * short request. Read from what is asked now (21 Nov: the owner's front-end brief, "no backend, no database", counted
 * as full stack, and as "documents" because it mentions a PDF, so it said "about 2 to 10 minutes" for an 18-minute build).
 */
export function estimateKind(kind: string, prompt: string): string {
    const asked = asAskedNow(prompt);
    // An app with a PDF or an invoice in it is a build, not a document (the same test that picks its playbook).
    const build = kind === 'build' || ((kind === 'documents' || kind === 'document') && !documentIsTheThing(prompt));
    // A change to an existing app that asks for many features is as big as a build from a long brief: a tester's
    // upgrade with about thirty asks (22 Nov) was told "2 to 8 minutes" and took over an hour.
    if ((build || /^(?:change|design|refactor|fix|correction)$/.test(kind)) && askedItems(prompt) >= MANY_ASKED && !(FULL_STACK.test(asked) && !frontEndOnly(prompt))) {
        return 'build-large';
    }
    if (!build) {
        return kind;
    }
    if (FULL_STACK.test(asked) && !frontEndOnly(prompt)) {
        return 'build-fullstack';
    }
    return prompt.trim().length > LONG_BRIEF ? 'build-large' : 'build';
}

/**
 * The most minutes an estimate says: 25 for a full-stack build, 15 for anything else. Past tasks that ran long (a
 * build over three Continues) made "about 30 to 60 minutes", and a number like that reads as a reason to give up
 * before it starts; the webview's line under the status keeps to the same limits.
 */
const MOST = 15;
const MOST_FULL_STACK = 25;

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]!;

/** Minutes, low and high, and where the figure comes from; undefined when the task is quick or of a kind with no figure. */
export function estimate(kind: string, past: PastTask[], now: number): { low: number; high: number; basis: 'yours' | 'typical'; count?: number; real?: number } | undefined {
    const mine = past.filter((t) => t.kind === kind && now - t.at < 60 * DAY).map((t) => t.ms / MINUTE).sort((a, b) => a - b);
    if (mine.length >= 3) {
        const most = kind === 'build-fullstack' || kind === 'build-large' ? MOST_FULL_STACK : MOST;
        const real = Math.max(2, Math.round(quantile(mine, 0.8)));
        const high = Math.min(most, real);
        const low = Math.min(Math.max(1, Math.round(quantile(mine, 0.25))), high - Math.max(1, Math.round(high / 4)));
        // What is said is capped; the agent's own time check keeps the real figure (taskBudgetMinutes).
        return high < 3 ? undefined : { low: Math.max(1, low), high, basis: 'yours', count: mine.length, ...(real > high ? { real } : {}) };
    }
    const typical = TYPICAL[kind];
    return typical && typical[1] >= 3 ? { low: typical[0], high: typical[1], basis: 'typical' } : undefined;
}

const LABELS: Record<string, string> = {
    'build-fullstack': 'full-stack builds',
    'build-large': 'builds from a long brief',
    build: 'builds',
    fix: 'fixes',
    correction: 'corrections',
    design: 'design changes',
    change: 'changes',
    refactor: 'refactors',
    setup: 'setups',
    documents: 'documents',
    test: 'test runs',
    data: 'data tasks',
    run: 'runs',
};

/** The note at the top of the task, or undefined when there is nothing worth saying. */
export function estimateNote(kind: string, past: PastTask[], now: number, notifying: boolean): string | undefined {
    const e = estimate(kind, past, now);
    if (!e) {
        return undefined;
    }
    const basis = e.basis === 'yours' ? `based on your last ${e.count} ${LABELS[kind] ?? 'tasks like this'}` : `typical for ${LABELS[kind] ?? 'a task like this'}`;
    return `Estimate: about ${e.low} to ${e.high} minutes (${basis}).${notifying ? ' You can work in another window: FreeAgentCoder notifies you if it needs you and when it is done.' : ''}`;
}

/** Keeps the last 100 finished tasks. */
export function rememberTask(past: PastTask[], task: PastTask): PastTask[] {
    return [...past, task].slice(-100);
}
