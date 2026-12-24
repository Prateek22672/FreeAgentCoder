import 'server-only';
import { PRESETS } from '@agentic/core';

/**
 * Asks a provider whether a key works.
 *
 * The light check spends no quota: it lists the key's models (or, for
 * OpenRouter, reads the key's own record), which providers do not count as a
 * request. It proves the key is valid, not that it has requests left.
 *
 * The deep check, run when the admin presses Check, then sends one real
 * request with a one-token answer. That proves the key answers right now, and
 * most providers reply with headers saying how much of the quota is left.
 */

export type HealthState = 'ok' | 'invalid' | 'limited' | 'error';

export interface Health {
    state: HealthState;
    message: string;
    at: number;
    ms?: number;
    /** What the provider said about this key's limits, e.g. "998 of 1,000 requests left". */
    limits?: string[];
    /** True when a real request was sent, not just the model list. */
    deep?: boolean;
    /** When the limits shown were read, if earlier than `at`. */
    limitsAt?: number;
    /** Its provider allows it no requests at all (a Mistral workspace with no plan): only a Test can clear this. */
    noPlan?: boolean;
}

/** True when a provider's own limit headers say this key may make no requests at all, e.g. "0 of 0 a minute". */
export function zeroAllowance(headers: Headers): boolean {
    let zero = false;
    headers.forEach((value, name) => {
        if (/^x-ratelimit-(?:limit-[a-z-]+|[a-z-]+-limit)$/i.test(name) && value.trim() === '0') zero = true;
    });
    return zero;
}

const NO_PLAN: Record<string, string> = {
    mistral: 'Mistral allows this key 0 requests: its API needs billing (the free plan works only in its own console). Remove the key, or switch the workspace to pay-as-you-go and press Test.',
};

/**
 * The free tiers' published limits, as our free API limits guide states them,
 * for when a provider sends no live figures. Kept in step with that guide.
 */
export const PUBLISHED_LIMITS: Record<string, string> = {
    pexels: 'Free: 200 searches an hour, 20,000 a month (credit "Photo by … on Pexels")',
    pixabay: 'Free: 100 searches a minute, no credit required',
    unsplash: 'Free: 50 searches an hour as a demo app, 5,000 after Unsplash approves it',
    gemini: 'Google no longer publishes free-tier limits; AI Studio shows this key\'s',
    groq: 'Free tier: 1,000 requests a day, 30 a minute, 200,000 tokens a day',
    openrouter: 'Free models: 20 a minute; 50 a day, or 1,000 a day after $10 of credits',
    nvidia: 'Free developer key: about 40 requests a minute per model, no daily figure published (NVIDIA calls it a trial service)',
    mistral: 'Paid: the API needs billing (pay per token); the free plan works only in its own console, so a free key gets 0 requests',
    cerebras: 'Paid: the $5 trial needs a card and expires after 30 days',
    openai: 'Paid: set by your account\'s usage tier',
    anthropic: 'Paid: set by your account\'s usage tier',
};

const number = (value: string) => (Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US') : value);

/**
 * Reads rate-limit headers in both common shapes, x-ratelimit-remaining-requests
 * (OpenAI, Groq and others) and anthropic-ratelimit-requests-remaining, into
 * lines such as "998 of 1,000 requests left".
 */
/** What the bare "requests" and "tokens" headers count, where a provider leaves the window unsaid. */
const WINDOWS: Record<string, Record<string, string>> = {
    groq: { requests: 'requests a day', tokens: 'tokens a minute' },
    openai: { requests: 'requests a minute', tokens: 'tokens a minute' },
    anthropic: { requests: 'requests a minute', tokens: 'tokens a minute' },
};

export function limitsFromHeaders(headers: Headers, provider = ''): string[] {
    const found = new Map<string, { limit?: string; remaining?: string }>();
    headers.forEach((value, name) => {
        const key = name.toLowerCase();
        let kind: string | undefined;
        let what: string | undefined;
        const front = /^(?:x|anthropic)-ratelimit-(limit|remaining)-(.+)$/.exec(key);
        const back = /^(?:x|anthropic)-ratelimit-(.+)-(limit|remaining)$/.exec(key);
        if (front) [, kind, what] = front;
        else if (back) [, what, kind] = back;
        if (!kind || !what) return;
        const entry = found.get(what) ?? {};
        entry[kind as 'limit' | 'remaining'] = value;
        found.set(what, entry);
    });
    const lines: string[] = [];
    for (const [what, { limit, remaining }] of found) {
        if (remaining === undefined || limit === undefined) continue;
        const label = WINDOWS[provider]?.[what] ?? what.replace(/-day$/, ' a day').replace(/-minute$/, ' a minute').replace(/-/g, ' ');
        lines.push(`${number(remaining)} of ${number(limit)} ${label} left`);
    }
    return lines;
}

interface Probe {
    url: (key: string) => string;
    headers: (key: string) => Record<string, string>;
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

/** Stock-photo search keys: checked with one real search, which also shows the hourly allowance. */
export const IMAGE_PROVIDERS = ['pexels', 'pixabay', 'unsplash'] as const;

/** Where to get each photo key. */
export const PHOTO_SIGNUP: Record<string, string> = {
    pexels: 'https://www.pexels.com/api/',
    pixabay: 'https://pixabay.com/api/docs/',
    unsplash: 'https://unsplash.com/developers',
};

const IMAGE_PROBES: Record<string, Probe> = {
    pexels: { url: () => 'https://api.pexels.com/v1/search?query=nature&per_page=1', headers: (key) => ({ authorization: key }) },
    pixabay: { url: (key) => `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=nature&per_page=3`, headers: () => ({}) },
    unsplash: { url: () => 'https://api.unsplash.com/search/photos?query=nature&per_page=1', headers: (key) => ({ authorization: `Client-ID ${key}`, 'accept-version': 'v1' }) },
};

/** The plain X-Ratelimit-Limit / -Remaining pair the photo services send. */
function plainLimits(headers: Headers, window: string): string[] {
    const limit = headers.get('x-ratelimit-limit');
    const remaining = headers.get('x-ratelimit-remaining');
    return limit && remaining ? [`${number(remaining)} of ${number(limit)} searches ${window} left`] : [];
}

async function checkImageKey(provider: string, key: string): Promise<Health> {
    const probe = IMAGE_PROBES[provider]!;
    const at = Date.now();
    const started = Date.now();
    try {
        const response = await fetch(probe.url(key), { headers: probe.headers(key), cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        const ms = Date.now() - started;
        const limits = plainLimits(response.headers, provider === 'pixabay' ? 'a minute' : 'an hour');
        if (response.ok) {
            const body = (await response.json().catch(() => ({}))) as { photos?: unknown[]; hits?: unknown[]; results?: unknown[] };
            const found = (body.photos ?? body.hits ?? body.results ?? []).length;
            return found
                ? { state: 'ok', message: `Working: a test search found photos in ${(ms / 1000).toFixed(1)} s`, at, ms, limits, deep: true }
                : { state: 'error', message: 'The key was accepted, but a test search found nothing.', at, ms, limits, deep: true };
        }
        const why = await reason(response, key);
        if (response.status === 429) return { state: 'limited', message: `Valid, but out of searches for now${why ? `: ${why}` : ''}`, at, ms, limits, deep: true };
        if (response.status === 401 || response.status === 403 || (response.status === 400 && /key/i.test(why))) {
            return { state: 'invalid', message: why || `Rejected by ${provider} (HTTP ${response.status})`, at, ms, deep: true };
        }
        return { state: 'error', message: `${provider} answered HTTP ${response.status}${why ? `: ${why}` : ''}`, at, ms, deep: true };
    } catch (error) {
        return { state: 'error', message: (error as Error).name === 'TimeoutError' ? `${provider} did not answer within 10 seconds` : `Could not reach ${provider}`, at };
    }
}

/** A provider the admin describes: any service with the OpenAI chat API. */
export interface CustomProvider {
    name: string;
    baseURL: string;
    fast: string;
    deep: string;
    contextWindow: number;
    /** Tried before the built-in providers (a generous free allowance worth using up first). */
    first: boolean;
}

/** An https address on the public internet: never this server's own network. */
export function publicBaseURL(raw: string): string | undefined {
    try {
        const url = new URL(raw.trim());
        const host = url.hostname.toLowerCase();
        if (url.protocol !== 'https:') return undefined;
        if (/^(?:localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[?::1\]?|\[?f[cd])/.test(host)) return undefined;
        return url.toString().replace(/\/+$/, '');
    } catch {
        return undefined;
    }
}

/**
 * Lists the provider's models with the key (proves the key) and checks the
 * chosen models are offered; a deep check then sends one one-token request to
 * the fast model.
 */
export async function checkCustomKey(custom: CustomProvider, key: string, deep = true): Promise<Health> {
    const at = Date.now();
    const started = Date.now();
    const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
    try {
        const list = await fetch(`${custom.baseURL}/models`, { headers, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        if (list.status === 401 || list.status === 403) return { state: 'invalid', message: (await reason(list, key)) || `Rejected by ${custom.name} (HTTP ${list.status})`, at };
        let offered: string[] = [];
        if (list.ok) {
            const body = (await list.json().catch(() => ({}))) as { data?: { id?: string }[] };
            offered = (body.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean);
            const missing = [custom.fast, custom.deep].filter((m) => offered.length && !offered.includes(m));
            if (missing.length) {
                return { state: 'error', message: `${custom.name} does not offer ${missing.join(' or ')}. It offers: ${offered.slice(0, 15).join(', ')}${offered.length > 15 ? '…' : ''}`, at };
            }
            if (!deep) return { state: 'ok', message: `Valid: ${custom.name} lists ${offered.length} models, including ${custom.fast}`, at, ms: Date.now() - started };
        }
        const response = await fetch(`${custom.baseURL}/chat/completions`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ model: custom.fast, messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 }),
            cache: 'no-store',
            signal: AbortSignal.timeout(20_000),
        });
        const ms = Date.now() - started;
        const limits = limitsFromHeaders(response.headers, 'custom');
        if (offered.length) limits.push(`${offered.length} models offered`);
        const why = response.ok ? '' : await reason(response, key);
        if (response.ok) return { state: 'ok', message: `Working: ${custom.fast} answered a test request in ${(ms / 1000).toFixed(1)} s`, at, ms, limits, deep: true };
        if (response.status === 429) return { state: 'limited', message: `Valid, but out of requests for now${why ? `: ${why}` : ''}`, at, ms, limits, deep: true };
        if (response.status === 401 || response.status === 403) return { state: 'invalid', message: why || `Rejected (HTTP ${response.status})`, at, ms, deep: true };
        return { state: 'error', message: `The test request failed (HTTP ${response.status})${why ? `: ${why}` : ''}`, at, ms, limits, deep: true };
    } catch (error) {
        return { state: 'error', message: (error as Error).name === 'TimeoutError' ? `${custom.name} did not answer in time` : `Could not reach ${custom.baseURL}`, at };
    }
}

const PROBES: Record<string, Probe> = {
    gemini: { url: (key) => `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`, headers: () => ({}) },
    groq: { url: () => 'https://api.groq.com/openai/v1/models', headers: bearer },
    mistral: { url: () => 'https://api.mistral.ai/v1/models', headers: bearer },
    openrouter: { url: () => 'https://openrouter.ai/api/v1/key', headers: bearer },
    cerebras: { url: () => 'https://api.cerebras.ai/v1/models', headers: bearer },
    openai: { url: () => 'https://api.openai.com/v1/models', headers: bearer },
    anthropic: { url: () => 'https://api.anthropic.com/v1/models?limit=1', headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }) },
};

/** The provider's own words for why it refused, kept short and never echoing the key. */
async function reason(response: Response, key: string): Promise<string> {
    try {
        const body = (await response.json()) as { error?: { message?: string } | string; message?: string };
        const text = typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message ?? '');
        return text.split(key).join('…').slice(0, 160);
    } catch {
        return '';
    }
}

export async function checkKey(provider: string, key: string): Promise<Health> {
    if ((IMAGE_PROVIDERS as readonly string[]).includes(provider)) return checkImageKey(provider, key);
    // NVIDIA lists its models to anyone, key or not, so only a real one-token request proves a key works.
    if (provider === 'nvidia') return testRequest(provider, key);
    const probe = PROBES[provider];
    const at = Date.now();
    if (!probe) return { state: 'error', message: 'No check for this provider.', at };
    const started = Date.now();
    try {
        const response = await fetch(probe.url(key), { headers: probe.headers(key), cache: 'no-store', signal: AbortSignal.timeout(8_000) });
        const ms = Date.now() - started;
        if (response.ok) {
            if (provider === 'openrouter') {
                const body = (await response.json().catch(() => ({}))) as {
                    data?: { limit?: number | null; limit_remaining?: number | null; usage?: number; is_free_tier?: boolean };
                };
                const data = body.data ?? {};
                const limits = [
                    data.is_free_tier ? 'Free models: 50 requests a day (no $10 of credits bought yet)' : 'Free models: 1,000 requests a day (credits bought)',
                    typeof data.limit === 'number' ? `Credit limit $${data.limit}, $${(data.limit_remaining ?? 0).toFixed(2)} left` : '',
                    typeof data.usage === 'number' ? `Spent so far: $${data.usage.toFixed(2)}` : '',
                ].filter(Boolean);
                const left = data.limit_remaining;
                if (typeof left === 'number' && left <= 0) return { state: 'limited', message: 'Valid, but its credit limit is used up.', at, ms, limits };
                return { state: 'ok', message: 'Valid key', at, ms, limits };
            }
            return { state: 'ok', message: 'Valid key', at, ms, limits: limitsFromHeaders(response.headers, provider) };
        }
        const why = await reason(response, key);
        if (response.status === 429) return { state: 'limited', message: `Valid, but rate limited right now${why ? `: ${why}` : ''}`, at, ms };
        // Gemini answers a bad key with 400 API_KEY_INVALID rather than 401.
        if (response.status === 401 || response.status === 403 || (response.status === 400 && /key/i.test(why))) {
            return { state: 'invalid', message: why || `Rejected by ${provider} (HTTP ${response.status})`, at, ms };
        }
        return { state: 'error', message: `${provider} answered HTTP ${response.status}${why ? `: ${why}` : ''}`, at, ms };
    } catch (error) {
        const timedOut = (error as Error).name === 'TimeoutError';
        return { state: 'error', message: timedOut ? `${provider} did not answer within 8 seconds` : `Could not reach ${provider}`, at };
    }
}

/** One real request with a one-token answer, to prove the key can answer right now. */
async function testRequest(provider: string, key: string): Promise<Health> {
    // A model its provider took away says nothing about the key: the next one is asked, three at most.
    const models = [...new Set([PRESETS[provider]?.defaultModel, ...(PRESETS[provider]?.models ?? [])])].filter(Boolean).slice(0, 3) as string[];
    let last: Health | undefined;
    for (const model of models.length ? models : ['']) {
        last = await testModel(provider, key, model);
        if (!/\(HTTP 4(?:04|10)\)|DEGRADED function/i.test(last.message)) break;
    }
    return last!;
}

async function testModel(provider: string, key: string, model: string): Promise<Health> {
    const preset = PRESETS[provider];
    const at = Date.now();
    if (!preset) return { state: 'error', message: 'No test request for this provider.', at };
    const started = Date.now();
    const anthropic = preset.kind === 'anthropic';
    const url = anthropic ? `${preset.baseURL}/v1/messages` : `${preset.baseURL}/chat/completions`;
    const headers: Record<string, string> = anthropic
        ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }
        : { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(preset.headers ?? {}) };
    const body = anthropic
        ? { model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }
        : { model, messages: [{ role: 'user', content: 'hi' }], [preset.maxTokensParam ?? 'max_tokens']: 1 };
    try {
        const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(15_000) });
        const ms = Date.now() - started;
        const limits = limitsFromHeaders(response.headers, provider);
        const why = response.ok ? '' : await reason(response, key);
        if (response.ok) return { state: 'ok', message: `Working: answered a test request in ${(ms / 1000).toFixed(1)} s`, at, ms, limits, deep: true };
        if (response.status === 429 && zeroAllowance(response.headers)) {
            // Not "out of requests for now": it has none, and waiting will not help.
            return { state: 'invalid', noPlan: true, message: NO_PLAN[provider] ?? `${provider} allows this key 0 requests: its account has no plan that includes the API. Check the plan in its console, then press Test.`, at, ms, limits, deep: true };
        }
        if (response.status === 429) return { state: 'limited', message: `Valid, but out of requests for now${why ? `: ${why}` : ''}`, at, ms, limits, deep: true };
        if (response.status === 401 || response.status === 403) return { state: 'invalid', message: why || `Rejected by ${provider} (HTTP ${response.status})`, at, ms, deep: true };
        return { state: 'error', message: `Valid key, but the test request failed (HTTP ${response.status})${why ? `: ${why}` : ''}`, at, ms, limits, deep: true };
    } catch (error) {
        const timedOut = (error as Error).name === 'TimeoutError';
        return { state: 'error', message: timedOut ? `${provider} did not answer the test request within 15 seconds` : `Could not reach ${provider}`, at, deep: true };
    }
}

/** The light check, then, when it passes, one real request. Keeps what both learned about limits. */
export async function deepCheckKey(provider: string, key: string): Promise<Health> {
    if ((IMAGE_PROVIDERS as readonly string[]).includes(provider)) return checkImageKey(provider, key);
    if (provider === 'nvidia') return testRequest(provider, key);
    const light = await checkKey(provider, key);
    if (light.state === 'invalid') return light;
    const real = await testRequest(provider, key);
    return { ...real, limits: [...(light.limits ?? []), ...(real.limits ?? [])] };
}
