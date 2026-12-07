import { addDays, adminTime, mondayOf, shortDay, weekdayDay } from '@/lib/adminClock';
import type { InstallMark } from '@/lib/installWeeks';
import type { Installs, People } from '@/lib/people';
import { REGULAR_MIN_DAYS, type Split } from '@/lib/peopleCount';
import { BarList } from './charts';

/**
 * The admin's one count of people and installs, on India-time days and Monday-to-Sunday weeks: a short summary for the
 * Overview, and the parts of the People page (app/admin/people/page.tsx).
 */

const n = (value: number) => Math.round(value).toLocaleString('en-US');
const signed = (value: number) => `${value >= 0 ? '+' : '−'}${n(Math.abs(value))}`;
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');
const DASH = <span className="text-faint">—</span>;

/** Where a week's install count starts from, in words. */
export function markWords(mark: InstallMark | null): string {
    if (!mark) return 'no count kept yet';
    if (mark.by === 'old' || mark.at === null) return `the first count kept on ${weekdayDay(mark.day)} (its time was not kept)`;
    return adminTime(mark.at);
}

/** "trial only 40 · own keys only 12 · both 3", own-key parts as a dash before those counts began. */
export function SplitLine({ row, ownTracked }: { row: Split; ownTracked: boolean }) {
    return (
        <span>
            <b className="tabular-nums text-fg">{n(row.trialOnly)}</b> trial only · <b className="tabular-nums text-fg">{ownTracked ? n(row.ownOnly) : '—'}</b> own keys only · <b className="tabular-nums text-fg">{ownTracked ? n(row.both) : '—'}</b> both
            {row.unmatched ? (
                <span title="Own-key people on versions that don't send their id with trial requests: they may also be among the trial people, so up to this many may be counted twice. Exact from the next published version.">
                    {' '}
                    · {n(row.unmatched)} can&rsquo;t match yet
                </span>
            ) : null}
        </span>
    );
}

function Tile({ label, value, lines, tone }: { label: string; value: string; lines: React.ReactNode[]; tone?: 'ok' | 'bad' }) {
    return (
        <div className="flex min-w-0 flex-col rounded-xl border border-line bg-panel p-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>
            <div className={`mt-1 text-3xl font-semibold tabular-nums ${tone === 'ok' ? 'text-ok' : tone === 'bad' ? 'text-bad' : 'text-fg'}`}>{value}</div>
            {lines.filter(Boolean).map((line, i) => (
                <div key={i} className={`mt-1 text-[12px] leading-snug ${i === 0 ? 'text-muted' : 'text-faint'}`}>
                    {line}
                </div>
            ))}
        </div>
    );
}

const UTC_NOTE = 'counted on the trial’s UTC day until the Cloudflare Worker runs this version';

/** The four numbers that matter, each person once. */
export function PeopleTiles({ people, installs }: { people: People; installs: Installs }) {
    const { today, yesterday, thisWeek, lastWeekSoFar, lastWeek, month } = people;
    const monday = mondayOf(people.day);
    const iw = installs.thisWeek;
    const lw = installs.lastWeek;
    return (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
                label={`Today · ${weekdayDay(people.day)}`}
                value={n(today?.people ?? 0)}
                lines={[
                    today ? <SplitLine row={today} ownTracked={today.ownTracked} /> : 'No one yet today.',
                    <>
                        {today?.newTracked ? `${n(today.newPeople)} new · ` : ''}yesterday {n(yesterday?.people ?? 0)}
                        {today?.basis === 'utc' ? ` · ${UTC_NOTE}` : ''}
                    </>,
                ]}
            />
            <Tile
                label={`This week · ${shortDay(monday)} – ${shortDay(addDays(monday, 6))}`}
                value={n(thisWeek?.people ?? 0)}
                lines={[
                    thisWeek ? <SplitLine row={thisWeek} ownTracked={thisWeek.ownTracked} /> : 'No one yet this week.',
                    <>
                        Started {weekdayDay(monday)} 00:00 IST
                        {lastWeekSoFar ? ` · last week by the same day: ${n(lastWeekSoFar.people)}` : ''}
                        {lastWeek ? ` · all of last week: ${n(lastWeek.people)}` : ''}
                    </>,
                ]}
            />
            <Tile
                label="Installs this week"
                value={iw?.gained == null ? '—' : signed(iw.gained)}
                lines={[
                    iw?.gained == null ? 'Counting starts with the first visit or the midnight timer.' : <>since {markWords(iw.from)}{installs.total !== undefined ? <> · {n(installs.total)} in all</> : null}</>,
                    <>
                        {lw?.gained != null ? `Last week ${lw.exact ? '' : 'about '}${signed(lw.gained)} · ` : ''}Marketplace installs; resets every Monday 00:00 IST
                    </>,
                ]}
            />
            <Tile
                label="Active in the last 30 days"
                value={n(month?.people ?? 0)}
                lines={[
                    month ? <SplitLine row={month} ownTracked={month.ownTracked} /> : 'No one yet.',
                    month ? (
                        <>
                            <b className="text-fg">{n(month.regular)}</b> regular: active on {REGULAR_MIN_DAYS} or more different days of the 30
                        </>
                    ) : null,
                ]}
            />
        </section>
    );
}

/** The Overview's summary: the four numbers and a way to the page that explains them. */
export function PeopleSummary({ people, installs }: { people: People; installs: Installs }) {
    return (
        <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[13.5px] font-semibold text-fg">People and installs · each person counted once · India time, weeks Monday to Sunday</h2>
                <a href="/admin/people" className="text-[12.5px] text-accent hover:underline">
                    Every week, every day and what each number means →
                </a>
            </div>
            <PeopleTiles people={people} installs={installs} />
        </div>
    );
}

/** How many different days each of the 30 days' people came on. */
export function ComingBack({ people }: { people: People }) {
    const m = people.month;
    if (!m) return <p className="text-[12.5px] text-faint">No one yet.</p>;
    const rows = [
        { label: '1 day only', value: m.byDays.one, color: 'var(--faint)' },
        { label: '2 days', value: m.byDays.two, color: 'var(--warn)' },
        { label: '3 to 6 days', value: m.byDays.threeToSix, color: 'var(--accent)' },
        { label: '7 to 14 days', value: m.byDays.sevenToFourteen, color: 'var(--ok)' },
        { label: '15 days or more', value: m.byDays.fifteenPlus, color: 'var(--ok)' },
    ];
    return (
        <div>
            <BarList rows={rows.map((r) => ({ ...r, hint: `${n(r.value)} of ${n(m.people)} (${pct(r.value, m.people)})` }))} />
            <p className="mt-3 text-[12px] leading-snug text-muted">
                <b className="text-fg">Regular = {n(m.regular)}</b> ({pct(m.regular, m.people)} of {n(m.people)}): people active on {REGULAR_MIN_DAYS} or more different days between {shortDay(m.from)} and {shortDay(m.to)}, on the trial, their own keys or both, each once.
            </p>
        </div>
    );
}

function basisTag(basis: 'ist' | 'mixed' | 'utc') {
    if (basis === 'ist') return null;
    return (
        <span className="ml-1.5 text-[11px] text-faint" title="Trial people on these days come from the trial's own list for the UTC day of the same date (5½ hours later than India's day), before the India-time lists were whole.">
            {basis === 'utc' ? 'UTC days' : 'some UTC days'}
        </span>
    );
}

/** Week on week: installs gained and people, newest first; finished weeks are saved for good. */
export function WeeksTable({ people, installs }: { people: People; installs: Installs }) {
    const thisMonday = mondayOf(people.day);
    const byWeek = new Map(people.weeks.map((w) => [w.week, w]));
    const installsByWeek = new Map(installs.weeks.map((w) => [w.week, w]));
    const mondays = [...new Set([...byWeek.keys(), ...installsByWeek.keys()])]
        .filter((m) => byWeek.has(m) || installsByWeek.get(m)?.gained != null)
        .sort()
        .reverse();
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] tabular-nums">
                <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                    <tr>
                        <th className="pb-2 font-medium">Week (Mon – Sun, IST)</th>
                        <th className="pb-2 text-right font-medium" title="Marketplace installs gained in the week: the count at the next Monday 00:00 IST less the count at this Monday 00:00 IST">
                            Installs
                        </th>
                        <th className="pb-2 text-right font-medium">Total at the end</th>
                        <th className="pb-2 pl-4 text-right font-medium">People</th>
                        <th className="pb-2 text-right font-medium">Trial only</th>
                        <th className="pb-2 text-right font-medium">Own keys only</th>
                        <th className="pb-2 text-right font-medium">Both</th>
                        <th className="pb-2 text-right font-medium">New</th>
                        <th className="pb-2 text-right font-medium" title="Of the week's new people: active again the next day, and within 7 days of their first day">
                            Came back: next day · 7 days
                        </th>
                        <th className="pb-2 text-right font-medium" title="From installs that share counts">
                            Tasks
                        </th>
                        <th className="pb-2 text-right font-medium" title="Finished out of finished and failed">
                            Finished
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {mondays.map((m) => {
                        const w = byWeek.get(m);
                        const iw = installsByWeek.get(m);
                        const running = m === thisMonday;
                        return (
                            <tr key={m} className="border-t border-line/60">
                                <td className="py-1.5 pr-2 text-fg">
                                    {shortDay(m)} – {shortDay(addDays(m, 6))}
                                    {running ? <span className="ml-1.5 text-[11px] text-accent">this week, so far</span> : null}
                                    {w ? basisTag(w.basis) : null}
                                    {w && w.days < 7 && !running ? (
                                        <span className="ml-1.5 text-[11px] text-faint" title="The oldest daily lists had already expired when this week was first read">
                                            {w.days} of 7 days
                                        </span>
                                    ) : null}
                                </td>
                                <td className="text-right font-semibold text-fg" title={iw ? `From ${markWords(iw.from)} to ${running ? 'now' : markWords(iw.to)}` : undefined}>
                                    {iw?.gained == null ? DASH : `${iw.exact ? '' : '≈ '}${signed(iw.gained)}`}
                                </td>
                                <td className="text-right text-muted">{iw?.endTotal == null ? DASH : n(iw.endTotal)}</td>
                                <td className="pl-4 text-right font-semibold text-fg">{w ? n(w.people) : DASH}</td>
                                <td className="text-right text-muted">{w ? n(w.trialOnly) : DASH}</td>
                                <td className="text-right text-muted">{w?.ownTracked ? n(w.ownOnly) : DASH}</td>
                                <td className="text-right text-muted">{w?.ownTracked ? n(w.both) : DASH}</td>
                                <td className="text-right text-muted">{w?.newTracked ? n(w.newPeople) : DASH}</td>
                                <td className="text-right text-muted">
                                    {w?.cameBackTracked && w.newPeople ? (
                                        <>
                                            {n(w.cameBack1)} ({pct(w.cameBack1, w.newPeople)}) · {n(w.cameBack7)} ({pct(w.cameBack7, w.newPeople)})
                                        </>
                                    ) : (
                                        DASH
                                    )}
                                </td>
                                <td className="text-right text-muted">{w ? n(w.tasks) : DASH}</td>
                                <td className="text-right text-muted">{w ? pct(w.done, w.done + w.failed) : DASH}</td>
                            </tr>
                        );
                    })}
                    {!mondays.length ? (
                        <tr>
                            <td colSpan={11} className="py-3 text-faint">
                                No weeks yet.
                            </td>
                        </tr>
                    ) : null}
                </tbody>
            </table>
            <p className="mt-2 text-[11.5px] leading-snug text-faint">
                ≈: the week&rsquo;s install counts were not both taken at Monday midnight (before 7 Dec 2026 they were kept at the first admin visit of each day, with no time); hover a number for when
                each end was taken. A finished week is saved for good and never changes. A dash means that count had not begun yet.
            </p>
        </div>
    );
}

/** The last 14 days, newest first. */
export function DaysTable({ people }: { people: People }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] tabular-nums">
                <thead className="text-left text-[11px] uppercase tracking-wide text-muted">
                    <tr>
                        <th className="pb-2 font-medium">Day (IST)</th>
                        <th className="pb-2 text-right font-medium">People</th>
                        <th className="pb-2 text-right font-medium">Trial only</th>
                        <th className="pb-2 text-right font-medium">Own keys only</th>
                        <th className="pb-2 text-right font-medium">Both</th>
                        <th className="pb-2 text-right font-medium">New</th>
                        <th className="pb-2 text-right font-medium">Tasks</th>
                    </tr>
                </thead>
                <tbody>
                    {people.days.map((d) => (
                        <tr key={d.day} className="border-t border-line/60">
                            <td className="py-1.5 pr-2 text-fg">
                                {weekdayDay(d.day)}
                                {d.day === people.day ? <span className="ml-1.5 text-[11px] text-accent">today, so far</span> : null}
                                {basisTag(d.basis)}
                            </td>
                            <td className="text-right font-semibold text-fg">{n(d.people)}</td>
                            <td className="text-right text-muted">{n(d.trialOnly)}</td>
                            <td className="text-right text-muted">{d.ownTracked ? n(d.ownOnly) : DASH}</td>
                            <td className="text-right text-muted">{d.ownTracked ? n(d.both) : DASH}</td>
                            <td className="text-right text-muted">{d.newTracked ? n(d.newPeople) : DASH}</td>
                            <td className="text-right text-muted">{n(d.tasks)}</td>
                        </tr>
                    ))}
                    {!people.days.length ? (
                        <tr>
                            <td colSpan={7} className="py-3 text-faint">
                                No days yet.
                            </td>
                        </tr>
                    ) : null}
                </tbody>
            </table>
        </div>
    );
}

/** Each number in plain words: what counts, what never counts. */
export function Definitions() {
    const rows: [string, React.ReactNode][] = [
        ['Day and week', 'A day runs midnight to midnight India time (IST). A week runs Monday 00:00 to Sunday 23:59 IST, so every Monday at midnight “this week” starts again from 0. The free trial’s daily cap is separate and still resets at midnight UTC (5:30 AM IST).'],
        ['Active person', 'Got at least one free-trial answer that day, or ran at least one task on their own keys that day. Opening VS Code without running anything is not being active.'],
        ['Each person once', 'A trial person is known by their trial id; an own-key person by the random id of their anonymous counts. Someone who used both on one computer is counted once, under “both”: from the next published extension, which sends the two ids together. Until then own-key people on older versions are shown as “can’t match yet”, so up to that many may be counted twice.'],
        ['Trial only · own keys only · both', 'Trial only: used only the free trial in that day or week. Own keys only: ran tasks only on keys of their own. Both: did both. The three add up to People.'],
        ['Who is never seen', 'Own-key users who turned anonymous counts off. Every trial user is seen, since the trial runs on this site. Own-key tasks are counted on the day their counts arrive, which can be the day after.'],
        ['New', 'Active for the first time ever: their first trial answer, or the first counts ever from that install.'],
        ['Regular', `Active on ${REGULAR_MIN_DAYS} or more different days in the last 30 days, on the trial, their own keys or both, each person once.`],
        ['Installs this week', 'Microsoft’s total install count now, less the total at Monday 00:00 IST. A timer keeps the count just after each midnight (it needs CRON_SECRET set in Vercel); the first admin visit of a day keeps it too, if the timer has not.'],
    ];
    return (
        <dl className="grid gap-x-6 gap-y-2.5 text-[12.5px] leading-snug md:grid-cols-[180px_1fr]">
            {rows.map(([term, words]) => (
                <div key={term} className="contents">
                    <dt className="font-semibold text-fg">{term}</dt>
                    <dd className="text-muted">{words}</dd>
                </div>
            ))}
        </dl>
    );
}

/** The figures the admin used to show, and what they really counted. */
export function OldNumbers({ regularInstalls, regularDays }: { regularInstalls: number; regularDays: number }) {
    const rows: [string, React.ReactNode][] = [
        ['“+… this week” beside Installs', 'Was the 7 days up to the moment you looked (the count now, less the one kept at the first admin visit 7 days earlier), so it never reset. Now: since Monday 00:00 IST, and every finished week is kept in the table above.'],
        ['“Active this week, at least … · today …”', 'Installs that opened VS Code with anonymous counts on and sent a counts report, whether or not they used it. “Today” looked tiny because from 0.6.9 the counts are sent once a day, often the next day. Not people who used it: replaced by People above.'],
        ['“Active, 30 days, at least …”', 'The same kind of count over 30 days: installs that opened VS Code with counts on.'],
        ['“… ran a task” · “… on the trial”', 'Installs with counts on that ran at least one task in the 7 days to now, and people who got a trial answer in those 7 days. The two overlap, so they could not be added up.'],
        [
            `“Regular users ${regularInstalls}”`,
            `Installs with counts on that had run tasks on ${regularDays} or more different days (counted while they kept reporting at least once a month) and ran a task in the last 30 days. It counts installs, not people, leaves out everyone with counts off and trial users who don't share counts, and only decides whose tasks make the quality score. Still shown on the Overview's quality score as “regular installs”. The Regular figure on this page counts people.`,
        ],
    ];
    return (
        <dl className="grid gap-x-6 gap-y-2.5 text-[12.5px] leading-snug md:grid-cols-[260px_1fr]">
            {rows.map(([term, words]) => (
                <div key={term} className="contents">
                    <dt className="font-semibold text-fg">{term}</dt>
                    <dd className="text-muted">{words}</dd>
                </div>
            ))}
        </dl>
    );
}

