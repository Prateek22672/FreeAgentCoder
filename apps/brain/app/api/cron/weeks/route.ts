import { marketplaceStats } from '@/lib/marketplace';
import { readInstalls, readPeople } from '@/lib/people';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Once a day just after midnight India time (vercel.json crons: 18:30 UTC is 00:00 IST; Vercel runs it within that
 * hour): keeps the Marketplace's install total as the day's first count, so "installs this week" starts from Monday
 * 00:00 IST, and saves every finished week of people and installs, so the week-on-week tables keep them even when
 * nobody opens the admin for a while. Opening the admin does the same, later in the day. Vercel sends CRON_SECRET as
 * a bearer token; without the secret set, this does nothing.
 */
export async function GET(request: Request): Promise<Response> {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
        return new Response(null, { status: 401 });
    }
    const market = await marketplaceStats({ fresh: true });
    const [installs, people] = await Promise.all([readInstalls(market?.installs, { by: 'timer' }), readPeople({ weeksBack: 13 })]);
    return Response.json({
        ok: true,
        installs: market?.installs ?? null,
        installWeeksSaved: installs.weeks.filter((w) => w.final).length,
        peopleWeeksSaved: people.weeks.filter((w) => w.final).length,
    });
}
