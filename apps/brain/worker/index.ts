/**
 * The free trial on a Cloudflare Worker: the same handler as the site's /api/trial/v1 (lib/trialHandler.ts), with the
 * same keys, limits and counts (one store), so the extension may use either. The site's free hosting counts every
 * second a request waits on a model; a Worker counts only the CPU it uses, and the waiting was nearly all of it.
 *
 * The extension reaches it at https://<name>.<account>.workers.dev/v1 once the admin's "Free trial address" names it,
 * and falls back to the site when it cannot answer. Built by build.mjs, deployed with wrangler (see README.md).
 */
import { GET as trialModels } from '../app/api/trial/v1/models/route';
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

export default {
    async fetch(request: Request, _env: unknown, ctx: WorkerContext): Promise<Response> {
        const { pathname } = new URL(request.url);
        if (pathname === '/v1/chat/completions' && request.method === 'POST') {
            // The counting after an answer runs past the response: waitUntil keeps it alive, or it could be cut off.
            return handleTrial(withClientAddress(request), (task) => ctx.waitUntil(task.catch(() => undefined)));
        }
        if (pathname === '/v1/models' && request.method === 'GET') {
            return trialModels(withClientAddress(request));
        }
        if (pathname === '/' && request.method === 'GET') {
            return new Response('FreeAgentCoder free trial. It answers the FreeAgentCoder extension only.', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
        }
        return new Response('Not found', { status: 404 });
    },
};
