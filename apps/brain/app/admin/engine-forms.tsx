'use client';

import { Fragment, useActionState, useEffect, useState } from 'react';
import type { PoolKeyView } from '@/lib/keypool';
import type { SpecialistId, SpecialistSetting } from '@/lib/specialists';
import { addKeyAction, checkKeysAction, removeKeyAction, renumberKeysAction, saveExtTrialAction, saveSpecialistsAction, sendWorkerSecretsAction, toggleKeyAction, type FormState } from './engine-actions';
import type { ExtTrialDay, ExtTrialSettings } from '@/lib/extTrial';
import type { FyxAskDay } from '@/lib/fyxAsk';
import type { TrialMonitor } from '@/lib/trialRoute';
import { CAP_SHARE, fyxCap, type TrialCapacity } from '@/lib/capacity';

const field = 'h-10 w-full rounded-md border border-line-strong bg-panel px-3 text-[14px] text-fg outline-none placeholder:text-faint focus:border-accent';
const label = 'block text-[11px] font-semibold uppercase tracking-wide text-muted';
const saveButton = 'h-10 rounded-md bg-accent px-4 text-[14px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60';

function Status({ state, savedText }: { state?: FormState; savedText: string }) {
    if (state?.error) return <span className="text-[13px] text-bad">{state.error}</span>;
    if (state?.saved) return <span className="text-[13px] text-ok">{savedText}</span>;
    return null;
}

function ago(at: number): string {
    const minutes = Math.round((Date.now() - at) / 60_000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

/** How each provider is shown in the add form, grouped by what its keys are for. */
const PROVIDER_GROUPS: { label: string; providers: Record<string, string> }[] = [
    {
        label: 'AI models (free tiers)',
        providers: { gemini: 'Google Gemini', groq: 'Groq', nvidia: 'NVIDIA', openrouter: 'OpenRouter' },
    },
    { label: 'AI models (billing needed)', providers: { mistral: 'Mistral (needs billing)' } },
    { label: 'AI models (paid)', providers: { openai: 'OpenAI', anthropic: 'Anthropic', cerebras: 'Cerebras (trial needs a card)' } },
    { label: 'Any other AI provider', providers: { custom: 'OpenAI-compatible (any provider)…' } },
    { label: 'Stock photos (for decks and documents)', providers: { pexels: 'Pexels', pixabay: 'Pixabay', unsplash: 'Unsplash' } },
];
const PHOTO_PROVIDERS = new Set(['pexels', 'pixabay', 'unsplash']);

/** The name a key gets when the label is left empty, as the server will give it: "Gemini 25" for the 25th Gemini key. */
function nextLabel(provider: string, keys: { provider: string }[]): string {
    const shown = PROVIDER_GROUPS.flatMap((g) => Object.entries(g.providers)).find(([id]) => id === provider)?.[1] ?? provider;
    return `${shown.replace(/\s*\(.*\)$/, '')} ${keys.filter((k) => k.provider === provider).length + 1}`;
}

const HEALTH_TONE = { ok: 'text-ok', limited: 'text-warn', invalid: 'text-bad', error: 'text-warn' } as const;
const HEALTH_WORD = { ok: 'Working', limited: 'Rate limited', invalid: 'Invalid key', error: 'Could not check' } as const;

export function KeyPool({ keys, providers, needStore }: { keys: PoolKeyView[]; providers: readonly string[]; needStore: boolean }) {
    const [state, action, pending] = useActionState<FormState | undefined, FormData>(addKeyAction, undefined);
    const [provider, setProvider] = useState('gemini');
    const offered = new Set(providers);
    // One block per provider: the providers answering most of the trial first, photo keys last.
    const ORDER = ['gemini', 'nvidia', 'openrouter', 'groq', 'custom', 'mistral', 'cerebras', 'openai', 'anthropic'];
    const groupOf = (k: PoolKeyView) => (k.provider === 'custom' ? `custom:${k.custom?.name ?? k.label}` : k.provider);
    const shownName = (id: string) =>
        PROVIDER_GROUPS.flatMap((g) => Object.entries(g.providers))
            .find(([key]) => key === id)?.[1]
            ?.replace(/\s*\(.*\)$/, '') ?? id;
    const rank = (id: string) => (PHOTO_PROVIDERS.has(id) ? 100 : ORDER.indexOf(id) < 0 ? 50 : ORDER.indexOf(id));
    const groups = [...new Set(keys.map(groupOf))]
        .map((id) => {
            const list = keys.filter((k) => groupOf(k) === id).sort((a, b) => a.addedAt - b.addedAt);
            return { id, provider: list[0]!.provider, name: id.startsWith('custom:') ? id.slice(7) : shownName(id), keys: list };
        })
        .sort((a, b) => rank(a.provider) - rank(b.provider));
    return (
        <div className="col-span-full grid gap-4">
            <p className="rounded-lg border border-warn/30 bg-warn/10 px-4 py-3 text-[13px] leading-relaxed text-warn">
                One key per provider account. Several free accounts used to multiply one provider’s free quota breaks their terms, and those keys get banned
                together. To serve more people, add a paid key.
            </p>
            {needStore && (
                <div className="rounded-lg border border-bad/50 bg-bad/10 px-4 py-3 text-[13px] leading-relaxed text-fg">
                    <p className="font-semibold text-bad">Keys cannot be saved yet: this deployment has no storage.</p>
                    <p className="mt-1 text-muted">
                        Without it, every key is held in one short-lived server&rsquo;s memory and vanishes within minutes. Run{' '}
                        <code className="font-mono">apps/brain/supabase/schema.sql</code> once in your Supabase project&rsquo;s SQL Editor, then set{' '}
                        <code className="font-mono">SUPABASE_URL</code> and <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> in the deployment. Also set{' '}
                        <code className="font-mono">KEY_POOL_SECRET</code> to a long random value, so changing the admin password never makes saved keys unreadable.
                        Redeploy, then add the keys again.
                    </p>
                </div>
            )}
            {keys.length ? (
                <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full text-[13px]">
                        <thead className="bg-panel text-left text-[11px] uppercase tracking-wide text-muted">
                            <tr>
                                <th className="px-3 py-2">Key</th>
                                <th className="px-3 py-2">Status</th>
                                <th className="px-3 py-2">Health</th>
                                <th className="px-3 py-2">Limits</th>
                                <th className="px-3 py-2">Today</th>
                                <th className="px-3 py-2" />
                            </tr>
                        </thead>
                        <tbody>
                            {groups.map((g) => {
                                const ready = g.keys.filter((k) => k.enabled && !k.benched && !k.resting && k.health?.state !== 'invalid').length;
                                const ok = g.keys.reduce((s, k) => s + k.today.ok, 0);
                                const failed = g.keys.reduce((s, k) => s + k.today.failed, 0);
                                return (
                                    <Fragment key={g.id}>
                                        <tr className="border-t border-line-strong bg-panel/60">
                                            <td colSpan={6} className="px-3 py-2">
                                                <span className="font-semibold text-fg">{g.name}</span>
                                                <span className="ml-2 text-[12px] text-muted">
                                                    {g.keys.length} {g.keys.length === 1 ? 'key' : 'keys'} · {ready} ready · {ok} ok, {failed} failed today
                                                </span>
                                            </td>
                                        </tr>
                            {g.keys.map((k) => (
                                <tr key={k.id} className="border-t border-line">
                                    <td className="px-3 py-2">
                                        <span className="text-fg">{k.label}</span> <span className="text-faint">· …{k.last4}</span>
                                        {k.custom && (
                                            <span className="block text-[11.5px] text-faint" title={k.custom.baseURL}>
                                                {k.custom.fast === k.custom.deep ? k.custom.fast : `${k.custom.fast} / ${k.custom.deep}`} · {Math.round(k.custom.contextWindow / 1024)}K
                                                {k.custom.first && <span className="text-accent"> · used first</span>}
                                            </span>
                                        )}
                                        {PHOTO_PROVIDERS.has(k.provider) && <span className="block text-[11.5px] text-faint">photos for find_image</span>}
                                    </td>
                                    <td className="px-3 py-2">
                                        {!k.enabled ? (
                                            <span className="text-faint">Off</span>
                                        ) : k.benched ? (
                                            <span className="text-warn">Resting — failed repeatedly</span>
                                        ) : k.resting ? (
                                            <span className="text-warn" title="Its provider said it is out of requests; it is tried again when that time is up">
                                                Resting — out of requests for now
                                            </span>
                                        ) : (
                                            <span className="text-ok">In use</span>
                                        )}
                                    </td>
                                    <td className="px-3 py-2">
                                        {k.health ? (
                                            <span title={k.health.message}>
                                                <span className={k.health.noPlan ? 'text-warn' : HEALTH_TONE[k.health.state]}>{k.health.noPlan ? 'No plan yet' : HEALTH_WORD[k.health.state]}</span>{' '}
                                                <span className="text-faint">· {ago(k.health.at)}</span>
                                                {k.health.state !== 'ok' && <span className="block max-w-[280px] truncate text-[11.5px] text-faint">{k.health.message}</span>}
                                            </span>
                                        ) : (
                                            <span className="text-faint">Not checked</span>
                                        )}
                                    </td>
                                    <td className="max-w-[300px] px-3 py-2 text-[12px] leading-snug text-muted">
                                        {k.health?.limits?.length ? (
                                            <>
                                                {k.health.limits.map((line) => (
                                                    <span key={line} className="block text-fg">
                                                        {line}
                                                    </span>
                                                ))}
                                                <span className="block text-faint">as of {ago(k.health.limitsAt ?? k.health.at)}</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="block">{k.published ?? 'Not published'}</span>
                                                <span className="block text-faint">Press Test for this key&rsquo;s live figures</span>
                                            </>
                                        )}
                                    </td>
                                    <td className="px-3 py-2 tabular-nums text-muted">
                                        {k.today.ok} ok · {k.today.failed} failed
                                    </td>
                                    <td className="flex justify-end gap-2 px-3 py-2">
                                        <form action={checkKeysAction}>
                                            <input type="hidden" name="id" value={k.id} />
                                            <input type="hidden" name="mode" value="validate" />
                                            <button
                                                type="submit"
                                                title="Asks the provider whether it accepts the key. Free: no tokens used."
                                                className="rounded-md border border-line px-2.5 py-1 text-[12px] text-muted hover:text-fg"
                                            >
                                                Validate
                                            </button>
                                        </form>
                                        <form action={checkKeysAction}>
                                            <input type="hidden" name="id" value={k.id} />
                                            <button
                                                type="submit"
                                                title={PHOTO_PROVIDERS.has(k.provider) ? 'Runs one real photo search.' : 'Sends one real one-token request and reads the key’s limits.'}
                                                className="rounded-md border border-line px-2.5 py-1 text-[12px] text-muted hover:text-fg"
                                            >
                                                Test
                                            </button>
                                        </form>
                                        <form action={toggleKeyAction}>
                                            <input type="hidden" name="id" value={k.id} />
                                            <input type="hidden" name="enabled" value={String(!k.enabled)} />
                                            <button type="submit" className="rounded-md border border-line px-2.5 py-1 text-[12px] text-muted hover:text-fg">
                                                {k.enabled ? 'Turn off' : 'Turn on'}
                                            </button>
                                        </form>
                                        <form action={removeKeyAction}>
                                            <input type="hidden" name="id" value={k.id} />
                                            <button type="submit" className="rounded-md border border-line px-2.5 py-1 text-[12px] text-bad hover:border-bad">
                                                Remove
                                            </button>
                                        </form>
                                    </td>
                                </tr>
                            ))}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                    <div className="flex justify-end gap-2 border-t border-line px-3 py-2">
                        <form action={renumberKeysAction}>
                            <button
                                type="submit"
                                title="Names every key by its provider and the order it was added. Also done whenever a key is added or removed."
                                className="rounded-md border border-line px-3 py-1 text-[12px] text-muted hover:text-fg"
                            >
                                Number the names
                            </button>
                        </form>
                        <form action={checkKeysAction}>
                            <input type="hidden" name="mode" value="validate" />
                            <button type="submit" className="rounded-md border border-line px-3 py-1 text-[12px] text-muted hover:text-fg">
                                Validate all (free)
                            </button>
                        </form>
                        <form action={checkKeysAction}>
                            <button type="submit" className="rounded-md border border-line px-3 py-1 text-[12px] text-muted hover:text-fg">
                                Test all (one real request each)
                            </button>
                        </form>
                    </div>
                </div>
            ) : (
                <p className="text-[13px] text-muted">No keys in the pool yet. The trial uses only keys set in the environment.</p>
            )}
            <form action={action} className="grid gap-3 rounded-lg border border-line bg-panel p-4 sm:grid-cols-[160px_1fr_2fr_auto] sm:items-end">
                <div>
                    <span className={label}>Provider</span>
                    <select name="provider" className={`${field} mt-1`} value={provider} onChange={(e) => setProvider(e.target.value)}>
                        {PROVIDER_GROUPS.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                                {Object.entries(group.providers)
                                    .filter(([id]) => offered.has(id))
                                    .map(([id, name]) => (
                                        <option key={id} value={id}>
                                            {name}
                                        </option>
                                    ))}
                            </optgroup>
                        ))}
                    </select>
                </div>
                <div>
                    <span className={label}>Name</span>
                    {provider === 'custom' ? (
                        <input name="label" placeholder="Bonus month" maxLength={40} className={`${field} mt-1`} />
                    ) : (
                        <div className={`${field} mt-1 flex items-center text-muted`}>{nextLabel(provider, keys)} (automatic)</div>
                    )}
                </div>
                <div>
                    <span className={label}>API key</span>
                    <input name="key" type="password" autoComplete="off" placeholder="Paste the key — it is encrypted before it is stored" className={`${field} mt-1`} />
                </div>
                <button type="submit" disabled={pending} className={saveButton}>
                    {pending ? 'Checking…' : 'Add key'}
                </button>
                {provider === 'custom' && (
                    <div className="grid gap-3 sm:col-span-4 sm:grid-cols-[1fr_2fr_1.4fr_1.4fr_110px]">
                        <p className="text-[12.5px] leading-relaxed text-muted sm:col-span-5">
                            Any service with the OpenAI chat API (its docs show a base URL ending in <code className="font-mono">/v1</code>). Before saving, the
                            key is used to list the service&rsquo;s models, the models you name are looked up in that list, and one one-token request is sent.
                        </p>
                        <div>
                            <span className={label}>Name</span>
                            <input name="customName" placeholder="e.g. the service’s name" maxLength={40} className={`${field} mt-1`} />
                        </div>
                        <div>
                            <span className={label}>API base URL</span>
                            <input name="customBaseURL" type="url" required placeholder="https://api.example.com/v1" className={`${field} mt-1`} />
                        </div>
                        <div>
                            <span className={label}>Fast model</span>
                            <input name="customFast" required placeholder="e.g. qwen3-coder" className={`${field} mt-1`} />
                        </div>
                        <div>
                            <span className={label}>Deep model</span>
                            <input name="customDeep" placeholder="Same as fast if empty" className={`${field} mt-1`} />
                        </div>
                        <div>
                            <span className={label}>Context</span>
                            <input name="customContext" type="number" min={4096} step={1024} defaultValue={131072} className={`${field} mt-1`} />
                        </div>
                        <label className="flex items-center gap-2 text-[13px] text-fg sm:col-span-5">
                            <input type="checkbox" name="customFirst" defaultChecked className="h-4 w-4 accent-[var(--accent)]" />
                            Use first: try this provider before the built-in ones (for a large or time-limited allowance worth using up)
                        </label>
                    </div>
                )}
                {PHOTO_PROVIDERS.has(provider) && (
                    <p className="text-[12.5px] leading-relaxed text-muted sm:col-span-4">
                        Used by the extension&rsquo;s find_image through this site, so the key never leaves the server. Searched in order: Pexels, then
                        Pixabay, then Unsplash, then the free Wikimedia and Openverse archives. Saving runs one real test search.
                    </p>
                )}
                <div className="sm:col-span-4">
                    <Status
                        state={state}
                        savedText={PHOTO_PROVIDERS.has(provider) ? 'Added. find_image searches it from now on.' : 'Added. The trial starts using it within a minute.'}
                    />
                </div>
            </form>
        </div>
    );
}

export function SpecialistsForm({
    info,
    settings,
    stats,
}: {
    info: readonly { id: SpecialistId; name: string; about: string }[];
    settings: Record<SpecialistId, SpecialistSetting>;
    stats: Record<string, { tasks: number; failed: number }>;
}) {
    const [state, action, pending] = useActionState<FormState | undefined, FormData>(saveSpecialistsAction, undefined);
    return (
        <form action={action} className="col-span-full grid gap-3">
            {info.map((s) => {
                const setting = settings[s.id];
                const row = stats[s.id];
                const rate = row?.tasks ? Math.round((row.failed / row.tasks) * 100) : undefined;
                return (
                    <div key={s.id} className="grid gap-3 rounded-lg border border-line bg-panel p-4 lg:grid-cols-[220px_1fr_1fr]">
                        <label className="flex items-start gap-3">
                            <input type="checkbox" name={`${s.id}.enabled`} defaultChecked={setting.enabled} className="mt-1 size-4 accent-[var(--accent)]" />
                            <span>
                                <span className="block text-[14px] font-medium text-fg">{s.name}</span>
                                <span className="block text-[12px] text-muted">{s.about}</span>
                                <span className="mt-1 block text-[12px] tabular-nums text-faint">
                                    {row?.tasks ? `${row.tasks} tasks · ${rate}% failed` : 'No reports yet'}
                                </span>
                            </span>
                        </label>
                        <div>
                            <span className={label}>Preferred model (optional)</span>
                            <input name={`${s.id}.model`} defaultValue={setting.model} placeholder="gemini:gemini-3.8-flash" className={`${field} mt-1`} />
                        </div>
                        <div>
                            <span className={label}>Extra instructions (optional)</span>
                            <textarea
                                name={`${s.id}.extra`}
                                defaultValue={setting.extra}
                                maxLength={1500}
                                rows={2}
                                placeholder="Added to this specialist’s method in every user’s extension."
                                className="mt-1 w-full rounded-md border border-line-strong bg-panel px-3 py-2 text-[13px] text-fg outline-none placeholder:text-faint focus:border-accent"
                            />
                        </div>
                    </div>
                );
            })}
            <div className="flex items-center gap-3">
                <button type="submit" disabled={pending} className={saveButton}>
                    {pending ? 'Saving…' : 'Save specialists'}
                </button>
                <Status state={state} savedText="Saved. Extensions pick it up within a day." />
            </div>
        </form>
    );
}

const n = (value: number) => value.toLocaleString('en-US');

/** The extension's free trial: is it reaching people, how much it costs the pool, and its limits. */
export function ExtTrial({
    settings,
    days,
    poolKeys,
    capacity,
    fyxDays = [],
    monitor,
}: {
    settings: ExtTrialSettings;
    days: ExtTrialDay[];
    poolKeys: number;
    capacity?: TrialCapacity;
    fyxDays?: FyxAskDay[];
    monitor?: TrialMonitor;
}) {
    const [state, action, pending] = useActionState<FormState | undefined, FormData>(saveExtTrialAction, undefined);
    const keysCap = settings.autoCap && capacity?.requests ? capacity.cap : undefined;
    const fyxFollows = capacity ? fyxCap(capacity) : 0;
    const cap = keysCap ?? settings.dailyCap;
    const day = days[0];
    const week = days.reduce((sum, d) => ({ requests: sum.requests + d.requests, newInstalls: sum.newInstalls + d.newInstalls }), { requests: 0, newInstalls: 0 });
    const served = day ? day.requests : 0;
    const refused = day ? day.refusedLimit + day.refusedClosed + day.refusedOff : 0;
    const status = !settings.enabled
        ? { tone: 'text-faint', text: 'Off: extension users without a key are told to add one.' }
        : !poolKeys
          ? { tone: 'text-bad', text: 'On, but the key pool has no working key, so no one can use it. Add or check keys above.' }
          : day && day.failed > served && day.failed > 3
            ? { tone: 'text-warn', text: 'On, but most requests failed today. Check the key health above.' }
            : served
              ? { tone: 'text-ok', text: `Working: ${n(day!.installs)} people used it today.` }
              : { tone: 'text-muted', text: 'On and ready. No one has used it yet today.' };
    const capShare = cap ? Math.min(100, Math.round((served / cap) * 100)) : 0;
    const tiles: [string, string, string][] = [
        ['People today', day ? n(day.installs) : '0', day ? `${n(day.newInstalls)} new` : ''],
        ['Requests today', n(served), `${capShare}% of the ${n(cap)} daily cap${keysCap ? ' (follows the keys)' : ''}`],
        ['Tokens today', day ? n(day.tokens) : '0', 'Prompts and replies'],
        ['Hit their limit', day ? n(day.reachedLimit) : '0', 'People today'],
        ['Turned away', n(refused), day ? `${n(day.refusedClosed)} by the daily cap · ${n(day.finish)} finished past a limit` : ''],
        ['Last 7 days', n(week.requests), `${n(week.newInstalls)} new people`],
        [
            'Tasks today',
            day ? n(day.tasks) : '0',
            day?.tasks ? `${n(day.switchedTasks)} changed model (${Math.round((day.switchedTasks / day.tasks) * 100)}%) · ${n(day.attemptsFailed)} failed attempts` : 'Counted from this version on',
        ],
    ];
    const limits: [keyof ExtTrialSettings, string, number, string][] = [
        ['requestsPerInstall', 'Requests per person, a day', settings.requestsPerInstall, 'A task is usually 8 to 15'],
        ['tokensPerInstall', 'Tokens per person, a day', settings.tokensPerInstall, 'Stops one huge project draining it'],
        ['requestsPerAddress', 'Requests per network, a day', settings.requestsPerAddress, 'Stops resets by reinstalling'],
        ['dailyCap', 'Requests for everyone, a day', settings.dailyCap, settings.autoCap ? 'Used only when the cap does not follow the keys' : 'Keep it under the pool\u2019s free quota'],
        ['quietTimes', 'Allowance on a quiet day, times', settings.quietTimes, 'While under half the cap is used, a person may go up to this many times their allowance. 1 turns it off'],
        ['bonusTokens', 'Welcome bonus, tokens', settings.bonusTokens, 'One time per install; used when limits or keys run out. 0 turns it off'],
        ['bonusesPerDay', 'Bonuses given out, a day', settings.bonusesPerDay, 'Caps new claims across everyone'],
        ['finishRequests', 'Requests to finish a task, a day', settings.finishRequests, 'Past every limit, so a running task is not cut off halfway. 0 turns it off'],
        ['fyxAsksPerPerson', 'Fyx asks per person, a day', settings.fyxAsksPerPerson, 'Its own quota, apart from all of the above. 0 turns it off'],
        ['fyxTokensPerPerson', 'Fyx tokens per person, a day', settings.fyxTokensPerPerson, 'One ask is about 1,900, so 60,000 is 30 asks'],
        ['fyxAsksForEveryone', 'Fyx asks for everyone, a day', settings.fyxAsksForEveryone, fyxFollows ? `0 follows the keys: ${n(fyxFollows)} today` : '0 follows the keys'],
    ];
    const fyxToday = fyxDays[0];
    const fyxLimit = settings.fyxAsksForEveryone || fyxFollows;
    const fyxTiles: [string, string, string][] = [
        ['Each person gets', `${n(settings.fyxAsksPerPerson)} asks`, `${n(settings.fyxTokensPerPerson)} tokens a day, plus 20 voice`],
        ['Asks today', n(fyxToday?.asks ?? 0), fyxLimit ? `${Math.min(100, Math.round(((fyxToday?.asks ?? 0) / fyxLimit) * 100))}% of ${n(fyxLimit)} for everyone` : 'For everyone'],
        ['People today', n(fyxToday?.people ?? 0), fyxLimit ? `Room for ${n(Math.floor(fyxLimit / Math.max(1, settings.fyxAsksPerPerson)))} at the full ${n(settings.fyxAsksPerPerson)}` : ''],
        ['Tokens today', n(fyxToday?.tokens ?? 0), fyxToday?.asks ? `About ${n(Math.round(fyxToday.tokens / fyxToday.asks))} an ask` : 'Prompts and replies'],
        ['Hit their limit', n(fyxToday?.hitLimit ?? 0), `${n(fyxToday?.refused ?? 0)} asks turned away · ${n(fyxToday?.failed ?? 0)} failed`],
        ['Last 7 days', n(fyxDays.reduce((sum, d) => sum + d.asks, 0)), `${n(fyxDays.reduce((sum, d) => sum + d.tokens, 0))} tokens`],
    ];
    return (
        <div className="col-span-full grid gap-4">
            <p className={`rounded-lg border border-line bg-panel px-4 py-3 text-[13.5px] ${status.tone}`}>{status.text}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {tiles.map(([title, value, hint]) => (
                    <div key={title} className="rounded-lg border border-line bg-panel p-3">
                        <div className="text-[11px] uppercase tracking-wide text-muted">{title}</div>
                        <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
                        {hint ? <div className="mt-0.5 text-[11px] text-muted">{hint}</div> : null}
                    </div>
                ))}
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-[13px] tabular-nums">
                    <thead className="bg-panel text-left text-[11px] uppercase tracking-wide text-muted">
                        <tr>
                            {['Day', 'People', 'New', 'Requests', 'Tokens', 'Tasks', 'Changed model', 'Hit limit', 'Turned away', 'Failed', 'Served by'].map((h) => (
                                <th key={h} className="px-3 py-2">
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {days.map((d) => (
                            <tr key={d.day} className="border-t border-line text-muted">
                                <td className="px-3 py-2 text-fg">{d.day}</td>
                                <td className="px-3 py-2">{n(d.installs)}</td>
                                <td className="px-3 py-2">{n(d.newInstalls)}</td>
                                <td className="px-3 py-2">{n(d.requests)}</td>
                                <td className="px-3 py-2">{n(d.tokens)}</td>
                                <td className="px-3 py-2">{d.tasks ? n(d.tasks) : '\u2014'}</td>
                                <td className="px-3 py-2">{d.tasks ? `${n(d.switchedTasks)} (${Math.round((d.switchedTasks / d.tasks) * 100)}%)` : '\u2014'}</td>
                                <td className="px-3 py-2">{n(d.reachedLimit)}</td>
                                <td className="px-3 py-2">{n(d.refusedLimit + d.refusedClosed + d.refusedOff)}</td>
                                <td className="px-3 py-2">{n(d.failed)}</td>
                                <td className="px-3 py-2">
                                    {Object.entries(d.providers)
                                        .sort((a, b) => b[1] - a[1])
                                        .map(([p, c]) => `${p} ${n(c)}`)
                                        .join(' \u00b7 ') || '\u2014'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="grid gap-2">
                <h3 className="text-[14px] font-semibold text-fg">Fyx&rsquo;s own quota</h3>
                <p className="text-[13px] text-muted">Counted apart from the free trial above: asking Fyx never uses up someone&rsquo;s coding requests, and coding never stops Fyx. Opening apps, to-dos, greetings and mail summaries use no tokens and are not counted.</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {fyxTiles.map(([title, value, hint]) => (
                        <div key={title} className="rounded-lg border border-line bg-panel p-3">
                            <div className="text-[11px] uppercase tracking-wide text-muted">{title}</div>
                            <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
                            {hint ? <div className="mt-0.5 text-[11px] text-muted">{hint}</div> : null}
                        </div>
                    ))}
                </div>
            </div>
            <form action={action} className="grid gap-3 rounded-lg border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
                <label className="flex items-center gap-2 text-[14px] text-fg sm:col-span-2 lg:col-span-5">
                    <input type="checkbox" name="enabled" defaultChecked={settings.enabled} className="size-4 accent-[var(--accent)]" />
                    Offer the free trial to extension users who have no key
                </label>
                <label className="flex items-center gap-2 text-[14px] text-fg sm:col-span-2 lg:col-span-5">
                    <input type="checkbox" name="autoCap" defaultChecked={settings.autoCap} className="size-4 accent-[var(--accent)]" />
                    The cap for everyone follows the keys: {Math.round(CAP_SHARE * 100)}% of what they can answer in a day
                    {capacity?.requests ? ` (${n(capacity.cap)} today)` : ''}, so adding a key raises it
                </label>
                {limits.map(([name, title, value, hint]) => (
                    <div key={name}>
                        <span className={label}>{title}</span>
                        <input name={name} type="number" min={0} defaultValue={value} className={`${field} mt-1`} />
                        <span className="mt-1 block text-[11px] text-faint">{hint}</span>
                    </div>
                ))}
                <div className="sm:col-span-2 lg:col-span-3">
                    <span className={label}>Free trial address</span>
                    <input name="trialUrl" type="url" placeholder="Blank: this site" defaultValue={settings.trialUrl} className={`${field} mt-1`} />
                    <span className="mt-1 block text-[11px] text-faint">
                        A Cloudflare Workers address ending in /v1 moves the trial off this site&rsquo;s free hosting. Extensions from 0.6.8 switch within a day and fall back to this site if it fails. Blank moves it back.
                    </span>
                    <TrialServedBy monitor={monitor} today={days[0]} />
                </div>
                <div className="flex items-center gap-3">
                    <button type="submit" disabled={pending} className={saveButton}>
                        {pending ? 'Saving\u2026' : 'Save limits'}
                    </button>
                    <Status state={state} savedText="Saved." />
                </div>
            </form>
            <TrialWorkerSettings />
        </div>
    );
}

/** Why the Worker could not answer, as it reported it (worker/index.ts, workerErrorKind). */
const WORKER_WHY: Record<string, string> = {
    calls: 'too many calls in one request',
    cpu: 'CPU time limit',
    network: 'could not reach the storage or a model',
    crash: 'an error in the code',
};

/** Why a request fell back to this site, as the extension said it (x-fac-fallback-why, chain.ts fallbackWhy). */
function fellBackWords(why: string): string {
    if (why === 'set-aside') return 'Cloudflare set aside for 10 minutes after 3 failures in a row';
    if (why === 'network') return 'Cloudflare not reached';
    if (why === 'unknown') return 'no reason given';
    if (why.startsWith('worker-')) return `the Worker: ${WORKER_WHY[why.slice(7)] ?? why.slice(7)}`;
    const cf: Record<string, string> = { '1101': 'the Worker crashed', '1102': 'its CPU limit', '1027': 'its free daily limit' };
    if (why.startsWith('cf-')) return `Cloudflare: ${cf[why.slice(3)] ?? 'error'} (${why.slice(3)})`;
    if (why.startsWith('http-')) return `Cloudflare answered HTTP ${why.slice(5)}`;
    return why;
}

/**
 * A time in the viewer's own clock, with the day when it is not today. The page is drawn on a server in UTC first and
 * the browser keeps that text, so the time is written in once the page is in the browser.
 */
function Clock({ at }: { at: number }) {
    const [text, setText] = useState('');
    useEffect(() => {
        const when = new Date(at);
        const today = when.toDateString() === new Date().toDateString();
        setText(when.toLocaleString([], today ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
    }, [at]);
    return <span className="tabular-nums">{text || '…'}</span>;
}

/**
 * Who answers the free trial and how it is going, to watch it at a glance (lib/trialRoute.ts):
 *  - the dot: grey while it is all this site (no address); green while extensions are sent to Cloudflare and it is
 *    healthy; amber while the self-healing holds it back because too much fell back; red while it is not healthy;
 *  - today and the last hour or two: answered on Cloudflare, answered here, and fell back here, with why;
 *  - the last error, and when the Worker's timer last worked out the shared daily cap.
 */
function TrialServedBy({ monitor, today }: { monitor?: TrialMonitor; today?: ExtTrialDay }) {
    const via = today?.via ?? { cloudflare: 0, vercel: today?.requests ?? 0, fallbacks: 0, fellBack: {}, errors: 0, why: {} };
    const state = monitor?.state ?? 'off';
    const healthy = monitor?.health?.state === 'live';
    const dot = state === 'off' ? 'bg-faint' : state === 'live' ? 'bg-ok' : healthy ? 'bg-warn' : 'bg-bad';
    const head =
        state === 'off'
            ? 'Not switched on: every trial request is answered by this site (Vercel).'
            : state === 'live'
              ? 'Live on Cloudflare: healthy (it answers, reaches the storage and unlocks the keys), and extensions are sent there.'
              : `Held back automatically: ${monitor?.why}. Extensions are sent to this site until it recovers, then back to Cloudflare by themselves.`;
    // The extension's own reasons cover every fallback (0.6.8 sends them); the Worker's catch covers only what it saw.
    const told = Object.entries(via.fellBack ?? {}).filter(([, count]) => count);
    const caught = Object.entries(via.why ?? {}).filter(([, count]) => count);
    const recent = monitor?.window;
    return (
        <div className="mt-2 grid gap-1 rounded-md border border-line px-3 py-2 text-[12.5px]">
            <span className="flex items-start gap-2 text-fg">
                <span aria-hidden className={`mt-1 inline-block size-2.5 shrink-0 rounded-full ${dot}`} />
                <span>
                    {head}
                    {monitor?.health ? (
                        <span className="text-muted">
                            {' '}
                            · checked <Clock at={monitor.health.checkedAt} />
                        </span>
                    ) : null}
                </span>
            </span>
            <span className="text-muted tabular-nums">
                Today: <span className="text-fg">{n(via.cloudflare)}</span> answered on Cloudflare · {n(via.vercel)} on this site (Vercel), of them{' '}
                <span className={via.fallbacks ? 'text-warn' : 'text-fg'}>{n(via.fallbacks)}</span> because Cloudflare could not answer
            </span>
            {via.fallbacks || via.errors ? (
                <span className="text-muted">
                    Why:{' '}
                    {told.length
                        ? told.map(([why, count]) => `${fellBackWords(why)} ${n(count)}`).join(' · ')
                        : caught.length
                          ? caught.map(([kind, count]) => `the Worker: ${WORKER_WHY[kind] ?? kind} ${n(count)}`).join(' · ')
                          : 'not given (details in Cloudflare, Workers, freeagentcoder-trial, Logs)'}
                </span>
            ) : null}
            {recent ? (
                <span className="text-muted tabular-nums">
                    Since <Clock at={recent.since} />: {n(recent.cloudflare)} on Cloudflare · {n(recent.vercel)} on this site · {n(recent.fallbacks)} fell back
                    {monitor?.lastError ? (
                        <>
                            {' '}
                            · last Worker error <Clock at={monitor.lastError.at} />, {WORKER_WHY[monitor.lastError.kind] ?? monitor.lastError.kind}
                        </>
                    ) : (
                        ' · no Worker errors'
                    )}
                </span>
            ) : null}
            {monitor?.capAt ? (
                <span className="text-muted">
                    Daily cap last worked out at <Clock at={monitor.capAt} />,{' '}
                    {/* Unlabelled: the Worker deployed before the label (this site always labels its own). */}
                    {monitor.capBy === 'vercel' ? 'by this site (Cloudflare’s timer takes over every 10 minutes)' : 'by Cloudflare’s timer (every 10 minutes)'}
                </span>
            ) : null}
            <span className="text-[11px] text-faint">
                Self-healing: a request Cloudflare cannot answer is answered here within seconds. If Cloudflare is unhealthy, or 10 or more and 1 in 4 of the last hour&rsquo;s requests fall back, extensions are told to use this site until it recovers (they check in once a day).
            </span>
        </div>
    );
}

/**
 * Sends this site's trial settings to the Cloudflare Worker (lib/workerSecrets.ts): Vercel keeps them as Sensitive, so
 * they cannot be copied by hand, and they must match exactly. Nothing is shown; the token is used once and not kept.
 */
function TrialWorkerSettings() {
    const [state, action, pending] = useActionState<FormState | undefined, FormData>(sendWorkerSecretsAction, undefined);
    return (
        <form action={action} className="grid gap-3 rounded-lg border border-line bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
            <p className="text-[13.5px] text-muted sm:col-span-2 lg:col-span-4">
                <span className="text-fg">Free trial on Cloudflare.</span> Sends this site&rsquo;s storage, key-pool and salt settings to the Worker, from server to server: nothing is shown, and the token is used for this once and not kept. Make the token in Cloudflare (My Profile, API Tokens, Create Token, Custom: Account, Workers Scripts, Edit) and delete it afterwards.
            </p>
            <div>
                <span className={label}>Cloudflare account ID</span>
                <input name="cfAccount" required autoComplete="off" spellCheck={false} placeholder="32 letters and digits" className={`${field} mt-1`} />
            </div>
            <div>
                <span className={label}>Worker name</span>
                <input name="cfWorker" required defaultValue="freeagentcoder-trial" autoComplete="off" spellCheck={false} className={`${field} mt-1`} />
            </div>
            <div>
                <span className={label}>Cloudflare API token</span>
                <input name="cfToken" type="password" required autoComplete="off" spellCheck={false} className={`${field} mt-1`} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={pending} className={saveButton}>
                    {pending ? 'Sending\u2026' : 'Send to the Worker'}
                </button>
                {state?.note ? <span className="text-[13px] text-ok">{state.note}</span> : <Status state={state} savedText="Sent." />}
            </div>
        </form>
    );
}
