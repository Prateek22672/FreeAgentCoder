/**
 * What the key pool can answer in a day, so the free trial's limits follow
 * the keys rather than a number typed once: adding a key raises them, a key
 * that stops working lowers them.
 *
 * Every key here is its own account, so each brings its own allowance and
 * they add up. No figure is a guess. A provider that publishes a daily limit
 * is planned with it (Groq, OpenRouter); Google no longer does, so Gemini is
 * planned with the 20 a day its free keys are reported to get; NVIDIA
 * publishes only a minute limit, so it is planned with what its keys have
 * answered on their best day. Whatever a key has really answered on a day
 * (the day it ran out, or its best day so far) replaces a figure that is
 * lower, so the plan can only be corrected upwards by what the keys did.
 */

export interface CapacityKey {
    provider: string;
    enabled: boolean;
    /** Its provider rejected it, or allows it no requests. */
    unusable: boolean;
    /** What it answered on the last day it ran out, when it has. */
    full?: number;
    /** The most it has answered on any one day in the last two weeks: a floor, since demand may not have reached its limit. */
    best?: number;
    /** What its provider said about it, e.g. "Free models: 1,000 requests a day (credits bought)". */
    limits?: string[];
}

export interface ProviderCapacity {
    provider: string;
    keys: number;
    perKey: number;
    /** Where the per-key figure comes from: the provider's published limit, what its users report (Google no longer publishes), or what the keys did. */
    source: 'published' | 'reported' | 'measured';
    requests: number;
}

export interface Capacity {
    providers: ProviderCapacity[];
    /**
     * Quick steps (questions, explanations, chores) on Gemini Flash-Lite, which counts its own day apart from the
     * big-task models: 500 a key, as reported for free keys. Not in the figures above, nor in the cap, which follows
     * the big-task capacity, the scarce part.
     */
    quick: { keys: number; perKey: number; requests: number };
    /** Requests all the free keys answer in a day. */
    requests: number;
    tokensPerRequest: number;
    tokens: number;
    /** The cap that leaves room for the site's own use, tasks finishing past a limit, and figures that are off. */
    cap: number;
}

export interface TrialCapacity extends Capacity {
    /** What one person used on an average trial day this week (0 before there is enough use to say). */
    requestsPerPerson: number;
}

/**
 * The share of the day's requests the trial may use when its cap follows the keys. 80% since 10 Nov 2026 (was 70%):
 * at 10 to 60 people a day most of the day went unused, and the 20% held back still covers the site's own use,
 * tasks finishing past a limit, and figures that are off.
 */
export const CAP_SHARE = 0.8;
/** Tokens one trial request uses, for a pool with no trial use yet: the average across October 2026. */
export const TOKENS_PER_REQUEST = 18_000;

/**
 * Requests one free key answers in a day, where a figure exists. Groq's is the
 * smaller of its requests and its tokens a day; OpenRouter's grows once the
 * account has bought $10 of credits. Gemini's 20 is what Google's own forum
 * reports for free Flash keys since December 2025 (it publishes no figure
 * now); the keys here stop at 10 to 14 answers. NVIDIA and a custom provider
 * have none: only what their keys did counts. Paid providers are left out:
 * they never run out, but every request costs money.
 */
const PER_KEY: Record<string, { requests?: number; tokens?: number; models?: number; source: ProviderCapacity['source'] }> = {
    // Twenty a day for each of the two Flash models a key runs for big tasks (3.8, and 3.6 once 3.8 is out): Gemini
    // counts each model's day apart.
    gemini: { requests: 20, models: 2, source: 'reported' },
    groq: { requests: 1_000, tokens: 200_000, source: 'published' },
    openrouter: { requests: 50, source: 'published' },
    nvidia: { source: 'measured' },
    custom: { source: 'measured' },
};

/** Its provider's own figures say it may make no requests at all ("0 of 0 req a minute left": a Mistral workspace with no plan). */
export const noAllowance = (limits?: string[]) => !!limits?.some((line) => /^0 of 0 [a-z]|^0 of 0$/.test(line.trim()));

const credited = (limits?: string[]) => !!limits?.some((line) => /1,000 requests a day \(credits bought\)/.test(line));

/** Gemini Flash-Lite's day per free key, as reported (Google publishes none now): the quick steps' own allowance. */
const QUICK_PER_KEY = 500;

/** A measured day under this is a key shared with other work that day, not its allowance. */
const MEASURED_FLOOR = 5;

/** The share of Flash-Lite's day set aside for Fyx. Quick coding steps use the rest of it. */
export const FYX_QUICK_SHARE = 0.4;
/** Groq's smaller model counts its own day: about this many asks of 1,900 tokens fit a key's 200,000. */
export const FYX_ASKS_PER_GROQ_KEY = 100;

/** What Fyx may be asked in a day, for everyone together: the part of the keys set aside for it, which adding keys raises. */
export function fyxCap(capacity: Pick<Capacity, 'providers' | 'quick'>): number {
    const groq = capacity.providers.find((p) => p.provider === 'groq')?.keys ?? 0;
    return Math.floor(capacity.quick.requests * FYX_QUICK_SHARE) + groq * FYX_ASKS_PER_GROQ_KEY;
}

export function planCapacity(keys: CapacityKey[], tokensPerRequest = TOKENS_PER_REQUEST): Capacity {
    const size = Math.max(1, tokensPerRequest);
    const groups = new Map<string, CapacityKey[]>();
    for (const k of keys) {
        if (!k.enabled || k.unusable || noAllowance(k.limits) || !PER_KEY[k.provider]) continue;
        groups.set(k.provider, [...(groups.get(k.provider) ?? []), k]);
    }
    const providers: ProviderCapacity[] = [];
    for (const [provider, group] of groups) {
        const figure = PER_KEY[provider]!;
        const daily = (k: CapacityKey) => {
            const base = provider === 'openrouter' && credited(k.limits) ? 1_000 : (figure.requests ?? 0) * (figure.models ?? 1);
            return figure.tokens ? Math.min(base, Math.floor(figure.tokens / size)) : base;
        };
        const did = (k: CapacityKey) => Math.max(k.full ?? 0, k.best ?? 0);
        const seen = group.map(did).filter((v) => v >= MEASURED_FLOOR);
        // A key nothing has been asked of yet is planned with the lowest its provider's other keys have shown, never more.
        const lowest = seen.length ? Math.min(...seen) : 0;
        let requests = 0;
        let measured = 0;
        for (const k of group) {
            const base = daily(k);
            const shown = did(k) >= MEASURED_FLOOR ? did(k) : 0;
            const value = Math.max(base, shown || (base ? 0 : lowest));
            requests += value;
            if (value > base || !base) measured++;
        }
        providers.push({
            provider,
            keys: group.length,
            perKey: Math.round(requests / group.length),
            source: !figure.requests && !figure.tokens ? 'measured' : measured * 2 >= group.length ? 'measured' : figure.source,
            requests,
        });
    }
    providers.sort((a, b) => b.requests - a.requests);
    const requests = providers.reduce((s, p) => s + p.requests, 0);
    const quickKeys = groups.get('gemini')?.length ?? 0;
    const quick = { keys: quickKeys, perKey: QUICK_PER_KEY, requests: quickKeys * QUICK_PER_KEY };
    return { providers, quick, requests, tokensPerRequest: Math.round(size), tokens: requests * Math.round(size), cap: Math.floor(requests * CAP_SHARE) };
}

/** The trial's average request size and requests per person over the days given, with defaults for a quiet pool. */
export function trialAverages(days: { requests: number; tokens: number; installs: number }[]): { tokensPerRequest: number; requestsPerPerson: number } {
    const requests = days.reduce((s, d) => s + d.requests, 0);
    const tokens = days.reduce((s, d) => s + d.tokens, 0);
    const people = days.reduce((s, d) => s + d.installs, 0);
    return {
        tokensPerRequest: requests >= 50 ? Math.round(tokens / requests) : TOKENS_PER_REQUEST,
        requestsPerPerson: people >= 5 ? Math.round(requests / people) : 0,
    };
}

export interface DayRow {
    provider: string;
    keys: number;
    /** Requests, and the tokens they are, in a day. */
    requests: number;
    tokens: number;
    /** The share of it the trial may use (the cap's share), and what is left of that today. */
    kept: number;
    used: number;
    left: number;
    /** What the trial's cap leaves alone: capacity nobody is allotted. */
    heldBack: number;
}

export interface DayPlan {
    rows: DayRow[];
    total: DayRow;
}

/**
 * The day's table: what each provider's keys can answer, how much of it the trial's cap keeps for visitors, how
 * much of that is used so far today and what is left, and what the cap holds back. Every provider gets the same
 * share (the cap over the total), since the trial draws on keys by provider as each answers.
 */
export function dayPlan(capacity: Capacity, cap: number, usedToday: Record<string, number>): DayPlan {
    const share = capacity.requests > 0 ? Math.min(1, Math.max(0, cap) / capacity.requests) : 0;
    const row = (provider: string, keys: number, requests: number, used: number): DayRow => {
        const kept = Math.round(requests * share);
        return { provider, keys, requests, tokens: requests * capacity.tokensPerRequest, kept, used, left: Math.max(0, kept - used), heldBack: requests - kept };
    };
    const rows = capacity.providers.map((p) => row(p.provider, p.keys, p.requests, usedToday[p.provider] ?? 0));
    const keys = rows.reduce((s, r) => s + r.keys, 0);
    const used = Object.values(usedToday).reduce((s, v) => s + v, 0);
    const total = row('total', keys, capacity.requests, used);
    // Summed from the rows, so the total reads exactly as its parts do.
    total.kept = rows.reduce((s, r) => s + r.kept, 0);
    total.left = Math.max(0, total.kept - used);
    total.heldBack = rows.reduce((s, r) => s + r.heldBack, 0);
    return { rows, total };
}
