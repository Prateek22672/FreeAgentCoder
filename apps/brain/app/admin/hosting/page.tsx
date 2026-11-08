import type { Metadata } from 'next';
import { isSignedIn } from '@/lib/admin';
import { extTrialStats, type ExtTrialDay } from '@/lib/extTrial';
import { hostingSignals, overall, type Level, type Signal } from '@/lib/hostingSignals';
import { trialMonitor, type TrialMonitor } from '@/lib/trialRoute';
import { fellBackWords, WORKER_WHY } from '@/lib/trialWords';
import { Card } from '../charts';
import { AutoRefresh, Clock } from './live';

export const metadata: Metadata = { title: 'Hosting · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const n = (value: number) => value.toLocaleString('en-US');
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : 'none');

const DOT: Record<Level, string> = { ok: 'bg-ok', watch: 'bg-warn', act: 'bg-bad' };
const HEADLINE: Record<Level, string> = {
    ok: 'All good: nothing to do.',
    watch: 'Watch: nothing is broken. The notes below say what to keep an eye on.',
    act: 'Action needed: see the red items below.',
};

function Dot({ level, big = false }: { level: Level; big?: boolean }) {
    return <span aria-hidden className={`inline-block shrink-0 rounded-full ${big ? 'size-3.5' : 'size-2.5'} ${DOT[level]}`} />;
}

function SignalRow({ signal }: { signal: Signal }) {
    return (
        <li className="flex gap-3 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
            <span className="mt-1.5">
                <Dot level={signal.level} />
            </span>
            <div className="min-w-0">
                <p className="text-[13.5px] font-medium text-fg">{signal.title}</p>
                <p className="mt-0.5 text-[12.5px] text-muted">{signal.detail}</p>
                <p className={`mt-1 text-[12.5px] ${signal.level === 'act' ? 'text-bad' : signal.level === 'watch' ? 'text-warn' : 'text-faint'}`}>{signal.action}</p>
            </div>
        </li>
    );
}

function Now({ monitor }: { monitor: TrialMonitor }) {
    const w = monitor.window;
    const rows: [string, React.ReactNode][] = [
        ['Address', monitor.address ? <span className="break-all">{monitor.address}</span> : 'not set: everything on Vercel'],
        ['Health check', monitor.health ? <>{monitor.health.state === 'live' ? 'healthy' : `not healthy: ${monitor.health.detail ?? ''}`} · <Clock at={monitor.health.checkedAt} /></> : 'not checked (no address)'],
        [
            'Since',
            <>
                <Clock at={w.since} />: {n(w.cloudflare)} on Cloudflare · {n(w.vercel)} on Vercel · {n(w.fallbacks)} fell back · {n(w.errors)} Worker errors
            </>,
        ],
        ['Last Worker error', monitor.lastError ? <><Clock at={monitor.lastError.at} />, {WORKER_WHY[monitor.lastError.kind] ?? monitor.lastError.kind}</> : 'none recorded'],
        ['Daily cap worked out', monitor.capAt ? <><Clock at={monitor.capAt} />, {monitor.capBy === 'vercel' ? 'by this site' : 'by Cloudflare’s timer'}</> : 'not yet'],
    ];
    return (
        <Card title="Right now" subtitle="The last hour or two, and the checks behind the signals.">
            <dl className="grid gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-[11rem_1fr]">
                {rows.map(([label, value]) => (
                    <div key={label} className="contents">
                        <dt className="text-muted">{label}</dt>
                        <dd className="text-fg">{value}</dd>
                    </div>
                ))}
            </dl>
        </Card>
    );
}

function Week({ days }: { days: ExtTrialDay[] }) {
    return (
        <Card title="Last 7 days" subtitle="Trial requests by where they were answered, in UTC days. Vercel includes older versions and every fallback.">
            <div className="overflow-x-auto">
                <table className="w-full min-w-150 text-[12.5px]">
                    <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                        <tr>
                            {['Day', 'On Cloudflare', 'On Vercel', 'Share on Cloudflare', 'Fell back', 'Worker errors', 'Top reason'].map((h) => (
                                <th key={h} className="px-3 py-1.5 font-semibold">
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="tabular-nums">
                        {days.map((d) => {
                            const top = Object.entries(d.via.fellBack ?? {}).sort((a, b) => b[1] - a[1])[0];
                            return (
                                <tr key={d.day} className="border-t border-line">
                                    <td className="px-3 py-1.5 text-muted">{d.day}</td>
                                    <td className="px-3 py-1.5 text-fg">{n(d.via.cloudflare)}</td>
                                    <td className="px-3 py-1.5 text-fg">{n(d.via.vercel)}</td>
                                    <td className="px-3 py-1.5 text-fg">{pct(d.via.cloudflare, d.via.cloudflare + d.via.vercel)}</td>
                                    <td className={`px-3 py-1.5 ${d.via.fallbacks ? 'text-warn' : 'text-fg'}`}>{n(d.via.fallbacks)}</td>
                                    <td className={`px-3 py-1.5 ${d.via.errors ? 'text-warn' : 'text-fg'}`}>{n(d.via.errors)}</td>
                                    <td className="px-3 py-1.5 text-muted">{top ? `${fellBackWords(top[0])} (${n(top[1])})` : 'none'}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </Card>
    );
}

function Reasons({ days }: { days: ExtTrialDay[] }) {
    const total: Record<string, number> = {};
    for (const d of days) for (const [why, count] of Object.entries(d.via.fellBack ?? {})) total[why] = (total[why] ?? 0) + count;
    const rows = Object.entries(total).sort((a, b) => b[1] - a[1]);
    return (
        <Card title="Why requests fell back, last 7 days" subtitle="As each extension said it (0.6.8 and later). Every one was answered by Vercel within seconds.">
            {rows.length ? (
                <ul className="grid gap-1 text-[12.5px]">
                    {rows.map(([why, count]) => (
                        <li key={why} className="flex justify-between gap-4 border-t border-line pt-1 first:border-t-0 first:pt-0">
                            <span className="text-fg">{fellBackWords(why)}</span>
                            <span className="tabular-nums text-muted">{n(count)}</span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-[12.5px] text-muted">None.</p>
            )}
        </Card>
    );
}

function ByItself() {
    return (
        <Card title="What happens by itself" subtitle="No one has to be watching for these.">
            <ol className="grid list-decimal gap-1.5 pl-5 text-[12.5px] text-muted">
                <li>
                    <span className="text-fg">Within seconds:</span> a request Cloudflare cannot answer goes to Vercel and is answered there (the extension does this).
                </li>
                <li>
                    <span className="text-fg">Within a minute:</span> after 3 failures in a row an extension skips Cloudflare for 10 minutes, then tries again, and stays if it answers.
                </li>
                <li>
                    <span className="text-fg">Within a day:</span> while Cloudflare is unhealthy, or 10 or more and a quarter of the last hour fell back, extensions are told to use Vercel, and told to go back once it recovers.
                </li>
                <li>
                    <span className="text-fg">Every 10 minutes:</span> Cloudflare’s timer works out the shared daily cap, so no request has to.
                </li>
            </ol>
            <p className="mt-3 text-[12px] text-faint">
                Places to look: <a className="text-accent underline" href="/admin/keys">Keys & trial</a> (the address and the Worker’s settings) ·{' '}
                <a className="text-accent underline" href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">
                    Cloudflare
                </a>{' '}
                (Workers & Pages, freeagentcoder-trial: Logs, Triggers) ·{' '}
                <a className="text-accent underline" href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">
                    Vercel
                </a>{' '}
                (Usage: CPU and memory against the free plan)
            </p>
        </Card>
    );
}

export default async function HostingPage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto max-w-xl px-4 py-16 text-fg">
                <p>
                    Sign in on <a href="/admin" className="text-accent underline">the admin page</a> first.
                </p>
            </main>
        );
    }
    const [monitor, days] = await Promise.all([trialMonitor().catch(() => undefined), extTrialStats(7).catch(() => [] as ExtTrialDay[])]);
    const signals = hostingSignals(monitor, days[0]);
    const level = overall(signals);
    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <AutoRefresh />
            <h1 className="text-2xl font-semibold tracking-tight">Hosting</h1>
            <p className="mt-1 max-w-3xl text-[13.5px] text-muted">
                Where the free trial runs (Cloudflare, with Vercel behind it), how it is going, and whether anyone needs to do anything. Judged from the numbers by itself, and drawn again every minute.
            </p>
            <section className="mt-5 flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
                <Dot level={level} big />
                <p className="text-[14.5px] font-medium text-fg">{HEADLINE[level]}</p>
            </section>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <Card title="Signals" subtitle="Each one: how it is, the numbers, and what to do.">
                    <ul>
                        {signals.map((s) => (
                            <SignalRow key={s.key} signal={s} />
                        ))}
                    </ul>
                </Card>
                <div className="grid content-start gap-4">
                    {monitor ? <Now monitor={monitor} /> : null}
                    <ByItself />
                </div>
            </div>
            <div className="mt-4 grid gap-4">
                <Week days={days} />
                <Reasons days={days} />
            </div>
        </main>
    );
}
