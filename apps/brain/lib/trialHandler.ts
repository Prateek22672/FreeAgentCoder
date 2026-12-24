import { dailyQuota, noteKeyFull, poolTargets, recordPoolCall, restedModels, restPoolKey, restSeconds, type PoolTarget } from '@/lib/keypool';
import { logEvent } from '@/lib/events';
import { zeroAllowance } from '@/lib/keyhealth';
import { store } from '@/lib/kv';
import { avoidBusy, BUSY_SECONDS, busyRef, groupOf, MODELS, modelsFor, plan, quickFirst, quickModel, restRef, type TrialTier } from '@/lib/trialPlan';
import { liveTrialSettings } from '@/lib/trialCapacity';
import { noteAttemptFailed, noteStay, readStay } from '@/lib/trialTask';
import { addressFrom, allowance, charge, installFrom, note, noteFallback, noteTaskRunning, sharedInstallFrom, taskFrom, TOKENS_PER_REQUEST } from '@/lib/extTrial';
import { chargeFyxAsk, fyxAskAllowance, isFyxAsk, noteFyxAsk } from '@/lib/fyxAsk';

/**
 * The extension's free trial: an OpenAI-compatible chat endpoint backed by the
 * site's key pool. The extension sends its usual request with model "fast" or
 * "deep"; this picks a pool key that suits the size and kind of the request,
 * fails over to the next on a limit or an outage, streams the answer back, and
 * counts it against the install's daily allowance.
 *
 * Nothing is stored but counts: the request and the answer pass through.
 */

const MAX_BODY = 2_000_000;
const MAX_OUTPUT = 8_192;
const MAX_ATTEMPTS = 6;
/** Longest wait for a model to start answering before the next key is tried. */
const START_MS = 60_000;
/** The same when someone is sitting there waiting (X-FAC-Speed: instant): a coding task can wait a minute, they cannot. */
const QUICK_START_MS = 3_500;
/**
 * Every answer must end inside the function's limit, with a margin to count it.
 * A strong thinking model (Qwen3.8 Max) can take a minute before its first word
 * and a few more to finish, which a single 55-second limit used to cut off.
 */
const DEADLINE_MS = 285_000;
/** Too little time left to be worth starting another key. */
const LAST_TRY_MS = 20_000;
/** How much of an answer's end is kept to read its token count from. */
const TAIL_BYTES = 4_096;

function error(message: string, status: number, code: string): Response {
    return new Response(JSON.stringify({ error: { message, code, type: code } }), { status, headers: { 'content-type': 'application/json' } });
}

/** The request as this provider wants it: its own model, its own output-limit field, and no Gemini-only fields elsewhere. */
function bodyFor(target: PoolTarget, body: Record<string, unknown>, model: string, quick = false): string {
    const out: Record<string, unknown> = { ...body, model, stream: true, stream_options: { include_usage: true } };
    if (quick && target.provider === 'groq') out.reasoning_effort = 'low';
    const asked = Number(out.max_tokens ?? out.max_completion_tokens) || MAX_OUTPUT;
    delete out.max_tokens;
    delete out.max_completion_tokens;
    out[target.maxTokensParam] = Math.min(asked, MAX_OUTPUT);
    // Only some providers take a reasoning effort; the others may refuse an unknown field.
    if (!['gemini', 'groq', 'openai'].includes(target.provider)) delete out.reasoning_effort;
    if (!target.thoughtSignatures && Array.isArray(out.messages)) {
        out.messages = (out.messages as Record<string, unknown>[]).map((m) =>
            Array.isArray(m.tool_calls) ? { ...m, tool_calls: (m.tool_calls as Record<string, unknown>[]).map(({ extra_content: _drop, ...call }) => call) } : m,
        );
    }
    return JSON.stringify(out);
}

const BUSY_KEY = 'trial:busy:';
/** Said by a provider whose model is overloaded for everyone, not by a key that is out of requests. */
const overloaded = (status: number, text: string) => status === 503 || /high demand|overloaded|over capacity|unavailable|degraded function|function cannot be invoked/i.test(text);

/** The model itself is gone or not offered now, for every key alike: it is set aside, and the key is not blamed. */
const modelGone = (status: number, text: string) => status === 404 || status === 410 || /end of life|no longer available/i.test(text);

/** Models that were busy for some request in the last ten minutes, so this one does not wait on them too. */
async function busyModels(refs: string[]): Promise<Set<string>> {
    const unique = [...new Set(refs)];
    const marks = await store.getMany(unique.map((ref) => BUSY_KEY + ref)).catch(() => unique.map(() => null));
    return new Set(unique.filter((_, i) => marks[i]));
}

/**
 * A failure worth handing to the next key, rather than back to the extension. A model that is down can say so with a 400:
 * NVIDIA's "DEGRADED function cannot be invoked" went straight back to people on 20 and 21 Dec, with other models free.
 */
const retryable = (status: number, text: string) =>
    status === 429 || status === 401 || status === 403 || status === 404 || status === 413 || status >= 500 || overloaded(status, text) || /provider returned error|too large|context length|maximum context|too many tokens|rate limit|quota/i.test(text);

/**
 * The trial request, wherever it runs: this site (route.ts) or the Cloudflare Worker (worker/index.ts). `after` keeps
 * the bookkeeping that runs after the answer alive: the Worker hands it to waitUntil, or it could be cut off.
 */
export async function handleTrial(request: Request, after: (task: Promise<unknown>) => void = (task) => void task): Promise<Response> {
    const begun = Date.now();
    const install = installFrom(request);
    if (!install) return error('This endpoint is for the FreeAgentCoder extension’s free trial.', 401, 'invalid_api_key');
    const settings = await liveTrialSettings();
    // Sent here because the Cloudflare trial address could not answer it: counted, so the admin shows how often.
    if (request.headers.get('x-fac-fallback') === '1') after(noteFallback(request.headers.get('x-fac-fallback-why')));
    const address = addressFrom(request);
    const task = taskFrom(request);
    // Fyx has its own daily allocation: it never uses up someone's coding requests, and coding never stops it.
    const fyx = isFyxAsk(request);
    const allowed = fyx ? await fyxAskAllowance(install, address, settings) : await allowance(install, address, settings, task);
    if (!allowed.ok) {
        if (fyx) after(noteFyxAsk(allowed.code === 'trial_closed' ? 'refused_closed' : 'refused_limit', install));
        else after(note(allowed.code === 'trial_off' ? 'refused_off' : allowed.code === 'trial_closed' ? 'refused_closed' : 'refused_limit', install));
        // 429 with "per day" in the message: the extension sets the trial aside until tomorrow instead of retrying.
        return error(allowed.reason!, 429, allowed.code!);
    }

    if (!fyx) after(noteTaskRunning(install, task, !allowed.fromFinish));
    const text = await request.text();
    if (text.length > MAX_BODY) return error('Request too large for the free trial.', 413, 'context_length_exceeded');
    let body: Record<string, unknown>;
    try {
        body = JSON.parse(text) as Record<string, unknown>;
    } catch {
        return error('Not a valid request.', 400, 'invalid_request');
    }
    // The extension's grade for the request: quick, deep, or strong (a hard task). Older versions send fast or deep.
    const tier: TrialTier = body.model === 'fast' ? 'fast' : body.model === 'strong' ? 'strong' : 'deep';
    const size = Math.ceil(text.length / 4);
    // A task under way stays on the key and model that answered its last step, while they can answer.
    const [targets, stay] = await Promise.all([poolTargets(), readStay(install, task, tier)]);
    const instant = tier === 'fast' && fyx;
    const order = instant ? quickFirst(plan(targets, tier, size, stay)) : plan(targets, tier, size, stay);
    if (!order.length) {
        after((fyx ? noteFyxAsk('failed') : note('failed', install)));
        // Keys exist, but the ones that take a request this size are used up or resting. Said as busy, not as
        // "too large": told that, the extension shrinks its limit to the small models' size for the whole session
        // and summarizes in circles, where waiting or another key is what helps.
        return size > 6_000
            ? error('The free trial’s large-context models are busy or used up for now, and this request is too big for its small ones. Try again in a few minutes, or add your own free Gemini key.', 429, 'rate_limit_exceeded')
            : error('The free trial has no model available right now. Try again in a minute, or add your own free key.', 503, 'trial_unavailable');
    }

    const [busy, rested] = await Promise.all([
        busyModels(order.flatMap((t) => modelsFor(t, tier).map((m) => busyRef(t, m)))),
        restedModels(order.flatMap((t) => modelsFor(t, tier).map((m) => restRef(t, m)))),
    ]);
    const markBusy = (target: PoolTarget, model: string, why: string) => {
        const ref = busyRef(target, model);
        if (busy.has(ref)) return;
        busy.add(ref);
        after(store.put(BUSY_KEY + ref, '1', BUSY_SECONDS).catch(() => undefined));
        after(logEvent(`trial:${target.provider}`, 'warn', `${model} ${why}; set aside for ${BUSY_SECONDS / 60} min`));
    };

    let last: { status: number; text: string } | undefined;
    const tried = new Set<string>();
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        // Planned afresh each try: a model found busy through one key is not waited on again through the next.
        const next = avoidBusy(order, tier, busy, rested).find((a) => !tried.has(a.target.id));
        if (!next) break;
        const { target } = next;
        const model = instant ? quickModel(target, next.model) : next.model;
        tried.add(target.id);
        const timeLeft = DEADLINE_MS - (Date.now() - begun);
        if (timeLeft < LAST_TRY_MS) break;
        // Two clocks: one for the model to start answering (then the next key is tried), one for the whole answer.
        const clock = new AbortController();
        const timeout = () => clock.abort(new DOMException('The model took too long', 'TimeoutError'));
        const startMs = instant ? QUICK_START_MS : START_MS;
        const startTimer = setTimeout(timeout, Math.min(startMs, timeLeft));
        const deadline = setTimeout(timeout, timeLeft);
        deadline.unref?.();
        let upstream: Response;
        try {
            upstream = await fetch(`${target.baseURL}/chat/completions`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: `Bearer ${target.apiKey}`, ...target.headers },
                body: bodyFor(target, body, model, instant),
                signal: AbortSignal.any([request.signal, clock.signal]),
            });
            clearTimeout(startTimer);
        } catch {
            clearTimeout(startTimer);
            clearTimeout(deadline);
            if (request.signal.aborted) return error('Cancelled.', 499, 'aborted');
            after(recordPoolCall(target.id, false));
            noteAttemptFailed();
            if (clock.signal.aborted) {
                // Not answering in a few seconds says nothing about a model for everyone else: it may be fine for a coding task.
                if (!instant) markBusy(target, model, `sent nothing in ${Math.round(Math.min(START_MS, timeLeft) / 1000)}s`);
                last = { status: 504, text: `${model} sent nothing in time` };
            } else {
                after(logEvent(`trial:${target.provider}`, 'warn', `${target.provider} could not be reached`));
                last = { status: 502, text: `${target.provider} could not be reached` };
            }
            continue;
        }
        if (!upstream.ok || !upstream.body) {
            // Read whole: Gemini says which limit it was (PerMinute, "retry in 41s") past the first few hundred characters.
            const full = (await upstream.text().catch(() => '')).slice(0, 8_000);
            const detail = full.slice(0, 300);
            clearTimeout(deadline);
            if (retryable(upstream.status, full) || modelGone(upstream.status, full)) {
                const gone = modelGone(upstream.status, full);
                if (!gone) after(recordPoolCall(target.id, false));
                noteAttemptFailed();
                if (upstream.status === 429 || /rate limit|quota/i.test(full)) {
                    // A key its provider allows 0 requests (no plan) would fail every minute; set it aside for a day.
                    const none = zeroAllowance(upstream.headers);
                    const seconds = none ? 86_400 : restSeconds(upstream.headers.get('retry-after'), full, Date.now(), target.provider);
                    // Only this model on the key, which keeps its other models' own allowances; a key allowed nothing at all, whole.
                    after(restPoolKey(target.id, seconds, none ? undefined : model));
                    if (!none) rested.add(restRef(target, model));
                    // Out for the day on its main big-task model: what it answered today is its real allowance, for the trial's cap.
                    if (dailyQuota(full) && !none && model === (target.models?.deep ?? MODELS[target.provider]?.deep)) after(noteKeyFull(target.id));
                    after(logEvent(`pool:${target.provider}`, 'info', `Key ${target.id.slice(0, 6)} rate-limited; resting ${seconds >= 3600 ? `${Math.round(seconds / 3600)} h` : `${seconds} s`}`));
                } else if (gone) {
                    markBusy(target, model, `is not offered now (${upstream.status})`);
                } else if (overloaded(upstream.status, full)) {
                    markBusy(target, model, `is overloaded (${upstream.status})`);
                } else {
                    after(logEvent(`trial:${target.provider}`, 'warn', `${upstream.status}: ${detail}`));
                }
                last = { status: upstream.status, text: detail };
                continue;
            }
            // The request itself was refused (a malformed tool call, say): the extension handles that best. Counted and
            // logged all the same: two days of refusals showed on the admin as 0 failed.
            after(fyx ? noteFyxAsk('failed') : note('failed', install));
            after(logEvent(`trial:${target.provider}`, 'warn', `${model} refused the request, ${upstream.status}: ${detail}`));
            return new Response(full || JSON.stringify({ error: { message: `HTTP ${upstream.status}` } }), {
                status: upstream.status,
                headers: { 'content-type': 'application/json' },
            });
        }
        after(noteStay(install, task, tier, stay, { group: groupOf(target), keyId: target.id, model }));
        // From the bonus, the limit headers describe what is left of it, so the extension does not set the trial aside as spent.
        const bonusRequests = allowed.fromBonus ? Math.ceil((allowed.bonusLeft ?? 0) / TOKENS_PER_REQUEST) : 0;
        return relay(after, upstream.body, {
            install,
            address,
            provider: target.provider,
            id: target.id,
            promptTokens: size,
            // While a running task can still finish, the count never reads 0, so the extension does not set the trial aside mid-task.
            left: (allowed.fromFinish ? 0 : allowed.fromBonus ? bonusRequests : allowed.requestsLeft) + allowed.finishLeft - 1,
            limit: allowed.fromFinish ? settings.finishRequests : allowed.fromBonus ? Math.max(1, Math.ceil(settings.bonusTokens / TOKENS_PER_REQUEST)) : allowed.limit,
            from: allowed.fromFinish ? 'finish' : allowed.fromBonus ? 'bonus' : 'allowance',
            tier,
            fyx,
            shared: sharedInstallFrom(request),
        });
    }

    after((fyx ? noteFyxAsk('failed') : note('failed', install)));
    after(logEvent('trial', 'error', `No model answered after ${MAX_ATTEMPTS} tries: ${last?.status ?? ''} ${last?.text ?? ''}`));
    const limited = last?.status === 429;
    return error(
        limited ? 'The free trial’s models are busy right now. Try again in a minute, or add your own free key.' : `The free trial could not get an answer (${last?.text || 'no model answered'}).`,
        limited ? 429 : 502,
        limited ? 'rate_limit_exceeded' : 'trial_upstream',
    );
}

/** Streams the answer through unchanged, reading the token count on the way, and charges the install when it ends. */
function relay(
    after: (task: Promise<unknown>) => void,
    stream: ReadableStream<Uint8Array>,
    ctx: { install: string; address: string; provider: string; id: string; promptTokens: number; left: number; limit: number; from: 'allowance' | 'bonus' | 'finish'; tier: TrialTier; fyx: boolean; shared?: string },
): Response {
    // The end of the answer, kept as it arrived: the token count is there, and it is read once, when the answer ends.
    const tail: Uint8Array[] = [];
    let tailBytes = 0;
    let chars = 0;
    let settled = false;
    const reported = () => {
        const decoder = new TextDecoder();
        const text = tail.map((piece) => decoder.decode(piece, { stream: true })).join('');
        let count = 0;
        for (const match of text.matchAll(/"total_tokens"\s*:\s*(\d+)/g)) count = Number(match[1]);
        return count;
    };
    const settle = (ok: boolean) => {
        if (settled) return;
        settled = true;
        after(recordPoolCall(ctx.id, ok));
        const tokens = reported() || ctx.promptTokens + Math.ceil(chars / 4);
        if (ctx.fyx) after((ok ? chargeFyxAsk(ctx.install, ctx.address, tokens, ctx.provider) : noteFyxAsk('failed')));
        else if (ok) after(charge(ctx.install, ctx.address, tokens, ctx.provider, ctx.from, ctx.tier, ctx.shared));
        else after(note('failed', ctx.install));
    };
    // One stream layer, and each piece only passed on: decoding and searching every piece through two layers took most
    // of the CPU of a long answer, more than the Worker's free 10 ms (24 Dec, 7 of 65 requests fell back).
    const reader = stream.getReader();
    const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
            try {
                const { done, value } = await reader.read();
                if (done) {
                    settle(true);
                    controller.close();
                    return;
                }
                chars += value.byteLength;
                tail.push(value);
                tailBytes += value.byteLength;
                while (tail.length > 1 && tailBytes - tail[0]!.byteLength >= TAIL_BYTES) tailBytes -= tail.shift()!.byteLength;
                controller.enqueue(value);
            } catch (err) {
                settle(false);
                controller.error(err);
            }
        },
        // A cancelled stream (Stop pressed, or a dropped connection) still counts the call.
        cancel(reason) {
            settle(chars > 0);
            after(reader.cancel(reason));
        },
    });
    return new Response(body, {
        headers: {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-store',
            'x-trial-provider': ctx.provider,
            'x-ratelimit-limit-requests-day': String(ctx.limit),
            'x-ratelimit-remaining-requests-day': String(Math.max(0, ctx.left)),
        },
    });
}
