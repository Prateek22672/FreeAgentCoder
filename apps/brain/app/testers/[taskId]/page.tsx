import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { adminPassword } from '@/lib/admin';
import { currentTester, listSubmissions, uploadsUnavailable } from '@/lib/testing';
import { GROUPS, PROMPT_NAMES, STARTERS, starterUrl, taskById } from '@/lib/testTasks';
import type { PromptKind } from '@/lib/testRules';
import { CopyButton } from '../copy-button';
import { TesterLogin } from '../login';
import { RunForm } from '../run-form';
import { pickVersion } from '../versions';
import { VersionPicker } from '../version-picker';

export const metadata: Metadata = { title: 'Testing a task', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
    return (
        <li className="grid grid-cols-[1.75rem_1fr] gap-3">
            <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-panel-2 text-[13px] font-semibold tabular-nums text-fg">
                {number}
            </span>
            <div className="min-w-0 pb-6">
                <h2 className="pt-0.5 text-[15px] font-semibold">{title}</h2>
                <div className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{children}</div>
            </div>
        </li>
    );
}

/** One task, as numbered steps from picking a version to sending the zip back. */
export default async function TaskPage({ params, searchParams }: { params: Promise<{ taskId: string }>; searchParams: Promise<{ v?: string }> }) {
    const tester = await currentTester();
    if (!tester) return <TesterLogin configured={!!adminPassword()} />;
    const { taskId } = await params;
    const task = taskById(taskId);
    if (!task) notFound();

    const { v } = await searchParams;
    const submissions = await listSubmissions();
    const { version, versions, published, testing } = await pickVersion(v, submissions);
    const starter = task.starter ? STARTERS.find((s) => s.id === task.starter) : undefined;
    const clarity = task.tests === 'clarity';
    const prompts: { kind: PromptKind; text: string }[] = [
        { kind: 'clear', text: task.clearPrompt },
        { kind: 'messy', text: task.messyPrompt },
        ...(task.unclearPrompt ? [{ kind: 'unclear' as const, text: task.unclearPrompt }] : []),
    ];
    // On a clarity task the unclear prompt is the test, so it comes first.
    if (clarity) prompts.reverse();
    const runs = submissions.filter((s) => s.taskId === task.id && s.version === version).length;
    const unavailable = uploadsUnavailable();
    const groupTitle = GROUPS.find((g) => g.id === task.group)?.title;

    return (
        <main className="mx-auto w-full max-w-4xl px-4 pb-16 pt-6 text-fg">
            <a href={`/testers?v=${encodeURIComponent(version)}`} className="text-[13px] text-muted hover:text-fg">
                ← All tasks
            </a>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">{task.title}</h1>
            <p className="mt-1 text-[13px] text-muted">
                {groupTitle} · about {task.minutes} minutes · {runs ? `${runs === 1 ? '1 run' : `${runs} runs`} on ${version} so far` : <span className="font-medium text-warn">needs a run on {version}</span>}
            </p>
            {clarity ? (
                <p className="mt-3 rounded-lg border border-line bg-panel p-3 text-[13.5px] leading-relaxed text-muted">
                    <span className="font-semibold text-fg">This one tests clarity.</span> The right behaviour is that the agent asks before it starts, so use the unclear prompt first. If it starts blindly, that is the finding: let it finish and say so in your answers.
                </p>
            ) : null}

            <ol className="mt-6">
                <Step number={1} title="Pick the version you are testing">
                    <p className="mb-2">It is shown next to FreeAgentCoder in the VS Code Extensions panel.</p>
                    <VersionPicker basePath={`/testers/${task.id}`} version={version} versions={versions} published={published} testing={testing} />
                    {testing ? (
                        <p className="mt-2">
                            Testing {testing}? Install it from <a href="/testers" className="text-accent underline">your home page</a> first.
                        </p>
                    ) : null}
                </Step>

                {starter ? (
                    <Step number={2} title="Download the project and unzip it">
                        <p>
                            {starter.about} Use this project for the task, not an empty folder. Start from a fresh copy for every run.
                        </p>
                        <a href={starterUrl(starter.id)} download className="mt-2 inline-block rounded-md bg-accent px-3 py-1.5 text-[13.5px] font-semibold text-accent-fg hover:brightness-110">
                            Download {starter.id}.zip
                        </a>
                    </Step>
                ) : (
                    <Step number={2} title="Make a new, empty folder">
                        <p>This task starts from nothing, so give it a folder of its own.</p>
                    </Step>
                )}

                <Step number={3} title="Open the folder in VS Code">
                    <p>
                        File, Open Folder, then pick {starter ? `the ${starter.id} folder you just unzipped` : 'your new folder'}. Then open the FreeAgentCoder panel and start a new chat.
                    </p>
                </Step>

                <Step number={4} title="Copy one prompt">
                    <p className="mb-2">Use it just as written, typos included. Real people type like this, and that is what we are testing.</p>
                    <ul className="grid gap-2">
                        {prompts.map((prompt) => (
                            <li key={prompt.kind} className="rounded-lg border border-line bg-panel p-3">
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-[12px] font-semibold uppercase tracking-wide text-faint">{PROMPT_NAMES[prompt.kind]}</span>
                                    <CopyButton text={prompt.text} />
                                </div>
                                <p className="mt-1.5 whitespace-pre-wrap text-[14px] text-fg">{prompt.text}</p>
                            </li>
                        ))}
                    </ul>
                    {task.answerIfAsked ? (
                        <div className="mt-2 rounded-lg border border-line bg-bg/40 p-3">
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-[12px] font-semibold uppercase tracking-wide text-faint">If it asks you something, answer</span>
                                <CopyButton text={task.answerIfAsked} />
                            </div>
                            <p className="mt-1.5 text-[14px] text-fg">{task.answerIfAsked}</p>
                        </div>
                    ) : null}
                </Step>

                <Step number={5} title="Run it and let it finish">
                    <p>Paste the prompt and send it. Do not help it along unless it asks you something. Approve what it asks to run, as you normally would.</p>
                    <p className="mt-1.5">
                        Note the line at the end of the chat, like &ldquo;12 steps · 3m 20s · 41K tokens&rdquo;. You will need the time and the tokens.
                    </p>
                </Step>

                <Step number={6} title="See how it did">
                    <ul className="grid list-disc gap-1 pl-5">
                        {task.checks.map((check) => (
                            <li key={check}>{check}</li>
                        ))}
                    </ul>
                </Step>

                <Step number={7} title="Export the chat">
                    <p>
                        Open <span className="font-medium text-fg">Chat history</span> (the clock at the top of the FreeAgentCoder panel) and press <span className="font-medium text-fg">Export this chat</span>, or type <span className="font-mono text-[13px] text-fg">/export</span>. On a version without it, type <span className="font-mono text-[13px] text-fg">export this chat as markdown</span>. Either way the whole chat lands in the project as a Markdown file, so it goes inside the zip.
                    </p>
                </Step>

                <Step number={8} title="Zip the project">
                    <p>
                        Type <span className="font-mono text-[13px] text-fg">zip this project</span> to FreeAgentCoder. It leaves node_modules and .env out and tells you where the zip is.
                    </p>
                </Step>

                <Step number={9} title="Upload the zip and answer a few questions">
                    {unavailable ? (
                        <p className="text-bad">{unavailable}</p>
                    ) : (
                        <div className="mt-1 rounded-xl border border-line bg-panel p-4">
                            <RunForm taskId={task.id} version={version} prompts={prompts.map((p) => ({ kind: p.kind, label: PROMPT_NAMES[p.kind] }))} nextHref={`/testers?v=${encodeURIComponent(version)}`} />
                        </div>
                    )}
                </Step>
            </ol>
        </main>
    );
}
