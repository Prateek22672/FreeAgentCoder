import type { Metadata } from 'next';
import { adminPassword } from '@/lib/admin';
import { publishedVersions } from '@/lib/marketplace';
import { buildOfOffer, offerOfBuild, productLines, publicBuilds } from '@/lib/publicBuilds';
import { coverage, currentTester, lastDownloaded, listBuilds, listSubmissions, liveBuilds, versionRecord, type Submission } from '@/lib/testing';
import { GROUPS, PROMPT_NAMES, taskById, TEST_TASKS } from '@/lib/testTasks';
import { Builds } from './builds';
import { VersionRecord } from './version-record';
import { TesterLogin } from './login';
import { pickVersion } from './versions';
import { VersionPicker } from './version-picker';

export const metadata: Metadata = { title: 'Testing', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const STATUS = {
    passed: { label: 'Passed', tone: 'text-ok' },
    partly: { label: 'Partly passed', tone: 'text-warn' },
    failed: { label: 'Failed', tone: 'text-bad' },
} as const;

const shortDate = (at: number) => new Date(at).toISOString().slice(0, 10);

function statusOf(submission: Submission) {
    if (!submission.evaluation) return <span className="text-muted">Waiting to be evaluated</span>;
    const status = STATUS[submission.evaluation.result];
    return <span className={status.tone}>{status.label}</span>;
}

/** A tester's home: pick a version, see what still needs a run, and see their own runs. */
export default async function TestersPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
    const tester = await currentTester();
    if (!tester) return <TesterLogin configured={!!adminPassword()} />;

    const { v } = await searchParams;
    const submissions = await listSubmissions();
    const { version, versions, published, testing } = await pickVersion(v, submissions);
    const [gotMac, gotLinux, [uploaded, published_, released, gotExtension, gotFyx]] = await Promise.all([lastDownloaded(tester.id, 'fyx-mac').catch(() => undefined), lastDownloaded(tester.id, 'fyx-linux').catch(() => undefined), Promise.all([listBuilds().catch(() => []), publicBuilds(), publishedVersions(), lastDownloaded(tester.id).catch(() => undefined), lastDownloaded(tester.id, 'fyx').catch(() => undefined)])]);
    const lines = productLines([...liveBuilds(uploaded).map(offerOfBuild), ...published_]);
    const allBuilds = [...uploaded, ...published_.filter((o) => o.product === 'extension').map(buildOfOffer)];
    // Only counts per task leave this page's server part: never another tester's name, notes or files.
    const { rows, missing } = coverage(submissions, versions);
    const byTask = new Map(rows.map((row) => [row.task.id, row.cells[version]!.runs]));
    const mine = submissions.filter((s) => s.testerId === tester.id);
    const mineOnVersion = new Set(mine.filter((s) => s.version === version).map((s) => s.taskId));
    const covered = TEST_TASKS.length - (missing[version]?.length ?? 0);

    return (
        <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-6 text-fg">
            <h1 className="text-2xl font-semibold tracking-tight">Hi {tester.name}</h1>
            <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-muted">
                Thanks for testing. Pick a task, run it in FreeAgentCoder the way you normally would, then send back the zip and a few answers. The common everyday jobs matter most, so start there.
            </p>

            <Builds lines={lines} got={{ extension: gotExtension, fyx: gotFyx, 'fyx-mac': gotMac, 'fyx-linux': gotLinux }} empty="There is no test version to download right now. As soon as one is published it shows up here, marked Latest." />
            <div className="mt-3">
                <VersionRecord lines={versionRecord(allBuilds, released)} />
            </div>

            <section className="mt-5 rounded-xl border border-line bg-panel p-4">
                <h2 className="text-[13.5px] font-semibold">Which version are you testing?</h2>
                <p className="mt-0.5 text-[12.5px] text-muted">You can see it in VS Code: Extensions panel, FreeAgentCoder, next to its name.</p>
                <div className="mt-3">
                    <VersionPicker basePath="/testers" version={version} versions={versions} published={published} testing={testing} />
                </div>
                <p className="mt-3 text-[13px] text-muted">
                    <span className="font-medium text-fg tabular-nums">
                        {covered} of {TEST_TASKS.length}
                    </span>{' '}
                    tasks have a run on {version}. The ones marked &ldquo;Needs a run&rdquo; help most.
                </p>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-panel-2">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(covered / TEST_TASKS.length) * 100}%` }} />
                </div>
                <p className="mt-2 text-[12.5px] tabular-nums text-faint">Tasks still needing a run: {versions.map((v) => `${v}: ${missing[v]!.length}`).join(' · ')}</p>
            </section>

            {GROUPS.map((group) => (
                <section key={group.id} className="mt-7">
                    <h2 className="text-[17px] font-semibold tracking-tight">{group.title}</h2>
                    <p className="mt-0.5 text-[13px] text-muted">{group.about}</p>
                    <ul className="mt-3 grid gap-2">
                        {TEST_TASKS.filter((task) => task.group === group.id).map((task) => {
                            const runs = byTask.get(task.id) ?? 0;
                            return (
                                <li key={task.id}>
                                    <a href={`/testers/${task.id}?v=${encodeURIComponent(version)}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-panel px-3.5 py-2.5 hover:border-accent">
                                        <span className="min-w-0 flex-1 basis-60 text-[14px] font-medium">{task.title}</span>
                                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
                                            {task.tests === 'clarity' ? <span className="rounded border border-line-strong px-1.5 py-0.5 text-[11.5px]">Tests clarity</span> : null}
                                            {task.starter ? <span>Comes with a project</span> : null}
                                            <span className="tabular-nums">About {task.minutes} min</span>
                                            {mineOnVersion.has(task.id) ? <span className="text-ok">You ran this</span> : null}
                                            {runs ? <span className="tabular-nums">{runs === 1 ? '1 run' : `${runs} runs`}</span> : <span className="font-medium text-warn">Needs a run</span>}
                                        </span>
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}

            <section className="mt-8">
                <h2 className="text-[17px] font-semibold tracking-tight">Your runs</h2>
                {mine.length ? (
                    <div className="mt-3 overflow-x-auto rounded-lg border border-line">
                        <table className="w-full text-[13px]">
                            <thead className="bg-panel text-left text-[11px] uppercase tracking-wide text-muted">
                                <tr>
                                    {['Task', 'Version', 'Prompt', 'Worked', 'Ratings', 'Sent', 'Status'].map((h) => (
                                        <th key={h} scope="col" className="px-3 py-2 font-medium">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {mine.map((s) => (
                                    <tr key={s.id} className="border-t border-line text-muted">
                                        <td className="px-3 py-2 text-fg">{taskById(s.taskId)?.title ?? s.taskId}</td>
                                        <td className="px-3 py-2 tabular-nums">{s.version}</td>
                                        <td className="px-3 py-2">{PROMPT_NAMES[s.prompt]}</td>
                                        <td className="px-3 py-2 capitalize">{s.worked}</td>
                                        <td className="px-3 py-2 tabular-nums" title="Output, Clarity, Speed">
                                            {s.output} · {s.clarity} · {s.speed}
                                        </td>
                                        <td className="px-3 py-2 tabular-nums">{shortDate(s.at)}</td>
                                        <td className="px-3 py-2">{statusOf(s)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p className="mt-2 text-[13.5px] text-muted">Nothing yet. Your runs show up here once you send them.</p>
                )}
            </section>
        </main>
    );
}
