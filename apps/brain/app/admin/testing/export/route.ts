import { isSignedIn } from '@/lib/admin';
import { exportBatch, isWaiting, listSubmissions, signedDownloadUrls } from '@/lib/testing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Every submission waiting to be evaluated, with a signed link to each zip: the whole batch to hand over in one go. */
export async function GET(): Promise<Response> {
    if (!(await isSignedIn())) return new Response('Sign in first.', { status: 401 });
    const waiting = (await listSubmissions()).filter(isWaiting);
    let links: Map<string, string>;
    try {
        links = waiting.length ? await signedDownloadUrls(waiting) : new Map();
    } catch (error) {
        console.error('[testing] export:', error instanceof Error ? error.message : error);
        return new Response('Storage did not give the links. Please try again in a minute.', { status: 502 });
    }
    return new Response(JSON.stringify(exportBatch(waiting, links), null, 2), {
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': `attachment; filename="freeagentcoder-testing-${new Date().toISOString().slice(0, 10)}.json"`,
            'cache-control': 'no-store',
        },
    });
}
