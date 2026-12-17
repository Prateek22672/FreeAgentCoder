import {
    createProvider,
    OpenAICompatProvider,
    PRESETS,
    ProviderError,
    type ChatRequest,
    type Provider,
    type RouterEntry,
    type StreamEvent,
    type Usage,
} from '@agentic/core';
import type { KeyRef, RouteStep } from './catalog';
import { TRIAL_PROVIDER, TRIAL_URL } from '../shared/site';

export interface RoutableKey extends KeyRef {
    secret: string;
}

export interface CallResult {
    ok: boolean;
    model: string;
    /** From sending the request to the end of the reply. */
    latencyMs: number;
    usage?: Usage;
    error?: ProviderError;
}

export interface ChainHooks {
    onAttempt(key: RoutableKey, model: string): void;
    onResult(key: RoutableKey, result: CallResult): void;
    onHeaders(key: RoutableKey, headers: Headers): void;
    /** Where the free trial is answered now (the site's own address unless its settings name another). */
    trialUrl?: () => string;
}

/**
 * A failure of the place, not an answer from the trial: worth one try at the site's own address. Cloudflare's own
 * refusals read "error code: 1102" (CPU limit), 1101 (a crash) or 1027 (its daily limit, sent as a 429); the trial's
 * answers always speak of "the free trial" ("no model available right now"), and asking the site again would only
 * repeat the same pool.
 */
export function placeFailed(error: unknown): boolean {
    if (!(error instanceof ProviderError)) {
        return true;
    }
    // No first word in time ("no reply from the model in 60s") is the models being slow, not the place: the site calls
    // the same models, and set aside for it the Worker sent 150 to 500 requests a day to Vercel (admin, 15-21 Nov).
    if (error.overloaded) {
        return false;
    }
    if (error.kind === 'network' || /error code:\s*1\d{3}\b/i.test(error.message)) {
        return true;
    }
    return error.kind === 'server' && (error.status === undefined || error.status >= 500) && !/free trial/i.test(error.message);
}

/**
 * Why a request left the configured trial address for the site, sent along (x-fac-fallback-why) so the admin can say:
 * the Worker's own report ("could not answer this request (calls)"), Cloudflare's error code (1101 a crash, 1102 its
 * CPU limit, 1027 its daily limit), the place not reached at all, or the HTTP status.
 */
export function fallbackWhy(error: unknown): string {
    if (!(error instanceof ProviderError)) {
        return 'error';
    }
    const worker = /could not answer this request \((\w+)\)/i.exec(error.message);
    if (worker) {
        return `worker-${worker[1]!.toLowerCase()}`;
    }
    const code = /(?:error code:?|cf-error-code[^>]*>|\berror)\s*(1\d{3})\b/i.exec(error.message);
    if (code) {
        return `cf-${code[1]}`;
    }
    if (/worker threw exception/i.test(error.message)) {
        return 'cf-1101';
    }
    if (/exceeded (cpu|resource)/i.test(error.message)) {
        return 'cf-1102';
    }
    if (error.kind === 'network') {
        return 'network';
    }
    return error.status ? `http-${error.status}` : 'server';
}

/** After this many failures in a row at the configured trial address, it is set aside... */
export const SET_ASIDE_AFTER = 3;
/**
 * ...for this long, and requests go straight to the site (no wait on a place that is down); then it is tried again.
 * Three minutes, not ten: a blip sent every request of the next ten minutes to Vercel (191 of 211 fallbacks on 21 Nov
 * were these), while a Worker that stays down costs one failed try every three minutes.
 */
export const SET_ASIDE_MS = 3 * 60_000;

/**
 * How the configured trial address is doing, for every model and key that uses it: three failures in a row set it
 * aside for ten minutes, and the first request after that decides. A success brings it back; a failure sets it aside
 * again at once. So a broken Worker costs a few seconds three times, not on every request, and a mended one is back
 * within ten minutes by itself.
 */
export class PlaceHealth {
    private failures = 0;
    private asideUntil = 0;
    /** Set aside before and not yet answered since: one failure is enough to set it aside again. */
    private suspect = false;

    constructor(private readonly now: () => number = Date.now) {}

    usable(): boolean {
        return this.now() >= this.asideUntil;
    }

    answered(): void {
        this.failures = 0;
        this.suspect = false;
    }

    failed(): void {
        this.failures++;
        if (this.suspect || this.failures >= SET_ASIDE_AFTER) {
            this.asideUntil = this.now() + SET_ASIDE_MS;
            this.failures = 0;
            this.suspect = true;
        }
    }
}

/**
 * The trial at its configured address, and the site's own address behind it: when the first fails before a word of
 * the answer (it cannot be reached, or answers with a server error), the same request goes to the second, told why.
 * While the first is set aside (PlaceHealth), requests go to the second at once. An answer from the trial itself (the
 * day's allowance is used up, a key error) is passed on as it is, never retried.
 */
export class FallbackProvider implements Provider {
    constructor(
        private readonly primary: Provider,
        /** The site, told why the request came to it. */
        private readonly secondary: (why: string) => Provider,
        private readonly health: PlaceHealth = new PlaceHealth(),
    ) {}

    get id(): string {
        return this.primary.id;
    }

    listModels(signal?: AbortSignal): Promise<string[]> {
        return this.primary.listModels(signal).catch(() => this.secondary('models').listModels(signal));
    }

    async *stream(req: ChatRequest): AsyncGenerator<StreamEvent> {
        if (!this.health.usable()) {
            yield* this.secondary('set-aside').stream(req);
            return;
        }
        let started = false;
        let why: string;
        try {
            for await (const event of this.primary.stream(req)) {
                if (!started) {
                    started = true;
                    this.health.answered();
                }
                yield event;
            }
            this.health.answered();
            return;
        } catch (error) {
            if (started || req.signal?.aborted || !placeFailed(error)) {
                // An answer from the trial itself: the place works.
                if (!started && !req.signal?.aborted) {
                    this.health.answered();
                }
                throw error;
            }
            this.health.failed();
            why = fallbackWhy(error);
        }
        yield* this.secondary(why).stream(req);
    }
}

/** Reports each call to the key it was made with; the router still sees the real provider. */
class TrackedProvider implements Provider {
    constructor(
        private readonly inner: Provider,
        private readonly key: RoutableKey,
        private readonly hooks: ChainHooks,
    ) {}

    get id(): string {
        return this.inner.id;
    }

    listModels(signal?: AbortSignal): Promise<string[]> {
        return this.inner.listModels(signal);
    }

    async *stream(req: ChatRequest): AsyncGenerator<StreamEvent> {
        this.hooks.onAttempt(this.key, req.model);
        const started = Date.now();
        let usage: Usage | undefined;
        let finished = false;
        let failure: unknown;
        try {
            for await (const event of this.inner.stream(req)) {
                if (event.type === 'usage') {
                    usage = event.usage;
                }
                if (event.type === 'done') {
                    finished = true;
                }
                yield event;
            }
        } catch (error) {
            failure = error;
            throw error;
        } finally {
            const timing = { model: req.model, latencyMs: Date.now() - started };
            if (req.signal?.aborted) {
                // Stopped by the user: not the key's fault, nothing to record.
            } else if (failure !== undefined) {
                const error = failure instanceof ProviderError ? failure : new ProviderError(String((failure as Error)?.message ?? failure), 'network');
                if (error.kind !== 'aborted') {
                    this.hooks.onResult(this.key, { ok: false, usage, error, ...timing });
                }
            } else {
                this.hooks.onResult(
                    this.key,
                    finished ? { ok: true, usage, ...timing } : { ok: false, usage, error: new ProviderError('stream ended early', 'network'), ...timing },
                );
            }
        }
    }
}

/**
 * Turns route steps into router entries, one per key. Entries are cached so
 * the router's cooldowns and learned size limits survive between requests.
 */
export class ChainBuilder {
    private readonly cache = new Map<string, RouterEntry>();
    /** How each configured trial address is doing, shared by every model and key that uses it, for the session. */
    private readonly places = new Map<string, PlaceHealth>();
    /** Which key and model each entry calls, for setting one aside when that key's day is spent. */
    private readonly owners = new WeakMap<RouterEntry, { keyId: string; provider: string; model: string }>();

    constructor(private readonly hooks: ChainHooks) {}

    build(steps: RouteStep<RoutableKey>[]): RouterEntry[] {
        return steps.flatMap((step) =>
            step.keys.map((key) => {
                const entry = this.entry(key, step.model);
                this.owners.set(entry, { keyId: key.id, provider: key.provider, model: step.model });
                return entry;
            }),
        );
    }

    /** The key and model an entry calls, when this builder made it. */
    ownerOf(entry: RouterEntry): { keyId: string; provider: string; model: string } | undefined {
        return this.owners.get(entry);
    }

    forget(keyId: string): void {
        for (const cacheKey of [...this.cache.keys()]) {
            if (cacheKey.startsWith(`${keyId}|`)) {
                this.cache.delete(cacheKey);
            }
        }
    }

    private entry(key: RoutableKey, model: string): RouterEntry {
        const cacheKey = `${key.id}|${model}|${key.secret.length}:${key.secret.slice(-6)}`;
        const cached = this.cache.get(cacheKey);
        if (cached) {
            cached.label = key.label;
            return cached;
        }
        if (key.provider === TRIAL_PROVIDER) {
            // Its address is part of what is cached, so a moved trial is used from the next request.
            const at = this.hooks.trialUrl?.() ?? TRIAL_URL;
            const trialKey = `${cacheKey}|${at}`;
            const known = this.cache.get(trialKey);
            if (known) {
                known.label = key.label;
                return known;
            }
            const entry = this.trialEntry(key, model, at);
            this.cache.set(trialKey, entry);
            return entry;
        }
        const preset = PRESETS[key.provider];
        const inner = createProvider(preset, {
            apiKey: key.secret,
            onHeaders: (headers) => this.hooks.onHeaders(key, headers),
        });
        const entry: RouterEntry = {
            provider: new TrackedProvider(inner, key, this.hooks),
            model,
            contextWindow: preset.contextWindow,
            maxRequestTokens: preset.maxRequestTokens,
            prefer: preset.prefer,
            label: key.label,
            // Kept for when nothing better can answer: OpenRouter's free router (any free model at all), and Cohere,
            // whose model looped on builds and ignored the page check while the strong ones were out.
            fallback: model === 'openrouter/free' || key.provider === 'cohere',
        };
        this.cache.set(cacheKey, entry);
        return entry;
    }

    /**
     * The free trial: OpenAI-compatible, with Gemini's thought signatures passed
     * through, since the server may answer with Gemini. It reads no images; the
     * extension reads them on this computer first.
     */
    private trialEntry(key: RoutableKey, model: string, at: string): RouterEntry {
        const trialAt = (baseURL: string, why?: string) =>
            new OpenAICompatProvider({
                id: TRIAL_PROVIDER,
                baseURL,
                apiKey: key.secret,
                // A fallback is made when it happens, so this copy of the task id is the current one.
                headers: why ? { ...trialTask, 'x-fac-fallback': '1', 'x-fac-fallback-why': why } : trialTask,
                thoughtSignatures: true,
                reasoningEffort: true,
                supportsImages: false,
                maxOutputTokens: 8_192,
                onHeaders: (headers) => this.hooks.onHeaders(key, headers),
            });
        // Moved off the site: the site's own address stays behind it, so a bad day at the new place is no outage.
        let place = this.places.get(at);
        if (!place) {
            place = new PlaceHealth();
            this.places.set(at, place);
        }
        const inner = at === TRIAL_URL ? trialAt(TRIAL_URL) : new FallbackProvider(trialAt(at), (why) => trialAt(TRIAL_URL, why), place);
        return {
            provider: new TrackedProvider(inner, key, this.hooks),
            model,
            contextWindow: 128_000,
            label: key.label,
            // The trial fails over between its own keys before it answers, so it is given the full time.
            firstReplyMs: 120_000,
        };
    }
}

/**
 * Sent with every free-trial request: the id of the task it belongs to, so the
 * server lets a task that started inside the daily allowance finish when the
 * allowance runs out halfway. One object, read on every request (the provider
 * copies its headers each time), so a new task needs no new provider.
 */
const trialTask: Record<string, string> = {};

/** Starts a new task for the free trial's purposes: each prompt is one task. */
export function startTrialTask(id: string): void {
    trialTask['x-fac-task'] = id;
}

/**
 * The random install id of the anonymous counts, sent with free-trial requests only while the person shares counts
 * (undefined removes it), so the site counts someone who uses both the trial and their own keys once. Nothing new is
 * learned: the counts already carry this id, and the trial already sees its own random id.
 */
export function shareTrialInstall(install: string | undefined): void {
    if (install && /^[a-f0-9-]{8,64}$/i.test(install)) {
        trialTask['x-fac-install'] = install;
    } else {
        delete trialTask['x-fac-install'];
    }
}

export function isAuthFailure(error: ProviderError): boolean {
    return (
        error.kind === 'auth' ||
        /api key not valid|invalid api key|api_key_invalid|incorrect api key|invalid x-api-key|unauthori[sz]ed|authentication/i.test(error.message)
    );
}

export async function verifyKey(provider: string, secret: string): Promise<{ state: 'valid' | 'invalid' | 'unknown'; message: string }> {
    const preset = PRESETS[provider];
    const name = preset?.label ?? provider;
    if (!preset) {
        return { state: 'invalid', message: `Unknown provider "${provider}".` };
    }
    if (!preset.free && provider === 'cerebras') {
        return { state: 'invalid', message: 'Cerebras keys need a paid account now, so FreeAgentCoder no longer uses them. Add a free Gemini, Groq or OpenRouter key instead.' };
    }
    try {
        const client = createProvider(preset, { apiKey: secret, maxOutputTokens: 1 });
        const models = await client.listModels(AbortSignal.timeout(15_000));
        // A key can list models and still be refused every answer (no plan, no credit), so ask for one token.
        for await (const event of client.stream({ model: preset.defaultModel, system: 'Reply with one word.', messages: [{ role: 'user', content: 'hi' }], tools: [], signal: AbortSignal.timeout(20_000) })) {
            if (event.type === 'done') {
                break;
            }
        }
        return { state: 'valid', message: models.length ? `Verified: it answered a test request · ${models.length} models available` : 'Verified: it answered a test request' };
    } catch (err) {
        if (err instanceof ProviderError) {
            if (needsBilling(err)) {
                return { state: 'invalid', message: billingMessage(provider, name) };
            }
            if (isAuthFailure(err)) {
                return { state: 'invalid', message: `${name} rejected this key. Check that you copied all of it. A key found online will not work: providers cancel shared keys, so make your own (free, about a minute).` };
            }
            if (err.kind === 'rate_limit') {
                return { state: 'valid', message: 'Key works, but it is rate-limited right now.' };
            }
        }
        const detail = err instanceof Error ? err.message.replace(/^\w+:\s*/, '').slice(0, 120) : String(err);
        return { state: 'unknown', message: `Couldn't reach ${name} to verify the key (${detail}). It will be checked on first use.` };
    }
}

/** The key is real, but its account cannot answer: no plan chosen, no credit, billing required. */
export function needsBilling(error: ProviderError): boolean {
    return /\b(billing|payment|insufficient[_ ](balance|credit|funds|quota)|credit balance|no credits?|out of credits|subscription|activate|upgrade your plan|plan (is )?(required|inactive)|402)\b/i.test(error.message) || error.status === 402;
}

export function billingMessage(provider: string, name: string): string {
    switch (provider) {
        case 'mistral':
            return "Mistral accepted this key but will not answer with it: the account has no credit. Mistral's free plan no longer includes the API, so add credit in console.mistral.ai, or use a free Gemini, NVIDIA, Groq or OpenRouter key instead.";
        case 'openrouter':
            return 'OpenRouter accepted this key but refused a request for lack of credit. Free models (ending in :free) need no credit; if this keeps happening, check the key has no spending limit of $0 set.';
        default:
            return `${name} accepted this key but its account needs billing before it answers. Use a free Gemini, Groq or OpenRouter key instead, or add billing at ${name}.`;
    }
}
