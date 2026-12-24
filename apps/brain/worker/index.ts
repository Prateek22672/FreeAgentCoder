/**
 * The free trial on a Cloudflare Worker: the same handler as the site's /api/trial/v1 (lib/trialHandler.ts), with the
 * same keys, limits and counts (one store), so the extension may use either. The site's free hosting counts every
 * second a request waits on a model; a Worker counts only the CPU it uses, and the waiting was nearly all of it.
 *
 * The extension reaches it at https://<name>.<account>.workers.dev/v1 once the admin's "Free trial address" names it,
 * and falls back to the site when it cannot answer. Built by build.mjs, deployed with wrangler (see README.md).
 */
import { GET as trialModels } from '../app/api/trial/v1/models/route';
import { handedOverToday, noteWorkerError, readExtTrialSettings, type WorkerErrorKind } from '../lib/extTrial';
import { poolTargets } from '../lib/keypool';
import { storeName } from '../lib/kv';
import { refreshSharedCapacity } from '../lib/trialCapacity';
import { handleTrial } from '../lib/trialHandler';

interface WorkerContext {
    waitUntil(task: Promise<unknown>): void;
}

/**
 * The client's own address for the per-network limit, from Cloudflare's header: an x-forwarded-for the client sent
 * itself would let anyone pick a new network for every request.
 */
export function withClientAddress(request: Request): Request {
    const headers = new Headers(request.headers);
    headers.delete('x-real-ip');
    headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? 'unknown');
    return new Request(request, { headers });
}

/** Why a request failed here, from the error Cloudflare's runtime threw. */
export function workerErrorKind(error: unknown): WorkerErrorKind {
    const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
    if (/subrequest/i.test(message)) return 'calls';
    if (/cpu|exceeded.*(time|limit)/i.test(message)) return 'cpu';
    if (/fetch failed|network|connect|socket|timed? ?out|ECONN|ENOTFOUND/i.test(message)) return 'network';
    return 'crash';
}

/**
 * A request this Worker could not answer, before a word of it: counted with the reason (best effort: past the call
 * limit even that may fail), written to Cloudflare's Logs, and answered with a server error that the extension sends on
 * to the site at once. It must not speak of "the free trial": that would read as the trial's own answer, not passed on.
 */
export function workerFailed(error: unknown, ctx: WorkerContext): Response {
    const kind = workerErrorKind(error);
    console.error(`trial request failed here (${kind}):`, error instanceof Error ? error.message : String(error));
    ctx.waitUntil(noteWorkerError(kind).catch(() => undefined));
    return new Response(JSON.stringify({ error: { message: `Cloudflare could not answer this request (${kind}); asking the site instead.`, code: 'worker_error', type: 'worker_error' } }), {
        status: 502,
        headers: { 'content-type': 'application/json', 'x-fac-worker-error': kind },
    });
}

/** Bodies over this are handed to the site unread (wrangler.toml TRIAL_BIG_BYTES; 0 turns the hand-off off). */
const BIG_BYTES = 300_000;
/**
 * The most handed over in a day (TRIAL_BIG_PER_DAY), so a busy stretch nobody is watching cannot use up the site's
 * free CPU and get it paused: past this, a big request is tried here like any other.
 */
const BIG_PER_DAY = 200;

/**
 * A request too big to read within the free plan's 10 ms of CPU: answered at once, from its stated length alone, with a
 * server error that the extension sends on to the site. Counted there as "worker-big", not as a failure.
 */
export async function tooBig(request: Request, limit = Number(process.env.TRIAL_BIG_BYTES ?? BIG_BYTES)): Promise<Response | undefined> {
    if (!(limit > 0) || !(Number(request.headers.get('content-length')) > limit)) return undefined;
    // Read only for a big request. With no answer from the storage, nothing is handed over.
    const handed = await handedOverToday().catch(() => Infinity);
    if (handed >= Number(process.env.TRIAL_BIG_PER_DAY ?? BIG_PER_DAY)) return undefined;
    return new Response(JSON.stringify({ error: { message: 'Cloudflare could not answer this request (big); asking the site instead.', code: 'worker_big', type: 'worker_error' } }), {
        status: 502,
        headers: { 'content-type': 'application/json' },
    });
}

let checked: { at: number; body: string } | undefined;

/**
 * For the admin's green or red dot (lib/trialHealth.ts): it answers, it reaches the site's storage, and it can unlock
 * the pool's keys. Yes or no only, nothing about the keys themselves, and worked out at most once a minute.
 */
export async function health(now = Date.now()): Promise<Response> {
    if (!checked || now - checked.at > 60_000) {
        const [store, keys] = await Promise.all([
            readExtTrialSettings().then(
                () => storeName !== 'memory',
                () => false,
            ),
            poolTargets().then(
                (targets) => targets.length > 0,
                () => false,
            ),
        ]);
        checked = { at: now, body: JSON.stringify({ ok: store && keys, runtime: 'cloudflare', store, keys }) };
    }
    return new Response(checked.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

export default {
    async fetch(request: Request, _env: unknown, ctx: WorkerContext): Promise<Response> {
        const { pathname } = new URL(request.url);
        if (pathname === '/health' && request.method === 'GET') {
            return health();
        }
        if (pathname === '/v1/chat/completions' && request.method === 'POST') {
            const handedOn = await tooBig(request);
            if (handedOn) return handedOn;
            // The counting after an answer runs past the response: waitUntil keeps it alive, or it could be cut off.
            try {
                return await handleTrial(withClientAddress(request), (task) => ctx.waitUntil(task.catch(() => undefined)));
            } catch (error) {
                return workerFailed(error, ctx);
            }
        }
        if (pathname === '/v1/models' && request.method === 'GET') {
            return trialModels(withClientAddress(request));
        }
        if (pathname === '/' && request.method === 'GET') {
            return new Response('FreeAgentCoder free trial. It answers the FreeAgentCoder extension only.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
        }
        return new Response('Not found', { status: 404 });
    },

    /** Every ten minutes (wrangler.toml): the shared daily cap, worked out on this run's own budget of calls, never a request's. */
    async scheduled(_event: unknown, _env: unknown, ctx: WorkerContext): Promise<void> {
        ctx.waitUntil(refreshSharedCapacity().catch(() => undefined));
    },
};
