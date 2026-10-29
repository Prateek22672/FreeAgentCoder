import type { Metadata } from 'next';
import { isSignedIn } from '@/lib/admin';
import { providerLabel } from '@/lib/ai';
import { PROVIDER_NAMES } from '@/lib/insights';
import { CAP_SHARE, type ProviderCapacity, type TrialCapacity } from '@/lib/capacity';
import { POOL_PROVIDERS } from '@/lib/keypool';
import { settingsNeedStore, storeName } from '@/lib/kv';
import { Card, colorFor } from '../charts';
import { adminData } from '../data';
import { ExtTrial, KeyPool } from '../engine-forms';
import { InsightList } from '../insight-list';

export const metadata: Metadata = { title: 'Keys & trial · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const PHOTOS = new Set(['pexels', 'pixabay', 'unsplash']);
/** The actions about keys and the trial, shown above the pool. */
const KEY_ACTIONS = new Set(['store', 'trial-off', 'no-plan', 'invalid', 'no-model-keys', 'missing-providers', 'photos', 'photos-backup', 'cap-ran-out', 'per-install', 'trial-failures', 'near-cap', 'growth', 'bonus', 'benched', 'first-used-up']);
const n = (value: number) => Math.round(value).toLocaleString('en-US');
const name = (provider: string) => PROVIDER_NAMES[provider] ?? providerLabel(provider);
const millions = (tokens: number) => (tokens >= 1e9 ? `${(tokens / 1e9).toFixed(1)}B` : tokens >= 1e6 ? `${Math.round(tokens / 1e6)}M` : `${Math.round(tokens / 1e3)}K`);
const SOURCE: Record<ProviderCapacity['source'], string> = {
    published: 'its published limit',
    measured: 'what its keys answered the day they ran out',
    cautious: 'a cautious figure, until a key runs out and shows its own',
};

/** The day's requests and tokens the free keys can answer, by provider, and how many people that serves. */
function Capacity({ capacity, cap, follows, perInstall }: { capacity: TrialCapacity; cap: number; follows: boolean; perInstall: number }) {
    if (!capacity.requests) return <p className="text-[13px] text-faint">No free model key to plan with yet. The cap typed below stands.</p>;
    const people = capacity.requestsPerPerson ? Math.floor(cap / capacity.requestsPerPerson) : 0;
    return (
        <div className="grid gap-3">
            <p className="text-[13.5px] text-fg">
                About <b>{n(capacity.requests)}</b> requests a day, about <b>{millions(capacity.tokens)}</b> tokens at this week&rsquo;s {n(capacity.tokensPerRequest)} a request.{' '}
                {follows ? (
                    <>
                        The trial&rsquo;s cap follows it: <b>{n(cap)}</b> a day ({Math.round(CAP_SHARE * 100)}%), leaving room for the site&rsquo;s own use and for figures that are off.
                    </>
                ) : (
                    <>
                        The trial&rsquo;s cap is set by hand at <b>{n(cap)}</b> a day ({Math.round((cap / capacity.requests) * 100)}% of this).
                    </>
                )}
            </p>
            <p className="text-[13px] text-muted">
                That serves about <b className="text-fg">{n(people || Math.floor(cap / Math.max(1, perInstall)))}</b> people a day
                {people ? ` at this week’s ${n(capacity.requestsPerPerson)} requests each, or ${n(Math.floor(cap / Math.max(1, perInstall)))} if everyone used the whole allowance of ${n(perInstall)}` : ` using the whole allowance of ${n(perInstall)} each`}.
            </p>
            <div className="overflow-x-auto">
                <table className="w-full text-[12.5px] tabular-nums">
                    <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                        <tr>
                            <th className="pb-2 font-medium">Provider</th>
                            <th className="pb-2 text-right font-medium">Free keys</th>
                            <th className="pb-2 text-right font-medium">A key, a day</th>
                            <th className="pb-2 text-right font-medium">All, a day</th>
                            <th className="pb-2 pl-4 font-medium">Figure from</th>
                        </tr>
                    </thead>
                    <tbody>
                        {capacity.providers.map((p) => (
                            <tr key={p.provider} className="border-t border-line/60">
                                <td className="py-1.5 pr-2 text-fg">{name(p.provider)}</td>
                                <td className="text-right text-muted">{n(p.keys)}</td>
                                <td className="text-right text-muted">{n(p.perKey)}</td>
                                <td className="text-right text-fg">{n(p.requests)}</td>
                                <td className="pl-4 text-muted">{SOURCE[p.source]}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="text-[11.5px] text-faint">
                Paid keys (OpenAI, Anthropic) and photo keys are not counted. Groq&rsquo;s figure is its 200,000 tokens a day over the request size; OpenRouter&rsquo;s is 50 a day, or 1,000 once
                the account has bought $10 of credits.
            </p>
        </div>
    );
}

/** The key pool, photo keys and the extension's free trial, with what to add next and how each provider is carrying the load. */
export default async function KeysPage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto max-w-xl px-4 py-16 text-fg">
                <p>
                    Sign in on the <a href="/admin" className="text-accent underline">admin page</a> first.
                </p>
            </main>
        );
    }
    const { trialDays, trialSettings, trialStored, capacity, pool, actions } = await adminData();
    const week = trialDays.slice(0, 7);
    const groups = new Map<string, { keys: typeof pool; answers: number }>();
    for (const k of pool) {
        const id = k.provider === 'custom' ? `custom:${k.custom?.name ?? k.label}` : k.provider;
        const g = groups.get(id) ?? { keys: [], answers: 0 };
        g.keys.push(k);
        groups.set(id, g);
    }
    // Answers are counted per provider; custom providers share the "custom" count.
    for (const [id, g] of groups) {
        const provider = id.startsWith('custom:') ? 'custom' : id;
        const customs = [...groups.keys()].filter((x) => x.startsWith('custom:')).length || 1;
        g.answers = week.reduce((s, d) => s + (d.providers[provider] ?? 0), 0) / (provider === 'custom' ? customs : 1);
    }
    const rows = [...groups].sort((a, b) => Number(PHOTOS.has(a[1].keys[0]!.provider)) - Number(PHOTOS.has(b[1].keys[0]!.provider)) || b[1].answers - a[1].answers);
    const trialKeys = pool.filter((k) => k.enabled && !k.benched && k.health?.state !== 'invalid' && k.provider !== 'anthropic' && !PHOTOS.has(k.provider)).length;

    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <h1 className="text-2xl font-semibold tracking-tight">Keys &amp; trial</h1>
            <p className="mt-1 max-w-3xl text-[13.5px] text-muted">
                The site&rsquo;s keys: model keys answer the extension&rsquo;s free trial (and the welcome bonus); photo keys find pictures for decks and documents. One key per
                provider account: each provider is its own free allowance, and several accounts on one provider break its terms.
            </p>

            <section className="mt-5 grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
                <Card title="What to add or fix" subtitle="From this week’s trial use, failures and key health.">
                    <InsightList items={actions.filter((a) => KEY_ACTIONS.has(a.id))} empty="The pool looks right for how much it is used." here="/admin/keys" />
                </Card>
                <Card title="How each provider is carrying the load" subtitle="Free-trial answers in the last 7 days, and the state of its keys now.">
                    <div className="overflow-x-auto">
                        <table className="w-full text-[12.5px] tabular-nums">
                            <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                                <tr>
                                    <th className="pb-2 font-medium">Provider</th>
                                    <th className="pb-2 text-right font-medium">Keys ready</th>
                                    <th className="pb-2 text-right font-medium">Answers, 7d</th>
                                    <th className="pb-2 text-right font-medium">Today ok / failed</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(([id, g], i) => {
                                    const provider = g.keys[0]!.provider;
                                    const ready = g.keys.filter((k) => k.enabled && !k.benched && !k.resting && k.health?.state !== 'invalid').length;
                                    const ok = g.keys.reduce((s, k) => s + k.today.ok, 0);
                                    const failed = g.keys.reduce((s, k) => s + k.today.failed, 0);
                                    const resting = g.keys.some((k) => k.resting);
                                    return (
                                        <tr key={id} className="border-t border-line/60">
                                            <td className="py-1.5 pr-2">
                                                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: colorFor(provider, i) }} />
                                                <span className="text-fg">{id.startsWith('custom:') ? id.slice(7) : name(provider)}</span>
                                                {PHOTOS.has(provider) ? <span className="ml-1.5 text-[11px] text-faint">photos</span> : null}
                                                {resting ? <span className="ml-1.5 text-[11px] text-warn">resting</span> : null}
                                            </td>
                                            <td className={`text-right ${ready ? 'text-fg' : 'text-bad'}`}>
                                                {ready} / {g.keys.length}
                                            </td>
                                            <td className="text-right text-muted">{PHOTOS.has(provider) ? '—' : n(g.answers)}</td>
                                            <td className="text-right text-muted">
                                                {n(ok)} / <span className={failed ? 'text-bad' : ''}>{n(failed)}</span>
                                            </td>
                                        </tr>
                                    );
                                })}
                                {!rows.length ? (
                                    <tr>
                                        <td colSpan={4} className="py-3 text-faint">
                                            No keys yet.
                                        </td>
                                    </tr>
                                ) : null}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </section>

            <div className="mt-4">
                <Card title="What the keys can answer in a day" subtitle="Each key is its own account, so their allowances add up. The trial’s cap and the people it can serve follow from this.">
                    <Capacity capacity={capacity} cap={trialSettings.dailyCap} follows={trialStored.autoCap && capacity.requests > 0} perInstall={trialSettings.requestsPerInstall} />
                </Card>
            </div>
            <div className="mt-4">
                <Card title={`Key pool · stored in ${storeName}`} subtitle="Validate asks the provider whether it accepts a key (free); Test sends one real request and reads its limits.">
                    <KeyPool keys={pool} providers={POOL_PROVIDERS} needStore={settingsNeedStore} />
                </Card>
            </div>
            <div className="mt-4">
                <Card title="Extension free trial" subtitle="For installs with no key of their own, and for the welcome bonus once their own keys are spent.">
                    <ExtTrial settings={trialStored} days={trialDays.slice(0, 7)} poolKeys={trialKeys} capacity={capacity} />
                </Card>
            </div>
        </main>
    );
}
