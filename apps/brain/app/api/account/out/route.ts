import { fail, json, readBody } from '@/lib/http';
import { accounts } from '@/lib/account/people';
import { endSession, whoIs } from '@/lib/account/session';
import { fromOurPage } from '@/lib/account/setup';

export const dynamic = 'force-dynamic';

/** Out of this browser, or with `everywhere` out of all of them. */
export async function POST(request: Request) {
    if (!fromOurPage(request)) return fail('Not allowed.', 403);
    const body = await readBody<{ everywhere?: unknown }>(request);
    if (body?.everywhere === true) {
        try {
            const here = await whoIs(request);
            if (here) await accounts()!.outEverywhere(here.person.id);
        } catch (error) {
            console.error('[account]', (error as Error).message);
            return fail('That did not work just now. Try again in a minute.', 503);
        }
    }
    const response = json({ ok: true });
    endSession(response, request);
    return response;
}
