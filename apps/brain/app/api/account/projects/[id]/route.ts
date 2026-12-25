import { fail, json } from '@/lib/http';
import { accounts } from '@/lib/account/people';
import { whoIs } from '@/lib/account/session';
import { fromOurPage } from '@/lib/account/setup';

export const dynamic = 'force-dynamic';

type Where = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Where) {
    const here = await whoIs(request).catch(() => undefined);
    if (!here) return fail('Log in first.', 401);
    try {
        const project = await accounts()!.read(here.person.id, (await params).id);
        return project ? json({ project }) : fail('That project is not online.', 404);
    } catch (error) {
        console.error('[account]', (error as Error).message);
        return fail('That project could not be opened just now. Try again in a minute.', 503);
    }
}

export async function DELETE(request: Request, { params }: Where) {
    if (!fromOurPage(request)) return fail('Not allowed.', 403);
    const here = await whoIs(request).catch(() => undefined);
    if (!here) return fail('Log in first.', 401);
    try {
        await accounts()!.drop(here.person.id, (await params).id);
        return json({ ok: true });
    } catch (error) {
        console.error('[account]', (error as Error).message);
        return fail('It could not be deleted online just now. Try again in a minute.', 503);
    }
}
