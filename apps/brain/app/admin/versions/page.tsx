import type { Metadata } from 'next';
import { isSignedIn } from '@/lib/admin';
import { latestOutcomes, learningAvailable } from '@/lib/learning';
import releaseHistory from '@/lib/releaseHistory.json';
import { listSubmissions } from '@/lib/testing';
import { SUGGESTED_VERSIONS } from '@/lib/testRules';
import { aggregateOutcomes, aggregateRatings, FEW_TASKS, MIN_TREND_SCENARIOS, notComparableNotes, releaseTrend, scenarioTable, type Measure, type ReleaseRun, type ReleaseScenario, type VersionOutcomes, type VersionRatings } from '@/lib/versionCharts';
import { Card } from '../charts';
import { VersionBars, type VersionPoint } from './bars';

export const metadata: Metadata = { title: 'Versions · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const LIMIT = 20_000;
/** More than this and the columns stop being readable; the table below still lists them all. */
const CHART_VERSIONS = 10;

const count = (value: number) => value.toLocaleString('en-US');
const pct = (value: number) => `${Math.round(value)}%`;
const minutes = (value: number) => `${value.toFixed(value < 10 ? 1 : 0)} min`;
const whole = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const tokens = (value: number) => (value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}M` : value >= 1000 ? `${Math.round(value / 1000)}K` : String(Math.round(value)));
const rating = (value: number) => value.toFixed(1);
const runDay = (date: string) => date.slice(0, 10);

const points = <T extends { version: string }>(rows: T[], pick: (row: T) => Measure): VersionPoint[] => rows.slice(-CHART_VERSIONS).map((row) => ({ version: row.version, ...pick(row) }));

function Cell({ measure, show }: { measure: Measure; show: (value: number) => string }) {
    if (measure.value === null) return <td className="px-3 py-1.5 text-faint">none</td>;
    return (
        <td className={`px-3 py-1.5 tabular-nums ${measure.few ? 'text-faint' : 'text-fg'}`} title={`From ${count(measure.tasks)} tasks`}>
            {show(measure.value)} <span className="text-[11px] text-faint">of {count(measure.tasks)}</span>
        </td>
    );
}

function OutcomeTable({ rows }: { rows: VersionOutcomes[] }) {
    return (
        <details className="mt-3 rounded-xl border border-line bg-panel p-4 text-[13px]">
            <summary className="cursor-pointer font-medium">The exact numbers, every version</summary>
            <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-160 text-[12.5px]">
                    <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                        <tr>
                            {['Version', 'Rows', 'Output', 'Clarity', 'Minutes', 'Steps', 'Tokens', 'Paused'].map((h) => (
                                <th key={h} scope="col" className="px-3 py-1.5 font-medium">
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {[...rows].reverse().map((row) => (
                            <tr key={row.version} className="border-t border-line">
                                <th scope="row" className="px-3 py-1.5 text-left font-medium tabular-nums">{row.version}</th>
                                <td className="px-3 py-1.5 tabular-nums text-muted">{count(row.rows)}</td>
                                <Cell measure={row.output} show={(v) => `${v}%`} />
                                <Cell measure={row.clarity} show={(v) => `${v}%`} />
                                <Cell measure={row.minutes} show={(v) => v.toFixed(1)} />
                                <Cell measure={row.steps} show={whole} />
                                <Cell measure={row.tokens} show={count} />
                                <Cell measure={row.paused} show={(v) => `${v}%`} />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </details>
    );
}

function RealUsers({ rows, read, capped, oldest, noVersion, failed }: { rows: VersionOutcomes[]; read: number; capped: boolean; oldest?: string; noVersion: number; failed?: string }) {
    return (
        <section className="mt-5">
            <h2 className="text-[17px] font-semibold tracking-tight">Real users</h2>
            <p className="mt-0.5 max-w-3xl text-[13px] text-muted">
                From installs that said yes to sharing.{' '}
                {learningAvailable
                    ? `${capped ? `The newest ${count(read)} tasks` : `All ${count(read)} tasks so far`}${oldest ? `, back to ${runDay(oldest)}` : ''}. This page reads the newest ${count(LIMIT)} at most.`
                    : 'This deployment is not connected to Supabase, so there are no real-user numbers here.'}{' '}
                Columns under {FEW_TASKS} tasks are muted: too few to read much into.
                {noVersion ? ` ${count(noVersion)} tasks had no version and are left out.` : ''}
                {rows.length > CHART_VERSIONS ? ` The charts show the newest ${CHART_VERSIONS} versions; the table below has them all.` : ''}
            </p>
            {failed ? <p className="mt-2 rounded-lg border border-bad/40 bg-bad/10 p-3 text-[13px] text-bad">Could not read the task outcomes: {failed}</p> : null}
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card title="Output" subtitle="Share of tasks that worked: it changed files, passed a check, started the app, or answered a question. Paused parts are left out.">
                    <VersionBars label="Output" points={points(rows, (r) => r.output)} format={pct} max={100} ticks={[0, 50, 100]} />
                </Card>
                <Card title="Clarity" subtitle="Share of tasks the person's next message did not have to correct. Paused parts are left out.">
                    <VersionBars label="Clarity" points={points(rows, (r) => r.clarity)} format={pct} max={100} ticks={[0, 50, 100]} />
                </Card>
            </div>
            <div className="mt-4">
                <Card title="Performance" subtitle="How long a task takes, and how many steps. The typical task (median). A task that paused counts once per part.">
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div>
                            <h3 className="mb-1 text-[12px] font-medium text-muted">Minutes per task</h3>
                            <VersionBars label="Minutes" points={points(rows, (r) => r.minutes)} format={minutes} />
                        </div>
                        <div>
                            <h3 className="mb-1 text-[12px] font-medium text-muted">Steps per task</h3>
                            <VersionBars label="Steps" points={points(rows, (r) => r.steps)} format={whole} />
                        </div>
                    </div>
                </Card>
            </div>
            <div className="mt-4">
                <Card title="Consumption" subtitle="Tokens the typical task uses (median), and how often a task stopped at a token limit. A chore done with no model counts as zero, because it really cost nothing.">
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div>
                            <h3 className="mb-1 text-[12px] font-medium text-muted">Tokens per task</h3>
                            <VersionBars label="Tokens" points={points(rows, (r) => r.tokens)} format={tokens} />
                        </div>
                        <div>
                            <h3 className="mb-1 text-[12px] font-medium text-muted">Tasks that paused at a token limit</h3>
                            <VersionBars label="Paused" points={points(rows, (r) => r.paused)} format={pct} max={100} ticks={[0, 50, 100]} />
                        </div>
                    </div>
                </Card>
            </div>
            {rows.length ? <OutcomeTable rows={rows} /> : null}
        </section>
    );
}

function ScenarioCell({ scenario }: { scenario: ReleaseScenario | null }) {
    if (!scenario) return <td className="px-3 py-2 align-top text-faint">did not run</td>;
    const failed = scenario.checks.filter((c) => !c.passed);
    return (
        <td className="px-3 py-2 align-top" title={failed.length ? `Failed: ${failed.map((c) => c.label).join('; ')}` : `All ${scenario.checks.length} checks passed`}>
            <span className={`font-medium ${scenario.passed ? 'text-ok' : 'text-bad'}`}>{scenario.passed ? 'Passed' : scenario.timedOut ? 'Out of time' : 'Failed'}</span>
            <span className="block text-[11.5px] tabular-nums text-muted">
                {tokens(scenario.tokens)} tokens · {scenario.minutes} min
            </span>
            <span className="block text-[11.5px] tabular-nums text-faint">
                {scenario.checks.filter((c) => c.passed).length} of {scenario.checks.length} checks{scenario.pauses ? ` · ${scenario.pauses} paused` : ''}
            </span>
        </td>
    );
}

function ReleaseSection({ runs }: { runs: ReleaseRun[] }) {
    const inOrder = [...runs].sort((a, b) => a.date.localeCompare(b.date));
    const trendRuns = inOrder.filter((run) => run.scenarios.length >= MIN_TREND_SCENARIOS);
    const trend = releaseTrend(runs);
    const fullest = Math.max(1, ...trend.map((p) => p.ran));
    const notes = notComparableNotes(trendRuns);
    const table = scenarioTable(trendRuns);
    const trendPoints = (value: (p: (typeof trend)[number]) => number): VersionPoint[] =>
        trend.map((p) => ({ version: p.version, value: value(p), tasks: p.ran, few: false, ...(p.partial ? { note: `${p.ran} of ${fullest} ran` } : {}) }));
    return (
        <section className="mt-8">
            <h2 className="text-[17px] font-semibold tracking-tight">Release check</h2>
            <p className="mt-0.5 max-w-3xl text-[13px] text-muted">
                The same real tasks each version, graded by code. It depends on which free limits were left that day, so one bad run is not proof of a bad version. Every version runs these few tasks on purpose, so a column is muted only when a run left some out.
            </p>
            {notes.length ? (
                <ul className="mt-2 grid gap-1.5">
                    {notes.map((note) => (
                        <li key={note} className="rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[12.5px] leading-relaxed text-fg">
                            {note}
                        </li>
                    ))}
                </ul>
            ) : null}
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card title="Tasks passed" subtitle="The latest run of each version.">
                    <VersionBars label="Passed" points={trendPoints((p) => p.passed)} max={fullest} ticks={[0, fullest]} format={(v) => String(v)} minWidth={340} empty="No release check with enough tasks yet." />
                </Card>
                <Card title="Tokens, all tasks" subtitle="Adds up every task in that run.">
                    <VersionBars label="Tokens" points={trendPoints((p) => p.tokens)} format={tokens} minWidth={340} empty="No release check with enough tasks yet." />
                </Card>
                <Card title="Minutes, all tasks" subtitle="Adds up every task in that run.">
                    <VersionBars label="Minutes" points={trendPoints((p) => p.minutes)} format={(v) => String(Math.round(v))} minWidth={340} empty="No release check with enough tasks yet." />
                </Card>
            </div>
            {table.length ? (
                <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-panel">
                    <table className="w-full min-w-160 text-[12.5px]">
                        <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                            <tr>
                                <th scope="col" className="px-3 py-2 font-medium">Task</th>
                                {trendRuns.map((run) => (
                                    <th key={run.runId} scope="col" className="px-3 py-2 font-medium normal-case">
                                        <span className="block text-[12.5px] tabular-nums text-fg">{run.version}</span>
                                        <span className="block text-[11px] tabular-nums text-faint">{runDay(run.date)}</span>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {table.map((row) => (
                                <tr key={row.id} className="border-t border-line">
                                    <th scope="row" className="max-w-72 px-3 py-2 text-left align-top text-[12.5px] font-normal text-fg">
                                        {row.title}
                                    </th>
                                    {row.cells.map((cell, i) => (
                                        <ScenarioCell key={trendRuns[i]!.runId} scenario={cell} />
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : null}
            <details className="mt-3 rounded-xl border border-line bg-panel p-4 text-[13px]">
                <summary className="cursor-pointer font-medium">Every run, and which checks failed</summary>
                <ul className="mt-3 grid gap-2 text-[12.5px]">
                    {[...inOrder].reverse().map((run) => {
                        const failed = run.scenarios.flatMap((s) => s.checks.filter((c) => !c.passed).map((c) => `${s.title}: ${c.label}`));
                        return (
                            <li key={run.runId} className="rounded-lg border border-line bg-bg/40 px-3 py-2 text-muted">
                                <span className="font-medium tabular-nums text-fg">{run.version}</span> · {runDay(run.date)} · {run.scenarios.filter((s) => s.passed).length} of {run.scenarios.length} passed
                                {run.scenarios.length < MIN_TREND_SCENARIOS ? <span className="text-faint"> · one task only, so not in the charts above</span> : null}
                                {failed.length ? (
                                    <ul className="mt-1 grid list-disc gap-0.5 pl-4 text-faint">
                                        {failed.map((line) => (
                                            <li key={line}>{line}</li>
                                        ))}
                                    </ul>
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
            </details>
        </section>
    );
}

function TestersSection({ rows, failed }: { rows: VersionRatings[]; failed?: string }) {
    const none = 'No tasks from this version yet.';
    return (
        <section className="mt-8">
            <h2 className="text-[17px] font-semibold tracking-tight">Testers</h2>
            <p className="mt-0.5 max-w-3xl text-[13px] text-muted">
                What people rated each run, out of 5, averaged per version. From <a href="/admin/testing" className="text-accent hover:underline">Testing</a>. Columns under {FEW_TASKS} runs are muted.
            </p>
            {failed ? <p className="mt-2 rounded-lg border border-bad/40 bg-bad/10 p-3 text-[13px] text-bad">Could not read the runs: {failed}</p> : null}
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card title="Output" subtitle="Is what it made right, and good?">
                    <VersionBars label="Output" points={points(rows, (r) => r.output)} format={rating} max={5} ticks={[0, 5]} minWidth={340} empty={none} />
                </Card>
                <Card title="Clarity" subtitle="Did it understand, ask when it needed to, and reply clearly?">
                    <VersionBars label="Clarity" points={points(rows, (r) => r.clarity)} format={rating} max={5} ticks={[0, 5]} minWidth={340} empty={none} />
                </Card>
                <Card title="Speed" subtitle="Did it take a fair time for the job?">
                    <VersionBars label="Speed" points={points(rows, (r) => r.speed)} format={rating} max={5} ticks={[0, 5]} minWidth={340} empty={none} />
                </Card>
            </div>
        </section>
    );
}

/**
 * Performance, output, clarity and consumption per version, from three sources:
 * real users, the release check and testers. Counted, never estimated.
 */
export default async function VersionsPage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto max-w-xl px-4 py-16 text-fg">
                <p>
                    Sign in on <a href="/admin" className="text-accent underline">the admin page</a> first.
                </p>
            </main>
        );
    }
    let outcomes: Awaited<ReturnType<typeof latestOutcomes>> = { rows: [], capped: false };
    let outcomesFailed: string | undefined;
    try {
        outcomes = await latestOutcomes(LIMIT);
    } catch (error) {
        outcomesFailed = error instanceof Error ? error.message : 'unknown error';
    }
    let ratings: VersionRatings[] = aggregateRatings([], SUGGESTED_VERSIONS);
    let ratingsFailed: string | undefined;
    try {
        ratings = aggregateRatings(await listSubmissions(), SUGGESTED_VERSIONS);
    } catch (error) {
        ratingsFailed = error instanceof Error ? error.message : 'unknown error';
    }
    const { versions, noVersion } = aggregateOutcomes(outcomes.rows);
    const runs = (releaseHistory as { runs: ReleaseRun[] }).runs;

    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <h1 className="text-2xl font-semibold tracking-tight">Versions</h1>
            <p className="mt-1 max-w-3xl text-[13.5px] text-muted">Is each version better than the one before? Performance, output, clarity and consumption, in version order, with how many tasks stand behind every column. Nothing here is estimated.</p>
            <RealUsers rows={versions} read={outcomes.rows.length} capped={outcomes.capped} oldest={outcomes.rows.at(-1)?.created_at} noVersion={noVersion} failed={outcomesFailed} />
            <ReleaseSection runs={runs} />
            <TestersSection rows={ratings} failed={ratingsFailed} />
        </main>
    );
}
