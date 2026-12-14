import type { CheckOutcome } from './grade';
import { ran, type ReleaseReport, type ScenarioReport } from './report';
import { SCENARIOS } from './scenarios';

/**
 * The quality gate (docs/agent-quality-plan.md, the owner's "quality first", 7 Dec 2026): eight fixed tasks that say
 * whether a new person's first task finishes inside the free trial and looks made for them. Traction work waits until
 * it is green on two releases in a row; a release ships only when no gate task got worse.
 *
 * It scores reports the release check already writes, so any earlier run can be scored too:
 *  - only fair runs count: one where a key ran out for the day, the shared trial carried it, or busy and rate-limited
 *    models made it wait or switch more than ten times measures the free keys, not the agent (22 and 28 Nov);
 *  - "works" is stricter than the release check: the look, the page, made-up facts and wiring fail here, where most
 *    scenarios only warn ("not generic", the owner's worry);
 *  - budgets are the gate's own (a build in 30 requests, 450K tokens, 15 minutes, no pause), not each scenario's
 *    looser limit, so one build and one follow-up fix fit in a trial day (40 requests, 600K tokens).
 */

export type GateKind = 'small' | 'build';

export interface GateTask {
    id: string;
    kind: GateKind;
}

/** The front-end app slot takes turns, so the agent is never tuned to one concept (the owner's rule). */
export const FRONT_END_ROTATION = ['pet-salon', 'tuition-fees'];

export const GATE_TASKS: readonly GateTask[] = [
    { id: 'fullstack', kind: 'build' },
    { id: 'desk-upgrade', kind: 'build' },
    { id: 'landing', kind: 'build' },
    { id: 'fix-test', kind: 'small' },
    { id: 'fix-csv-crash', kind: 'small' },
    { id: 'explain-code', kind: 'small' },
    { id: 'edit-doc', kind: 'small' },
];

export interface Budget {
    requests: number;
    tokens: number;
    minutes: number;
    pauses: number;
}

export const BUDGETS: Record<GateKind, Budget> = {
    build: { requests: 30, tokens: 450_000, minutes: 15, pauses: 0 },
    small: { requests: 10, tokens: 120_000, minutes: 5, pauses: 0 },
};

/** Checks that only warn in the release check but fail the gate: what makes an app look generic or broken. */
const STRICT_TYPES = new Set(['page', 'look', 'facts', 'wired']);

export function gateKind(id: string): GateKind | undefined {
    return FRONT_END_ROTATION.includes(id) ? 'build' : GATE_TASKS.find((t) => t.id === id)?.kind;
}

/**
 * The scenarios for one gate run: the fixed tasks and the front-end app that ran least recently (by `lastRun`, the
 * newest start time of each scenario id in earlier reports).
 */
export function gateScenarios(lastRun: Record<string, string | undefined>): string[] {
    const front = [...FRONT_END_ROTATION].sort((a, b) => (lastRun[a] ?? '').localeCompare(lastRun[b] ?? ''))[0]!;
    return [front, ...GATE_TASKS.map((t) => t.id)];
}

export interface Fairness {
    fair: boolean;
    reasons: string[];
    /** Model switches the router announced. */
    switches: number;
    /** Waits on a model's per-minute limit. */
    waits: number;
}

/** Whether a scenario's run measured the agent, read from the notes in its transcript. */
export function fairness(transcript: string): Fairness {
    const notes = transcript.split('\n').filter((line) => line.startsWith('> note:'));
    const count = (pattern: RegExp) => notes.filter((line) => pattern.test(line)).length;
    const keyOut = count(/used today's free requests|out of today's free requests/);
    const trial = count(/switching to trial:/);
    const switches = count(/; switching to /);
    const waits = count(/per-minute limit; waiting/);
    const reasons: string[] = [];
    if (keyOut) {
        reasons.push(`a key ran out of today's requests (${keyOut}×)`);
    }
    if (trial) {
        reasons.push(`the shared free trial carried it (${trial}×)`);
    }
    if (switches + waits > 10) {
        reasons.push(`${switches} switches and ${waits} waits on busy or rate-limited models`);
    }
    return { fair: !reasons.length, reasons, switches, waits };
}

/** The checks the gate counts, each failing when it failed, warning or not; the scenario's own limits are left out. */
export function strictChecks(scenarioId: string, checks: CheckOutcome[]): CheckOutcome[] {
    const graders = SCENARIOS.find((s) => s.id === scenarioId)?.graders ?? [];
    const typeOf = (label: string) => graders.find((g) => g.label === label)?.type;
    return checks.filter((check) => {
        const type = typeOf(check.label);
        if (type === 'limit') {
            return false;
        }
        return !check.warn || (type !== undefined && STRICT_TYPES.has(type));
    });
}

export interface GateRun {
    runId: string;
    version: string;
    report: ScenarioReport;
    fairness: Fairness;
    /** Every counted check passed and nothing errored or ran out of time. */
    works: boolean;
    failed: string[];
    /** What went over the gate's budget. */
    over: string[];
}

export function scoreRun(runId: string, version: string, report: ScenarioReport, transcript: string): GateRun | undefined {
    const kind = gateKind(report.id);
    if (!kind || !ran(report)) {
        return undefined;
    }
    const budget = BUDGETS[kind];
    const failed = strictChecks(report.id, report.checks)
        .filter((c) => !c.passed)
        .map((c) => c.label);
    if (report.error) {
        failed.push(`error: ${report.error}`);
    }
    if (report.timedOut) {
        failed.push('ran out of time');
    }
    const over: string[] = [];
    if (report.requests > budget.requests) {
        over.push(`${report.requests} requests (gate ${budget.requests})`);
    }
    if (report.tokens > budget.tokens) {
        over.push(`${k(report.tokens)} tokens (gate ${k(budget.tokens)})`);
    }
    if (report.minutes > budget.minutes) {
        over.push(`${report.minutes} min (gate ${budget.minutes})`);
    }
    if (report.pauses > budget.pauses) {
        over.push(`${report.pauses} pause${report.pauses === 1 ? '' : 's'} (gate ${budget.pauses})`);
    }
    return { runId, version, report, fairness: fairness(transcript), works: !failed.length, failed, over };
}

export function median(values: number[]): number {
    if (!values.length) {
        return 0;
    }
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid]! : Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 10) / 10;
}

export interface TaskScore {
    id: string;
    kind: GateKind;
    /** Fair runs, then every run (unfair ones are shown, never counted). */
    fair: GateRun[];
    unfair: GateRun[];
    works: number;
    medians: { requests: number; tokens: number; minutes: number; pauses: number; steps: number; switches: number };
    /** Builds: works in 2 of 3 fair runs (more than half); small tasks: every fair run. Medians within budget. */
    meets: boolean;
    misses: string[];
}

export function scoreTask(id: string, runs: GateRun[]): TaskScore {
    const kind = gateKind(id)!;
    const fair = runs.filter((r) => r.fairness.fair);
    const unfair = runs.filter((r) => !r.fairness.fair);
    const works = fair.filter((r) => r.works).length;
    const pick = (f: (r: GateRun) => number) => median(fair.map(f));
    const medians = {
        requests: pick((r) => r.report.requests),
        tokens: pick((r) => r.report.tokens),
        minutes: pick((r) => r.report.minutes),
        pauses: pick((r) => r.report.pauses),
        steps: pick((r) => r.report.steps),
        switches: pick((r) => r.fairness.switches),
    };
    const misses: string[] = [];
    if (!fair.length) {
        misses.push('no fair run');
    } else {
        const enough = kind === 'build' ? works * 2 > fair.length : works === fair.length;
        if (!enough) {
            const why = [...new Set(fair.flatMap((r) => r.failed))].slice(0, 3).join('; ');
            misses.push(`works in ${works} of ${fair.length} fair run${fair.length === 1 ? '' : 's'}${why ? ` (${why})` : ''}`);
        }
        const budget = BUDGETS[kind];
        if (medians.requests > budget.requests) {
            misses.push(`${medians.requests} requests (gate ${budget.requests})`);
        }
        if (medians.tokens > budget.tokens) {
            misses.push(`${k(medians.tokens)} tokens (gate ${k(budget.tokens)})`);
        }
        if (medians.minutes > budget.minutes) {
            misses.push(`${medians.minutes} min (gate ${budget.minutes})`);
        }
        if (medians.pauses > budget.pauses) {
            misses.push(`${medians.pauses} pauses (gate ${budget.pauses})`);
        }
    }
    return { id, kind, fair, unfair, works, medians, meets: !misses.length, misses };
}

export interface ReportWithTranscripts {
    report: ReleaseReport;
    /** Transcript text by scenario id. */
    transcripts: Record<string, string>;
}

/** Every gate task's score over the given reports (several runs of the same code give medians). */
export function scoreReports(reports: ReportWithTranscripts[]): TaskScore[] {
    const byTask = new Map<string, GateRun[]>();
    for (const { report, transcripts } of reports) {
        for (const scenario of report.scenarios) {
            const run = scoreRun(report.runId, report.version, scenario, transcripts[scenario.id] ?? '');
            if (run) {
                byTask.set(scenario.id, [...(byTask.get(scenario.id) ?? []), run]);
            }
        }
    }
    return [...byTask.entries()].map(([id, runs]) => scoreTask(id, runs)).sort((a, b) => order(a.id) - order(b.id));
}

function order(id: string): number {
    const at = GATE_TASKS.findIndex((t) => t.id === id);
    return FRONT_END_ROTATION.includes(id) ? -1 : at;
}

export interface Comparison {
    id: string;
    /** Worse by more than 10% on tokens, requests or minutes, or fewer fair runs that work. */
    worse: string[];
    better: string[];
}

const WORSE = 1.1;

/** Each task now against the baseline, on medians of fair runs; a task without fair runs on both sides is skipped. */
export function compareScores(now: TaskScore[], before: TaskScore[]): Comparison[] {
    const out: Comparison[] = [];
    for (const task of now) {
        const was = before.find((b) => b.id === task.id);
        if (!was?.fair.length || !task.fair.length) {
            continue;
        }
        const worse: string[] = [];
        const better: string[] = [];
        const rate = (s: TaskScore) => s.works / s.fair.length;
        if (rate(task) < rate(was)) {
            worse.push(`works in ${task.works}/${task.fair.length}, was ${was.works}/${was.fair.length}`);
        } else if (rate(task) > rate(was)) {
            better.push(`works in ${task.works}/${task.fair.length}, was ${was.works}/${was.fair.length}`);
        }
        const measures: [string, number, number, (n: number) => string][] = [
            ['tokens', task.medians.tokens, was.medians.tokens, k],
            ['requests', task.medians.requests, was.medians.requests, String],
            ['minutes', task.medians.minutes, was.medians.minutes, String],
        ];
        for (const [name, a, b, show] of measures) {
            if (a > b * WORSE && a - b >= minimumChange(name)) {
                worse.push(`${show(a)} ${name}, was ${show(b)}`);
            } else if (b > a * WORSE && b - a >= minimumChange(name)) {
                better.push(`${show(a)} ${name}, was ${show(b)}`);
            }
        }
        if (task.medians.pauses > was.medians.pauses) {
            worse.push(`${task.medians.pauses} pauses, was ${was.medians.pauses}`);
        } else if (task.medians.pauses < was.medians.pauses) {
            better.push(`${task.medians.pauses} pauses, was ${was.medians.pauses}`);
        }
        out.push({ id: task.id, worse, better });
    }
    return out;
}

/** Changes too small to mean anything on one run (a small task going from 40K to 45K tokens). */
function minimumChange(name: string): number {
    return name === 'tokens' ? 15_000 : name === 'requests' ? 2 : 1;
}

export interface GateVerdict {
    /** Every gate task meets the gate. */
    green: boolean;
    /** A release may ship: every task has a fair run, and none got worse than the baseline. */
    releasable: boolean;
    reasons: string[];
}

export function verdict(now: TaskScore[], comparisons: Comparison[], hasBaseline: boolean): GateVerdict {
    const reasons: string[] = [];
    const unfair = now.filter((t) => !t.fair.length).map((t) => t.id);
    if (unfair.length) {
        reasons.push(`no fair run of ${unfair.join(', ')}: run them again`);
    }
    const worse = comparisons.filter((c) => c.worse.length).map((c) => c.id);
    if (worse.length) {
        reasons.push(`worse than the baseline: ${worse.join(', ')}`);
    }
    if (!hasBaseline) {
        reasons.push('no baseline to compare with');
    }
    return { green: now.length > 0 && now.every((t) => t.meets), releasable: !reasons.length, reasons };
}

const k = (tokens: number) => (tokens >= 1_000_000 ? `${(tokens / 1_000_000).toFixed(2)}M` : `${Math.round(tokens / 1000)}K`);

/** The scoreboard the owner reads: one table, then what each task misses and what changed. */
export function gateMarkdown(input: { now: TaskScore[]; nowRuns: string[]; before?: TaskScore[]; beforeRuns?: string[] }): string {
    const comparisons = input.before ? compareScores(input.now, input.before) : [];
    const result = verdict(input.now, comparisons, Boolean(input.before));
    const meets = input.now.filter((t) => t.meets).length;
    const lines = [
        `# Quality gate · ${input.nowRuns.join(', ')}`,
        '',
        `**${meets} of ${input.now.length} gate tasks meet the gate.** ${result.green ? 'The gate is green.' : 'The gate is not green yet.'}`,
        input.before
            ? `Compared with ${input.beforeRuns?.join(', ')}: ${result.releasable ? 'nothing got worse, so this can be released.' : `not releasable: ${result.reasons.join('; ')}.`}`
            : 'This is a baseline: there is nothing earlier to compare with.',
        '',
        `Gate budgets: a build in ${BUDGETS.build.requests} requests, ${k(BUDGETS.build.tokens)} tokens, ${BUDGETS.build.minutes} min, no pause; a small task in ${BUDGETS.small.requests} requests, ${k(BUDGETS.small.tokens)} tokens. Medians of fair runs only.`,
        '',
        '| Task | Kind | Fair runs | Works | Requests | Tokens | Minutes | Pauses | Model switches | Meets the gate |',
        '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
        ...input.now.map((t) =>
            t.fair.length
                ? `| ${t.id} | ${t.kind} | ${t.fair.length}${t.unfair.length ? ` (+${t.unfair.length} unfair)` : ''} | ${t.works}/${t.fair.length} | ${t.medians.requests} | ${k(t.medians.tokens)} | ${t.medians.minutes} | ${t.medians.pauses} | ${t.medians.switches} | ${t.meets ? 'yes' : 'no'} |`
                : `| ${t.id} | ${t.kind} | 0 (${t.unfair.length} unfair) | — | — | — | — | — | — | no fair run |`,
        ),
    ];
    const missing = input.now.filter((t) => !t.meets);
    if (missing.length) {
        lines.push('', '## What each task misses', '');
        for (const t of missing) {
            lines.push(`- **${t.id}:** ${t.misses.join('; ')}`);
        }
    }
    const unfair = input.now.flatMap((t) => t.unfair);
    if (unfair.length) {
        lines.push('', '## Unfair runs (shown, not counted)', '');
        for (const r of unfair) {
            lines.push(`- ${r.report.id} (${r.runId}): ${r.fairness.reasons.join('; ')}`);
        }
    }
    if (comparisons.some((c) => c.worse.length || c.better.length)) {
        lines.push('', '## Against the baseline', '');
        for (const c of comparisons) {
            if (c.worse.length) {
                lines.push(`- Worse · ${c.id}: ${c.worse.join('; ')}`);
            }
            if (c.better.length) {
                lines.push(`- Better · ${c.id}: ${c.better.join('; ')}`);
            }
        }
    }
    return `${lines.join('\n')}\n`;
}
