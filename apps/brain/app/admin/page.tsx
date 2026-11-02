import type { Metadata } from 'next';
import { adminPassword, isSignedIn } from '@/lib/admin';
import { extTrialPeople } from '@/lib/extTrial';
import { marketTrend } from '@/lib/stats';
import { providerLabel } from '@/lib/ai';
import { forecast, PROVIDER_NAMES, usable } from '@/lib/insights';
import { readKeyLinks } from '@/lib/keylinks';
import { kvConfigured } from '@/lib/kv';
import { REGULAR_DAYS } from '@/lib/score';
import { BarList, Card, colorFor, Donut, Funnel, Kpi, Lines, Meter, StackedBars } from './charts';
import { adminData } from './data';
import { InsightList } from './insight-list';
import { Login } from './login';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const PHOTOS = new Set(['pexels', 'pixabay', 'unsplash']);
const n = (value: number) => Math.round(value).toLocaleString('en-US');
const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);
/** Change from `before` to `now` as a fraction, or null when there is nothing to compare with. */
const change = (now: number, before: number) => (before > 0 ? (now - before) / before : null);
const name = (provider: string) => PROVIDER_NAMES[provider] ?? providerLabel(provider);

/**
 * The admin Overview: what to do next (computed from the real numbers), the
 * headline figures with their trend, and the charts behind them. Everything
 * shown is a count: no code, no prompts, no keys.
 */
export default async function AdminPage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto w-full max-w-5xl px-4 py-10">
                <Login configured={!!adminPassword()} />
            </main>
        );
    }

    const [{ market, stats, score, trialDays, trialSettings, pool, models, actions }, keyLinks] = await Promise.all([adminData(), readKeyLinks()]);
    const [marketChange, trialWeek] = await Promise.all([market ? marketTrend(market.installs) : null, extTrialPeople(7)]);
    const oldestFirst = [...trialDays].reverse();
    const days = oldestFirst.map((d) => d.day);
    const today = trialDays[0];
    const f = forecast(trialDays);
    const tasks = stats.daily;
    const tasks7 = sum(tasks.slice(-7).map((d) => d.tasks));
    const tasksPrev7 = sum(tasks.slice(0, 7).map((d) => d.tasks));
    const done14 = sum(tasks.map((d) => d.done));
    const ended14 = done14 + sum(tasks.map((d) => d.failed));
    const success = ended14 ? Math.round((done14 / ended14) * 100) : null;
    const modelKeys = pool.filter((k) => !PHOTOS.has(k.provider));
    const ready = modelKeys.filter((k) => usable({ ...k, state: k.health?.state, okToday: 0, failedToday: 0 }) && !k.resting);
    const photoKeys = pool.filter((k) => PHOTOS.has(k.provider) && k.enabled && k.health?.state !== 'invalid');
    const providerTotals = new Map<string, number>();
    for (const d of trialDays) for (const [p, v] of Object.entries(d.providers)) providerTotals.set(p, (providerTotals.get(p) ?? 0) + v);
    const providers = [...providerTotals].sort((a, b) => b[1] - a[1]).map(([p]) => p);
    const acts = actions.filter((a) => a.severity === 'act').length;
    const watches = actions.filter((a) => a.severity === 'watch').length;

    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
                    <p className="mt-1 text-[13.5px] text-muted">
                        {acts ? <span className="font-medium text-bad">{acts} to act on</span> : <span className="font-medium text-ok">Nothing urgent</span>}
                        {watches ? <span> · {watches} to watch</span> : null} · free-trial numbers are this site&rsquo;s own; task and model numbers come from installs that share counts
                    </p>
                </div>
                <div className="flex gap-2">
                    <a href="/admin/ask" className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-semibold text-accent-fg hover:brightness-110">
                        Ask the data
                    </a>
                    <a href="/admin/system" className="rounded-md border border-line px-3 py-1.5 text-[13px] text-muted hover:border-accent hover:text-fg">
                        Open the live system map →
                    </a>
                </div>
            </div>

            <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Kpi label="Installs" value={market ? n(market.installs) : '—'} hint={market ? `${marketChange?.week == null ? '' : `${marketChange.week >= 0 ? '+' : ''}${n(marketChange.week)} this week · `}${n(market.downloads)} downloads${market.ratings ? ` · ${market.rating.toFixed(1)}★` : ''}` : 'Marketplace not reachable'} />
                <Kpi label="Active this week" value={n(stats.active.week)} delta={stats.active.lastWeek ? change(stats.active.week, stats.active.lastWeek) : null} hint={`Each install once · ${n(stats.used.week)} ran a task · ${n(stats.active.today)} today · ${n(stats.active.month)} in 30 days · ${n(trialWeek)} on the trial`} trend={tasks.map((d) => d.people)} />
                <Kpi label="Tasks, 7 days" value={n(tasks7)} delta={change(tasks7, tasksPrev7)} hint={success === null ? 'No finished tasks yet' : `${success}% finished (14 days)`} trend={tasks.map((d) => d.tasks)} tone={success !== null && success < 70 ? 'bad' : undefined} />
                <Kpi label="Quality score" value={score.score === null ? '—' : String(score.score)} hint={score.early ? 'Early: under 50 tasks' : `${n(score.tasks)} tasks · ${n(score.regularUsers)} regular users`} trend={score.trend.map((d) => d.score)} />
                <Kpi label="Trial users today" value={n(today?.installs ?? 0)} delta={f.newInstallsLastWeek ? change(f.newInstallsThisWeek, f.newInstallsLastWeek) : null} hint={`${n(f.newInstallsThisWeek)} new this week`} trend={oldestFirst.map((d) => d.installs)} />
                <Kpi
                    label="Trial requests today"
                    value={n(today?.requests ?? 0)}
                    delta={f.growth}
                    hint={`${trialSettings.dailyCap ? Math.round(((today?.requests ?? 0) / trialSettings.dailyCap) * 100) : 0}% of the ${n(trialSettings.dailyCap)} cap`}
                    trend={oldestFirst.map((d) => d.requests)}
                    tone={(today?.refusedClosed ?? 0) > 0 ? 'bad' : undefined}
                />
            </section>

            <section className="mt-4 grid gap-4 lg:grid-cols-[1.7fr_1fr]">
                <Card title="What to do next" subtitle="Worked out from the numbers below: fix the red ones first.">
                    <InsightList items={actions} />
                </Card>
                <div className="grid content-start gap-4">
                    <Card title="Capacity today" subtitle="The free trial against its limits.">
                        <div className="grid gap-4">
                            <Meter label="Requests for everyone" value={today?.requests ?? 0} max={trialSettings.dailyCap} detail={today?.refusedClosed ? `${n(today.refusedClosed)} turned away by the cap today` : undefined} />
                            <Meter label="Model keys ready" value={ready.length} max={Math.max(1, modelKeys.length)} detail={`${n(modelKeys.length - ready.length)} resting, benched, off or invalid`} />
                            <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                                <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                                    <div className="text-muted">Requests a day</div>
                                    <div className="text-lg font-semibold tabular-nums">{n(f.thisWeek)}</div>
                                    <div className="text-[11.5px] text-faint">7-day average</div>
                                </div>
                                <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                                    <div className="text-muted">In two weeks</div>
                                    <div className={`text-lg font-semibold tabular-nums ${f.inTwoWeeks > trialSettings.dailyCap ? 'text-bad' : ''}`}>{n(f.inTwoWeeks)}</div>
                                    <div className="text-[11.5px] text-faint">{f.peopleGrowth === null ? 'Not enough history' : `People ${f.peopleGrowth >= 0 ? '+' : ''}${Math.round(f.peopleGrowth * 100)}% a week`}</div>
                                </div>
                            </div>
                            <p className="text-[12px] text-muted">
                                Photo keys: {photoKeys.length ? photoKeys.map((k) => name(k.provider)).join(', ') : <span className="text-bad">none</span>} · Tokens today:{' '}
                                <span className="tabular-nums text-fg">{n(today?.tokens ?? 0)}</span>
                            </p>
                        </div>
                    </Card>
                    <Card title="From install to regular user" subtitle={`Where people drop off. Active means it shared counts in the last 30 days; regular means seen on ${REGULAR_DAYS}+ days.`}>
                        <Funnel
                            steps={[
                                { label: 'Installed', value: market?.installs ?? 0, hint: 'Marketplace, all time' },
                                { label: 'Active, 30 days', value: stats.active.month, hint: 'Installs that shared counts in the last 30 days' },
                                { label: 'Regular users', value: score.regularUsers, hint: `Seen on ${REGULAR_DAYS} or more days` },
                            ]}
                        />
                        <p className="mt-3 text-[12px] text-muted">
                            Active this week <span className="tabular-nums text-fg">{n(stats.active.week)}</span> · today <span className="tabular-nums text-fg">{n(stats.active.today)}</span>
                        </p>
                    </Card>
                </div>
            </section>

            <section className="mt-4 grid gap-4 lg:grid-cols-[1.7fr_1fr]">
                <Card title="Free trial: answers a day, by provider" subtitle="Last 14 days. Hover a bar for the split.">
                    <StackedBars labels={days} series={providers.map((p, i) => ({ name: name(p), color: colorFor(p, i), values: oldestFirst.map((d) => d.providers[p] ?? 0) }))} empty="No free-trial requests in the last 14 days." />
                </Card>
                <Card title="Where the answers came from" subtitle="Share of free-trial answers per provider, 14 days.">
                    <Donut parts={providers.map((p, i) => ({ name: name(p), value: providerTotals.get(p) ?? 0, color: colorFor(p, i) }))} empty="No answers yet." />
                </Card>
            </section>

            <section className="mt-4 grid gap-4 lg:grid-cols-2">
                <Card title="Tasks a day" subtitle="Finished and failed, last 14 days, from installs that share counts.">
                    <StackedBars
                        labels={tasks.map((d) => d.day)}
                        series={[
                            { name: 'Finished', color: 'var(--ok)', values: tasks.map((d) => d.done) },
                            { name: 'Failed', color: 'var(--bad)', values: tasks.map((d) => d.failed) },
                            { name: 'Other', color: 'var(--faint)', values: tasks.map((d) => Math.max(0, d.tasks - d.done - d.failed)) },
                        ]}
                        empty="No task counts yet."
                    />
                </Card>
                <Card title="Free-trial people a day" subtitle="Everyone who used the trial, and how many were new, last 14 days.">
                    <Lines
                        labels={days}
                        series={[
                            { name: 'People', color: 'var(--accent)', values: oldestFirst.map((d) => d.installs) },
                            { name: 'New', color: '#22d3ee', values: oldestFirst.map((d) => d.newInstalls) },
                            { name: 'Hit their limit', color: 'var(--warn)', values: oldestFirst.map((d) => d.reachedLimit) },
                        ]}
                        empty="No one has used the trial yet."
                    />
                </Card>
            </section>

            <section className="mt-4 grid gap-4 lg:grid-cols-3">
                <Card title="Quality score" subtitle="Per day, last 14 days (gaps: no tasks).">
                    <Lines labels={score.trend.map((d) => d.day)} series={[{ name: 'Score', color: 'var(--accent)', values: score.trend.map((d) => d.score) }]} max={100} empty="No scored tasks yet." />
                    {score.parts.length ? (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            {score.parts.map((p) => (
                                <div key={p.name} className="rounded-lg border border-line bg-bg/40 p-2" title={p.detail}>
                                    <div className="text-[11px] text-muted">
                                        {p.name} · {p.weight}%
                                    </div>
                                    <div className="text-[15px] font-semibold tabular-nums">{p.value ?? '—'}</div>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </Card>
                <Card title="What stops tasks" subtitle="Reported causes, 30 days.">
                    <BarList rows={stats.failures.slice(0, 8).map((x) => ({ label: x.cause, value: x.times, color: 'var(--bad)' }))} empty="Nothing reported." />
                </Card>
                <Card title="Models by real results" subtitle="Share of tasks finished, 14 days (20+ tasks is reliable).">
                    <ul className="grid gap-1.5 text-[12.5px]">
                        {[...models]
                            .sort((a, b) => b.tasks - a.tasks)
                            .slice(0, 8)
                            .map((m) => {
                                const share = m.tasks ? m.completed / m.tasks : 0;
                                return (
                                    <li key={`${m.tier}-${m.provider}-${m.model}`} className="flex items-center gap-2" title={`${m.provider}:${m.model}, ${m.tier}: ${m.completed} of ${m.tasks}`}>
                                        <span className="w-40 shrink-0 truncate text-fg">{m.model}</span>
                                        <span className="w-9 shrink-0 text-[11px] text-faint">{m.tier}</span>
                                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-panel-2">
                                            <span className="block h-full rounded-full" style={{ width: `${Math.max(3, share * 100)}%`, background: share >= 0.8 ? 'var(--ok)' : share >= 0.6 ? 'var(--warn)' : 'var(--bad)' }} />
                                        </span>
                                        <span className="w-16 shrink-0 text-right tabular-nums text-muted">
                                            {Math.round(share * 100)}% · {m.tasks}
                                        </span>
                                    </li>
                                );
                            })}
                        {!models.length ? <li className="text-faint">No outcomes yet.</li> : null}
                    </ul>
                    <a href="/admin/models" className="mt-3 inline-block text-[12px] text-accent hover:underline">
                        Every role and its models →
                    </a>
                </Card>
            </section>

            <section className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Card title="Keys people have" subtitle={`${n(stats.reportingInstalls)} installs reporting.`}>
                    <BarList rows={stats.keyHistogram.map((r) => ({ label: `${r.keys} ${r.keys === 1 ? 'key' : 'keys'}`, value: r.installs }))} empty="No reports yet." />
                </Card>
                <Card title="Providers people use" subtitle="Installs with a key from each.">
                    <BarList rows={stats.providers.slice(0, 8).map((r, i) => ({ label: name(r.provider), value: r.installs, color: colorFor(r.provider, i) }))} empty="No reports yet." />
                </Card>
                <Card title="Key links clicked" subtitle={`${n(keyLinks.total)} in 30 days: ${n(keyLinks.fromExtension)} from the extension, ${n(keyLinks.fromWeb)} from the site.`}>
                    <BarList rows={keyLinks.byProvider.slice(0, 8).map((r, i) => ({ label: name(r.provider), value: r.clicks, color: colorFor(r.provider, i) }))} empty="No clicks yet." />
                </Card>
                <Card title="Versions and platforms" subtitle="Installs seen this week that share counts.">
                    <BarList rows={[...stats.versions.slice(0, 5).map((r) => ({ label: `v${r.version}`, value: r.installs })), ...stats.platforms.map((r) => ({ label: r.platform, value: r.installs, color: 'var(--faint)' }))]} empty="No reports yet." />
                </Card>
            </section>

            <section className="mt-4 grid gap-4 md:grid-cols-2">
                <Card title="Fyx and learning" subtitle="Chores done with no AI model, and what the agent learned, 30 days.">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {[
                            ['Fyx chores', stats.totals.fyxTasks ?? stats.bySpecialist.fyx?.tasks ?? 0],
                            ['Tokens saved', stats.totals.fyxTokensSaved ?? 0],
                            ['Lessons learned', stats.totals.learnLessons ?? 0],
                            ['Shortcuts reused', stats.totals.shortcutRuns ?? 0],
                        ].map(([label, value]) => (
                            <div key={label as string} className="rounded-lg border border-line bg-bg/40 p-2.5">
                                <div className="text-[11px] text-muted">{label}</div>
                                <div className="text-lg font-semibold tabular-nums">{n(value as number)}</div>
                            </div>
                        ))}
                    </div>
                </Card>
                <Card title="Images" subtitle="Screenshots and pictures in tasks, 30 days.">
                    <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                            <div className="text-[11px] text-muted">Read on the computer</div>
                            <div className="text-lg font-semibold tabular-nums">{n(stats.totals.readLocally ?? 0)}</div>
                            <div className="text-[11px] text-faint">No API request</div>
                        </div>
                        <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                            <div className="text-[11px] text-muted">Sent to a model</div>
                            <div className="text-lg font-semibold tabular-nums">{n(stats.totals.readByModel ?? 0)}</div>
                        </div>
                    </div>
                </Card>
            </section>

            <section className="mt-4 grid gap-4 md:grid-cols-2">
                <Card title="Fyx on the desktop" subtitle="Installs that share counts: offered in FreeAgentCoder, added, and kept.">
                    <Funnel
                        steps={[
                            { label: 'Offered', value: stats.fyx.offered, hint: 'Saw “Want me on your desktop?” in FreeAgentCoder' },
                            { label: 'Opened its card', value: stats.fyx.opened, hint: 'From the New on the new-chat page, or the icon' },
                            { label: 'Clicked Add Fyx', value: stats.fyx.clicked },
                            { label: 'Installed', value: stats.fyx.installed, hint: 'Fyx has run on the computer' },
                            { label: 'Running this week', value: stats.fyx.running7 },
                            { label: 'Kept 7+ days', value: stats.fyx.kept7, hint: 'Installed a week or more and still running in the last two days' },
                        ]}
                    />
                </Card>
                <Card title="How Fyx is used" subtitle="Counts so far from the installs above.">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {[
                            ['Widget kept on', stats.fyx.widget, `of ${n(stats.fyx.running7)} running`],
                            ['Floating button on', stats.fyx.float, `opened ${n(stats.fyx.floatOpens)} times`],
                            ['Used this week', stats.fyx.used7, 'asked, shown or tapped'],
                            ['Asked', stats.fyx.asks, ''],
                            ['By voice', stats.fyx.voice, ''],
                            ['Show it', stats.fyx.showIt, 'screen sent to the agent'],
                            ['Do it', stats.fyx.doIt, 'to-do handed to the agent'],
                            ['Agent card used', stats.fyx.cardUsed, `of ${n(stats.fyx.cardShown)} shown`],
                            ['Closed unused', stats.fyx.cardClosed, stats.fyx.cardShown ? `${Math.round((stats.fyx.cardClosed / stats.fyx.cardShown) * 100)}% of shown: high means it annoys` : 'none shown yet'],
                        ].map(([label, value, hint]) => (
                            <div key={label as string} className="rounded-lg border border-line bg-bg/40 p-2.5">
                                <div className="text-[11px] text-muted">{label}</div>
                                <div className="text-lg font-semibold tabular-nums">{n(value as number)}</div>
                                {hint ? <div className="text-[11px] text-faint">{hint}</div> : null}
                            </div>
                        ))}
                    </div>
                </Card>
            </section>

            {!kvConfigured && (
                <p className="mt-6 rounded-lg border border-bad/40 bg-bad/10 p-4 text-sm text-bad">
                    Counts are held in this server&rsquo;s memory, so they reset on every deployment. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to keep them.
                </p>
            )}
            <p className="mt-6 text-[12px] text-faint">Marketplace figures are Microsoft&rsquo;s, cached for an hour. Keys are checked with their providers at most every 30 minutes when this page opens.</p>
        </main>
    );
}
