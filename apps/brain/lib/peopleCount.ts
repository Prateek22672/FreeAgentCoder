/**
 * Unique people, counted once across the free trial and people's own keys. Pure: no storage, so it can be tested.
 *
 * One definition of "active" for the whole admin: a person is active on a day (midnight to midnight India time, IST)
 * when they got at least one free-trial answer that day, or ran at least one task on their own keys that day (from the
 * anonymous counts, which only installs that share counts send).
 *
 * Who is who:
 *  - a trial person is the hash of the trial id the extension sends (lib/extTrial.ts hashOf);
 *  - an own-key person is the install id of the counts report (lib/stats.ts);
 *  - the two are joined only when the extension says so itself: from the version that sends x-fac-install with its
 *    trial requests (only while counts are shared), each trial answer records the pair. Nothing is guessed: an
 *    own-key install on an older version is counted on its own and shown as "can't match yet".
 *
 * Days before the IST lists were whole (they began with the deploy of 7 Dec 2026, and the Cloudflare Worker writes them
 * from its own next deploy) take their trial people from the trial's own daily list for the UTC day of the same date:
 * right in number, 5½ hours later in time, with new people as a number only: `basis: 'utc'`.
 */
import { addDays, mondayOf } from './adminClock';

export { addDays, mondayOf } from './adminClock';

export type DayBasis = 'ist' | 'utc';

export interface DayRaw {
    /** YYYY-MM-DD, an IST day (or a UTC day when basis is 'utc'). */
    day: string;
    /** Hashed trial ids that got at least one trial answer this day. */
    trial: string[];
    /** Hashed trial ids whose first trial answer ever was this day. */
    trialNew: string[];
    /** Install ids that ran at least one task with their own keys this day (from the counts report). */
    own: string[];
    /** Of those, the installs never seen before. */
    ownNew: string[];
    /** Of `own`, those on a version that does not send its install id with trial requests: they cannot be matched. */
    ownOld: string[];
    /** Tasks counted that day from installs that share counts. */
    tasks: number;
    done: number;
    failed: number;
    /** Where the day's lists come from; 'ist' when left out. */
    basis?: DayBasis;
    /** New trial people as a number only, for 'utc' days, whose new people were never kept by id. */
    newCount?: number;
}

export interface Split {
    people: number;
    trialOnly: number;
    ownOnly: number;
    both: number;
    /** Own-key people on older versions: they may also be among the trial people, which can't be told yet. */
    unmatched: number;
}

export interface DayCount extends Split {
    day: string;
    basis: DayBasis;
    newPeople: number;
    tasks: number;
    done: number;
    failed: number;
    /** False before the own-key counts began: own-key columns are unknown, not zero. */
    ownTracked: boolean;
    /** False when the day's new people are not known. */
    newTracked: boolean;
}

export interface SpanCount extends Split {
    from: string;
    to: string;
    newPeople: number;
    tasks: number;
    done: number;
    failed: number;
    /** Of the new people, how many were active again the day after their first day, and within 7 days of it. */
    cameBack1: number;
    cameBack7: number;
    ownTracked: boolean;
    /** Every day's new people are known. */
    newTracked: boolean;
    /** Every day is an IST day, whose new people were kept by id, so "came back" is known. */
    cameBackTracked: boolean;
    /** Days of the span with data. */
    days: number;
    /** 'utc' when every day came from the trial's UTC lists, 'mixed' when some did. */
    basis: 'ist' | 'mixed' | 'utc';
}

export interface WeekCount extends SpanCount {
    /** Monday, YYYY-MM-DD (IST). */
    week: string;
    /** Sunday, YYYY-MM-DD. */
    end: string;
    /** The week and its 7 days of coming back are over: the row will not change again. */
    final: boolean;
}

/** How often the people of a window were active: the regular ones came on 3 or more different days. */
export interface Activity extends Split {
    from: string;
    to: string;
    /** People by the number of different days they were active in the window. */
    byDays: { one: number; two: number; threeToSix: number; sevenToFourteen: number; fifteenPlus: number };
    /** Active on REGULAR_MIN_DAYS or more different days of the window. */
    regular: number;
    ownTracked: boolean;
}

export const REGULAR_MIN_DAYS = 3;

/** Pairs (hashed trial id, install id) into the map used to join the two; written "who|install" in storage. */
export function linksFrom(pairs: string[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const pair of pairs) {
        const [who, install] = pair.split('|');
        if (who && install) map.set(install, who);
    }
    return map;
}

interface Resolved {
    raw: DayRaw;
    /** Everyone active that day, by person id. */
    ids: Set<string>;
    trialIds: Set<string>;
    ownIds: Set<string>;
    unmatched: Set<string>;
    newIds: Set<string>;
}

/**
 * Works out each day's people from the raw lists, oldest day first. `links` maps an install id to its hashed trial id;
 * `trialBefore` holds hashed trial ids known to have used the trial before the first day given (their marker exists
 * but no first day falls inside these days), so they are never counted new.
 */
function resolve(days: DayRaw[], links: Map<string, string>, trialBefore: Set<string>): Resolved[] {
    const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
    const seen = new Set<string>(trialBefore);
    const out: Resolved[] = [];
    for (const raw of sorted) {
        const trialIds = new Set(raw.trial);
        const ownIds = new Set<string>();
        const unmatched = new Set<string>();
        const old = new Set(raw.ownOld);
        for (const install of raw.own) {
            const who = links.get(install);
            const id = who ?? `k:${install}`;
            ownIds.add(id);
            if (!who && old.has(install)) unmatched.add(id);
        }
        const ids = new Set([...trialIds, ...ownIds]);
        const candidates = new Set([...raw.trialNew, ...raw.ownNew.map((install) => links.get(install) ?? `k:${install}`)]);
        const newIds = new Set([...candidates].filter((id) => ids.has(id) && !seen.has(id)));
        for (const id of ids) seen.add(id);
        out.push({ raw, ids, trialIds, ownIds, unmatched, newIds });
    }
    return out;
}

/** The first day with any own-key counts: before it, the own-key columns are unknown. */
function ownSince(days: DayRaw[]): string | undefined {
    return days
        .filter((d) => d.own.length > 0)
        .map((d) => d.day)
        .sort()[0];
}

function split(trialIds: Set<string>, ownIds: Set<string>, unmatched: Set<string>): Split {
    let both = 0;
    for (const id of ownIds) if (trialIds.has(id)) both++;
    return { both, trialOnly: trialIds.size - both, ownOnly: ownIds.size - both, people: trialIds.size + ownIds.size - both, unmatched: unmatched.size };
}

const basisOf = (raw: DayRaw): DayBasis => raw.basis ?? 'ist';
/** IST days keep their new people by id; a 'utc' day only as a number, when it was kept. */
const newKnown = (raw: DayRaw) => (basisOf(raw) === 'utc' ? raw.newCount !== undefined : true);
const newOf = (r: Resolved) => (basisOf(r.raw) === 'utc' ? (r.raw.newCount ?? 0) : r.newIds.size);

/** Each day's unique people, newest first. */
export function countDays(days: DayRaw[], links: Map<string, string>, trialBefore: Set<string> = new Set()): DayCount[] {
    const since = ownSince(days);
    return resolve(days, links, trialBefore)
        .map((r) => ({
            day: r.raw.day,
            basis: basisOf(r.raw),
            ...split(r.trialIds, r.ownIds, r.unmatched),
            newPeople: newOf(r),
            tasks: r.raw.tasks,
            done: r.raw.done,
            failed: r.raw.failed,
            ownTracked: since !== undefined && r.raw.day >= since,
            newTracked: newKnown(r.raw),
        }))
        .reverse();
}

/** Everyone active from `from` to `to` (inclusive), each once, from already resolved days. */
function spanOf(resolved: Resolved[], from: string, to: string, since: string | undefined): SpanCount {
    const byDay = new Map(resolved.map((r) => [r.raw.day, r]));
    const inSpan = resolved.filter((r) => r.raw.day >= from && r.raw.day <= to);
    const trialIds = new Set(inSpan.flatMap((r) => [...r.trialIds]));
    const ownIds = new Set(inSpan.flatMap((r) => [...r.ownIds]));
    const unmatched = new Set(inSpan.flatMap((r) => [...r.unmatched]));
    let newPeople = 0;
    let cameBack1 = 0;
    let cameBack7 = 0;
    for (const r of inSpan) {
        newPeople += newOf(r);
        for (const id of r.newIds) {
            if (byDay.get(addDays(r.raw.day, 1))?.ids.has(id)) cameBack1++;
            for (let k = 1; k <= 7; k++) {
                if (byDay.get(addDays(r.raw.day, k))?.ids.has(id)) {
                    cameBack7++;
                    break;
                }
            }
        }
    }
    const sum = (f: (d: DayRaw) => number) => inSpan.reduce((s, r) => s + f(r.raw), 0);
    const utcDays = inSpan.filter((r) => basisOf(r.raw) === 'utc').length;
    return {
        from,
        to,
        ...split(trialIds, ownIds, unmatched),
        newPeople,
        tasks: sum((d) => d.tasks),
        done: sum((d) => d.done),
        failed: sum((d) => d.failed),
        cameBack1,
        cameBack7,
        ownTracked: since !== undefined && since <= to,
        newTracked: inSpan.length > 0 && inSpan.every((r) => newKnown(r.raw)),
        cameBackTracked: inSpan.length > 0 && utcDays === 0,
        days: inSpan.length,
        basis: utcDays === 0 ? 'ist' : utcDays === inSpan.length ? 'utc' : 'mixed',
    };
}

/** Everyone active from `from` to `to` (inclusive), each once: "this week so far" and "last week at the same point". */
export function countSpan(days: DayRaw[], links: Map<string, string>, from: string, to: string, trialBefore: Set<string> = new Set()): SpanCount {
    return spanOf(resolve(days, links, trialBefore), from, to, ownSince(days));
}

/**
 * Monday-to-Sunday weeks, newest first, for every week with at least one day in `days`. `today` decides which week is
 * still running and which rows are final (their new people have had their 7 days to come back).
 */
export function countWeeks(days: DayRaw[], links: Map<string, string>, today: string, trialBefore: Set<string> = new Set()): WeekCount[] {
    const resolved = resolve(days, links, trialBefore);
    const since = ownSince(days);
    const weeks = [...new Set(resolved.map((r) => mondayOf(r.raw.day)))].sort().reverse();
    return weeks.map((week) => {
        const end = addDays(week, 6);
        const span = spanOf(resolved, week, end, since);
        // The last new person of the week (Sunday) has had 7 days to come back once the Monday two weeks on has begun;
        // a week whose coming back can't be known is final as soon as it is over.
        const final = today >= addDays(week, span.cameBackTracked ? 14 : 7);
        return { ...span, week, end, final };
    });
}

/** How often each person of the window was active, and the regulars among them (3+ different days). */
export function countActivity(days: DayRaw[], links: Map<string, string>, from: string, to: string): Activity {
    const resolved = resolve(days, links, new Set()).filter((r) => r.raw.day >= from && r.raw.day <= to);
    const daysOf = new Map<string, number>();
    for (const r of resolved) for (const id of r.ids) daysOf.set(id, (daysOf.get(id) ?? 0) + 1);
    const byDays = { one: 0, two: 0, threeToSix: 0, sevenToFourteen: 0, fifteenPlus: 0 };
    for (const n of daysOf.values()) {
        if (n === 1) byDays.one++;
        else if (n === 2) byDays.two++;
        else if (n <= 6) byDays.threeToSix++;
        else if (n <= 14) byDays.sevenToFourteen++;
        else byDays.fifteenPlus++;
    }
    const since = ownSince(days);
    return {
        from,
        to,
        ...split(new Set(resolved.flatMap((r) => [...r.trialIds])), new Set(resolved.flatMap((r) => [...r.ownIds])), new Set(resolved.flatMap((r) => [...r.unmatched]))),
        byDays,
        regular: [...daysOf.values()].filter((n) => n >= REGULAR_MIN_DAYS).length,
        ownTracked: since !== undefined && since <= to,
    };
}
