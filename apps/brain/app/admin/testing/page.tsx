import type { Metadata } from 'next';
import { RunForm } from '@/app/testers/run-form';
import { Builds } from '@/app/testers/builds';
import { VersionRecord } from '@/app/testers/version-record';
import { CopyButton } from '@/app/testers/copy-button';
import { buildOfOffer, offerOfBuild, productLines, publicBuilds } from '@/lib/publicBuilds';
import { isSignedIn } from '@/lib/admin';
import { KEEP_REPORTS, listFyxReports, type FyxReport, type ReportReason } from '@/lib/fyxReports';
import { labToken } from '@/lib/lab';
import { listDeviceHealth, type DeviceHealthRow } from '@/lib/learning';
import { publishedVersions } from '@/lib/marketplace';
import { SITE_URL } from '@/lib/site';
import {
    coverage,
    filterSubmissions,
    hiddenSubmissions,
    isWaiting,
    buildBytes,
    listBuilds,
    listSubmissions,
    listTesters,
    readTestingSettings,
    uploadsUnavailable,
    versionRecord,
    versionsInUse,
    waitingSummary,
    type Submission,
} from '@/lib/testing';
import { evaluationDay, EVALUATE_AFTER_DAYS, STORAGE_LIMIT_BYTES, COMPUTER_NAMES, computerCounts } from '@/lib/testRules';
import { GROUPS, PROMPT_NAMES, taskById, TEST_TASKS } from '@/lib/testTasks';
import { Card, Kpi, Meter } from '../charts';
import { chooseDayAction, evaluateAction, removeBuildAction, removeZipAction, setTesterActiveAction } from './actions';
import { BuildForm } from './build-form';
import { AddTesterForm, PasteEvaluationsForm, RenewCodeForm } from './forms';

export const metadata: Metadata = { title: 'Testing · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const SHOW_SUBMISSIONS = 200;
const COVERAGE_VERSIONS = 4;
const day = (at: number) => new Date(at).toISOString().slice(0, 10);
const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
const RESULT = {
    passed: { label: 'Passed', tone: 'text-ok' },
    partly: { label: 'Partly', tone: 'text-warn' },
    failed: { label: 'Failed', tone: 'text-bad' },
} as const;

function Filters({ filter, versions }: { filter: { version?: string; group?: string; evaluated?: string }; versions: string[] }) {
    const field = 'h-8.5 rounded-md border border-line-strong bg-bg px-2 text-[13px] text-fg';
    return (
        <form className="flex flex-wrap items-end gap-2 text-[12px] text-muted">
            <label>
                <span className="block">Version</span>
                <select name="version" defaultValue={filter.version ?? ''} className={field}>
                    <option value="">All</option>
                    {versions.map((v) => (
                        <option key={v}>{v}</option>
                    ))}
                </select>
            </label>
            <label>
                <span className="block">Group</span>
                <select name="group" defaultValue={filter.group ?? ''} className={field}>
                    <option value="">All</option>
                    {GROUPS.map((g) => (
                        <option key={g.id} value={g.id}>
                            {g.title}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                <span className="block">Evaluated</span>
                <select name="evaluated" defaultValue={filter.evaluated ?? ''} className={field}>
                    <option value="">All</option>
                    <option value="no">Waiting</option>
                    <option value="yes">Done</option>
                </select>
            </label>
            <button type="submit" className="h-8.5 rounded-md border border-line-strong px-3 text-[13px] text-fg hover:border-accent">
                Show
            </button>
            {filter.version || filter.group || filter.evaluated ? (
                <a href="/admin/testing#submissions" className="py-2 text-[13px] text-muted hover:text-fg">
                    Clear
                </a>
            ) : null}
        </form>
    );
}

function SubmissionRow({ s }: { s: Submission }) {
    const task = taskById(s.taskId);
    return (
        <li className="rounded-lg border border-line bg-bg/40">
            <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
                    <span className="min-w-0 flex-1 basis-56 font-medium text-fg">{task?.title ?? s.taskId}</span>
                    <span className="tabular-nums text-muted">{s.version}</span>
                    <span className="text-muted">{s.testerName}</span>
                    {s.computer ? <span className="text-muted">{COMPUTER_NAMES[s.computer]}</span> : null}
                    <span className="capitalize text-muted">Worked: {s.worked}</span>
                    <span className="tabular-nums text-muted" title="Output, Clarity, Speed">
                        {s.output} · {s.clarity} · {s.speed}
                    </span>
                    <span className="tabular-nums text-faint">{day(s.at)}</span>
                    {s.evaluation ? <span className={`font-medium ${RESULT[s.evaluation.result].tone}`}>{RESULT[s.evaluation.result].label}</span> : <span className="font-medium text-warn">Waiting</span>}
                </summary>
                <div className="grid gap-3 border-t border-line p-3 text-[13px] text-muted">
                    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                        <div>Prompt: <span className="text-fg">{PROMPT_NAMES[s.prompt]}</span></div>
                        <div>Minutes: <span className="tabular-nums text-fg">{s.minutes}</span></div>
                        <div>Tokens: <span className="tabular-nums text-fg">{s.tokens === null ? 'not given' : s.tokens.toLocaleString('en-US')}</span></div>
                        <div>Output <span className="tabular-nums text-fg">{s.output}</span> · Clarity <span className="tabular-nums text-fg">{s.clarity}</span> · Speed <span className="tabular-nums text-fg">{s.speed}</span></div>
                        <div>
                            File: <span className="text-fg">{s.fileName}</span> ({megabytes(s.bytes)})
                        </div>
                    </dl>
                    {s.notes ? (
                        <div>
                            <div className="text-[12px] font-medium text-faint">What the tester said</div>
                            <p className="mt-0.5 whitespace-pre-wrap break-words text-fg">{s.notes}</p>
                        </div>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-3">
                        {s.zipRemovedAt ? (
                            <span className="text-faint">Zip removed on {day(s.zipRemovedAt)}</span>
                        ) : (
                            <a href={`/admin/testing/download/${s.id}`} className="rounded-md border border-line-strong px-2.5 py-1 text-[12.5px] font-medium text-fg hover:border-accent">
                                Download zip
                            </a>
                        )}
                        {s.evaluation && !s.zipRemovedAt ? (
                            <form action={removeZipAction}>
                                <input type="hidden" name="id" value={s.id} />
                                <button type="submit" title="Frees the space. The record and its result stay." className="text-[12.5px] text-muted hover:text-bad hover:underline">
                                    Remove the zip to free space
                                </button>
                            </form>
                        ) : null}
                    </div>
                    {s.evaluation ? (
                        <p>
                            Evaluated on {day(s.evaluation.at)}: <span className={`font-medium ${RESULT[s.evaluation.result].tone}`}>{RESULT[s.evaluation.result].label}</span>
                            {s.evaluation.note ? <span className="mt-0.5 block whitespace-pre-wrap break-words text-fg">{s.evaluation.note}</span> : null}
                        </p>
                    ) : null}
                    <form action={evaluateAction} className="grid gap-2 rounded-lg border border-line p-2.5">
                        <input type="hidden" name="id" value={s.id} />
                        <fieldset className="flex flex-wrap items-center gap-3">
                            <legend className="sr-only">Result</legend>
                            {(['passed', 'partly', 'failed'] as const).map((result) => (
                                <label key={result} className="flex items-center gap-1.5 text-fg">
                                    <input type="radio" name="result" value={result} required defaultChecked={s.evaluation?.result === result} />
                                    {RESULT[result].label}
                                </label>
                            ))}
                        </fieldset>
                        <div className="flex flex-wrap items-center gap-2">
                            <input name="note" defaultValue={s.evaluation?.note} placeholder="A short note: what you saw" aria-label="Evaluation note" className="h-9 min-w-56 flex-1 rounded-md border border-line-strong bg-bg px-2.5 text-[13px] text-fg placeholder:text-faint" />
                            <button type="submit" className="h-9 rounded-md bg-accent px-3 text-[13px] font-semibold text-accent-fg hover:brightness-110">
                                {s.evaluation ? 'Change the evaluation' : 'Save the evaluation'}
                            </button>
                        </div>
                    </form>
                </div>
            </details>
        </li>
    );
}

const PRODUCT_NAMES: Record<DeviceHealthRow['product'], string> = { fac: 'FreeAgentCoder', fyx: 'Fyx' };
const KIND_NAMES: Record<string, string> = {
    crash: 'Crash',
    error: 'Error',
    loop: 'Loop',
    stuck: 'Stuck task',
    restart: 'Restart',
    memory: 'Memory',
    lag: 'Lag',
    offscreen: 'Off screen',
    orphan: 'Left running',
    'safe-mode': 'Safe start',
    timer: 'Timer',
};

/**
 * What the guards on testers' and users' computers caught (the owner, 30 Nov: "make abnormal behaviour from testers'
 * devices visible in the admin pages so we see what we missed"). Undefined rows: the table could not be read.
 */
function DeviceProblems({ rows }: { rows: DeviceHealthRow[] | undefined }) {
    return (
        <Card title="Device problems" subtitle="What the guards in FreeAgentCoder and Fyx caught on the computers of testers and users who share: one row per kind of problem and place in the code, newest version first.">
            {rows === undefined ? (
                <p className="text-[13px] text-bad">Could not read them. If the table does not exist yet, run the &ldquo;Device health&rdquo; part of apps/brain/supabase/learning.sql once in the Supabase SQL editor.</p>
            ) : rows.length ? (
                <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full min-w-160 text-[12.5px]">
                        <thead className="bg-panel-2 text-left text-[11px] uppercase tracking-wide text-muted">
                            <tr>
                                <th scope="col" className="px-3 py-2 font-medium">Product</th>
                                <th scope="col" className="px-3 py-2 font-medium">Version</th>
                                <th scope="col" className="px-3 py-2 font-medium">Kind</th>
                                <th scope="col" className="px-3 py-2 font-medium">Where</th>
                                <th scope="col" className="px-3 py-2 text-right font-medium">Times</th>
                                <th scope="col" className="px-3 py-2 text-right font-medium">Installs</th>
                                <th scope="col" className="px-3 py-2 font-medium">Last seen</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={`${row.product}|${row.version}|${row.kind}|${row.where}`} className="border-t border-line">
                                    <td className="px-3 py-1.5 text-fg">{PRODUCT_NAMES[row.product] ?? row.product}</td>
                                    <td className="px-3 py-1.5 tabular-nums text-muted">{row.version}</td>
                                    <td className="px-3 py-1.5 text-fg">{KIND_NAMES[row.kind] ?? row.kind}</td>
                                    <td className="px-3 py-1.5">
                                        <code className="break-all font-mono text-[12px] text-fg">{row.where}</code>
                                    </td>
                                    <td className="px-3 py-1.5 text-right tabular-nums text-fg">{row.occurrences.toLocaleString('en-US')}</td>
                                    <td className="px-3 py-1.5 text-right tabular-nums text-muted">{row.installs.toLocaleString('en-US')}</td>
                                    <td className="px-3 py-1.5 tabular-nums text-faint">{day(Date.parse(row.last_seen))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="text-[13px] text-faint">Nothing yet. Rows appear here as installs that share send what their guards saw (FreeAgentCoder 0.7.0 on).</p>
            )}
        </Card>
    );
}

const REASONS: Record<ReportReason, { label: string; tone: string }> = {
    wrong: { label: 'Wrong', tone: 'text-warn' },
    harmful: { label: 'Harmful', tone: 'text-bad' },
    offensive: { label: 'Offensive', tone: 'text-bad' },
    other: { label: 'Other', tone: 'text-muted' },
};
const minute = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

/**
 * Answers people reported with "Report this answer" in Fyx (the Microsoft Store asks AI apps for one, policy 11.16).
 * Read only. Undefined: the store could not be read. Questions, answers and notes come from people and models, so they
 * are shown as plain text.
 */
function FyxReports({ reports }: { reports: FyxReport[] | undefined }) {
    return (
        <Card title="Fyx answers reported" subtitle={`What people reported with "Report this answer" in Fyx, newest first. The newest ${KEEP_REPORTS} are kept, a year at most. "From" is the start of a hashed address, never the address.`}>
            {reports === undefined ? (
                <p className="text-[13px] text-bad">Could not read them just now.</p>
            ) : reports.length ? (
                <ul className="grid gap-1.5">
                    {reports.map((r) => (
                        <li key={r.id} className="rounded-lg border border-line bg-bg/40">
                            <details>
                                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
                                    <span className={`font-medium ${REASONS[r.reason]?.tone ?? 'text-muted'}`}>{REASONS[r.reason]?.label ?? r.reason}</span>
                                    <span className="min-w-0 flex-1 basis-56 truncate text-fg">{r.question}</span>
                                    <span className="tabular-nums text-muted">{r.version || 'no version'}</span>
                                    <span className="tabular-nums text-faint">{minute(r.at)}</span>
                                </summary>
                                <div className="grid gap-3 border-t border-line p-3 text-[13px] text-muted">
                                    <div>
                                        <div className="text-[12px] font-medium text-faint">Question</div>
                                        <p className="mt-0.5 whitespace-pre-wrap break-words text-fg">{r.question}</p>
                                    </div>
                                    <div>
                                        <div className="text-[12px] font-medium text-faint">Fyx&rsquo;s answer</div>
                                        <p className="mt-0.5 whitespace-pre-wrap break-words text-fg">{r.answer}</p>
                                    </div>
                                    <div>
                                        <div className="text-[12px] font-medium text-faint">Their note</div>
                                        {r.note ? <p className="mt-0.5 whitespace-pre-wrap break-words text-fg">{r.note}</p> : <p className="mt-0.5 text-faint">No note.</p>}
                                    </div>
                                    <p className="text-[12px] text-faint">
                                        From <code className="font-mono">{r.who}</code>
                                    </p>
                                </div>
                            </details>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-[13px] text-faint">Nothing reported yet. Reports appear here when someone uses &ldquo;Report this answer&rdquo; in Fyx.</p>
            )}
        </Card>
    );
}

/**
 * Testing the agent after a release: who is testing, what has been covered, every
 * run with its zip, and the waiting batch to hand over and evaluate in one go.
 * Everything testers wrote is rendered as plain text.
 */
export default async function TestingPage({ searchParams }: { searchParams: Promise<{ version?: string; group?: string; evaluated?: string }> }) {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto max-w-xl px-4 py-16 text-fg">
                <p>
                    Sign in on <a href="/admin" className="text-accent underline">the admin page</a> first.
                </p>
            </main>
        );
    }
    const filter = await searchParams;
    const now = Date.now();
    const [testers, submissions, settings, builds, published_, deviceProblems, fyxReports] = await Promise.all([
        listTesters(),
        listSubmissions(),
        readTestingSettings(),
        listBuilds().catch(() => []),
        publicBuilds(),
        listDeviceHealth().catch(() => undefined),
        listFyxReports().catch(() => undefined),
    ]);
    const released = await publishedVersions();
    const hidden = await hiddenSubmissions(submissions.length);
    const versions = versionsInUse(submissions);
    const shownVersions = versions.slice(0, COVERAGE_VERSIONS);
    const { rows, missing } = coverage(submissions, shownVersions);
    const { count: waiting, oldest } = waitingSummary(submissions);
    const evaluation = evaluationDay({ oldestWaiting: oldest, chosen: settings.evaluateOn, now });
    const stored = submissions.reduce((sum, s) => sum + (s.zipRemovedAt ? 0 : s.bytes), 0) + buildBytes(builds);
    const filtered = filterSubmissions(submissions, filter);
    const unavailable = uploadsUnavailable();
    const token = labToken();

    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Testing</h1>
                    <p className="mt-1 max-w-3xl text-[13.5px] text-muted">Testers run practical tasks on a published version and send back the whole project as a zip. Zips wait here, then get evaluated together.</p>
                </div>
                <a href="/admin/versions" className="rounded-md border border-line px-3 py-1.5 text-[13px] text-muted hover:border-accent hover:text-fg">
                    Charts per version →
                </a>
            </div>

            <section className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label="Waiting to be evaluated" value={String(waiting)} hint={oldest ? `Oldest from ${day(oldest)}` : 'Nothing is waiting'} tone={evaluation.due ? 'warn' : undefined} />
                <Kpi label="Evaluation day" value={evaluation.day ?? 'Not set'} hint={evaluation.due ? 'Due now' : evaluation.chosen ? 'The day you chose' : waiting ? `${EVALUATE_AFTER_DAYS} days after the oldest zip` : 'Set when a zip arrives'} tone={evaluation.due ? 'warn' : undefined} />
                <Kpi label="Runs so far" value={String(submissions.length)} hint={`${testers.filter((t) => t.active).length} active testers · ${TEST_TASKS.length} tasks`} />
                <div className="flex flex-col justify-center rounded-xl border border-line bg-panel p-3.5">
                    <Meter label="Zip storage" value={Math.round(stored / (1024 * 1024))} max={Math.round(STORAGE_LIMIT_BYTES / (1024 * 1024))} detail="MB. The free plan holds 1 GB in all; new uploads stop at this limit." />
                </div>
            </section>

            {hidden ? (
                <p className="mt-4 rounded-lg border border-bad/40 bg-bad/10 p-3 text-[13px] text-bad">
                    {hidden} submissions are not shown: one month has gone past the 1,000 rows Supabase returns per call. Ask for the index to be split further before relying on these totals.
                </p>
            ) : null}
            {unavailable ? <p className="mt-4 rounded-lg border border-bad/40 bg-bad/10 p-3 text-[13px] text-bad">{unavailable}</p> : null}

            <section className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
                <Card title="Hand the batch over" subtitle="Everything waiting, with a link to each zip, in one JSON file.">
                    <div className="flex flex-wrap items-center gap-3">
                        <a href="/admin/testing/export" className={`rounded-md px-3 py-1.5 text-[13px] font-semibold ${waiting ? 'bg-accent text-accent-fg hover:brightness-110' : 'border border-line text-muted'}`}>
                            Download all links
                        </a>
                        <form action={chooseDayAction} className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
                            <label htmlFor="evaluate-day">Evaluate on</label>
                            <input id="evaluate-day" type="date" name="day" defaultValue={settings.evaluateOn ?? ''} className="h-8.5 rounded-md border border-line-strong bg-bg px-2 text-[13px] text-fg" />
                            <button type="submit" className="h-8.5 rounded-md border border-line-strong px-2.5 text-[13px] text-fg hover:border-accent">
                                Save
                            </button>
                            <span className="text-faint">Leave empty for a week after the oldest zip.</span>
                        </form>
                    </div>
                    <p className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[12.5px] leading-relaxed text-fg">
                        <span className="font-semibold">Downloaded zips are untrusted.</span> They hold what an agent wrote on someone else&rsquo;s computer. Put each one in its own new folder, and do not run its scripts or install its packages on a machine that holds anything you care about. The links work for 6 hours; download again for fresh ones.
                    </p>
                </Card>
                <Card title="Paste evaluated results back" subtitle="A list of id, result (passed, partly or failed) and note, saved in one go.">
                    <PasteEvaluationsForm />
                </Card>
            </section>

            <section id="builds" className="mt-4">
                <Card title="Downloads for testers" subtitle="This is exactly what testers see at the top of their page. A new version shows up here by itself when it is published, marked Latest, and the one before it becomes Old. Files are on the public repository's releases, so anyone with a file's own link could get it.">
                    <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
                        <span>
                            Send testers this link: <code className="select-all text-fg">{SITE_URL}/testers</code>
                        </span>
                        <CopyButton text={`${SITE_URL}/testers`} label="Copy link" />
                    </div>
                    <Builds lines={productLines([...builds.filter((b) => !b.removedAt).map(offerOfBuild), ...published_])} empty="Nothing published yet. The next version that is published shows up here by itself, or you can upload a .vsix below." />
                    <details className="mt-4 text-[13px]">
                        <summary className="cursor-pointer font-medium text-fg">Upload a .vsix by hand</summary>
                        <div className="mt-2">
                            <BuildForm />
                        </div>
                    </details>
                    <div className="mt-3">
                        <VersionRecord
                            lines={versionRecord([...builds, ...published_.filter((o) => o.product === 'extension').map(buildOfOffer)], released)}
                            open
                            manage={(build) => build.path ? (
                                <form action={removeBuildAction}>
                                    <input type="hidden" name="id" value={build.id} />
                                    <button type="submit" className="text-[12.5px] text-muted underline hover:text-bad">
                                        Remove file
                                    </button>
                                </form>
                            ) : null}
                        />
                    </div>
                </Card>
            </section>

            <section id="testers" className="mt-4">
                <Card title="Testers" subtitle={`They sign in at ${SITE_URL}/testers with their own code. They never see the admin.`}>
                    <AddTesterForm siteUrl={SITE_URL} />
                    {testers.length ? (
                        <ul className="mt-3 grid grid-cols-1 gap-1.5 text-[13px] md:grid-cols-2 xl:grid-cols-3">
                            {testers.map((tester) => {
                                const theirs = submissions.filter((s) => s.testerId === tester.id);
                                return (
                                    <li key={tester.id} className="rounded-lg border border-line bg-bg/40 px-3 py-2">
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                            <span className="min-w-0 flex-1 font-medium text-fg">{tester.name}</span>
                                            <span className="tabular-nums text-muted">{theirs.length === 1 ? '1 run' : `${theirs.length} runs`}</span>
                                            {!tester.active ? <span className="text-faint">Turned off</span> : null}
                                            <form action={setTesterActiveAction}>
                                                <input type="hidden" name="id" value={tester.id} />
                                                {tester.active ? null : <input type="hidden" name="active" value="on" />}
                                                <button type="submit" className="text-[12.5px] text-muted hover:text-fg hover:underline">
                                                    {tester.active ? 'Turn off' : 'Turn on'}
                                                </button>
                                            </form>
                                            <RenewCodeForm id={tester.id} siteUrl={SITE_URL} />
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <p className="mt-3 text-[13px] text-faint">No testers yet. Add one and send them the code.</p>
                    )}
                </Card>
            </section>

            <section className="mt-4">
                <Card title="Coverage" subtitle={`Tasks by version: runs, then average Output, Clarity and Speed out of 5. The newest ${shownVersions.length} versions.`}>
                    <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                        {shownVersions.map((version) => (
                            <details key={version} className="rounded-lg border border-line bg-bg/40 px-3 py-2 text-[12.5px] text-muted">
                                <summary className="cursor-pointer">
                                    <span className="font-medium tabular-nums text-fg">{version}</span>: {missing[version]!.length ? `${missing[version]!.length} of ${TEST_TASKS.length} tasks still need a run` : 'every task has a run'}
                                </summary>
                                <ul className="mt-1.5 grid list-disc gap-0.5 pl-4">
                                    {missing[version]!.map((task) => (
                                        <li key={task.id}>{task.title}</li>
                                    ))}
                                </ul>
                            </details>
                        ))}
                    </div>
                    {GROUPS.map((group) => (
                        <div key={group.id} className="mt-4 overflow-x-auto rounded-lg border border-line">
                            <table className="w-full min-w-160 text-[12.5px]">
                                <thead className="bg-panel-2 text-left text-[11px] uppercase tracking-wide text-muted">
                                    <tr>
                                        <th scope="col" className="px-3 py-2 font-medium">{group.title}</th>
                                        {shownVersions.map((version) => (
                                            <th key={version} scope="col" className="w-44 px-3 py-2 font-medium tabular-nums">
                                                {version}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows
                                        .filter((row) => row.task.group === group.id)
                                        .map((row) => (
                                            <tr key={row.task.id} className="border-t border-line">
                                                <td className="px-3 py-1.5 text-fg">
                                                    {row.task.title}
                                                    {row.task.tests === 'clarity' ? <span className="ml-2 text-[11.5px] text-faint">clarity</span> : null}
                                                </td>
                                                {shownVersions.map((version) => {
                                                    const cell = row.cells[version]!;
                                                    return (
                                                        <td key={version} className="px-3 py-1.5 tabular-nums text-muted" title={cell.runs ? `${cell.worked} of ${cell.runs} said it worked` : undefined}>
                                                            {cell.runs ? (
                                                                <>
                                                                    <span className="font-medium text-fg">{cell.runs}</span> · {cell.output} · {cell.clarity} · {cell.speed}
                                                                </>
                                                            ) : (
                                                                <span className="text-faint">missing</span>
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
                </Card>
            </section>

            <section id="device-problems" className="mt-4">
                <DeviceProblems rows={deviceProblems} />
            </section>

            <section id="fyx-reports" className="mt-4">
                <FyxReports reports={fyxReports} />
            </section>

            <section id="submissions" className="mt-4">
                <Card title="Every submission" subtitle={`By computer: ${computerCounts(submissions)}. ${filtered.length} of ${submissions.length}${filtered.length > SHOW_SUBMISSIONS ? `, showing the newest ${SHOW_SUBMISSIONS}` : ''}. ${submissions.filter(isWaiting).length} waiting. Open one to read it, download its zip and record the evaluation.`}>
                    <Filters filter={filter} versions={versions} />
                    {filtered.length ? (
                        <ul className="mt-3 grid gap-1.5">
                            {filtered.slice(0, SHOW_SUBMISSIONS).map((s) => (
                                <SubmissionRow key={s.id} s={s} />
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-3 text-[13px] text-faint">{submissions.length ? 'None match these filters.' : 'No runs yet. They appear here as testers send them.'}</p>
                    )}
                </Card>
            </section>

            <section className="mt-4">
                <details className="rounded-xl border border-line bg-panel p-4 text-[13px] text-muted">
                    <summary className="cursor-pointer font-medium text-fg">Add a run yourself</summary>
                    <p className="mb-3 mt-1">The same upload testers use, for a zip you have.</p>
                    {unavailable ? <p className="text-bad">{unavailable}</p> : <RunForm tasks={TEST_TASKS.map((t) => ({ id: t.id, title: t.title }))} versions={versions} prompts={(['clear', 'messy', 'unclear'] as const).map((kind) => ({ kind, label: PROMPT_NAMES[kind] }))} asOwner />}
                </details>
            </section>

            <section className="mt-4">
                <details className="rounded-xl border border-line bg-panel p-4 text-[13px] text-muted">
                    <summary className="cursor-pointer font-medium text-fg">The nightly automatic benchmark (the old test lab)</summary>
                    <p className="mt-2 max-w-3xl leading-relaxed">
                        The nightly GitHub run and the extension&rsquo;s &ldquo;Run a Test Task&rdquo; command still post their results, which feed the Learning page and the System map. They use this token, set as the LAB_TOKEN repository secret or the <code className="font-mono text-fg">freeagentcoder.labToken</code> setting. It changes if the admin password or key secret changes.
                    </p>
                    <code className="mt-2 block select-all break-all rounded bg-bg px-3 py-2 font-mono text-[12.5px] text-fg">{token ?? 'Set ADMIN_PASSWORD first.'}</code>
                </details>
            </section>
        </main>
    );
}
