import { fail, json } from '@/lib/http';
import { accounts, MOST_PROJECTS } from '@/lib/account/people';
import { MOST_CHARS, readSent } from '@/lib/account/project';
import { whoIs } from '@/lib/account/session';
import { fromOurPage } from '@/lib/account/setup';

export const dynamic = 'force-dynamic';

function parse(text: string): { project?: unknown; seen?: unknown } | null {
    try {
        return JSON.parse(text) as { project?: unknown; seen?: unknown } | null;
    } catch {
        return null;
    }
}

/** Saves one project online: `{ project, seen }`, with the versions of it this browser knows of. */
export async function PUT(request: Request) {
    if (!fromOurPage(request)) return fail('Not allowed.', 403);
    try {
        const here = await whoIs(request);
        if (!here) return fail('Log in first.', 401);
        const text = await request.text();
        if (text.length > MOST_CHARS) return fail('This project is too big to keep online. It stays in this browser.', 413);
        const sent = parse(text);
        const project = readSent(sent?.project);
        if (!project) return fail('That is not a project.');
        const seen = Array.isArray(sent?.seen) ? sent.seen.filter((at): at is number => Number.isSafeInteger(at)).slice(-20) : [];
        const said = await accounts()!.save(here.person.id, { id: project.id, name: project.name, at: project.at }, project, seen);
        if (said === 'newer') return json({ error: 'It was changed on another computer since.', newer: true }, 409);
        if (said === 'full') return fail(`You keep ${MOST_PROJECTS} projects online, the most there can be. Delete one to make room.`, 409);
        return json({ ok: true });
    } catch (error) {
        console.error('[account]', (error as Error).message);
        return fail('Not saved online just now. It is safe in this browser, and is tried again.', 503);
    }
}
