import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { createProvider, PRESETS, type ChatRequest, type Provider, type ProviderPreset, type RouterEntry, type StreamEvent } from '@agentic/core';
import { checkCustomKey, checkKey, deepCheckKey, IMAGE_PROVIDERS, publicBaseURL, PUBLISHED_LIMITS, type CustomProvider, type Health } from './keyhealth';
import { outputTokens } from './modelLimits';
import { NO_STORE_MESSAGE, settingsNeedStore, store } from './kv';

/**
 * Provider keys added from the admin page, used for the site's free trial.
 *
 * Keys are encrypted before they reach storage (AES-256-GCM, with a key derived
 * from KEY_POOL_SECRET, or ADMIN_PASSWORD when that is not set), so a leaked
 * store does not leak keys. The admin page only ever sees the last four
 * characters. Each key's successes and failures are counted per day, and a key
 * that keeps failing is benched automatically for an hour.
 *
 * The rule this cannot enforce but the admin must keep: one key per provider
 * account. Several free accounts used to multiply a free quota breaks the
 * providers' terms, and gets every one of those keys banned together.
 */

// No Cohere: its trial keys are not allowed for production or commercial use,
// and serving this site's visitors is exactly that.
export const POOL_PROVIDERS = ['gemini', 'groq', 'nvidia', 'openrouter', 'mistral', 'cerebras', 'openai', 'anthropic', 'custom', ...IMAGE_PROVIDERS] as const;

interface StoredKey {
    id: string;
    provider: string;
    label: string;
    cipher: string;
    last4: string;
    enabled: boolean;
    addedAt: number;
    health?: Health;
    /** For provider "custom": where it is and which models it runs. */
    custom?: CustomProvider;
}

export interface PoolKeyView {
    id: string;
    provider: string;
    label: string;
    last4: string;
    enabled: boolean;
    addedAt: number;
    today: { ok: number; failed: number };
    benched: boolean;
    /** Set aside for now after its provider said it is out of requests (until the time it gave). */
    resting: boolean;
    health?: Health;
    /** The provider's published free-tier limits, for when it sends no live figures. */
    published?: string;
    custom?: CustomProvider;
    /** What it answered on the last day it ran out (in the last two weeks): its own day's allowance. */
    full?: number;
    /** The most it answered on any one day in the last two weeks: a floor under its real allowance. */
    best?: number;
}

const POOL = 'pb:keypool';
const TEN_YEARS = 10 * 365 * 24 * 60 * 60;
const DAY_TTL = 30 * 24 * 60 * 60;
const BENCH_AFTER = 5;
const BENCH_SECONDS = 60 * 60;

function secret(): Buffer | undefined {
    const raw = (process.env.KEY_POOL_SECRET ?? process.env.ADMIN_PASSWORD)?.trim();
    return raw ? createHash('sha256').update(`keypool:${raw}`).digest() : undefined;
}

function encrypt(plain: string): string {
    const key = secret();
    if (!key) throw new Error('Set KEY_POOL_SECRET (or ADMIN_PASSWORD) before adding keys.');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}

function decrypt(sealed: string): string | undefined {
    const key = secret();
    if (!key) return undefined;
    try {
        const [iv, tag, body] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'));
        const decipher = createDecipheriv('aes-256-gcm', key, iv!);
        decipher.setAuthTag(tag!);
        return Buffer.concat([decipher.update(body!), decipher.final()]).toString('utf8');
    } catch {
        // Wrong secret, or tampered with: unusable, never guessed at.
        return undefined;
    }
}

const today = () => new Date().toISOString().slice(0, 10);

async function readPool(): Promise<StoredKey[]> {
    const [raw] = await store.getMany([POOL]);
    try {
        return raw ? (JSON.parse(raw) as StoredKey[]) : [];
    } catch {
        return [];
    }
}

async function writePool(keys: StoredKey[]): Promise<void> {
    await store.put(POOL, JSON.stringify(keys), TEN_YEARS);
    shared.__poolCache = undefined;
}

/** A key added without a name: "Gemini 1", "Gemini 2", "Groq 1", rather than a row of identical "groq"s. */
export function nextPoolLabel(pool: { provider: string; label: string }[], provider: string): string {
    const base = (PRESETS[provider]?.label ?? provider.charAt(0).toUpperCase() + provider.slice(1)).replace(/\s*\(.*\)$/, '');
    const taken = new Set(pool.filter((k) => k.provider === provider).map((k) => k.label.toLowerCase()));
    let n = taken.size + 1;
    while (taken.has(`${base} ${n}`.toLowerCase())) n++;
    return `${base} ${n}`;
}

export async function addPoolKey(provider: string, label: string, key: string, customInput?: Partial<CustomProvider>): Promise<{ ok: true } | { error: string }> {
    if (!(POOL_PROVIDERS as readonly string[]).includes(provider)) return { error: 'Pick a provider from the list.' };
    let custom: CustomProvider | undefined;
    if (provider === 'custom') {
        const baseURL = publicBaseURL(customInput?.baseURL ?? '');
        if (!baseURL) return { error: 'Give the provider’s https API address, e.g. https://api.example.com/v1 (not a local or private address).' };
        const fast = (customInput?.fast ?? '').trim();
        if (!fast) return { error: 'Give the model id to use (from the provider’s model list).' };
        custom = {
            name: (customInput?.name ?? '').trim().slice(0, 40) || new URL(baseURL).hostname,
            baseURL,
            fast,
            deep: (customInput?.deep ?? '').trim() || fast,
            contextWindow: Math.max(4_096, Math.min(2_000_000, Math.floor(Number(customInput?.contextWindow) || 32_768))),
            first: !!customInput?.first,
        };
    }
    const clean = key.trim();
    if (!/^[\x21-\x7e]{16,256}$/.test(clean)) return { error: 'That does not look like an API key. Paste the whole key.' };
    const pool = await readPool();
    if (pool.length >= 120) return { error: 'The pool holds up to 120 keys.' };
    const last4 = clean.slice(-4);
    if (pool.some((k) => k.provider === provider && k.last4 === last4)) return { error: 'That key looks like one already in the pool.' };
    if (settingsNeedStore) return { error: NO_STORE_MESSAGE };
    // Ask the provider first: a key it rejects is never saved.
    const health = custom ? await checkCustomKey(custom, clean) : await checkKey(provider, clean);
    if (health.state === 'invalid') return { error: `Not saved: ${custom?.name ?? provider} rejected this key. ${health.message}` };
    if (custom && health.state === 'error' && /does not offer/.test(health.message)) return { error: `Not saved: ${health.message}` };
    try {
        pool.push({ id: randomUUID(), provider, label: label.trim().slice(0, 40) || custom?.name || nextPoolLabel(pool, provider), cipher: encrypt(clean), last4, enabled: true, addedAt: Date.now(), health, custom });
    } catch (error) {
        return { error: (error as Error).message };
    }
    await writePool(renumbered(pool));
    return { ok: true };
}

/**
 * Every key named by its provider and the order it was added, "Google Gemini 1", "Google Gemini 2", "Groq 1": the
 * names typed over time (g1, G17, Main Gemini) said nothing and repeated. A custom provider keeps its own name.
 */
export function renumbered<T extends { provider: string; label: string; addedAt: number }>(pool: T[]): T[] {
    const counts = new Map<string, number>();
    const byAge = [...pool].sort((a, b) => a.addedAt - b.addedAt);
    const named = new Map<T, string>();
    for (const k of byAge) {
        if (k.provider === 'custom') continue;
        const base = (PRESETS[k.provider]?.label ?? k.provider.charAt(0).toUpperCase() + k.provider.slice(1)).replace(/\s*\(.*\)$/, '');
        const n = (counts.get(k.provider) ?? 0) + 1;
        counts.set(k.provider, n);
        named.set(k, `${base} ${n}`);
    }
    return pool.map((k) => (named.has(k) ? { ...k, label: named.get(k)! } : k));
}

/** Gives every key its numbered name (also done whenever a key is added or removed). */
export async function renumberPool(): Promise<void> {
    await writePool(renumbered(await readPool()));
}

/**
 * Checks keys with their providers and saves the results. With no ids, checks
 * only keys whose last check is older than `staleMs`, so opening the admin
 * page keeps every key's health fresh without asking on every load.
 */
export async function checkPoolKeys(ids?: string[], staleMs = 30 * 60_000, deep = false): Promise<void> {
    const pool = await readPool();
    const due = pool.filter((k) => (ids ? ids.includes(k.id) : !k.health || Date.now() - k.health.at > staleMs));
    if (!due.length) return;
    await Promise.all(
        due.map(async (k) => {
            const apiKey = decrypt(k.cipher);
            const before = k.health;
            // The free recheck only lists models, which a key with no plan passes; keep the Test's verdict until the next Test.
            if (!deep && before?.noPlan) return;
            k.health = apiKey
                ? k.custom
                    ? await checkCustomKey(k.custom, apiKey, deep)
                    : await (deep ? deepCheckKey : checkKey)(k.provider, apiKey)
                : { state: 'invalid', message: 'Cannot be decrypted: KEY_POOL_SECRET or ADMIN_PASSWORD changed since it was added. Remove it and add it again.', at: Date.now() };
            // A free recheck sees no quota figures; keep the ones the last real Check found.
            if (!deep && k.health.state === 'ok' && !k.health.limits?.length && before?.limits?.length) {
                k.health = { ...k.health, limits: before.limits, limitsAt: before.limitsAt ?? before.at };
            } else if (k.health.limits?.length) {
                k.health = { ...k.health, limitsAt: k.health.at };
            }
        }),
    );
    // Write back onto a fresh read, so a key added meanwhile is not dropped.
    const fresh = await readPool();
    for (const k of fresh) {
        const checked = due.find((d) => d.id === k.id);
        if (checked) k.health = checked.health;
    }
    if (!settingsNeedStore) await writePool(fresh);
}

export async function setPoolKeyEnabled(id: string, enabled: boolean): Promise<void> {
    const pool = await readPool();
    const key = pool.find((k) => k.id === id);
    if (key) {
        key.enabled = enabled;
        await writePool(pool);
    }
}

export async function removePoolKey(id: string): Promise<void> {
    await writePool(renumbered((await readPool()).filter((k) => k.id !== id)));
}

/** The most each key answered on any one of the last `days` days, from the daily counts every answer is added to. */
async function bestDays(days: number): Promise<Record<string, number>> {
    const best: Record<string, number> = {};
    const all = await Promise.all(
        Array.from({ length: days }, (_, i) => store.counts(`pb:keyuse:${new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)}`).catch(() => ({}) as Record<string, number>)),
    );
    for (const counts of all) {
        for (const [field, value] of Object.entries(counts)) {
            if (!field.endsWith(':ok')) continue;
            const id = field.slice(0, -3);
            best[id] = Math.max(best[id] ?? 0, value);
        }
    }
    return best;
}

export async function listPool(): Promise<PoolKeyView[]> {
    const [pool, counts] = await Promise.all([readPool(), store.counts(`pb:keyuse:${today()}`)]);
    const best = await bestDays(14);
    const [benched, resting, full] = await Promise.all([
        store.getMany(pool.map((k) => `pb:keybench:${k.id}`)),
        store.getMany(pool.map((k) => `pb:keyrest:${k.id}`)),
        store.getMany(pool.map((k) => `pb:keyfull:${k.id}`)),
    ]);
    return pool.map((k, i) => ({
        id: k.id,
        provider: k.provider,
        label: k.label,
        last4: k.last4,
        enabled: k.enabled,
        addedAt: k.addedAt,
        today: { ok: counts[`${k.id}:ok`] ?? 0, failed: counts[`${k.id}:fail`] ?? 0 },
        benched: benched[i] !== null,
        resting: !!resting[i],
        health: k.health,
        published: PUBLISHED_LIMITS[k.provider],
        custom: k.custom,
        full: Number(full[i]) || undefined,
        best: best[k.id] || undefined,
    }));
}

/** A provider the admin described, as a preset the router and the trial can use like any other. */
function customPreset(c: CustomProvider): ProviderPreset {
    return {
        id: 'custom',
        label: c.name,
        kind: 'openai',
        baseURL: c.baseURL,
        keyEnv: [],
        needsKey: true,
        free: true,
        defaultModel: c.deep,
        models: [...new Set([c.deep, c.fast])],
        prefer: [],
        contextWindow: c.contextWindow,
        signupUrl: c.baseURL,
        note: 'Added on the admin page.',
        // Asks for token usage on the streamed reply, as the built-in OpenAI-style presets do.
        extraBody: { stream_options: { include_usage: true } },
    };
}

/** The preset for a stored key: its provider's, or the one the admin described. */
const presetOf = (k: StoredKey): ProviderPreset | undefined => (k.provider === 'custom' ? (k.custom ? customPreset(k.custom) : undefined) : PRESETS[k.provider]);

/** A stock-photo key from the pool, for the site's image search. */
export interface ImageKey {
    id: string;
    provider: (typeof IMAGE_PROVIDERS)[number];
    apiKey: string;
}

/** Enabled, healthy, unrested photo keys: Pexels first, then Pixabay, then Unsplash; least used first within each. */
export async function imageKeys(): Promise<ImageKey[]> {
    const [pool, counts] = await Promise.all([readPool(), store.counts(`pb:keyuse:${today()}`)]);
    const usable = pool.filter((k) => k.enabled && k.health?.state !== 'invalid' && (IMAGE_PROVIDERS as readonly string[]).includes(k.provider));
    const resting = await store.getMany(usable.map((k) => `pb:keyrest:${k.id}`));
    const used = (k: StoredKey) => (counts[`${k.id}:ok`] ?? 0) + (counts[`${k.id}:fail`] ?? 0) * 3;
    return usable
        .filter((_, i) => !resting[i])
        .sort((a, b) => IMAGE_PROVIDERS.indexOf(a.provider as ImageKey['provider']) - IMAGE_PROVIDERS.indexOf(b.provider as ImageKey['provider']) || used(a) - used(b))
        .flatMap((k) => {
            const apiKey = decrypt(k.cipher);
            return apiKey ? [{ id: k.id, provider: k.provider as ImageKey['provider'], apiKey }] : [];
        });
}

/** Watches one key's calls, counting successes and failures and benching it after repeated failures. */
function watched(inner: Provider, id: string): Provider {
    return {
        id: inner.id,
        listModels: (signal) => inner.listModels(signal),
        async *stream(req: ChatRequest): AsyncGenerator<StreamEvent> {
            let finished = false;
            let failed = false;
            try {
                for await (const event of inner.stream(req)) {
                    if (event.type === 'done') finished = true;
                    yield event;
                }
            } catch (error) {
                failed = true;
                throw error;
            } finally {
                if (!req.signal?.aborted) {
                    const ok = finished && !failed;
                    void record(id, ok);
                }
            }
        },
    };
}

async function record(id: string, ok: boolean): Promise<void> {
    try {
        const key = `pb:keyuse:${today()}`;
        await store.addCounts(key, { [`${id}:${ok ? 'ok' : 'fail'}`]: 1 }, DAY_TTL);
        if (!ok) {
            const streak = await store.counts(`pb:keystreak:${id}`);
            const next = (streak.n ?? 0) + 1;
            await store.addCounts(`pb:keystreak:${id}`, { n: 1 }, BENCH_SECONDS);
            if (next >= BENCH_AFTER) {
                await store.put(`pb:keybench:${id}`, '1', BENCH_SECONDS);
                shared.__poolCache = undefined;
            }
        } else {
            await store.put(`pb:keystreak:${id}`, '{}', 1);
        }
    } catch {
        // Counting must never break an answer.
    }
}

// Shared across the separate module copies Next.js makes for routes and
// server actions, so a key added on the admin page clears every copy's cache.
const shared = globalThis as unknown as { __poolCache?: { at: number; entries: RouterEntry[]; quick: RouterEntry[] } };
const CACHE_MS = 60_000;

/**
 * Router entries for every enabled, unbenched pool key. Rebuilt at most once a
 * minute per instance. `quick` runs a custom provider on its fast model (for
 * many short steps, such as the admin agent's); built-in providers are the same.
 */
export async function poolEntries(speed: 'deep' | 'quick' = 'deep'): Promise<RouterEntry[]> {
    const cached = shared.__poolCache;
    if (cached && Date.now() - cached.at < CACHE_MS) return speed === 'quick' ? cached.quick : cached.entries;
    const pool = (await readPool()).filter((k) => k.enabled);
    const benched = await store.getMany(pool.map((k) => `pb:keybench:${k.id}`));
    const entries: RouterEntry[] = [];
    const quick: RouterEntry[] = [];
    pool.forEach((k, i) => {
        // A key its provider has rejected is not tried on visitors' requests.
        if (benched[i] !== null || k.health?.state === 'invalid') return;
        const preset = presetOf(k);
        const apiKey = decrypt(k.cipher);
        if (!preset || !apiKey) return;
        const entry: RouterEntry = {
            provider: watched(createProvider(preset, { apiKey, maxOutputTokens: outputTokens(preset.id) }), k.id),
            model: preset.defaultModel,
            contextWindow: preset.contextWindow,
            maxRequestTokens: preset.maxRequestTokens,
            prefer: preset.prefer,
            label: `${preset.label} (${k.label})`,
        };
        entries.push(entry);
        quick.push(k.custom ? { ...entry, model: k.custom.fast } : entry);
    });
    shared.__poolCache = { at: Date.now(), entries, quick };
    return speed === 'quick' ? quick : entries;
}

/** One pool key, ready for a raw OpenAI-compatible request: what the extension's free trial forwards to. */
export interface PoolTarget {
    id: string;
    provider: string;
    label: string;
    baseURL: string;
    apiKey: string;
    contextWindow: number;
    maxRequestTokens?: number;
    maxTokensParam: 'max_tokens' | 'max_completion_tokens';
    headers: Record<string, string>;
    /** Gemini wants each tool call's thought signature sent back. */
    thoughtSignatures: boolean;
    /** Successful calls today, so the least-used key goes first. */
    usedToday: number;
    /** A custom provider's own models; built-in providers use the trial's model table. */
    models?: { fast: string; deep: string };
    /** Tried before every built-in provider. */
    first?: boolean;
}

/**
 * Every enabled, unbenched, healthy pool key that speaks the OpenAI wire
 * format. Anthropic keys are left out: their API is shaped differently.
 */
export async function poolTargets(): Promise<PoolTarget[]> {
    // Local testing only: one stand-in model in place of the pool. Never read in production.
    const fake = process.env.NODE_ENV !== 'production' ? process.env.TRIAL_TEST_UPSTREAM?.trim() : undefined;
    if (fake) {
        return [1, 2].map((n) => ({
            id: `test-${n}`, provider: n === 1 ? 'groq' : 'gemini', label: `test ${n}`, baseURL: fake.replace(/\/+$/, ''), apiKey: 'test',
            contextWindow: 131_072, maxRequestTokens: n === 1 ? 6_500 : 200_000, maxTokensParam: 'max_tokens' as const, headers: {}, thoughtSignatures: n === 2, usedToday: 0,
        }));
    }
    const [pool, counts] = await Promise.all([readPool(), store.counts(`pb:keyuse:${today()}`)]);
    const usable = pool.filter((k) => k.enabled && k.health?.state !== 'invalid');
    const [benched, resting] = await Promise.all([
        store.getMany(usable.map((k) => `pb:keybench:${k.id}`)),
        store.getMany(usable.map((k) => `pb:keyrest:${k.id}`)),
    ]);
    const targets: PoolTarget[] = [];
    usable.forEach((k, i) => {
        // Benched after failing again and again; resting after its provider said it is out of requests for now.
        if (benched[i] !== null || resting[i]) return;
        const preset = presetOf(k);
        const apiKey = decrypt(k.cipher);
        if (!preset || preset.kind !== 'openai' || !apiKey) return;
        targets.push({
            ...(k.custom ? { models: { fast: k.custom.fast, deep: k.custom.deep }, first: k.custom.first } : {}),
            id: k.id,
            provider: k.provider,
            label: k.label,
            baseURL: preset.baseURL.replace(/\/+$/, ''),
            apiKey,
            contextWindow: preset.contextWindow,
            maxRequestTokens: preset.maxRequestTokens,
            maxTokensParam: preset.maxTokensParam ?? 'max_tokens',
            headers: preset.headers ?? {},
            thoughtSignatures: Boolean(preset.thoughtSignatures),
            // Failures count too: a key that keeps failing should not look fresh and be tried first.
            usedToday: (counts[`${k.id}:ok`] ?? 0) + (counts[`${k.id}:fail`] ?? 0) * 3,
        });
    });
    return targets;
}

/** Counts one call made with a pool key outside the router, with the same benching rules. */
export function recordPoolCall(id: string, ok: boolean): Promise<void> {
    return record(id, ok);
}

/**
 * Seconds until a new day in California, and 5 minutes more. Google counts its free requests to midnight Pacific time,
 * not UTC: a Gemini key let back at midnight UTC was still out, failed once, and was put aside for another whole day,
 * so it sat idle through the hours its allowance was really there.
 */
function untilPacificMidnight(now: number): number {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(now));
    const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    return 86_400 - (part('hour') * 3600 + part('minute') * 60 + part('second')) + 5 * 60;
}

/**
 * How long a key that answered "rate limited" should rest: what the provider
 * said (Retry-After), until the provider's next day for a daily quota, otherwise
 * a minute. Capped at a day.
 */
export function restSeconds(retryAfter: string | null, message: string, now = Date.now(), provider?: string): number {
    const said = Number(retryAfter);
    if (Number.isFinite(said) && said > 0) return Math.min(86_400, Math.ceil(said));
    if (dailyQuota(message)) {
        if (provider === 'gemini') return Math.max(60, Math.min(86_400, untilPacificMidnight(now)));
        const midnight = new Date(now);
        midnight.setUTCHours(24, 5, 0, 0);
        return Math.max(60, Math.ceil((midnight.getTime() - now) / 1000));
    }
    // Gemini says how long its minute limit lasts in the message ("Please retry in 41.2s"), not in a header.
    const wait = /retry\s+in\s+(\d+(?:\.\d+)?)\s*s\b|"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(message);
    const seconds = Number(wait?.[1] ?? wait?.[2]);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(86_400, Math.max(10, Math.ceil(seconds)));
    return 60;
}

/**
 * A provider's words for "this key is out of requests until tomorrow", as
 * opposed to "for this minute". Gemini's minute limit also says "Quota
 * exceeded", with "PerMinute" and "retry in 41s": read as a day's, it set a
 * Gemini key aside until midnight after one busy minute.
 */
export const dailyQuota = (message: string) =>
    /per\s*day|PerDay|daily|RPD|free-models-per-day/i.test(message) ||
    (!/per\s*minute|PerMinute|retry\s+in\s+\d|"retryDelay"/i.test(message) && /quota exceeded|exceeded your current quota/i.test(message));

/**
 * Remembers what a key answered today, now that it ran out for the day: its
 * own day's allowance, which the free trial's capacity then plans with in
 * place of a cautious figure. Kept two weeks, so a provider's changed limits
 * show within that.
 */
export async function noteKeyFull(id: string): Promise<void> {
    try {
        const counts = await store.counts(`pb:keyuse:${today()}`);
        const answered = counts[`${id}:ok`] ?? 0;
        if (answered > 0) await store.put(`pb:keyfull:${id}`, String(answered), 14 * 24 * 60 * 60);
    } catch {
        // Never worth failing an answer over.
    }
}

/**
 * Sets a rate-limited key aside so the next requests go straight to keys that can answer. With a model, only that
 * model on the key: providers count each model's requests apart (Gemini's 3.8 Flash running out leaves the key's
 * Flash-Lite and 3.6 Flash), and setting the whole key aside wasted them until the next day.
 */
export async function restPoolKey(id: string, seconds: number, model?: string): Promise<void> {
    try {
        await store.put(model ? `pb:keyrest:${id}:${model}` : `pb:keyrest:${id}`, '1', Math.max(10, Math.min(86_400, Math.round(seconds))));
    } catch {
        // Never worth failing an answer over.
    }
}

/** Which of these key-and-model pairs ("keyId:model") are set aside now. */
export async function restedModels(refs: string[]): Promise<Set<string>> {
    const unique = [...new Set(refs)];
    if (!unique.length) return new Set();
    try {
        const marks = await store.getMany(unique.map((ref) => `pb:keyrest:${ref}`));
        return new Set(unique.filter((_, i) => marks[i]));
    } catch {
        return new Set();
    }
}
