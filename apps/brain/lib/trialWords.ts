/**
 * The free trial's failure reasons in words, shared by the admin's Keys & trial panel and its Hosting page, so both
 * say the same thing. Plain data: safe in the browser.
 */

/** Why the Worker could not answer, as it reported it (worker/index.ts, workerErrorKind). */
export const WORKER_WHY: Record<string, string> = {
    calls: 'too many calls in one request',
    cpu: 'CPU time limit',
    network: 'could not reach the storage or a model',
    crash: 'an error in the code',
};

/** Why a request fell back to this site, as the extension said it (x-fac-fallback-why, chain.ts fallbackWhy). */
export function fellBackWords(why: string): string {
    if (why === 'set-aside') return 'Cloudflare set aside for a few minutes after 3 failures in a row (3 minutes from 0.6.9, 10 before)';
    if (why === 'worker-big') return 'too big for Cloudflare, handed to this site on purpose';
    if (why === 'network') return 'Cloudflare not reached';
    if (why === 'unknown') return 'no reason given';
    if (why.startsWith('worker-')) return `the Worker: ${WORKER_WHY[why.slice(7)] ?? why.slice(7)}`;
    const cf: Record<string, string> = { '1101': 'the Worker crashed', '1102': 'its CPU limit', '1027': 'its free daily limit' };
    if (why.startsWith('cf-')) return `Cloudflare: ${cf[why.slice(3)] ?? 'error'} (${why.slice(3)})`;
    if (why.startsWith('http-')) return `Cloudflare answered HTTP ${why.slice(5)}`;
    return why;
}
