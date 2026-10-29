/**
 * What the key pool can answer in a day, so the free trial's limits follow
 * the keys rather than a number typed once: adding a key raises them, a key
 * that stops working lowers them.
 *
 * Every key here is its own account, so each brings its own allowance and
 * they add up. A provider that publishes a daily figure is planned with it;
 * one that limits only by the minute (NVIDIA) or no longer publishes
 * (Gemini) is planned with a cautious figure, until a key runs out for the day
 * and shows what it really answers.
 */

export interface CapacityKey {
    provider: string;
    enabled: boolean;
    /** Its provider rejected it, or allows it no requests. */
    unusable: boolean;
    /** What it answered on the last day it ran out, when it has. */
    full?: number;
    /** What its provider said about it, e.g. "Free models: 1,000 requests a day (credits bought)". */
    limits?: string[];
}

export interface ProviderCapacity {
    provider: string;
    keys: number;
    perKey: number;
    /** Where the per-key figure comes from. */
    source: 'published' | 'measured' | 'cautious';
    requests: number;
}

export interface Capacity {
    providers: ProviderCapacity[];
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

/** The share of the day's requests the trial may use when its cap follows the keys. */
export const CAP_SHARE = 0.7;
/** Tokens one trial request uses, for a pool with no trial use yet: the average across October 2026. */
export const TOKENS_PER_REQUEST = 18_000;

/**
 * Requests one free key answers in a day. Groq's is the smaller of its
 * requests and its tokens a day; OpenRouter's grows once the account has
 * bought $10 of credits. Paid providers are left out: they never run out, but
 * every request costs money.
 */
const PER_KEY: Record<string, { requests: number; tokens?: number; source: ProviderCapacity['source'] }> = {
    gemini: { requests: 250, source: 'cautious' },
    groq: { requests: 1_000, tokens: 200_000, source: 'published' },
    openrouter: { requests: 50, source: 'published' },
    // About 40 requests a minute per model, with no daily figure: a share that leaves the minute limit room.
    nvidia: { requests: 500, source: 'cautious' },
    // About one request a second on the free Experiment plan.
    cerebras: { requests: 200, source: 'cautious' },
    custom: { requests: 300, source: 'cautious' },
};

/** Its provider's own figures say it may make no requests at all ("0 of 0 req a minute left": a Mistral workspace with no plan). */
export const noAllowance = (limits?: string[]) => !!limits?.some((line) => /^0 of 0 [a-z]|^0 of 0$/.test(line.trim()));

const credited = (limits?: string[]) => !!limits?.some((line) => /1,000 requests a day \(credits bought\)/.test(line));

/** A measured figure under this is a key shared with other work that day, not its allowance. */
const MEASURED_FLOOR = 5;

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
        let requests = 0;
        let measured = 0;
        for (const k of group) {
            if (k.full && k.full >= MEASURED_FLOOR) {
                requests += k.full;
                measured++;
                continue;
            }
            const daily = provider === 'openrouter' && credited(k.limits) ? 1_000 : figure.requests;
            requests += figure.tokens ? Math.min(daily, Math.floor(figure.tokens / size)) : daily;
        }
        providers.push({
            provider,
            keys: group.length,
            perKey: Math.round(requests / group.length),
            source: measured * 2 >= group.length ? 'measured' : figure.source,
            requests,
        });
    }
    providers.sort((a, b) => b.requests - a.requests);
    const requests = providers.reduce((s, p) => s + p.requests, 0);
    return { providers, requests, tokensPerRequest: Math.round(size), tokens: requests * Math.round(size), cap: Math.floor(requests * CAP_SHARE) };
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
