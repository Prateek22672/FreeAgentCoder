import type { Metadata } from 'next';
import { adminPassword, isSignedIn } from '@/lib/admin';
import { addDays, adminTime, mondayOf, shortDay, weekdayDay } from '@/lib/adminClock';
import { marketplaceStats } from '@/lib/marketplace';
import { NO_PEOPLE, readInstalls, readPeople, type Installs } from '@/lib/people';
import { readScore, REGULAR_DAYS } from '@/lib/score';
import { Card } from '../charts';
import { Login } from '../login';
import { ComingBack, DaysTable, Definitions, OldNumbers, PeopleTiles, WeeksTable } from '../people';

export const metadata: Metadata = { title: 'People · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const NO_INSTALLS: Installs = { thisWeek: undefined, lastWeek: undefined, weeks: [], total: undefined };

/**
 * People and installs, in one place and in plain words: today, this week (Monday 00:00 IST on), the last 30 days, every
 * week kept, every day for two weeks, and what each number counts.
 */
export default async function PeoplePage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto w-full max-w-5xl px-4 py-10">
                <Login configured={!!adminPassword()} />
            </main>
        );
    }
    const market = await marketplaceStats();
    // A problem in one part must never take the page down.
    const [people, installs, score] = await Promise.all([
        readPeople().catch(() => NO_PEOPLE),
        readInstalls(market?.installs).catch(() => NO_INSTALLS),
        readScore().catch(() => undefined),
    ]);
    const monday = mondayOf(people.day);
    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <h1 className="text-2xl font-semibold tracking-tight">People</h1>
            <p className="mt-1 text-[13.5px] text-muted">
                Each person counted once, whether they used the free trial, their own keys or both. India time: today is {weekdayDay(people.day)}; this week began {weekdayDay(monday)} 00:00 IST and ends{' '}
                {weekdayDay(addDays(monday, 6))} 23:59. Read at {adminTime(Date.now())}.
            </p>
            {people.utcUntil ? (
                <p className="mt-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[12.5px] text-muted">
                    Up to {shortDay(people.utcUntil)}, trial people come from the trial&rsquo;s own list for the UTC day of the same date (right in number, 5½ hours later than India&rsquo;s day). India-time lists are
                    whole once this site and the Cloudflare Worker both run this version; the days and weeks after that are marked by nothing.
                </p>
            ) : null}

            <div className="mt-5">
                <PeopleTiles people={people} installs={installs} />
            </div>

            <section className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
                <Card title="How often people came, last 30 days" subtitle="Each person once, by the number of different days they were active.">
                    <ComingBack people={people} />
                </Card>
                <Card title="What each number means" subtitle="One definition for the whole admin.">
                    <Definitions />
                </Card>
            </section>

            <Card className="mt-4" title="Week on week" subtitle="Installs gained and people active each Monday-to-Sunday week (IST), newest first. Finished weeks are saved for good.">
                <WeeksTable people={people} installs={installs} />
            </Card>

            <section className="mt-4 grid gap-4 xl:grid-cols-[1fr_1fr]">
                <Card title="The last 14 days" subtitle="Each day midnight to midnight IST, each person once.">
                    <DaysTable people={people} />
                </Card>
                <Card title="The numbers the admin used to show" subtitle="What they really counted, so the old screenshots can be read.">
                    <OldNumbers regularInstalls={score?.regularUsers ?? 0} regularDays={REGULAR_DAYS} />
                </Card>
            </section>
        </main>
    );
}
