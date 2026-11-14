/**
 * What the numbers say to do next: a ranked list of actions for the admin
 * Overview, computed from real counts (the trial's days, the key pool's health,
 * task outcomes, model results). Pure, so every rule is tested.
 */

export type Severity = 'act' | 'watch' | 'good';

export interface Insight {
    id: string;
    severity: Severity;
    title: string;
    detail: string;
    /** Where to fix it: an admin page, or a provider's signup page. */
    action?: { label: string; href: string };
    /** Extra links, e.g. one signup page per suggested provider. */
    links?: { label: string; href: string }[];
}

export interface InsightKey {
    provider: string;
    label: string;
    enabled: boolean;
    benched: boolean;
    resting?: boolean;
    state?: string;
    okToday: number;
    failedToday: number;
    first?: boolean;
    /** Its provider allows it no requests (a Mistral workspace with no plan). */
    noPlan?: boolean;
}

export interface InsightDay {
    day: string;
    installs: number;
    newInstalls: number;
    requests: number;
    tokens: number;
    reachedLimit: number;
    refusedLimit: number;
    refusedClosed: number;
    failed: number;
    bonuses: number;
    providers: Record<string, number>;
}

export interface InsightInput {
    pool: InsightKey[];
    /** The trial's days, newest first (today first). */
    trialDays: InsightDay[];
    trial: { enabled: boolean; dailyCap: number; requestsPerInstall: number; bonusesPerDay: number; bonusTokens: number };
    active: { today: number; week: number; month: number };
    /** Tasks per day, oldest first. */
    daily: { day: string; tasks: number; done: number; failed: number }[];
    failures: { cause: string; times: number }[];
    models: { tier: string; provider: string; model: string; tasks: number; completed: number }[];
    events: { source: string; level: string; at: number }[];
    /** Quality score per day, oldest first. */
    scoreTrend: { day: string; score: number | null; tasks: number }[];
    storeDurable: boolean;
    /** Signup page per provider. */
    signup?: Record<string, string>;
    /** Published free limits per provider. */
    published?: Record<string, string>;
    now?: number;
}

/** Model providers with a free tier worth a key in the pool, best first. Mistral is left out: its free plan needs a phone check, is slow and may train on requests. */
export const FREE_MODEL_PROVIDERS = ['gemini', 'groq', 'nvidia', 'openrouter'] as const;
export const PHOTO_PROVIDERS = ['pexels', 'pixabay', 'unsplash'] as const;
export const PROVIDER_NAMES: Record<string, string> = {
    gemini: 'Google Gemini',
    groq: 'Groq',
    nvidia: 'NVIDIA',
    openrouter: 'OpenRouter',
    mistral: 'Mistral',
    cerebras: 'Cerebras',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    custom: 'Custom provider',
    pexels: 'Pexels',
    pixabay: 'Pixabay',
    unsplash: 'Unsplash',
};
const name = (provider: string) => PROVIDER_NAMES[provider] ?? provider;
const isPhoto = (provider: string) => (PHOTO_PROVIDERS as readonly string[]).includes(provider);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const n = (value: number) => Math.round(value).toLocaleString('en-US');

/** The kinds of a pause at the token limit the person left, as 0.6.9 reports them. */
const STOP_KINDS: Record<string, string> = {
    'no-progress': 'paused with no progress',
    'max-parts': 'paused after 3 automatic continues',
    countdown: 'new request typed over the automatic continue',
    'auto-off': 'automatic continue switched off',
};
const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);
const RANK: Record<Severity, number> = { act: 0, watch: 1, good: 2 };

/** A key that can answer a trial request now. */
export const usable = (k: InsightKey) => k.enabled && !k.benched && k.state !== 'invalid';

export interface Forecast {
    /** Requests a day, average of the last 7 days and of the 7 before. */
    thisWeek: number;
    lastWeek: number;
    /** Week-on-week change, or null with no earlier week to compare. */
    growth: number | null;
    /** People a day, week on week: what keeps growing. A step up in what each person uses happens once, and their limits hold it. */
    peopleThisWeek: number;
    peopleLastWeek: number;
    peopleGrowth: number | null;
    /** Requests a day expected in 14 days if the number of people keeps changing like this (at most 3x a week). */
    inTwoWeeks: number;
    newInstallsThisWeek: number;
    newInstallsLastWeek: number;
}

export function forecast(days: InsightDay[]): Forecast {
    const week = days.slice(0, 7);
    const before = days.slice(7, 14);
    const thisWeek = sum(week.map((d) => d.requests)) / Math.max(1, week.length);
    const lastWeek = before.length ? sum(before.map((d) => d.requests)) / before.length : 0;
    const growth = lastWeek > 0 ? (thisWeek - lastWeek) / lastWeek : null;
    const peopleThisWeek = sum(week.map((d) => d.installs)) / Math.max(1, week.length);
    const peopleLastWeek = before.length ? sum(before.map((d) => d.installs)) / before.length : 0;
    const peopleGrowth = peopleLastWeek > 0 ? (peopleThisWeek - peopleLastWeek) / peopleLastWeek : null;
    const rate = Math.min(3, Math.max(0, 1 + (peopleGrowth ?? growth ?? 0)));
    return {
        thisWeek,
        lastWeek,
        growth,
        peopleThisWeek,
        peopleLastWeek,
        peopleGrowth,
        inTwoWeeks: thisWeek * rate * rate,
        newInstallsThisWeek: sum(week.map((d) => d.newInstalls)),
        newInstallsLastWeek: sum(before.map((d) => d.newInstalls)),
    };
}

export function insights(input: InsightInput): Insight[] {
    const out: Insight[] = [];
    const add = (insight: Insight) => out.push(insight);
    const keysPage = { label: 'Open keys', href: '/admin/keys' };
    const week = input.trialDays.slice(0, 7);
    const modelKeys = input.pool.filter((k) => !isPhoto(k.provider));
    const photoKeys = input.pool.filter((k) => isPhoto(k.provider));
    const busy = week.length ? Math.max(...week.map((d) => d.requests)) : 0;
    const turnedAway = sum(week.map((d) => d.refusedClosed));
    const failed = sum(week.map((d) => d.failed));
    const served = sum(week.map((d) => d.requests));

    if (!input.storeDurable) {
        add({
            id: 'store',
            severity: 'act',
            title: 'Nothing is being kept: connect storage',
            detail: 'Counts, keys and settings live in one server’s memory and vanish on the next deploy. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.',
        });
    }
    if (!input.trial.enabled) {
        add({ id: 'trial-off', severity: 'act', title: 'The free trial is switched off', detail: 'New installs with no key cannot run a task until they add one.', action: keysPage });
    }

    const noPlan = input.pool.filter((k) => k.enabled && k.noPlan);
    if (noPlan.length) {
        add({
            id: 'no-plan',
            severity: 'act',
            title: `${noPlan.length === 1 ? 'A key has' : `${noPlan.length} keys have`} no plan, so ${noPlan.length === 1 ? 'it gets' : 'they get'} 0 requests`,
            detail: `${noPlan.map((k) => `${k.label} (${name(k.provider)})`).join(', ')}. A Mistral key needs billing (its free plan works only in its own console): remove it, or switch it to pay-as-you-go; until then the trial sets ${noPlan.length === 1 ? 'it' : 'them'} aside.`,
            action: keysPage,
            links: noPlan.some((k) => k.provider === 'mistral') ? [{ label: 'Open the Mistral console', href: 'https://console.mistral.ai/' }] : undefined,
        });
    }
    const invalid = input.pool.filter((k) => k.enabled && k.state === 'invalid' && !k.noPlan);
    if (invalid.length) {
        add({
            id: 'invalid',
            severity: 'act',
            title: `Replace ${invalid.length === 1 ? 'a key its provider rejects' : `${invalid.length} keys their providers reject`}`,
            detail: invalid.map((k) => `${k.label} (${name(k.provider)})`).join(', '),
            action: keysPage,
        });
    }
    if (!modelKeys.some(usable)) {
        add({ id: 'no-model-keys', severity: 'act', title: 'The free trial has no working model key', detail: 'Every new install’s first task will fail. Add at least one free key (Gemini or Groq take a minute).', action: keysPage });
    }

    // Free providers not in the pool: each is a separate free allowance.
    const have = new Set(modelKeys.filter((k) => k.enabled && k.state !== 'invalid').map((k) => k.provider));
    const missing = FREE_MODEL_PROVIDERS.filter((p) => !have.has(p));
    if (missing.length) {
        const pressure = busy >= input.trial.dailyCap * 0.5 || turnedAway > 0 || failed > 0;
        add({
            id: 'missing-providers',
            severity: pressure || have.size < 2 ? 'act' : 'watch',
            title: `Add ${missing.length === 1 ? `a ${name(missing[0]!)} key` : `${missing.length} free model keys`}: ${missing.map(name).join(', ')}`,
            detail: `Each provider is its own free allowance, so one key from each adds capacity without breaking anyone’s terms (one account per provider). ${missing
                .map((p) => `${name(p)}: ${input.published?.[p] ?? 'free tier'}`)
                .join(' · ')}`,
            action: keysPage,
            links: missing.filter((p) => input.signup?.[p]).map((p) => ({ label: `Get a ${name(p)} key`, href: input.signup![p]! })),
        });
    }

    const photos = new Set(photoKeys.filter((k) => k.enabled && k.state !== 'invalid').map((k) => k.provider));
    if (!photos.size) {
        add({
            id: 'photos',
            severity: 'act',
            title: 'Add a Pexels key for better pictures',
            detail: 'Without a photo key, decks and documents get pictures from Wikimedia only, which often match the topic poorly. Pexels is free: 200 searches an hour.',
            action: keysPage,
            links: input.signup?.pexels ? [{ label: 'Get a Pexels key', href: input.signup.pexels }] : undefined,
        });
    } else if (photos.size === 1) {
        const next = photos.has('pixabay') ? 'pexels' : 'pixabay';
        add({
            id: 'photos-backup',
            severity: 'watch',
            title: `Add ${name(next)} as a backup for pictures`,
            detail: `Only ${name([...photos][0]!)} is set up; when its hourly searches run out, pictures fall back to Wikimedia. ${name(next)} is free and takes a minute.`,
            action: keysPage,
            links: input.signup?.[next] ? [{ label: `Get a ${name(next)} key`, href: input.signup[next]! }] : undefined,
        });
    }

    if (turnedAway > 0) {
        const daysOut = week.filter((d) => d.refusedClosed > 0).length;
        add({
            id: 'cap-ran-out',
            severity: 'act',
            title: `The shared daily cap ran out on ${daysOut} of the last 7 days`,
            detail: `${n(turnedAway)} requests were turned away after ${n(input.trial.dailyCap)} for everyone. Raise the cap if the keys are not resting, or add keys first.`,
            action: keysPage,
        });
    }
    const capped = sum(week.map((d) => d.reachedLimit));
    if (capped > 0) {
        add({
            id: 'per-install',
            severity: 'watch',
            title: `${n(capped)} times this week an install used its whole daily allowance`,
            detail: `These are your most engaged users (over ${input.trial.requestsPerInstall} requests a day). The extension already asks them to add their own free key; raise the per-install limit only if the pool has room.`,
            action: keysPage,
        });
    }

    if (served + failed >= 20 && pct(failed, served + failed) >= 5) {
        const bySource = new Map<string, number>();
        const since = (input.now ?? Date.now()) - 7 * 86_400_000;
        for (const e of input.events) {
            if (e.at < since || e.level === 'info' || !/^(?:trial|pool):/.test(e.source)) continue;
            const provider = e.source.split(':')[1]!;
            bySource.set(provider, (bySource.get(provider) ?? 0) + 1);
        }
        const worst = [...bySource].sort((a, b) => b[1] - a[1]).slice(0, 3);
        add({
            id: 'trial-failures',
            severity: 'act',
            title: `${pct(failed, served + failed)}% of free-trial requests got no answer this week`,
            detail: worst.length
                ? `Most problems came from ${worst.map(([p, times]) => `${name(p)} (${times})`).join(', ')}. Check those keys, or add keys from other providers.`
                : 'No provider stands out in the event log; the pool may simply be too small at busy times.',
            action: { label: 'See the event log', href: '/admin/system' },
        });
    }

    if (input.trial.dailyCap > 0 && busy >= input.trial.dailyCap * 0.8 && !turnedAway) {
        add({ id: 'near-cap', severity: 'watch', title: `The busiest day used ${pct(busy, input.trial.dailyCap)}% of the daily cap`, detail: `${n(busy)} of ${n(input.trial.dailyCap)} requests. Add keys before raising it.`, action: keysPage });
    }

    const f = forecast(input.trialDays);
    if (f.growth !== null && f.growth >= 0.15 && f.thisWeek >= 10) {
        const over = f.inTwoWeeks > input.trial.dailyCap;
        // More requests from no more people: each uses more, which their own limit holds. Not a reason to add keys.
        const samePeople = f.peopleGrowth !== null && f.peopleGrowth < 0.15;
        add({
            id: 'growth',
            severity: over && !samePeople ? 'act' : 'watch',
            title: `Free-trial use is up ${Math.round(f.growth * 100)}% on last week${samePeople ? ', from no more people' : ''}`,
            detail: `About ${n(f.thisWeek)} requests a day now; at this pace about ${n(f.inTwoWeeks)} in two weeks${over ? `, past the cap of ${n(input.trial.dailyCap)}: add keys now so new users are not turned away` : ''}. New trial installs: ${n(f.newInstallsThisWeek)} this week, ${n(f.newInstallsLastWeek)} the week before.`,
            ...(samePeople
                ? { detail: `About ${n(f.thisWeek)} requests a day from about ${n(f.peopleThisWeek)} people a day (${n(f.peopleLastWeek)} the week before), so each person is using more, and their own daily limit holds that. No new keys are needed for this; add them when the busiest day nears the cap of ${n(input.trial.dailyCap)}.` }
                : {}),
            action: keysPage,
        });
    } else if (f.newInstallsLastWeek > 0 && f.newInstallsThisWeek > f.newInstallsLastWeek * 1.2) {
        add({ id: 'installs-up', severity: 'good', title: `New installs up ${pct(f.newInstallsThisWeek - f.newInstallsLastWeek, f.newInstallsLastWeek)}% on last week`, detail: `${n(f.newInstallsThisWeek)} new free-trial installs in the last 7 days.` });
    }

    const maxBonuses = week.length ? Math.max(...week.map((d) => d.bonuses)) : 0;
    if (input.trial.bonusTokens > 0 && input.trial.bonusesPerDay > 0 && maxBonuses >= input.trial.bonusesPerDay * 0.8) {
        add({ id: 'bonus', severity: 'watch', title: 'Welcome bonuses nearly ran out on a day this week', detail: `${n(maxBonuses)} of ${n(input.trial.bonusesPerDay)} claimed in one day. Raise the daily number only if the pool keeps up.`, action: keysPage });
    }

    const benched = input.pool.filter((k) => k.enabled && k.benched);
    if (benched.length) {
        add({ id: 'benched', severity: 'watch', title: `${benched.length} ${benched.length === 1 ? 'key is' : 'keys are'} resting after repeated failures`, detail: benched.map((k) => `${k.label} (${name(k.provider)})`).join(', '), action: keysPage });
    }
    const firstResting = input.pool.filter((k) => k.first && k.enabled && (k.resting || k.state === 'limited'));
    if (firstResting.length) {
        add({ id: 'first-used-up', severity: 'good', title: `${firstResting.map((k) => k.label).join(', ')}: today’s allowance is used up`, detail: 'Working as intended: it was used first, and the trial has moved on to the other keys until it resets.' });
    }

    // Tasks and models, from installs that share counts.
    const recent = input.daily.slice(-7);
    const done = sum(recent.map((d) => d.done));
    const ended = done + sum(recent.map((d) => d.failed));
    if (ended >= 20) {
        const rate = pct(done, ended);
        if (rate < 70) add({ id: 'success-low', severity: 'act', title: `Only ${rate}% of tasks finished this week`, detail: `${n(done)} of ${n(ended)}. The causes are on the System page.`, action: { label: 'See why', href: '/admin/system' } });
        else if (rate >= 85) add({ id: 'success-high', severity: 'good', title: `${rate}% of tasks finished this week`, detail: `${n(done)} of ${n(ended)} tasks from installs that share counts.` });
    }
    const allFailures = sum(input.failures.map((x) => x.times));
    // From 0.6.9 a cause may carry its kind ("token-limit:no-progress"): grouped by the cause, with the kinds after it.
    const groups = new Map<string, { times: number; kinds: Map<string, number> }>();
    for (const f of input.failures) {
        const [cause, kind] = f.cause.split(':', 2) as [string, string | undefined];
        const g = groups.get(cause) ?? { times: 0, kinds: new Map<string, number>() };
        g.times += f.times;
        if (kind) g.kinds.set(kind, (g.kinds.get(kind) ?? 0) + f.times);
        groups.set(cause, g);
    }
    const [topCause, top] = [...groups].sort((a, b) => b[1].times - a[1].times)[0] ?? [];
    if (topCause && top && allFailures >= 10 && pct(top.times, allFailures) >= 25) {
        const kinds = [...top.kinds].sort((a, b) => b[1] - a[1]).map(([kind, times]) => `${STOP_KINDS[kind] ?? kind} ${n(times)}`);
        add({
            id: 'top-failure',
            severity: 'watch',
            title: `Most common reason tasks stop: ${topCause}`,
            detail: `${pct(top.times, allFailures)}% of reported stops (${n(top.times)} times).${kinds.length ? ` By kind (from 0.6.9): ${kinds.join(', ')}.` : ''} Fixing this one cause helps the most.`,
            action: { label: 'See the system map', href: '/admin/system' },
        });
    }
    const scored = input.models.filter((m) => m.tasks >= 20);
    for (const m of scored.filter((x) => x.completed / x.tasks < 0.6).slice(0, 3)) {
        add({
            id: `model-${m.tier}-${m.provider}-${m.model}`,
            severity: 'act',
            title: `${m.model} finishes only ${pct(m.completed, m.tasks)}% of its ${m.tier} tasks`,
            detail: `${n(m.completed)} of ${n(m.tasks)} on ${name(m.provider)}. Move it down the order or replace it.`,
            action: { label: 'Open models', href: '/admin/models' },
        });
    }
    const best = [...scored].sort((a, b) => b.completed / b.tasks - a.completed / a.tasks)[0];
    if (best && best.completed / best.tasks >= 0.8) {
        add({ id: 'best-model', severity: 'good', title: `Best model so far: ${best.model}`, detail: `Finishes ${pct(best.completed, best.tasks)}% of ${n(best.tasks)} ${best.tier} tasks on ${name(best.provider)}.` });
    }

    const scores = input.scoreTrend.filter((d) => d.score !== null && d.tasks >= 3);
    const avg = (rows: typeof scores) => sum(rows.map((d) => d.score as number)) / rows.length;
    const lastSeven = scores.filter((d) => input.scoreTrend.indexOf(d) >= input.scoreTrend.length - 7);
    const firstSeven = scores.filter((d) => input.scoreTrend.indexOf(d) < input.scoreTrend.length - 7);
    if (lastSeven.length >= 3 && firstSeven.length >= 3) {
        const change = avg(lastSeven) - avg(firstSeven);
        if (change <= -5) add({ id: 'score-down', severity: 'watch', title: `Quality score down ${Math.round(-change)} points on last week`, detail: 'Something recent made tasks worse: check the newest version’s failures and model results.', action: { label: 'See the system map', href: '/admin/system' } });
        else if (change >= 5) add({ id: 'score-up', severity: 'good', title: `Quality score up ${Math.round(change)} points on last week`, detail: 'The latest changes are working.' });
    }

    if (input.active.month === 0) {
        add({ id: 'no-reports', severity: 'watch', title: 'No installs share counts yet', detail: 'Task and model numbers appear once people on 0.6.1 or later choose to share. The free trial’s own numbers are always counted.' });
    }

    return out.map((x, i) => ({ x, i })).sort((a, b) => RANK[a.x.severity] - RANK[b.x.severity] || a.i - b.i).map(({ x }) => x);
}
