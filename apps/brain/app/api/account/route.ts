import { fail, json, readBody } from '@/lib/http';
import { accounts } from '@/lib/account/people';
import { endSession, startSession, whoIs } from '@/lib/account/session';
import { fromOurPage, signInWith } from '@/lib/account/setup';

export const dynamic = 'force-dynamic';

/** Who is signed in, for the page, with the names of the projects they keep online. */
export async function GET(request: Request) {
    if (!signInWith().length) return json({ person: null });
    try {
        const here = await whoIs(request);
        const response = json(here ? { person: { name: here.person.name, email: here.person.email, improve: here.person.improve }, projects: await accounts()!.list(here.person.id) } : { person: null });
        if (here?.renew) startSession(response, request, here.person);
        return response;
    } catch (error) {
        console.error('[account]', (error as Error).message);
        return fail('Your account could not be reached. Your work is safe in this browser.', 503);
    }
}

export async function PATCH(request: Request) {
    if (!fromOurPage(request)) return fail('Not allowed.', 403);
    const here = await whoIs(request).catch(() => undefined);
    if (!here) return fail('Log in first.', 401);
    const body = await readBody<{ improve?: unknown }>(request);
    if (typeof body?.improve !== 'boolean') return fail('Nothing to change.');
    await accounts()!.setImprove(here.person.id, body.improve);
    return json({ ok: true });
}

/** Deletes the account with everything in it. */
export async function DELETE(request: Request) {
    if (!fromOurPage(request)) return fail('Not allowed.', 403);
    const here = await whoIs(request).catch(() => undefined);
    if (!here) return fail('Log in first.', 401);
    try {
        await accounts()!.remove(here.person.id);
    } catch (error) {
        console.error('[account]', (error as Error).message);
        return fail('It could not be deleted just now. Nothing was changed. Try again in a minute.', 503);
    }
    const response = json({ ok: true });
    endSession(response, request);
    return response;
}
