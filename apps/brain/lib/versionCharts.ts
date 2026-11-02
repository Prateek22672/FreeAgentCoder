/**
 * The numbers behind /admin/versions, per extension version. Pure functions, so
 * they can be tested: no number is drawn from nothing and none is estimated. A
 * measure with no rows behind it is null, and every value carries how many tasks
 * it stands on.
 */

/** Below this many tasks a value says more about luck than the version. */
export const FEW_TASKS = 10;

export interface Measure {
    /** Null when there is nothing to show: never a guess, and never a zero standing in for "unknown". */
    value: number | null;
    /** How many tasks this one value rests on. */
    tasks: number;
    few: boolean;
}

const measure = (value: number | null, tasks: number): Measure => ({ value: tasks ? value : null, tasks, few: tasks < FEW_TASKS });

export function median(values: number[]): number | null {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** A share as a percentage to one decimal; null when the whole is nothing. */
export function percent(part: number, whole: number): number | null {
    return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

const VERSION = /^\d+(?:\.\d+)*(?:-[0-9a-z.]+)?$/i;
export const isVersion = (value: string) => VERSION.test(value);

/** Version order, by number: 0.6.10 comes after 0.6.9, and 0.6.8-beta before 0.6.8. */
export function compareVersions(a: string, b: string): number {
    const [mainA = '', preA] = a.split('-', 2);
    const [mainB = '', preB] = b.split('-', 2);
    const partsA = mainA.split('.').map(Number);
    const partsB = mainB.split('.').map(Number);
    for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
        const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
        if (diff) return diff;
    }
    if (preA && !preB) return -1;
    if (!preA && preB) return 1;
    return (preA ?? '').localeCompare(preB ?? '');
}

/** A row of fac_task_outcomes, as far as these charts need it. */
export interface OutcomeRow {
    extension: string;
    corrected: boolean;
    /** Null from installs before 0.6.2, which never said. */
    worked: boolean | null;
    steps: number;
    tokens: number;
    duration_ms: number;
    paused: boolean;
}

export interface VersionOutcomes {
    version: string;
    /** Every row from this version. */
    rows: number;
    /** % of finished tasks that changed files, passed a check, started the app, or answered a question. */
    output: Measure;
    /** % of finished tasks the person's next message did not correct. */
    clarity: Measure;
    minutes: Measure;
    steps: Measure;
    tokens: Measure;
    /** % of rows that stopped at a token limit. */
    paused: Measure;
}

/**
 * Per version, in version order.
 *
 * A task that pauses at its token limit sends one row per part, and nothing
 * joins them up. A paused part is not a result, because the part that carries it
 * on is, so Output and Clarity leave paused rows out (as fac_model_scores does).
 * Time, steps and tokens were really spent, so they count every part. A zero
 * duration or step count means "not reported" and is left out; zero tokens is
 * real, a chore done with no model.
 */
export function aggregateOutcomes(rows: OutcomeRow[]): { versions: VersionOutcomes[]; noVersion: number } {
    const by = new Map<string, OutcomeRow[]>();
    let noVersion = 0;
    for (const row of rows) {
        if (!row.extension || !isVersion(row.extension)) {
            noVersion++;
            continue;
        }
        const list = by.get(row.extension);
        if (list) list.push(row);
        else by.set(row.extension, [row]);
    }
    const versions = [...by]
        .sort(([a], [b]) => compareVersions(a, b))
        .map(([version, list]): VersionOutcomes => {
            const finished = list.filter((r) => !r.paused);
            const reported = finished.filter((r) => r.worked === true || r.worked === false);
            const durations = list.filter((r) => r.duration_ms > 0).map((r) => r.duration_ms / 60_000);
            const steps = list.filter((r) => r.steps > 0).map((r) => r.steps);
            return {
                version,
                rows: list.length,
                output: measure(percent(reported.filter((r) => r.worked).length, reported.length), reported.length),
                clarity: measure(percent(finished.filter((r) => !r.corrected).length, finished.length), finished.length),
                minutes: measure(median(durations), durations.length),
                steps: measure(median(steps), steps.length),
                tokens: measure(median(list.map((r) => r.tokens)), list.length),
                paused: measure(percent(list.filter((r) => r.paused).length, list.length), list.length),
            };
        });
    return { versions, noVersion };
}

// ── Testers ──────────────────────────────────────────────────────────────────

export interface TesterRating {
    version: string;
    output: number;
    clarity: number;
    speed: number;
}

export interface VersionRatings {
    version: string;
    tasks: number;
    output: Measure;
    clarity: Measure;
    speed: Measure;
}

const mean = (values: number[]) => (values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 100) / 100 : null);

/**
 * Average ratings per version. `alwaysShow` keeps a version on the axis with no
 * runs yet, so "nothing from 0.6.8 yet" can be seen and not just missing.
 */
export function aggregateRatings(rows: TesterRating[], alwaysShow: string[] = []): VersionRatings[] {
    const by = new Map<string, TesterRating[]>(alwaysShow.map((v) => [v, []]));
    for (const row of rows) by.set(row.version, [...(by.get(row.version) ?? []), row]);
    return [...by]
        .sort(([a], [b]) => compareVersions(a, b))
        .map(([version, list]) => ({
            version,
            tasks: list.length,
            output: measure(mean(list.map((r) => r.output)), list.length),
            clarity: measure(mean(list.map((r) => r.clarity)), list.length),
            speed: measure(mean(list.map((r) => r.speed)), list.length),
        }));
}

// ── Release check ────────────────────────────────────────────────────────────

export interface ReleaseCheck {
    label: string;
    passed: boolean;
}

export interface ReleaseScenario {
    id: string;
    title: string;
    passed: boolean;
    tokens: number;
    minutes: number;
    steps: number;
    pauses: number;
    timedOut: boolean;
    checks: ReleaseCheck[];
}

export interface ReleaseRun {
    runId: string;
    version: string;
    /** ISO date and time the run started. */
    date: string;
    scenarios: ReleaseScenario[];
}

/** A run with fewer scenarios than this was trying one thing, not checking a release: listed, but not in the trend. */
export const MIN_TREND_SCENARIOS = 2;

export interface ReleasePoint {
    version: string;
    runId: string;
    date: string;
    ran: number;
    passed: number;
    tokens: number;
    minutes: number;
    /** Fewer scenarios than the fullest run, so its totals cannot stand next to one that ran them all. */
    partial: boolean;
}

/** The latest full-enough run of each version, in version order. */
export function releaseTrend(runs: ReleaseRun[]): ReleasePoint[] {
    const eligible = runs.filter((run) => run.scenarios.length >= MIN_TREND_SCENARIOS);
    const fullest = Math.max(0, ...eligible.map((run) => run.scenarios.length));
    const latest = new Map<string, ReleaseRun>();
    for (const run of eligible) {
        const held = latest.get(run.version);
        if (!held || run.date > held.date) latest.set(run.version, run);
    }
    return [...latest.values()]
        .sort((a, b) => compareVersions(a.version, b.version))
        .map((run) => ({
            version: run.version,
            runId: run.runId,
            date: run.date,
            ran: run.scenarios.length,
            passed: run.scenarios.filter((s) => s.passed).length,
            tokens: run.scenarios.reduce((sum, s) => sum + s.tokens, 0),
            minutes: Math.round(run.scenarios.reduce((sum, s) => sum + s.minutes, 0) * 10) / 10,
            partial: run.scenarios.length < fullest,
        }));
}

/** Whether two runs can stand side by side, and if not, which scenarios one of them did not run. */
export function compareRuns(a: ReleaseRun, b: ReleaseRun): { comparable: boolean; onlyInA: string[]; onlyInB: string[]; inBoth: string[] } {
    const idsA = new Map(a.scenarios.map((s) => [s.id, s.title]));
    const idsB = new Map(b.scenarios.map((s) => [s.id, s.title]));
    const onlyInA = [...idsA].filter(([id]) => !idsB.has(id)).map(([, title]) => title);
    const onlyInB = [...idsB].filter(([id]) => !idsA.has(id)).map(([, title]) => title);
    return { comparable: !onlyInA.length && !onlyInB.length, onlyInA, onlyInB, inBoth: [...idsA].filter(([id]) => idsB.has(id)).map(([, title]) => title) };
}

const quote = (titles: string[]) => titles.map((t) => `"${t}"`).join(', ');

/** Each pair of neighbouring runs that cannot be compared on totals, said plainly. */
export function notComparableNotes(runs: ReleaseRun[]): string[] {
    const notes: string[] = [];
    const ordered = runs.filter((run) => run.scenarios.length >= MIN_TREND_SCENARIOS);
    for (let i = 1; i < ordered.length; i++) {
        const a = ordered[i - 1]!;
        const b = ordered[i]!;
        const { comparable, onlyInA, onlyInB, inBoth } = compareRuns(a, b);
        if (comparable) continue;
        const missing = [
            onlyInB.length ? `${quote(onlyInB)} did not run in ${a.version} (${a.runId})` : '',
            onlyInA.length ? `${quote(onlyInA)} did not run in ${b.version} (${b.runId})` : '',
        ].filter(Boolean);
        notes.push(`${a.version} (${a.runId}) and ${b.version} (${b.runId}) are not comparable on totals: ${missing.join('; ')}. ${inBoth.length ? `Only ${quote(inBoth)} ran in both.` : 'They have no scenario in common.'}`);
    }
    return notes;
}

export interface ScenarioRow {
    id: string;
    title: string;
    /** One cell per run given, in the same order; null when that run did not have this scenario. */
    cells: (ReleaseScenario | null)[];
}

/** Scenarios down the side, runs across the top. A newer title wins when a scenario was renamed. */
export function scenarioTable(runs: ReleaseRun[]): ScenarioRow[] {
    const titles = new Map<string, string>();
    for (const run of runs) for (const scenario of run.scenarios) titles.set(scenario.id, scenario.title);
    return [...titles].map(([id, title]) => ({ id, title, cells: runs.map((run) => run.scenarios.find((s) => s.id === id) ?? null) }));
}
