/**
 * A task's time, said the same way wherever it shows (the chat's status line and Fyx's island): the estimate it started
 * with, read once from its notice; the time so far, always with "so far"; and the time left only when the plan's own
 * pace can back it, always with "left". Never a share or a countdown made up from the clock (the redesign brief, 17
 * Dec: "Working · 3m" read as time gone or time left, and the island and the status line could each give a different
 * time left).
 */

const MINUTE = 60_000;

/**
 * The most minutes of time left ever said: 15, or 25 for a big build. "1 of 8 steps done. Hang tight, around 41 minutes
 * to go." read as a reason to close the panel and try something else, though the task finished well inside that.
 */
export const MOST_MINUTES = 15;
export const MOST_MINUTES_BIG = 25;

/** The task's estimate, from its "Estimate: about 9 to 13 minutes (…)." notice (agent/estimate.ts). */
export interface Estimate {
    low: number;
    high: number;
    /** "about 9 to 13 minutes", as the notice says it. */
    words: string;
    /** "about 9–13 min", for the task card. */
    short: string;
    /** It may run past 15 minutes: time left can be said up to 25. */
    big: boolean;
}

const ESTIMATE = /^Estimate: about (\d+) to (\d+) minutes?\b/;

/** The estimate in a notice, or nothing when the notice is something else. */
export function parseEstimate(message: string): Estimate | undefined {
    const match = ESTIMATE.exec(message.trim());
    if (!match) {
        return undefined;
    }
    const low = Number(match[1]);
    const high = Number(match[2]);
    if (!high || high < low) {
        return undefined;
    }
    return { low, high, words: `about ${low} to ${high} minutes`, short: `about ${low}–${high} min`, big: high > MOST_MINUTES };
}

/** How far the plan has got. */
export interface PlanProgress {
    done: number;
    total: number;
    /** Steps already done when this part of the task began (a Continue carries the plan on): not counted in its pace. */
    from?: number;
    /** A big build (its estimate went past 15 minutes). */
    big?: boolean;
}

/**
 * Time left from the plan's own pace: the average time of the steps done in this part, times the steps left. Unknown
 * until two are done here: the first holds the setup (installs, the starter), and a guess from it alone made a 19-minute
 * task read as 41; a continued part counting the earlier part's steps against its own few minutes said "about a minute".
 */
export function estimateLeft(elapsedMs: number, progress: PlanProgress): number | undefined {
    const from = Math.max(0, Math.min(progress.from ?? 0, progress.done));
    const done = progress.done - from;
    const left = progress.total - progress.done;
    if (progress.total < 2 || done < 2 || left <= 0) {
        return undefined;
    }
    return (elapsedMs / done) * left;
}

/** True while only the last step, the checking, is left. */
export function onLastStep(progress: PlanProgress): boolean {
    return progress.total >= 2 && progress.done === progress.total - 1;
}

/**
 * The time left worth saying, or nothing. Not while only the last step is left: it checks that it all works, the longest
 * step, and an average of the others said "about a minute more" for ten minutes (9 Dec). Not past 15 minutes (25 for a
 * big build).
 */
export function reliableLeft(elapsedMs: number, progress: PlanProgress): number | undefined {
    if (onLastStep(progress)) {
        return undefined;
    }
    const guess = estimateLeft(elapsedMs, progress);
    const most = (progress.big ? MOST_MINUTES_BIG : MOST_MINUTES) * MINUTE;
    return guess !== undefined && guess <= most ? guess : undefined;
}

/** A length of time in words: "under a minute", "4 min", "1 h 5 min". */
export function duration(ms: number): string {
    if (ms < MINUTE) {
        return 'under a minute';
    }
    const minutes = Math.floor(ms / MINUTE);
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/** The time since the task began, said as time gone: "4 min so far". */
export function soFar(ms: number): string {
    return `${duration(ms)} so far`;
}

const wholeMinutes = (ms: number) => Math.max(1, Math.round(ms / MINUTE));

/** Time left, said as time left: "about a minute left", "about 3 min left". */
export function leftWords(ms: number): string {
    const minutes = wholeMinutes(ms);
    return minutes === 1 ? 'about a minute left' : `about ${minutes} min left`;
}

/** The same, short enough for the island's pill: "~3m left". */
export function leftShort(ms: number): string {
    return `~${wholeMinutes(ms)}m left`;
}

/** How long ago, for the pill: "<1m ago", "3m ago", "2h ago", "3d ago". */
export function agoShort(ms: number): string {
    const minutes = Math.floor(Math.max(0, ms) / MINUTE);
    return minutes < 1 ? '<1m ago' : minutes < 60 ? `${minutes}m ago` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}

/** How long ago, in words: "just now", "3 min ago", "2 h ago", "3 days ago". */
export function agoWords(ms: number): string {
    const minutes = Math.floor(Math.max(0, ms) / MINUTE);
    return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} days ago`;
}
