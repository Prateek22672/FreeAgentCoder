import 'server-only';
import { addDays, adminDay, adminMidnight, mondayOf } from './adminClock';
import { TRIAL_NEW, TRIAL_PAIRS, TRIAL_USERS, TRIAL_USERS_UTC, trialSeenKey } from './extTrial';
import { installWeeks, type InstallMark, type InstallWeek } from './installWeeks';
import { store } from './kv';
import { countActivity, countDays, countSpan, countWeeks, linksFrom, type Activity, type DayCount, type DayRaw, type SpanCount, type WeekCount } from './peopleCount';
import { OWN_NEW, OWN_OLD, OWN_USERS, PEOPLE_TASKS } from './stats';

/**
 * The admin's one count of people (lib/peopleCount.ts does the counting) and the installs gained each week
 * (lib/installWeeks.ts), on India-time days and Monday-to-Sunday weeks (lib/adminClock.ts).
 *
 * The daily lists behind it are kept 90 days (the trial's older UTC lists 40). Each finished day is saved as one row,
 * so a page view reads one row per day instead of ten lists; each finished week is saved for good, the first time it
 * is read after its new people have had their 7 days to come back, so the weeks outlive the daily lists.
 */

const TEN_YEARS = 10 * 365 * 24 * 60 * 60;
/** A saved day holds hashed trial ids and random install ids, so it lasts no longer than the lists (the privacy page says 90 days). */
const DAY_ROW_TTL = 90 * 24 * 60 * 60;
const MAX = 5_000;
/** How far back the daily lists are read for weeks not saved yet. */
const RAW_DAYS = 84;
/** A finished day is saved this long after its midnight, so late writes (and its UTC twin) have landed. */
const SETTLE_MS = 6 * 60 * 60_000;
/** Days read at once, so a first read of many days doesn't open hundreds of requests together. */
const CHUNK = 7;

export const weekKey = (monday: string) => `pb:week:${monday}`;
const dayRowKey = (day: string) => `pb:pday:${day}`;
const installWeekKey = (monday: string) => `pb:week:installs:${monday}`;
const markKey = (day: string) => `pb:mkt:${day}`;
/** The Marketplace counts kept before 7 Dec 2026: the first admin visit of each UTC day, the number only. */
const oldMarkKey = (day: string) => `pb:market:${day}`;

interface DayRead {
    raw: DayRaw;
    pairs: string[];
    /** Neither the IST lists nor the trial's UTC list had anyone: the lists had expired, or it was before they began. */
    empty: boolean;
}

/**
 * Every trial answer of a UTC day also went on the IST lists: lib/extTrial.ts counts `people` beside `requests` in the
 * same write, so they are equal once the site and the Cloudflare Worker both run that version.
 */
export const wholeDay = (counts: Record<string, number>): boolean => (counts.people ?? 0) >= (counts.requests ?? 0);

/**
 * One day straight from the lists. An IST day overlaps two UTC days (the evening before and its own); its trial lists
 * are used only when every trial answer of both went on them. Until then (before the deploy of this version, or while
 * the Worker still runs the one before) the day's trial people come from the trial's own complete list for the UTC
 * day of the same date: right in number, 5½ hours later in time, and marked 'utc'.
 */
async function readDayLists(day: string): Promise<DayRead> {
    const [trial, trialNew, own, ownNew, ownOld, pairs, tasks, utcTrial, utcCounts, utcBefore, utcTasks] = await Promise.all([
        store.members(TRIAL_USERS(day), MAX),
        store.members(TRIAL_NEW(day), MAX),
        store.members(OWN_USERS(day), MAX),
        store.members(OWN_NEW(day), MAX),
        store.members(OWN_OLD(day), MAX),
        store.members(TRIAL_PAIRS(day), MAX),
        store.counts(PEOPLE_TASKS(day)),
        store.members(TRIAL_USERS_UTC(day), MAX),
        store.counts(`pb:exttrial:day:${day}`),
        store.counts(`pb:exttrial:day:${addDays(day, -1)}`),
        store.counts(`pb:day:${day}`),
    ]);
    const own3 = { own, ownNew, ownOld };
    if (wholeDay(utcCounts) && wholeDay(utcBefore)) {
        const empty = trial.length + own.length + (tasks.tasks ?? 0) === 0;
        return { raw: { day, trial, trialNew, ...own3, tasks: tasks.tasks ?? 0, done: tasks.done ?? 0, failed: tasks.failed ?? 0, basis: 'ist' }, pairs, empty };
    }
    // Own-key people come only from this site, so their IST lists are whole from its deploy on, and are kept.
    return {
        raw: { day, trial: utcTrial, trialNew: [], ...own3, tasks: utcTasks.tasks ?? 0, done: utcTasks.done ?? 0, failed: utcTasks.failed ?? 0, basis: 'utc', newCount: utcCounts.newInstalls ?? 0 },
        pairs,
        empty: utcTrial.length + own.length === 0,
    };
}

/** The days from `from` to `to`, oldest first: saved rows where there are, the lists for the rest (saving the finished ones). */
async function readDays(from: string, to: string, now: number): Promise<DayRead[]> {
    const all: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) all.push(d);
    const saved = await store.getMany(all.map(dayRowKey));
    const out = new Map<string, DayRead>();
    const missing: string[] = [];
    all.forEach((day, i) => {
        try {
            const row = saved[i] ? (JSON.parse(saved[i]!) as DayRead) : undefined;
            if (row?.raw?.day === day) out.set(day, row);
            else missing.push(day);
        } catch {
            missing.push(day);
        }
    });

    const fresh: DayRead[] = [];
    for (let i = 0; i < missing.length; i += CHUNK) fresh.push(...(await Promise.all(missing.slice(i, i + CHUNK).map(readDayLists))));
    for (const read of fresh) out.set(read.raw.day, read);
    // Rows are saved once their day is over and settled, never today's; an empty one too, so it is not read again.
    await Promise.all(
        fresh
            .filter((read) => now >= adminMidnight(addDays(read.raw.day, 1)) + SETTLE_MS)
            .map((read) => store.put(dayRowKey(read.raw.day), JSON.stringify(read), DAY_ROW_TTL).catch(() => undefined)),
    );
    return all.map((day) => out.get(day)).filter((d): d is DayRead => !!d && !d.empty);
}

export interface People {
    /** Today, the IST day now. */
    day: string;
    today: DayCount | undefined;
    yesterday: DayCount | undefined;
    thisWeek: WeekCount | undefined;
    /** Last week from its Monday to the same weekday as today: a fair comparison while this week runs. */
    lastWeekSoFar: SpanCount | undefined;
    lastWeek: WeekCount | undefined;
    /** Newest first, the last 14 days at most. */
    days: DayCount[];
    /** Newest first: the weeks still in the daily lists, then the saved ones. */
    weeks: WeekCount[];
    /** The last 30 days, today included: everyone active, each once, and how often they came. */
    month: Activity | undefined;
    /**
     * The last day shown whose trial people came from the trial's UTC list (before the IST lists were whole: the
     * deploy of this version and of the Worker). Undefined once every day shown is a whole IST day.
     */
    utcUntil: string | undefined;
}

export const NO_PEOPLE: People = { day: adminDay(), today: undefined, yesterday: undefined, thisWeek: undefined, lastWeekSoFar: undefined, lastWeek: undefined, days: [], weeks: [], month: undefined, utcUntil: undefined };

/** Reads the people counts, and saves any finished week not saved yet. `weeksBack` is how many weeks to show. */
export async function readPeople({ now = Date.now(), weeksBack = 26 }: { now?: number; weeksBack?: number } = {}): Promise<People> {
    const today = adminDay(now);
    const thisMonday = mondayOf(today);
    const lastMonday = addDays(thisMonday, -7);
    const mondays = Array.from({ length: weeksBack }, (_, i) => addDays(thisMonday, -7 * i));
    const savedRaw = await store.getMany(mondays.map(weekKey));
    const saved = new Map<string, WeekCount>();
    savedRaw.forEach((value, i) => {
        if (!value) return;
        try {
            const row = JSON.parse(value) as WeekCount;
            if (row.week === mondays[i] && typeof row.people === 'number') saved.set(row.week, row);
        } catch {
            // A broken row is worked out again below if its days are still kept.
        }
    });

    // Read from the daily lists: every week not saved as final while its days are still kept, last week, and the last 30 days.
    const oldest = addDays(today, -RAW_DAYS);
    const open = mondays.filter((m) => !saved.get(m)?.final && addDays(m, 6) >= oldest);
    const from = [addDays(today, -29), lastMonday, ...open].sort()[0]!;
    const read = await readDays(from < oldest ? oldest : from, today, now);
    const raws = read.map((r) => r.raw);
    const links = linksFrom(read.flatMap((r) => r.pairs));

    // Own-key installs new this window but tied to a trial id that used the trial before it: not new people.
    const firstTrialInWindow = new Set(raws.flatMap((r) => r.trialNew));
    const linkedNew = [...new Set(raws.flatMap((r) => r.ownNew).map((install) => links.get(install)).filter((who): who is string => !!who && !firstTrialInWindow.has(who)))];
    const marks = linkedNew.length ? await store.getMany(linkedNew.map(trialSeenKey)) : [];
    const trialBefore = new Set(linkedNew.filter((_, i) => marks[i]));

    const days = countDays(raws, links, trialBefore);
    const live = countWeeks(raws, links, today, trialBefore);

    // A week whose first days have already gone from the lists is shown as read, and saved only if it was whole.
    await Promise.all(
        live
            .filter((w) => w.final && !saved.get(w.week)?.final && (w.days === 7 || !saved.has(w.week)))
            .map((w) => store.put(weekKey(w.week), JSON.stringify(w), TEN_YEARS).catch(() => undefined)),
    );

    const liveWeeks = new Map(live.map((w) => [w.week, w]));
    const weeks = mondays
        .map((m) => {
            const kept = saved.get(m);
            const now = liveWeeks.get(m);
            // The saved row wins once final: the daily lists behind a live one may already be thinning out.
            return kept?.final ? kept : (now ?? kept);
        })
        .filter((w): w is WeekCount => !!w);
    const weekdayIndex = Math.round((adminMidnight(today) - adminMidnight(thisMonday)) / 86_400_000);
    const hasLastWeek = raws.some((r) => r.day >= lastMonday && r.day < thisMonday);
    return {
        day: today,
        today: days.find((d) => d.day === today),
        yesterday: days.find((d) => d.day === addDays(today, -1)),
        thisWeek: weeks.find((w) => w.week === thisMonday),
        lastWeekSoFar: hasLastWeek ? countSpan(raws, links, lastMonday, addDays(lastMonday, weekdayIndex), trialBefore) : undefined,
        lastWeek: weeks.find((w) => w.week === lastMonday),
        days: days.filter((d) => d.day >= addDays(today, -13)),
        weeks,
        month: raws.length ? countActivity(raws, links, addDays(today, -29), today) : undefined,
        utcUntil: raws.filter((r) => r.basis === 'utc').at(-1)?.day,
    };
}

export interface Installs {
    /** This week so far: installs since Monday 00:00 IST. */
    thisWeek: InstallWeek | undefined;
    lastWeek: InstallWeek | undefined;
    /** Newest first. */
    weeks: InstallWeek[];
    /** The Marketplace's total right now; undefined when it could not be reached. */
    total: number | undefined;
}

/**
 * Keeps today's first install count (once per IST day: the timer's just after midnight, or the first visit's) and
 * reads the installs gained each week. `by` says who is asking: the timer, or a page view.
 */
export async function readInstalls(total: number | undefined, { now = Date.now(), by = 'visit', weeksBack = 26 }: { now?: number; by?: 'timer' | 'visit'; weeksBack?: number } = {}): Promise<Installs> {
    const today = adminDay(now);
    const thisMonday = mondayOf(today);
    const span = weeksBack * 7 + 3;
    const dayList = Array.from({ length: span }, (_, i) => addDays(today, -i));
    const [newRaw, oldRaw, savedRaw] = await Promise.all([store.getMany(dayList.map(markKey)), store.getMany(dayList.map(oldMarkKey)), store.getMany(Array.from({ length: weeksBack }, (_, i) => installWeekKey(addDays(thisMonday, -7 * i))))]);

    const marks = new Map<string, InstallMark>();
    dayList.forEach((day, i) => {
        let kept: InstallMark | undefined;
        try {
            const row = newRaw[i] ? (JSON.parse(newRaw[i]!) as { i: number; at: number; by: 'timer' | 'visit' }) : undefined;
            if (row && Number.isFinite(row.i)) kept = { day, installs: row.i, at: row.at, by: row.by };
        } catch {
            // Read as missing.
        }
        const old = oldRaw[i] !== null && oldRaw[i] !== undefined && Number.isFinite(Number(oldRaw[i])) ? Number(oldRaw[i]) : undefined;
        // On the day the site changed over, the old count was taken earlier than any new one but the timer's.
        if (kept && (kept.by === 'timer' || old === undefined)) marks.set(day, kept);
        else if (old !== undefined) marks.set(day, { day, installs: old, at: null, by: 'old' });
    });

    if (total !== undefined && !newRaw[0]) {
        const mark: InstallMark = { day: today, installs: total, at: now, by };
        await store.put(markKey(today), JSON.stringify({ i: total, at: now, by }), TEN_YEARS).catch(() => undefined);
        if (!marks.has(today) || by === 'timer') marks.set(today, mark);
    }

    const saved = new Map<string, InstallWeek>();
    for (const value of savedRaw) {
        try {
            const row = value ? (JSON.parse(value) as InstallWeek) : undefined;
            if (row?.final) saved.set(row.week, row);
        } catch {
            // Worked out again below while its counts are kept.
        }
    }
    const live = installWeeks(marks, today, total, weeksBack);
    await Promise.all(live.filter((w) => w.final && !saved.has(w.week)).map((w) => store.put(installWeekKey(w.week), JSON.stringify(w), TEN_YEARS).catch(() => undefined)));
    const weeks = live.map((w) => saved.get(w.week) ?? w);
    return { thisWeek: weeks[0], lastWeek: weeks[1], weeks, total };
}
